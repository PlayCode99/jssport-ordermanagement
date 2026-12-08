<?php

namespace Tests\Feature\Uat;

use App\Enums\AccessRole;
use App\Enums\OrderStatus;
use App\Enums\StationDepartment;
use App\Enums\UserRole;
use App\Models\Branch;
use App\Models\Customer;
use App\Models\GarmentOperation;
use App\Models\GarmentType;
use App\Models\Order;
use App\Models\OrderRouting;
use App\Models\OrderWageCalculation;
use App\Models\SewingPosition;
use App\Models\SewingStaff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * End-to-end acceptance for the money side: one bill opened at the counter,
 * walked room by room, passed by ห้องตรวจสอบ, read off into a wage sheet,
 * closed, printed as the wage document, and finally paid out per person in
 * the monthly report — through the real HTTP endpoints the whole way.
 *
 * FullOrderLifecycleUatTest already proves a bill reaches the customer. This
 * one carries on from where that stops: what the floor is actually paid. The
 * invariants it is here to defend are the ones where a mistake costs somebody
 * real money —
 *
 *   · the figure the counter sees, the figure stored, the figure on the
 *     printed sheet and the figure in the report are one figure;
 *   · a step nobody did, or nobody was named against, pays nothing, and does
 *     not appear on the paper it would have been paid against;
 *   · the round is cut on the day ห้องตรวจสอบ passed the bill, so rework is
 *     paid in the round it was finished in;
 *   · a closed reading does not move without leaving a trail;
 *   · the floor cannot write its own wages.
 */
class WagePayoutJourneyUatTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Customer $customer;

    private Branch $branch;

    private GarmentType $shirtType;

    private GarmentType $pantsType;

    /** @var array<string, int> */
    private array $teams = [];

    private SewingPosition $cutters;

    private SewingPosition $sewers;

    /** สมชาย ตัด, สมหญิง เย็บ, สมปอง เย็บ. */
    private SewingStaff $somchai;

    private SewingStaff $somying;

    private SewingStaff $sompong;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('public');
        Carbon::setTestNow(Carbon::parse('2026-12-02 09:00:00'));

        $this->owner = User::factory()->create([
            'role' => UserRole::Admin,
            'access_role' => AccessRole::Owner,
            'station_department' => StationDepartment::None,
            'is_active' => true,
            'branch_id' => null,
        ]);

        $this->customer = Customer::create(['customer_code' => 'CUS-WAGE', 'customer_name' => 'โรงเรียนค่าแรง']);
        $this->branch = Branch::create(['branch_code' => 'BR-WAGE', 'branch_name' => 'สาขาค่าแรง']);

        // Rate card. Shirts are costed at three steps and pants at one, so a
        // sheet of ten and a sheet of four come out at round figures that can
        // be checked by eye: 6+4+3 a shirt, 15 a pair of pants.
        $this->shirtType = GarmentType::create([
            'category' => 'SHIRT', 'code' => 'S-WAGE', 'name' => 'เสื้อโปโลค่าแรง',
            'is_active' => true, 'display_order' => 1,
        ]);

        foreach ([['ตัด', 6.0], ['เย็บ', 4.0], ['รีด', 3.0]] as $index => [$name, $price]) {
            GarmentOperation::create([
                'garment_type_id' => $this->shirtType->id,
                'name' => $name,
                'child_price' => $price / 2,
                'adult_price' => $price,
                'is_active' => true,
                'display_order' => $index + 1,
            ]);
        }

        $this->pantsType = GarmentType::create([
            'category' => 'PANTS', 'code' => 'P-WAGE', 'name' => 'กางเกงค่าแรง',
            'is_active' => true, 'display_order' => 1,
        ]);
        $this->pantsType->operations()->create([
            'name' => 'ตัดเย็บกางเกง', 'child_price' => 9, 'adult_price' => 15,
            'is_active' => true, 'display_order' => 1,
        ]);

        $this->teams = [
            'cutting' => DB::table('cutting_teams')->insertGetId(['team_name' => 'ทีมตัด 1', 'created_at' => now(), 'updated_at' => now()]),
            'sewing' => DB::table('sewing_teams')->insertGetId(['team_name' => 'ทีมเย็บ 1', 'created_at' => now(), 'updated_at' => now()]),
            'embroidery' => DB::table('embroidery_teams')->insertGetId(['team_name' => 'ทีมปัก 1', 'created_at' => now(), 'updated_at' => now()]),
            'screen' => DB::table('screen_teams')->insertGetId(['team_name' => 'ทีมสกรีน 1', 'station_name' => 'screen', 'created_at' => now(), 'updated_at' => now()]),
            'flex' => DB::table('screen_teams')->insertGetId(['team_name' => 'ทีมเฟล็กซ์ 1', 'station_name' => 'flex', 'created_at' => now(), 'updated_at' => now()]),
            'heat_press' => DB::table('heat_press_machines')->insertGetId(['machine_name' => 'เครื่องอัด 1', 'created_at' => now(), 'updated_at' => now()]),
        ];

        // The hands that get paid, and the trades they are kept under.
        $this->cutters = SewingPosition::create(['name' => 'ช่างตัด', 'is_active' => true, 'display_order' => 1]);
        $this->sewers = SewingPosition::create(['name' => 'ช่างเย็บ', 'is_active' => true, 'display_order' => 2]);

        $this->somchai = $this->staff('สมชาย', $this->cutters);
        $this->somying = $this->staff('สมหญิง', $this->sewers);
        $this->sompong = $this->staff('สมปอง', $this->sewers);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    private function staff(string $name, SewingPosition $position): SewingStaff
    {
        return SewingStaff::create([
            'name' => $name,
            'is_active' => true,
            'sewing_position_id' => $position->id,
        ]);
    }

    /**
     * The bill this journey is about: ten adult shirts and four pairs of
     * adult pants, opened at the counter the way the counter opens one.
     *
     * @param  array<int, array<string, mixed>>  $items
     */
    private function openBill(array $items): Order
    {
        $this->actingAs($this->owner)->post('/orders', [
            'customer_id' => $this->customer->id,
            'customer_name' => $this->customer->customer_name,
            'branch_id' => $this->branch->id,
            'job_name' => 'งานค่าแรง UAT',
            'job_type' => 'ปัก',
            'delivery_method' => 'pickup',
            'order_date' => now()->toDateTimeString(),
            'due_date' => now()->addDays(18)->toDateTimeString(),
            'discount_percent' => 0,
            'items' => $items,
            'specification' => [
                'pattern_id' => '1',
                'fabric_id' => '1',
                'screen_print_detail' => json_encode([
                    'schema' => 'spec-v2',
                    'mode' => 'matrix',
                    'shirt_specs' => ['shirt_type_id' => (string) $this->shirtType->id, 'fabric_color_id' => '1'],
                    'pants_specs' => ['pants_type_id' => (string) $this->pantsType->id],
                    'spec_labels' => ['shirt' => ['fabric_color_id' => 'ขาว'], 'pants' => []],
                ], JSON_THROW_ON_ERROR),
            ],
        ])->assertSessionHasNoErrors();

        return Order::query()->latest('id')->firstOrFail();
    }

    private function standardBill(): Order
    {
        return $this->openBill([
            ['item_type' => 'shirt', 'size_group' => 'adults', 'size_label' => 'M', 'quantity' => 10, 'unit_price' => 200],
            ['item_type' => 'pants', 'size_group' => 'adults', 'size_label' => 'M', 'quantity' => 4, 'unit_price' => 150],
        ]);
    }

    /** Walks one station from pending through to completed, as the room staff would. */
    private function runStation(Order $order, string $station): void
    {
        $extra = match ($station) {
            'cutting' => ['cutting_team_id' => $this->teams['cutting']],
            'embroidery' => ['embroidery_team_id' => $this->teams['embroidery']],
            'sewing' => ['sewing_team_id' => $this->teams['sewing']],
            'screen' => ['screen_team_id' => $this->teams['screen'], 'heat_press_machine_id' => $this->teams['heat_press']],
            'flex' => ['screen_team_id' => $this->teams['flex'], 'heat_press_machine_id' => $this->teams['heat_press']],
            'print' => ['print_machine' => 'printer_1'],
            default => [],
        };

        $this->actingAs($this->owner)
            ->post("/orders/{$order->id}/routing/advance", array_merge([
                'station_name' => $station,
                'new_status' => 'in_progress',
            ], $extra))
            ->assertSessionHasNoErrors();

        $this->actingAs($this->owner)
            ->post("/orders/{$order->id}/routing/advance", [
                'station_name' => $station,
                'new_status' => 'completed',
            ])
            ->assertSessionHasNoErrors();
    }

    /** Every room up to, but not including, ห้องตรวจสอบ. */
    private function runRoomsUpToQc(Order $order): void
    {
        $stations = OrderRouting::query()
            ->where('order_id', $order->id)
            ->where('is_required', true)
            ->orderBy('id')
            ->pluck('station_name')
            ->map(fn ($station): string => $station->value)
            ->all();

        foreach ($stations as $station) {
            if ($station === 'qc' || $station === 'shipping') {
                continue;
            }

            $this->runStation($order, $station);
        }
    }

    /** ห้องตรวจสอบ signs the bill off on a given day, through its own endpoint. */
    private function passQcOn(Order $order, string $day): void
    {
        Carbon::setTestNow(Carbon::parse($day));

        $this->actingAs($this->owner)
            ->postJson("/orders/{$order->id}/qc", ['decision' => 'pass'])
            ->assertSuccessful();
    }

    private function rejectQcOn(Order $order, string $day, string $remark): void
    {
        Carbon::setTestNow(Carbon::parse($day));

        $this->actingAs($this->owner)
            ->postJson("/orders/{$order->id}/qc", ['decision' => 'reject', 'remark' => $remark])
            ->assertSuccessful();
    }

    /**
     * @return array<string, mixed>
     */
    private function wageDetail(Order $order): array
    {
        return $this->actingAs($this->owner)
            ->getJson("/production/wages/{$order->id}")
            ->assertSuccessful()
            ->json();
    }

    /**
     * The reading the counter posts: the steps as served, with the ticks and
     * the names laid over them by step name, plus any step typed in by hand.
     *
     * @param  array<string, array<string, mixed>>  $overrides  keyed by operation name
     * @param  array<int, array<string, mixed>>  $typed
     * @return array<string, mixed>
     */
    private function reading(Order $order, array $overrides, bool $complete, array $typed = []): array
    {
        $items = array_map(static function (array $item) use ($overrides): array {
            $change = $overrides[$item['operation_name']] ?? [];

            return [
                'sheet_key' => $item['sheet_key'],
                'operation_name' => $item['operation_name'],
                'is_done' => (bool) ($change['is_done'] ?? false),
                'staff_ids' => $change['staff_ids'] ?? [],
                'is_manual' => (bool) ($item['is_manual'] ?? false),
            ];
        }, $this->wageDetail($order)['items']);

        return ['items' => array_merge($items, $typed), 'complete' => $complete];
    }

    /**
     * @param  array<string, mixed>  $reading
     * @return array<string, mixed>
     */
    private function saveReading(Order $order, array $reading): array
    {
        return $this->actingAs($this->owner)
            ->postJson("/production/wages/{$order->id}", $reading)
            ->assertSuccessful()
            ->json();
    }

    /**
     * @return array<string, mixed>
     */
    private function report(string $query = ''): array
    {
        return $this->actingAs($this->owner)
            ->get('/reports/staff-wages'.($query === '' ? '' : '?'.$query))
            ->assertSuccessful()
            ->viewData('page')['props'];
    }

    /** The sheet key a step was served under, so nothing has to be hardcoded. */
    private function sheetKeyOf(Order $order, string $operation): string
    {
        foreach ($this->wageDetail($order)['items'] as $item) {
            if ($item['operation_name'] === $operation) {
                return (string) $item['sheet_key'];
            }
        }

        $this->fail("no step named {$operation} on the wage sheet");
    }

    /**
     * What the production board hands the printed sheet: who did each step.
     *
     * @return array<string, array<string, mixed>>
     */
    private function printedWorkers(Order $order): array
    {
        $props = $this->actingAs($this->owner)
            ->get('/production/kanban')
            ->assertSuccessful()
            ->viewData('page')['props'];

        return $props['orderWageMap'][(string) $order->id]
            ?? $props['orderWageMap'][$order->id]
            ?? [];
    }

    // ------------------------------------------------------------------
    // the journey
    // ------------------------------------------------------------------

    public function test_a_bill_runs_from_the_counter_to_the_money_in_each_hand(): void
    {
        // 1. The counter opens the bill: 10 shirts @200 + 4 pants @150.
        $order = $this->standardBill();
        $this->assertSame(2600.0, (float) $order->total_amount);

        // 2. Nothing is payable yet — the work has not been inspected.
        $this->assertSame([], $this->report('year=2026&month=12')['rows']);
        $this->assertSame([], $this->actingAs($this->owner)
            ->get('/production/wages')
            ->viewData('page')['props']['rows']);

        // 3. Every room does its work.
        $this->runRoomsUpToQc($order);

        // 4. ห้องตรวจสอบ passes it on 4 December — the day the round is cut on.
        $passedQc = '2026-12-04 16:30:00';
        $this->passQcOn($order, $passedQc);
        $this->assertSame(OrderStatus::Shipping, $order->fresh()->order_status);
        $passedQc = Carbon::parse($passedQc)->toIso8601String();

        // 5. The bill now shows up for the counter to read wages off, dated
        //    the day QC finished and not the day it was promised.
        $rows = $this->actingAs($this->owner)
            ->get('/production/wages')
            ->assertSuccessful()
            ->viewData('page')['props']['rows'];

        $this->assertCount(1, $rows);
        $this->assertSame($order->order_code, $rows[0]['order_code']);
        $this->assertSame('pending', $rows[0]['status']);
        $this->assertSame($passedQc, $rows[0]['qc_completed_at']);

        // 6. The steps offered are exactly the ones the production sheet
        //    prints, priced by the bill's own costing: 10 shirts at 6/4/3 and
        //    4 pants at 15.
        $detail = $this->wageDetail($order);

        // Sheet by sheet, step by step, in the order the sheets print.
        $this->assertSame(
            ['ตัดเย็บกางเกง', 'ตัด', 'เย็บ', 'รีด'],
            array_column($detail['items'], 'operation_name'),
        );
        $this->assertEquals([60.0, 60.0, 40.0, 30.0], array_column($detail['items'], 'total_wage'));
        $this->assertSame('pending', $detail['status']);

        // 7. The counter reads half the sheet and is called away. Nothing is
        //    closed, so nothing is payable — but the ticks survive.
        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], false));

        $halfRead = $this->wageDetail($order);
        $this->assertSame('pending', $halfRead['status']);
        $this->assertSame(
            [$this->somchai->id],
            collect($halfRead['items'])->firstWhere('operation_name', 'ตัด')['staff_ids'],
        );
        $this->assertSame([], $this->report('year=2026&month=12')['rows']);

        // 8. The counter comes back and finishes the reading, and closes it.
        //    รีด never happened, so nobody is named against it. ติดกระดุม was
        //    done but the rate card never priced it, so it is typed in at
        //    ฿2 x 10.
        $shirtSheet = $this->sheetKeyOf($order, 'ตัด');

        $saved = $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
            'เย็บ' => ['is_done' => true, 'staff_ids' => [$this->somying->id, $this->sompong->id]],
            'ตัดเย็บกางเกง' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], true, [[
            'sheet_key' => $shirtSheet,
            'sheet_label' => 'เสื้อผู้ใหญ่',
            'operation_name' => 'ติดกระดุม',
            'unit_price' => 2,
            'quantity' => 10,
            'is_manual' => true,
            'is_done' => true,
            'staff_ids' => [$this->somying->id],
        ]]));

        // 9. The money: ตัด 60 + เย็บ 40 + กางเกง 60 + ติดกระดุม 20 = 180.
        //    รีด was costed at 30 and paid 0, which is the whole point of
        //    reading the sheet rather than paying the costing.
        $calculation = OrderWageCalculation::query()->where('order_id', $order->id)->firstOrFail();
        $this->assertSame('completed', $calculation->status);
        $this->assertSame('180.00', $calculation->total_wage);
        $this->assertSame('completed', $saved['status']);

        $paid = collect($saved['items'])->keyBy('operation_name');
        $this->assertEquals(0.0, $paid['รีด']['total_wage'] * (int) $paid['รีด']['is_done']);
        $this->assertFalse($paid['รีด']['is_done']);
        $this->assertSame([], $paid['รีด']['staff_ids']);

        // 10. Every satang is attributed to somebody: the shares add back up
        //     to the bill's total, with nothing lost in the splitting.
        $shares = DB::table('order_wage_item_staff')
            ->join('order_wage_items', 'order_wage_items.id', '=', 'order_wage_item_staff.order_wage_item_id')
            ->where('order_wage_items.order_wage_calculation_id', $calculation->id)
            ->sum('order_wage_item_staff.share_amount');

        $this->assertEqualsWithDelta(180.0, (float) $shares, 0.001);

        // 11. Printed again, the same production sheet comes out with its
        //     ผู้ทำ columns filled — and with no row for work nobody did.
        $workers = $this->printedWorkers($order);

        $this->assertArrayHasKey($shirtSheet.'|ตัด', $workers);
        $this->assertArrayHasKey($shirtSheet.'|ติดกระดุม', $workers);
        $this->assertArrayNotHasKey($shirtSheet.'|รีด', $workers);
        $this->assertSame(
            ['สมชาย'],
            array_column($workers[$shirtSheet.'|ตัด']['workers'], 'name'),
        );
        $this->assertSame(
            ['สมหญิง', 'สมปอง'],
            array_column($workers[$shirtSheet.'|เย็บ']['workers'], 'name'),
        );
        $this->assertEqualsWithDelta(
            180.0,
            array_sum(array_column($workers, 'total')),
            0.001,
        );
        $this->assertTrue($workers[$shirtSheet.'|ติดกระดุม']['is_manual']);

        // 12. The report pays the round the bill was inspected in. สมชาย cut
        //     the shirts and made the pants (60+60), สมหญิง sewed and sewed on
        //     buttons (20+20), สมปอง sewed (20).
        $report = $this->report('year=2026&month=12');
        $byName = collect($report['rows'])->keyBy('name');

        $this->assertSame(['สมชาย', 'สมหญิง', 'สมปอง'], array_column($report['rows'], 'name'));
        $this->assertEquals(120.0, $byName['สมชาย']['total_wage']);
        $this->assertEquals(40.0, $byName['สมหญิง']['total_wage']);
        $this->assertEquals(20.0, $byName['สมปอง']['total_wage']);
        $this->assertEquals(180.0, $report['grand_total']);
        $this->assertEquals(
            (float) $calculation->total_wage,
            (float) $report['grand_total'],
            'the report has to pay out exactly what the bill closed at',
        );

        // 13. Each person's money can be traced back to the bill it came
        //     from, dated the same day the round was cut on.
        $trail = $byName['สมชาย']['orders'];
        $this->assertCount(1, $trail);
        $this->assertSame($order->order_code, $trail[0]['order_code']);
        $this->assertSame($passedQc, $trail[0]['qc_completed_at']);
        $this->assertEquals(120.0, $trail[0]['total_wage']);
        $this->assertSame(
            ['ตัด', 'ตัดเย็บกางเกง'],
            array_column($trail[0]['items'], 'operation_name'),
        );
        $this->assertEqualsWithDelta(
            120.0,
            array_sum(array_column($trail[0]['items'], 'share_amount')),
            0.001,
        );

        // 14. Narrowed to one trade, only that trade's money is shown.
        $cutters = $this->report("year=2026&month=12&position_id={$this->cutters->id}");
        $this->assertSame(['สมชาย'], array_column($cutters['rows'], 'name'));
        $this->assertEquals(120.0, $cutters['grand_total']);

        $sewers = $this->report("year=2026&month=12&position_id={$this->sewers->id}");
        $this->assertSame(['สมหญิง', 'สมปอง'], array_column($sewers['rows'], 'name'));
        $this->assertEquals(60.0, $sewers['grand_total']);
        $this->assertEqualsWithDelta(
            180.0,
            $cutters['grand_total'] + $sewers['grand_total'],
            0.001,
            'the trades together have to add back up to the whole round',
        );

        // 15. Narrowed to one person, one person's money.
        $alone = $this->report("year=2026&month=12&staff_id={$this->somying->id}");
        $this->assertSame(['สมหญิง'], array_column($alone['rows'], 'name'));
        $this->assertEquals(40.0, $alone['grand_total']);

        // 16. The round the money is in is the only one offered, and a round
        //     the bill is not in pays nothing.
        $this->assertSame(['2026-12'], $report['months']);
        $this->assertSame([], $this->report('year=2026&month=11')['rows']);
        $this->assertEquals(0.0, $this->report('year=2026&month=11')['grand_total']);

        // 17. The bill still ships. Payroll does not hold the customer up.
        $this->runStation($order, 'shipping');
        $this->assertSame('completed', OrderRouting::query()
            ->where('order_id', $order->id)
            ->where('station_name', 'shipping')
            ->value('status')->value);
    }

    // ------------------------------------------------------------------
    // the paths off the straight journey
    // ------------------------------------------------------------------

    public function test_work_sent_back_and_passed_again_is_paid_in_the_round_it_was_finished_in(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);

        // Passed in November, so November is the round.
        $this->passQcOn($order, '2026-11-28 15:00:00');
        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], true));

        $this->assertEquals(60.0, $this->report('year=2026&month=11')['grand_total']);
        $this->assertEquals(0.0, $this->report('year=2026&month=12')['grand_total']);

        // Then it comes back off the shelf: QC rejects it, the floor redoes
        // the work, and it passes again in December.
        $this->rejectQcOn($order, '2026-12-01 09:00:00', 'ตะเข็บเบี้ยว ต้องเย็บใหม่');
        $this->assertSame(OrderStatus::QcRejected, $order->fresh()->order_status);

        $this->passQcOn($order, '2026-12-05 11:00:00');

        // The money moves with the work: it was finished in December, so it
        // is paid in December and no longer in November.
        $this->assertEquals(0.0, $this->report('year=2026&month=11')['grand_total']);
        $this->assertEquals(60.0, $this->report('year=2026&month=12')['grand_total']);
        $this->assertSame(['2026-12'], $this->report('year=2026&month=12')['months']);

        // And the figure itself did not change — only the round it sits in.
        $this->assertSame('60.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
    }

    public function test_correcting_a_closed_reading_moves_the_money_and_leaves_a_trail(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        // Closed with สมชาย named against ตัด.
        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], true));
        $this->assertEquals(60.0, collect($this->report('year=2026&month=12')['rows'])
            ->firstWhere('name', 'สมชาย')['total_wage']);

        // It was สมปอง who cut, not สมชาย. The counter corrects it.
        $corrected = $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->sompong->id]],
        ], true));

        // The money follows the correction, in full, to one person only.
        $after = collect($this->report('year=2026&month=12')['rows'])->keyBy('name');
        $this->assertSame(['สมปอง'], $after->keys()->all());
        $this->assertEquals(60.0, $after['สมปอง']['total_wage']);
        $this->assertEquals(60.0, $this->report('year=2026&month=12')['grand_total']);

        // And it is on the record, in words somebody can check.
        $this->assertCount(1, $corrected['revisions']);
        $this->assertEquals(60.0, $corrected['revisions'][0]['total_before']);
        $this->assertEquals(60.0, $corrected['revisions'][0]['total_after']);
        $this->assertStringContainsString('สมชาย', $corrected['revisions'][0]['changes'][0]);
        $this->assertStringContainsString('สมปอง', $corrected['revisions'][0]['changes'][0]);
    }

    public function test_a_closed_reading_is_paid_on_what_it_closed_at_even_if_the_rate_card_moves(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], true));

        // The shop puts its cutting rate up afterwards.
        DB::table('garment_operations')
            ->where('garment_type_id', $this->shirtType->id)
            ->where('name', 'ตัด')
            ->update(['adult_price' => 60]);

        // The bill that was already read off and closed does not move.
        $this->assertSame('60.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
        $this->assertEquals(60.0, $this->report('year=2026&month=12')['grand_total']);
        $this->assertEquals(
            60.0,
            collect($this->wageDetail($order)['items'])->firstWhere('operation_name', 'ตัด')['total_wage'],
        );
    }

    public function test_the_floor_cannot_read_or_write_its_own_wages(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        // Read before the user is switched: looking it up afterwards would
        // put the owner back in the saddle and prove nothing.
        $cutStep = $this->sheetKeyOf($order, 'ตัด');

        $sewer = User::factory()->create([
            'role' => UserRole::Worker,
            'access_role' => AccessRole::SewingStaff,
            'station_department' => StationDepartment::Sewing,
            'is_active' => true,
        ]);

        $this->actingAs($sewer)->get('/production/wages')->assertForbidden();
        $this->actingAs($sewer)->getJson("/production/wages/{$order->id}")->assertForbidden();
        $this->actingAs($sewer)->postJson("/production/wages/{$order->id}", [
            'items' => [[
                'sheet_key' => $cutStep,
                'operation_name' => 'ตัด',
                'is_done' => true,
                'staff_ids' => [$this->somchai->id],
            ]],
            'complete' => true,
        ])->assertForbidden();

        // Nothing was written.
        $this->assertSame(0, OrderWageCalculation::query()->count());
    }

    public function test_a_posted_figure_never_becomes_a_payment(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        // The browser claims ตัด is worth ฿9,999 a shirt. It is not a typed
        // step, so the costing's ฿6 is what is paid.
        $this->saveReading($order, [
            'items' => [[
                'sheet_key' => $this->sheetKeyOf($order, 'ตัด'),
                'operation_name' => 'ตัด',
                'is_done' => true,
                'staff_ids' => [$this->somchai->id],
                'unit_price' => 9999,
                'quantity' => 999,
                'total_wage' => 999999,
            ]],
            'complete' => true,
        ]);

        $this->assertSame('60.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
        $this->assertEquals(60.0, $this->report('year=2026&month=12')['grand_total']);
    }

    public function test_an_unclosed_reading_pays_nobody_and_prints_no_names(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        // Everything ticked, everybody named — but the reading is left open.
        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
            'เย็บ' => ['is_done' => true, 'staff_ids' => [$this->somying->id]],
            'ตัดเย็บกางเกง' => ['is_done' => true, 'staff_ids' => [$this->sompong->id]],
        ], false));

        // A figure that can still move is worse than one that is not there.
        $this->assertSame('pending', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('status'));
        $this->assertSame([], $this->report('year=2026&month=12')['rows']);
        $this->assertSame([], $this->report('year=2026&month=12')['months']);
        $this->assertSame([], $this->printedWorkers($order));
    }

    public function test_a_step_nobody_was_named_against_is_paid_to_nobody_and_printed_nowhere(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        $this->saveReading($order, $this->reading($order, [
            // Done, but the sheet came back with no name on this row.
            'ตัด' => ['is_done' => true, 'staff_ids' => []],
            'เย็บ' => ['is_done' => true, 'staff_ids' => [$this->somying->id]],
        ], true));

        $shirtSheet = $this->sheetKeyOf($order, 'เย็บ');

        // ตัด is worth ฿60 and pays ฿0: there is nobody to pay, and counting
        // it would promise money the report could never attribute.
        $this->assertSame('40.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
        $this->assertEquals(40.0, $this->report('year=2026&month=12')['grand_total']);
        $this->assertArrayNotHasKey($shirtSheet.'|ตัด', $this->printedWorkers($order));
    }

    public function test_an_odd_split_between_three_hands_still_adds_back_up(): void
    {
        // Seven shirts at ฿4 to sew is ฿28, which does not divide by three.
        $order = $this->openBill([
            ['item_type' => 'shirt', 'size_group' => 'adults', 'size_label' => 'M', 'quantity' => 7, 'unit_price' => 200],
        ]);
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        $this->saveReading($order, $this->reading($order, [
            'เย็บ' => ['is_done' => true, 'staff_ids' => [
                $this->somchai->id, $this->somying->id, $this->sompong->id,
            ]],
        ], true));

        $report = $this->report('year=2026&month=12');
        $paid = array_map('floatval', array_column($report['rows'], 'total_wage'));

        $this->assertEqualsWithDelta(28.0, array_sum($paid), 0.001);
        $this->assertEquals(28.0, $report['grand_total']);
        $this->assertSame('28.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
        // Nobody is short by more than a satang's worth of rounding.
        foreach ($paid as $amount) {
            $this->assertEqualsWithDelta(28 / 3, $amount, 0.01);
        }
    }

    public function test_two_bills_in_one_round_pay_each_hand_the_sum_of_both(): void
    {
        foreach (['2026-12-04 16:30:00', '2026-12-18 10:00:00'] as $day) {
            $order = $this->openBill([
                ['item_type' => 'shirt', 'size_group' => 'adults', 'size_label' => 'M', 'quantity' => 10, 'unit_price' => 200],
            ]);
            $this->runRoomsUpToQc($order);
            $this->passQcOn($order, $day);

            $this->saveReading($order, $this->reading($order, [
                'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
                'เย็บ' => ['is_done' => true, 'staff_ids' => [$this->somying->id]],
            ], true));
        }

        $report = $this->report('year=2026&month=12');
        $byName = collect($report['rows'])->keyBy('name');

        // Two bills of ฿60 cutting and ฿40 sewing.
        $this->assertEquals(120.0, $byName['สมชาย']['total_wage']);
        $this->assertEquals(80.0, $byName['สมหญิง']['total_wage']);
        $this->assertEquals(200.0, $report['grand_total']);

        // Each person's money still traces back to both bills separately.
        $this->assertCount(2, $byName['สมชาย']['orders']);
        $this->assertEqualsWithDelta(
            120.0,
            array_sum(array_column($byName['สมชาย']['orders'], 'total_wage')),
            0.001,
        );
        $this->assertSame(
            200.0,
            (float) OrderWageCalculation::query()->sum('total_wage'),
        );
    }

    public function test_childrens_sizes_are_paid_at_the_childrens_rate_on_the_same_bill(): void
    {
        // One bill, two sheets: ten adult shirts and six children's. The
        // rate card prices a child at half an adult, and the money follows
        // what the sheet is costed at, not what it is cut at.
        $order = $this->openBill([
            ['item_type' => 'shirt', 'size_group' => 'adults', 'size_label' => 'M', 'quantity' => 10, 'unit_price' => 200],
            ['item_type' => 'shirt', 'size_group' => 'kids', 'size_label' => '10', 'quantity' => 6, 'unit_price' => 150],
        ]);
        $this->runRoomsUpToQc($order);
        $this->passQcOn($order, '2026-12-04 16:30:00');

        $cutting = collect($this->wageDetail($order)['items'])
            ->where('operation_name', 'ตัด')
            ->values();

        // ฿6 x 10 adults and ฿3 x 6 children.
        $this->assertCount(2, $cutting);
        $this->assertEqualsCanonicalizing([6.0, 3.0], $cutting->pluck('unit_price')->map('floatval')->all());
        $this->assertEqualsCanonicalizing([60.0, 18.0], $cutting->pluck('total_wage')->map('floatval')->all());

        // สมชาย cut both sheets, so he is paid ฿78 — not ฿120, which is what
        // paying the adult rate twice would come to.
        $this->saveReading($order, $this->reading($order, [
            'ตัด' => ['is_done' => true, 'staff_ids' => [$this->somchai->id]],
        ], true));

        $this->assertSame('78.00', OrderWageCalculation::query()
            ->where('order_id', $order->id)
            ->value('total_wage'));
        $this->assertEquals(78.0, $this->report('year=2026&month=12')['grand_total']);
    }

    public function test_work_rejected_at_the_inspection_room_is_not_payable_yet(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);

        // ห้องตรวจสอบ opens the bill and sends it back.
        $this->actingAs($this->owner)->post("/orders/{$order->id}/routing/advance", [
            'station_name' => 'qc', 'new_status' => 'in_progress',
        ])->assertSessionHasNoErrors();
        $this->rejectQcOn($order, '2026-12-04 16:30:00', 'สีเพี้ยน ต้องสกรีนใหม่');

        // Nothing has been passed, so there is nothing to read wages off:
        // the counter must not be able to pay for work that is going back
        // onto the floor.
        $this->assertSame(OrderStatus::QcRejected, $order->fresh()->order_status);
        $this->assertSame([], $this->actingAs($this->owner)
            ->get('/production/wages')
            ->viewData('page')['props']['rows']);
        $this->assertSame([], $this->report('year=2026&month=12')['rows']);
    }

    public function test_a_bill_at_the_delivery_room_that_never_passed_inspection_is_not_payable(): void
    {
        $order = $this->standardBill();
        $this->runRoomsUpToQc($order);

        // Today only a QC pass moves a bill to จัดส่ง, so this state is
        // forced here rather than clicked: a legacy row, a data fix, or a
        // later screen that sets the status itself. The guard is what stops
        // any of those from quietly paying for work nobody inspected.
        $order->forceFill(['order_status' => OrderStatus::Shipping])->save();

        $this->assertSame([], $this->actingAs($this->owner)
            ->get('/production/wages')
            ->viewData('page')['props']['rows']);
    }
}
