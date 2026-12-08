<?php

namespace Tests\Feature\Payroll;

use App\Domain\OrderManagement\Actions\CreateOrderAction;
use App\Domain\Payroll\Actions\MapOrderWageWorkersAction;
use App\Domain\Production\Actions\ProcessQcInspectionAction;
use App\Enums\AccessRole;
use App\Enums\OrderStatus;
use App\Enums\RoutingStatus;
use App\Enums\StationDepartment;
use App\Enums\UserRole;
use App\Models\Branch;
use App\Models\Customer;
use App\Models\GarmentOperation;
use App\Models\GarmentType;
use App\Models\Order;
use App\Models\OrderWageCalculation;
use App\Models\OrderWageItem;
use App\Models\SewingPosition;
use App\Models\SewingStaff;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * What a bill really paid out, as against what it was costed at.
 *
 * The production sheet has always printed a rate per step, but nobody
 * recorded which steps were carried out or by whom — the sheet left two
 * blank columns for names. This is the reading that comes back off the
 * floor, so the rules that matter are the ones about money: no figure is
 * ever taken from the browser, a step with nobody named pays nothing, a
 * split always adds back up, and a closed bill does not move without
 * leaving a trail.
 */
class OrderWageCalculationTest extends TestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private ?User $owner = null;

    /** One owner for the whole test: a fresh one each call is a different person. */
    private function owner(): User
    {
        return $this->owner ??= User::factory()->create([
            'role' => UserRole::Admin,
            'access_role' => AccessRole::Owner,
            'station_department' => StationDepartment::None,
            'is_active' => true,
            'branch_id' => null,
        ]);
    }

    private function staff(string $name, ?SewingPosition $position = null): SewingStaff
    {
        return SewingStaff::create([
            'name' => $name,
            'is_active' => true,
            'sewing_position_id' => $position?->id,
        ]);
    }

    private function position(string $name): SewingPosition
    {
        return SewingPosition::create(['name' => $name, 'is_active' => true]);
    }

    /**
     * A shirt type priced at two steps, so a sheet of ten is worth a round
     * number and a split is easy to check by eye.
     */
    private function pricedShirtType(): GarmentType
    {
        GarmentType::query()->update(['is_active' => false]);

        $type = GarmentType::create([
            'category' => 'SHIRT',
            'style' => 'short',
            'code' => 'WAGE-TEE',
            'name' => 'เสื้อทดสอบค่าแรง',
            'is_active' => true,
            'display_order' => 1,
        ]);

        foreach ([['ตัด', 6.00], ['เย็บ', 4.00]] as $index => [$name, $price]) {
            GarmentOperation::create([
                'garment_type_id' => $type->id,
                'name' => $name,
                'child_price' => $price,
                'adult_price' => $price,
                'is_active' => true,
                'display_order' => $index + 1,
            ]);
        }

        return $type;
    }

    /** A bill of ten adult shirts that has been through ห้องตรวจสอบ. */
    private function billPastQc(): Order
    {
        $type = $this->pricedShirtType();
        $customer = Customer::create([
            'customer_code' => 'CUS-W-'.(++$this->sequence),
            'customer_name' => 'ลูกค้าทดสอบ',
        ]);
        $branch = Branch::create([
            'branch_code' => 'BR-W-'.(++$this->sequence),
            'branch_name' => 'สาขาทดสอบ',
        ]);
        $creator = User::factory()->create([
            'role' => UserRole::Sales,
            'station_department' => StationDepartment::None,
        ]);

        $order = (new CreateOrderAction)->execute([
            'customer_id' => $customer->id,
            'branch_id' => $branch->id,
            'job_name' => 'งานทดสอบค่าแรง',
            'job_type' => 'งานสกรีน',
            'order_date' => '2026-12-01 09:00:00',
            'due_date' => '2026-12-20 18:00:00',
            'discount_percent' => 0,
            'shirt_type_id' => $type->id,
            'items' => [
                [
                    'item_type' => 'separate_shirt',
                    'size_group' => 'adults',
                    'size_tier' => 'adults',
                    'size_label' => 'L',
                    'shirt_style' => 'short',
                    'quantity' => 10,
                    'unit_price' => 200,
                ],
            ],
        ], $creator->id);

        $order->update(['order_status' => OrderStatus::Shipping]);
        $order->routings()->updateOrCreate(
            ['station_name' => 'qc'],
            ['status' => RoutingStatus::Completed, 'completed_at' => now()],
        );

        return $order->fresh();
    }

    /** Move the day ห้องตรวจสอบ passed the bill, which is the wage round. */
    private function passedQcOn(Order $order, CarbonImmutable $day): void
    {
        $order->routings()
            ->where('station_name', 'qc')
            ->update(['status' => RoutingStatus::Completed, 'completed_at' => $day]);
    }

    /**
     * @param  array<int, array<string, mixed>>  $overrides  keyed by operation name
     * @return array<int, array<string, mixed>>
     */
    private function payload(Order $order, array $overrides, bool $complete): array
    {
        $detail = $this->actingAs($this->owner())
            ->getJson("/production/wages/{$order->id}")
            ->json();

        $items = array_map(static function (array $item) use ($overrides): array {
            $change = $overrides[$item['operation_name']] ?? [];

            return [
                'sheet_key' => $item['sheet_key'],
                'operation_name' => $item['operation_name'],
                'is_done' => (bool) ($change['is_done'] ?? false),
                'staff_ids' => $change['staff_ids'] ?? [],
            ];
        }, $detail['items']);

        return ['items' => $items, 'complete' => $complete];
    }

    // ---------------- the list ----------------

    public function test_a_bill_arrives_here_once_qc_has_passed_it(): void
    {
        $order = $this->billPastQc();

        $rows = $this->actingAs($this->owner())
            ->get('/production/wages')
            ->assertSuccessful()
            ->viewData('page')['props']['rows'];

        $this->assertCount(1, $rows);
        $this->assertSame($order->order_code, $rows[0]['order_code']);
        $this->assertSame('pending', $rows[0]['status']);
    }

    public function test_the_list_shows_the_day_qc_finished_not_the_day_it_was_promised(): void
    {
        $order = $this->billPastQc();
        // The bill was promised for the 20th; ห้องตรวจสอบ passed it on the 4th.
        $passed = CarbonImmutable::parse('2026-12-04 16:30:00');
        $this->passedQcOn($order, $passed);

        $rows = $this->actingAs($this->owner())
            ->get('/production/wages')
            ->viewData('page')['props']['rows'];

        // The promised date is what the customer was told; the counter is
        // reading off work that is finished, and the round is cut on this.
        $this->assertSame(
            $passed->toIso8601String(),
            $rows[0]['qc_completed_at'],
        );
        $this->assertArrayNotHasKey('due_date', $rows[0]);
    }

    public function test_a_bill_still_on_the_floor_does_not(): void
    {
        $order = $this->billPastQc();
        $order->routings()->where('station_name', 'qc')->update(['status' => RoutingStatus::InProgress]);

        $rows = $this->actingAs($this->owner())
            ->get('/production/wages')
            ->viewData('page')['props']['rows'];

        $this->assertSame([], $rows);
    }

    public function test_looking_at_the_list_writes_nothing(): void
    {
        $this->billPastQc();

        $this->actingAs($this->owner())->get('/production/wages')->assertSuccessful();

        // A bill nobody ever calculates should leave no row behind.
        $this->assertSame(0, OrderWageCalculation::query()->count());
    }

    // ---------------- the steps ----------------

    public function test_the_steps_are_the_ones_the_production_sheet_prints(): void
    {
        $order = $this->billPastQc();

        $detail = $this->actingAs($this->owner())
            ->getJson("/production/wages/{$order->id}")
            ->assertSuccessful()
            ->json();

        // Ten shirts at ฿6 to cut and ฿4 to sew: the same arithmetic the
        // sheet's own รวมค่าแรง used to show.
        $this->assertSame(['ตัด', 'เย็บ'], array_column($detail['items'], 'operation_name'));
        $this->assertEquals([60, 40], array_column($detail['items'], 'total_wage'));
        $this->assertSame([10, 10], array_column($detail['items'], 'quantity'));
    }

    // ---------------- the money ----------------

    public function test_a_step_nobody_did_pays_nothing(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // Only ตัด was done, so only ตัด is paid.
        $this->assertSame('60.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_step_done_but_with_nobody_named_pays_nothing(): void
    {
        $order = $this->billPastQc();

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, ['ตัด' => ['is_done' => true, 'staff_ids' => []]], true),
        )->assertSuccessful();

        // There is nobody to pay. Counting it would promise money the report
        // could never attribute to anyone.
        $this->assertSame('0.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_two_people_on_one_step_split_it_evenly(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');
        $somying = $this->staff('สมหญิง');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id, $somying->id]],
            ], true),
        )->assertSuccessful();

        $shares = OrderWageItem::query()
            ->where('operation_name', 'ตัด')
            ->firstOrFail()
            ->assignments()
            ->pluck('share_amount')
            ->map(fn ($amount): float => (float) $amount)
            ->all();

        $this->assertSame([30.0, 30.0], $shares);
        $this->assertSame('60.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_split_that_does_not_divide_still_adds_back_up(): void
    {
        $order = $this->billPastQc();
        // ฿60 between three is ฿20 each; ฿40 between three is not round.
        $people = collect(['ก', 'ข', 'ค'])->map(fn (string $n): SewingStaff => $this->staff($n));

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'เย็บ' => ['is_done' => true, 'staff_ids' => $people->pluck('id')->all()],
            ], true),
        )->assertSuccessful();

        $shares = OrderWageItem::query()
            ->where('operation_name', 'เย็บ')
            ->firstOrFail()
            ->assignments()
            ->pluck('share_amount')
            ->map(fn ($amount): float => (float) $amount)
            ->all();

        // Rounding each share up would pay out more than the step is worth.
        $this->assertSame(40.0, round(array_sum($shares), 2));
        $this->assertSame('40.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_total_posted_from_the_browser_is_ignored(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $payload = $this->payload($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
        ], true);
        // Whatever the page sends, the money comes from the bill's costing.
        $payload['items'][0]['total_wage'] = 999999;
        $payload['total_wage'] = 999999;

        $this->actingAs($this->owner())->postJson("/production/wages/{$order->id}", $payload)
            ->assertSuccessful();

        $this->assertSame('60.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_somebody_the_shop_does_not_keep_is_refused(): void
    {
        $order = $this->billPastQc();

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, ['ตัด' => ['is_done' => true, 'staff_ids' => [9999]]], true),
        )->assertStatus(422);

        $this->assertSame(0, OrderWageCalculation::query()->count());
    }

    // ---------------- closing and correcting ----------------

    public function test_saving_without_closing_keeps_it_waiting(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], false),
        )->assertSuccessful();

        $calculation = OrderWageCalculation::query()->firstOrFail();

        // Half-read work survives being walked away from.
        $this->assertSame('pending', $calculation->status);
        $this->assertNull($calculation->completed_at);
        $this->assertTrue(OrderWageItem::query()->where('operation_name', 'ตัด')->value('is_done'));
    }

    public function test_closing_it_records_who_closed_it_and_when(): void
    {
        $order = $this->billPastQc();
        $owner = $this->owner();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($owner)->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $calculation = OrderWageCalculation::query()->firstOrFail();

        $this->assertSame('completed', $calculation->status);
        $this->assertNotNull($calculation->completed_at);
        $this->assertSame($owner->id, $calculation->completed_by_user_id);
    }

    public function test_a_closed_bill_does_not_move_when_the_rate_card_does(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // The shop puts its rates up afterwards.
        GarmentOperation::query()->update(['child_price' => 99, 'adult_price' => 99]);

        $detail = $this->actingAs($this->owner())
            ->getJson("/production/wages/{$order->id}")
            ->json();

        // Two things hold this still and it is worth knowing which: the bill
        // carries its own rate snapshot from the day it was opened, so the
        // costing would not have moved either. The test below is the one
        // that proves the wage record stands on its own.
        $this->assertEquals(6, $detail['items'][0]['unit_price']);
        $this->assertEquals(60, $detail['items'][0]['total_wage']);
    }

    public function test_a_closed_bill_keeps_its_figures_even_if_the_bill_itself_changes(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // Somebody edits the bill afterwards — twenty shirts, not ten. The
        // order's rate snapshot cannot help here: the quantity really did
        // change, so the live costing now says ฿120 for this step.
        $order->items()->update(['quantity' => 20]);

        $detail = $this->actingAs($this->owner())
            ->getJson("/production/wages/{$order->id}")
            ->json();

        // What was paid out was paid on ten shirts, and stays that way.
        $this->assertEquals(10, $detail['items'][0]['quantity']);
        $this->assertEquals(60, $detail['items'][0]['total_wage']);
        $this->assertSame('60.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_bill_still_waiting_follows_the_bill_as_it_is_now(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], false),
        )->assertSuccessful();

        $order->items()->update(['quantity' => 20]);

        $detail = $this->actingAs($this->owner())
            ->getJson("/production/wages/{$order->id}")
            ->json();

        // Not closed yet, so it reads the bill as it stands — and what was
        // already ticked is still ticked.
        $this->assertEquals(20, $detail['items'][0]['quantity']);
        $this->assertTrue($detail['items'][0]['is_done']);
        $this->assertSame([$somchai->id], $detail['items'][0]['staff_ids']);
    }

    public function test_correcting_a_closed_bill_is_written_down(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');
        $somying = $this->staff('สมหญิง');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // It was สมหญิง who cut, not สมชาย.
        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somying->id]],
            ], true),
        )->assertSuccessful();

        $revision = OrderWageCalculation::query()->firstOrFail()->revisions()->firstOrFail();

        // Money moving between people has to leave a trail.
        $this->assertStringContainsString('สมชาย', implode(' ', $revision->changes));
        $this->assertStringContainsString('สมหญิง', implode(' ', $revision->changes));
    }

    public function test_a_first_reading_is_not_recorded_as_a_correction(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $this->assertSame(0, OrderWageCalculation::query()->firstOrFail()->revisions()->count());
    }

    public function test_a_sewing_hand_with_wages_against_them_cannot_be_deleted(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // Removing them would take the record of what they were paid with it.
        $this->expectException(QueryException::class);
        $somchai->delete();
    }

    // ---------------- a step the rate card never listed ----------------

    public function test_work_nobody_priced_can_be_added_and_paid(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $payload = $this->payload($order, [], false);
        // An alteration nobody had priced. Without a way to add it, the work
        // is simply never paid for.
        $payload['items'][] = [
            'sheet_key' => $payload['items'][0]['sheet_key'],
            'sheet_label' => 'เสื้อไซต์ผู้ใหญ่ แขนสั้น',
            'operation_name' => 'แก้ไขตะเข็บ',
            'unit_price' => 7.5,
            'quantity' => 4,
            'is_done' => true,
            'is_manual' => true,
            'staff_ids' => [$somchai->id],
        ];
        $payload['complete'] = true;

        $this->actingAs($this->owner())
            ->postJson("/production/wages/{$order->id}", $payload)
            ->assertSuccessful();

        $added = OrderWageItem::query()->where('operation_name', 'แก้ไขตะเข็บ')->firstOrFail();

        $this->assertTrue($added->is_manual);
        $this->assertSame(4, $added->quantity);
        $this->assertSame('30.00', $added->total_wage);
        $this->assertSame('30.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_typed_step_survives_being_saved_and_reopened(): void
    {
        $order = $this->billPastQc();

        $payload = $this->payload($order, [], false);
        $payload['items'][] = [
            'sheet_key' => $payload['items'][0]['sheet_key'],
            'sheet_label' => 'เสื้อไซต์ผู้ใหญ่ แขนสั้น',
            'operation_name' => 'แก้ไขตะเข็บ',
            'unit_price' => 7.5,
            'quantity' => 4,
            'is_done' => true,
            'is_manual' => true,
            'staff_ids' => [],
        ];

        $this->actingAs($this->owner())
            ->postJson("/production/wages/{$order->id}", $payload)
            ->assertSuccessful();

        // Still open, so the list is rebuilt from the costing — which has
        // never heard of this step. Rebuilding naively would lose it.
        $names = collect(
            $this->actingAs($this->owner())
                ->getJson("/production/wages/{$order->id}")
                ->json('items'),
        );

        $typed = $names->firstWhere('operation_name', 'แก้ไขตะเข็บ');

        $this->assertNotNull($typed);
        $this->assertTrue($typed['is_manual']);
        $this->assertEquals(7.5, $typed['unit_price']);
    }

    public function test_a_typed_figure_cannot_reprice_a_step_the_card_does_list(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $payload = $this->payload($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
        ], true);

        // Dressed up as typed, with a rate of its own, against a step the
        // costing already prices. The costing has to win.
        foreach ($payload['items'] as $index => $item) {
            if ($item['operation_name'] === 'ตัด') {
                $payload['items'][$index]['is_manual'] = true;
                $payload['items'][$index]['unit_price'] = 9999;
                $payload['items'][$index]['quantity'] = 9999;
            }
        }

        $this->actingAs($this->owner())
            ->postJson("/production/wages/{$order->id}", $payload)
            ->assertSuccessful();

        $cut = OrderWageItem::query()->where('operation_name', 'ตัด')->firstOrFail();

        $this->assertSame('6.00', $cut->unit_price);
        $this->assertSame(10, $cut->quantity);
        $this->assertSame('60.00', OrderWageCalculation::query()->value('total_wage'));
    }

    public function test_a_typed_step_with_no_name_is_ignored(): void
    {
        $order = $this->billPastQc();

        $payload = $this->payload($order, [], true);
        $payload['items'][] = [
            'sheet_key' => $payload['items'][0]['sheet_key'],
            'operation_name' => '   ',
            'unit_price' => 10,
            'quantity' => 1,
            'is_done' => true,
            'is_manual' => true,
            'staff_ids' => [],
        ];

        $this->actingAs($this->owner())
            ->postJson("/production/wages/{$order->id}", $payload)
            ->assertStatus(422);
    }

    // ---------------- who may do any of this ----------------

    public function test_the_floor_cannot_see_or_write_its_own_wages(): void
    {
        $order = $this->billPastQc();
        $sewingHand = User::factory()->create([
            'role' => UserRole::Worker,
            'access_role' => AccessRole::SewingStaff,
            'station_department' => StationDepartment::Sewing,
            'is_active' => true,
        ]);

        $this->actingAs($sewingHand)->get('/production/wages')->assertForbidden();
        $this->actingAs($sewingHand)->getJson("/production/wages/{$order->id}")->assertForbidden();
        $this->actingAs($sewingHand)->postJson("/production/wages/{$order->id}", [
            'items' => [],
            'complete' => true,
        ])->assertForbidden();

        $this->assertSame(0, OrderWageCalculation::query()->count());
    }

    // ---------------- the sheet's own ผู้ทำ columns ----------------

    public function test_the_sheet_gets_the_names_once_the_wages_are_closed(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');
        $somying = $this->staff('สมหญิง');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id, $somying->id]],
            ], true),
        )->assertSuccessful();

        $map = app(MapOrderWageWorkersAction::class)
            ->execute(Order::query()->whereKey($order->id)->get());

        // Keyed exactly as the sheet names its steps, so the two blank ผู้ทำ
        // columns can be filled where they stand.
        $step = $map[$order->id]['shirt_adults_short|ตัด'];

        $this->assertSame(['สมชาย', 'สมหญิง'], array_column($step['workers'], 'name'));
        $this->assertSame([30.0, 30.0], array_column($step['workers'], 'share'));
    }

    public function test_the_sheet_stays_blank_while_the_reading_is_open(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        // Saved, not closed. A sheet handed over with a name on it reads as
        // settled, and these names can still change.
        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], false),
        )->assertSuccessful();

        $map = app(MapOrderWageWorkersAction::class)
            ->execute(Order::query()->whereKey($order->id)->get());

        $this->assertSame([], $map);
    }

    public function test_a_step_nobody_did_puts_no_name_on_the_sheet(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $map = app(MapOrderWageWorkersAction::class)
            ->execute(Order::query()->whereKey($order->id)->get());

        // เย็บ was never ticked, so its columns stay empty on the paper.
        // Two rules hold that and it is worth knowing which: saving an
        // unticked step also clears its people, so the "nobody named" rule
        // alone would keep it off. The is_done check is a second belt.
        $this->assertArrayHasKey('shirt_adults_short|ตัด', $map[$order->id]);
        $this->assertArrayNotHasKey('shirt_adults_short|เย็บ', $map[$order->id]);
    }

    // ---------------- the report ----------------

    public function test_the_report_adds_up_what_each_hand_earned(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');
        $somying = $this->staff('สมหญิง');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id, $somying->id]],
                'เย็บ' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $now = now();
        $props = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}")
            ->assertSuccessful()
            ->viewData('page')['props'];

        $rows = collect($props['rows']);

        // ฿60 halved plus ฿40 whole for สมชาย; ฿30 for สมหญิง.
        $this->assertEquals(70.0, $rows->firstWhere('name', 'สมชาย')['total_wage']);
        $this->assertEquals(30.0, $rows->firstWhere('name', 'สมหญิง')['total_wage']);
        // The report's own total has to agree with the bill's.
        $this->assertEquals(100.0, $props['grand_total']);
    }

    public function test_the_report_says_which_bill_the_money_came_from(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $now = now();
        $rows = collect($this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}")
            ->viewData('page')['props']['rows']);

        $orders = $rows->firstWhere('name', 'สมชาย')['orders'];

        // A figure nobody can trace to a bill is a figure nobody can check.
        $this->assertSame($order->order_code, $orders[0]['order_code']);
        $this->assertSame('งานทดสอบค่าแรง', $orders[0]['job_name']);
        $this->assertSame('ตัด', $orders[0]['items'][0]['operation_name']);
    }

    public function test_the_report_ignores_a_bill_that_is_not_closed(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        // Saved, not closed: the figures can still move, and a payroll number
        // that moves after somebody reads it is worse than none.
        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], false),
        )->assertSuccessful();

        $now = now();
        $props = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}")
            ->viewData('page')['props'];

        $this->assertSame([], $props['rows']);
        $this->assertEquals(0.0, $props['grand_total']);
    }

    public function test_the_report_shows_nothing_for_a_round_the_bill_is_not_in(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        // Asked for a month QC did not pass it in.
        $other = now()->subMonths(2);
        $props = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$other->year}&month={$other->month}")
            ->viewData('page')['props'];

        $this->assertSame([], $props['rows']);
    }

    public function test_the_round_is_the_month_qc_passed_not_the_month_the_reading_was_closed(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        // The floor finished it last month and the paper only reached the
        // counter now. The work was done then, so that is the round it is
        // paid in — otherwise a bill finished on the last day of a month
        // falls into the next one and the floor is paid a month late.
        $passed = CarbonImmutable::now()->subMonth()->startOfMonth()->addDays(9);
        $this->passedQcOn($order, $passed);

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $inQcMonth = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$passed->year}&month={$passed->month}")
            ->viewData('page')['props'];

        $this->assertCount(1, $inQcMonth['rows']);
        $this->assertSame('สมชาย', $inQcMonth['rows'][0]['name']);
        $this->assertSame(
            $passed->toIso8601String(),
            $inQcMonth['rows'][0]['orders'][0]['qc_completed_at'],
        );

        // And nothing at all in the month the counter happened to read it.
        $read = now();
        $inReadingMonth = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$read->year}&month={$read->month}")
            ->viewData('page')['props'];

        $this->assertSame([], $inReadingMonth['rows']);

        // The filter offers the round the money is actually in.
        $this->assertSame([$passed->format('Y-m')], $inQcMonth['months']);
    }

    public function test_a_bill_sent_back_and_passed_again_is_paid_in_the_later_round(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');

        // It passed two months ago, came back for rework, and passed again
        // today. The money is for the work that was finally accepted.
        $firstPass = CarbonImmutable::now()->subMonths(2)->startOfMonth()->addDays(4);
        $this->passedQcOn($order, $firstPass);

        (new ProcessQcInspectionAction)->execute(
            $order->fresh(),
            'pass',
            $this->owner()->id,
        );

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order->fresh(), [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $old = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$firstPass->year}&month={$firstPass->month}")
            ->viewData('page')['props'];

        $this->assertSame([], $old['rows']);

        $now = now();
        $latest = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}")
            ->viewData('page')['props'];

        $this->assertCount(1, $latest['rows']);
    }

    public function test_the_report_can_be_narrowed_to_one_trade(): void
    {
        $order = $this->billPastQc();
        $sewing = $this->position('ช่างเย็บ');
        $cutting = $this->position('ช่างตัด');
        $somchai = $this->staff('สมชาย', $cutting);
        $somying = $this->staff('สมหญิง', $sewing);

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
                'เย็บ' => ['is_done' => true, 'staff_ids' => [$somying->id]],
            ], true),
        )->assertSuccessful();

        $now = now();
        $props = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}&position_id={$cutting->id}")
            ->viewData('page')['props'];

        // Forty hands on the books: reading the whole round to find the
        // ช่างตัด is the slow way round, and the money shown has to be
        // theirs alone or the total at the foot is somebody else's.
        $this->assertCount(1, $props['rows']);
        $this->assertSame('สมชาย', $props['rows'][0]['name']);
        $this->assertSame(
            $props['rows'][0]['total_wage'],
            $props['grand_total'],
        );

        // And the screen is given the trades to offer, with each name's own
        // trade beside it so the list can be cut down without asking again.
        $this->assertSame(
            ['ช่างเย็บ', 'ช่างตัด'],
            array_column($props['positions'], 'name'),
        );
        $this->assertSame(
            $cutting->id,
            collect($props['staff'])->firstWhere('name', 'สมชาย')['position_id'],
        );
    }

    public function test_a_trade_nobody_was_paid_in_shows_an_empty_round(): void
    {
        $order = $this->billPastQc();
        $cutting = $this->position('ช่างตัด');
        $sewing = $this->position('ช่างเย็บ');
        $somchai = $this->staff('สมชาย', $cutting);
        $this->staff('สมหญิง', $sewing);

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
            ], true),
        )->assertSuccessful();

        $now = now();
        $props = $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}&position_id={$sewing->id}")
            ->viewData('page')['props'];

        $this->assertSame([], $props['rows']);
        $this->assertEquals(0.0, $props['grand_total']);
    }

    public function test_a_position_the_shop_does_not_keep_is_refused(): void
    {
        $this->billPastQc();

        $now = now();
        $this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}&position_id=999999")
            ->assertSessionHasErrors('position_id');
    }

    public function test_the_report_can_be_narrowed_to_one_person(): void
    {
        $order = $this->billPastQc();
        $somchai = $this->staff('สมชาย');
        $somying = $this->staff('สมหญิง');

        $this->actingAs($this->owner())->postJson(
            "/production/wages/{$order->id}",
            $this->payload($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$somchai->id]],
                'เย็บ' => ['is_done' => true, 'staff_ids' => [$somying->id]],
            ], true),
        )->assertSuccessful();

        $now = now();
        $rows = collect($this->actingAs($this->owner())
            ->get("/reports/staff-wages?year={$now->year}&month={$now->month}&staff_id={$somchai->id}")
            ->viewData('page')['props']['rows']);

        $this->assertSame(['สมชาย'], $rows->pluck('name')->all());
    }

    public function test_the_floor_cannot_read_the_wage_report(): void
    {
        $sewingHand = User::factory()->create([
            'role' => UserRole::Worker,
            'access_role' => AccessRole::SewingStaff,
            'station_department' => StationDepartment::Sewing,
            'is_active' => true,
        ]);

        $this->actingAs($sewingHand)->get('/reports/staff-wages')->assertForbidden();
    }

    public function test_a_guest_cannot_reach_it(): void
    {
        $order = $this->billPastQc();

        $this->get('/production/wages')->assertRedirect('/login');
        $this->get('/reports/staff-wages')->assertRedirect('/login');
        $this->post("/production/wages/{$order->id}", ['items' => [], 'complete' => true])
            ->assertRedirect('/login');
    }
}
