<?php

namespace Tests\Feature\Payroll;

use App\Enums\AccessRole;
use App\Enums\StationDepartment;
use App\Enums\UserRole;
use App\Models\SewingPosition;
use App\Models\SewingStaff;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Who the shop pays, and what the floor calls their job.
 *
 * This list exists to attribute money, which is what makes its rules strict:
 * a name has to identify one person, a position with people under it is not
 * something to remove by accident, and a hand who has stopped working is
 * switched off rather than deleted — because once wages are recorded against
 * them, deleting them would take the record with it.
 */
class SewingStaffMasterTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        return User::factory()->create([
            'role' => UserRole::Admin,
            'access_role' => AccessRole::Owner,
            'station_department' => StationDepartment::None,
            'is_active' => true,
            'branch_id' => null,
        ]);
    }

    // ---------------- positions ----------------

    public function test_the_shop_starts_with_no_positions_of_its_own(): void
    {
        $this->assertSame(0, SewingPosition::query()->count());
    }

    public function test_a_position_can_be_added(): void
    {
        $this->actingAs($this->owner())
            ->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ'])
            ->assertSuccessful();

        $position = SewingPosition::query()->firstOrFail();

        $this->assertSame('ช่างเย็บ', $position->name);
        $this->assertTrue($position->is_active);
    }

    public function test_each_new_position_lands_after_the_last_one(): void
    {
        $owner = $this->owner();

        foreach (['ช่างเย็บ', 'ช่างตัด', 'ช่างปัก'] as $name) {
            $this->actingAs($owner)
                ->post('/settings/data/sewing-positions', ['name' => $name])
                ->assertSuccessful();
        }

        // The order is the order the counter reads them in; a new one belongs
        // where it was added, not ahead of everything.
        $this->assertSame(
            ['ช่างเย็บ', 'ช่างตัด', 'ช่างปัก'],
            SewingPosition::query()->orderBy('display_order')->orderBy('id')->pluck('name')->all(),
        );
    }

    public function test_two_positions_never_share_a_name(): void
    {
        $owner = $this->owner();

        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ'])->assertSuccessful();

        $this->actingAs($owner)
            ->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ'])
            ->assertSessionHasErrors('name');

        $this->assertSame(1, SewingPosition::query()->count());
    }

    public function test_renaming_a_position_leaves_it_where_it_was(): void
    {
        $owner = $this->owner();

        // Arranged deliberately against the order they were created in, which
        // is the only arrangement that can actually be disturbed: while every
        // row carries the same order, the id breaks the tie and the list
        // looks right whatever the code does.
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ', 'display_order' => 9]);
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างตัด', 'display_order' => 1]);

        $this->assertSame(
            ['ช่างตัด', 'ช่างเย็บ'],
            SewingPosition::query()->orderBy('display_order')->orderBy('id')->pluck('name')->all(),
        );

        $last = SewingPosition::query()->where('name', 'ช่างเย็บ')->firstOrFail();

        // The form asks for a name, not for an order. Reading the missing
        // field as 0 sends a renamed position to the front of the list.
        $this->actingAs($owner)
            ->put("/settings/data/sewing-positions/{$last->id}", ['name' => 'ช่างเย็บหลัก'])
            ->assertSuccessful();

        $this->assertSame(9, $last->refresh()->display_order);
        $this->assertSame(
            ['ช่างตัด', 'ช่างเย็บหลัก'],
            SewingPosition::query()->orderBy('display_order')->orderBy('id')->pluck('name')->all(),
        );
    }

    public function test_a_new_position_lands_after_one_the_shop_arranged_by_hand(): void
    {
        $owner = $this->owner();

        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ', 'display_order' => 5]);
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างปัก']);

        // Added last, so it belongs last — not at 0, ahead of everything.
        $this->assertSame(6, SewingPosition::query()->where('name', 'ช่างปัก')->value('display_order'));
        $this->assertSame(
            ['ช่างเย็บ', 'ช่างปัก'],
            SewingPosition::query()->orderBy('display_order')->orderBy('id')->pluck('name')->all(),
        );
    }

    public function test_renaming_a_sewing_hand_leaves_them_where_they_were(): void
    {
        $owner = $this->owner();

        $this->actingAs($owner)->post('/settings/data/sewing-staff', ['name' => 'สมชาย', 'display_order' => 9]);
        $this->actingAs($owner)->post('/settings/data/sewing-staff', ['name' => 'สมหญิง', 'display_order' => 1]);

        $last = SewingStaff::query()->where('name', 'สมชาย')->firstOrFail();

        $this->actingAs($owner)
            ->put("/settings/data/sewing-staff/{$last->id}", ['name' => 'สมชาย ก.'])
            ->assertSuccessful();

        $this->assertSame(9, $last->refresh()->display_order);
        $this->assertSame(
            ['สมหญิง', 'สมชาย ก.'],
            SewingStaff::query()->orderBy('display_order')->orderBy('id')->pluck('name')->all(),
        );
    }

    public function test_a_position_can_be_switched_off_without_losing_it(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $position = SewingPosition::query()->firstOrFail();

        $this->actingAs($owner)
            ->put("/settings/data/sewing-positions/{$position->id}", [
                'name' => 'ช่างเย็บ',
                'is_active' => false,
            ])
            ->assertSuccessful();

        $this->assertFalse($position->refresh()->is_active);
    }

    public function test_an_unused_position_can_be_deleted(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $position = SewingPosition::query()->firstOrFail();

        $this->actingAs($owner)
            ->delete("/settings/data/sewing-positions/{$position->id}")
            ->assertSuccessful();

        $this->assertSame(0, SewingPosition::query()->count());
    }

    public function test_a_position_with_people_under_it_is_refused(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $position = SewingPosition::query()->firstOrFail();

        $this->actingAs($owner)->post('/settings/data/sewing-staff', [
            'name' => 'สมชาย',
            'sewing_position_id' => $position->id,
        ])->assertSuccessful();

        // Deleting it would strand the people filed under it, and the floor
        // would no longer know what any of them are called.
        $this->actingAs($owner)
            ->delete("/settings/data/sewing-positions/{$position->id}")
            ->assertSessionHasErrors('sewing_position');

        $this->assertSame(1, SewingPosition::query()->count());
    }

    // ---------------- staff ----------------

    public function test_a_sewing_hand_can_be_added_with_a_position(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $position = SewingPosition::query()->firstOrFail();

        $this->actingAs($owner)
            ->post('/settings/data/sewing-staff', [
                'name' => 'สมชาย',
                'sewing_position_id' => $position->id,
            ])
            ->assertSuccessful();

        $staff = SewingStaff::query()->firstOrFail();

        $this->assertSame('สมชาย', $staff->name);
        $this->assertSame($position->id, $staff->sewing_position_id);
        $this->assertTrue($staff->is_active);
    }

    public function test_a_sewing_hand_can_be_added_before_anyone_names_their_job(): void
    {
        $this->actingAs($this->owner())
            ->post('/settings/data/sewing-staff', ['name' => 'สมหญิง'])
            ->assertSuccessful();

        $this->assertNull(SewingStaff::query()->firstOrFail()->sewing_position_id);
    }

    public function test_two_people_never_share_a_name(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-staff', ['name' => 'สมชาย'])->assertSuccessful();

        // Two rows both reading "สมชาย" make a wage report impossible to
        // check: there is no way to tell whose money is whose.
        $this->actingAs($owner)
            ->post('/settings/data/sewing-staff', ['name' => 'สมชาย'])
            ->assertSessionHasErrors('name');

        $this->assertSame(1, SewingStaff::query()->count());
    }

    public function test_a_position_that_does_not_exist_is_refused(): void
    {
        $this->actingAs($this->owner())
            ->post('/settings/data/sewing-staff', [
                'name' => 'สมชาย',
                'sewing_position_id' => 9999,
            ])
            ->assertSessionHasErrors('sewing_position_id');

        $this->assertSame(0, SewingStaff::query()->count());
    }

    public function test_a_sewing_hand_can_be_moved_to_another_position(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างตัด']);
        $this->actingAs($owner)->post('/settings/data/sewing-staff', ['name' => 'สมชาย']);

        $staff = SewingStaff::query()->firstOrFail();
        $cutter = SewingPosition::query()->where('name', 'ช่างตัด')->firstOrFail();

        $this->actingAs($owner)
            ->put("/settings/data/sewing-staff/{$staff->id}", [
                'name' => 'สมชาย',
                'sewing_position_id' => $cutter->id,
            ])
            ->assertSuccessful();

        $this->assertSame($cutter->id, $staff->refresh()->sewing_position_id);
    }

    public function test_a_sewing_hand_can_be_switched_off_and_deleted(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-staff', ['name' => 'สมชาย']);
        $staff = SewingStaff::query()->firstOrFail();

        $this->actingAs($owner)
            ->put("/settings/data/sewing-staff/{$staff->id}", ['name' => 'สมชาย', 'is_active' => false])
            ->assertSuccessful();
        $this->assertFalse($staff->refresh()->is_active);

        // Nothing points at a sewing hand yet, so removing one strands
        // nothing. That changes once wages are recorded against them.
        $this->actingAs($owner)
            ->delete("/settings/data/sewing-staff/{$staff->id}")
            ->assertSuccessful();
        $this->assertSame(0, SewingStaff::query()->count());
    }

    public function test_the_list_names_the_position_each_person_is_under(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/settings/data/sewing-positions', ['name' => 'ช่างเย็บ']);
        $position = SewingPosition::query()->firstOrFail();
        $this->actingAs($owner)->post('/settings/data/sewing-staff', [
            'name' => 'สมชาย',
            'sewing_position_id' => $position->id,
        ]);

        // The page reads the name straight off the row, so a table does not
        // need a second lookup to say what somebody is called.
        $rows = $this->actingAs($owner)
            ->postJson('/settings/data/sewing-staff', ['name' => 'สมหญิง'])
            ->json('rows');

        $this->assertSame('ช่างเย็บ', collect($rows)->firstWhere('name', 'สมชาย')['position_name']);
        $this->assertNull(collect($rows)->firstWhere('name', 'สมหญิง')['position_name']);
    }

    public function test_both_pages_open(): void
    {
        $owner = $this->owner();

        $this->actingAs($owner)->get('/settings/data/sewing-positions')->assertSuccessful();
        $this->actingAs($owner)->get('/settings/data/sewing-staff')->assertSuccessful();
    }

    public function test_a_guest_cannot_reach_either_page(): void
    {
        $this->get('/settings/data/sewing-positions')->assertRedirect('/login');
        $this->get('/settings/data/sewing-staff')->assertRedirect('/login');
        $this->post('/settings/data/sewing-staff', ['name' => 'สมชาย'])->assertRedirect('/login');

        $this->assertSame(0, SewingStaff::query()->count());
    }
}
