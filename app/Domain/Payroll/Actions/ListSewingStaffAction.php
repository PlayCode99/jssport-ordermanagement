<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingStaff;

class ListSewingStaffAction
{
    /**
     * Everyone on the list, with the position each is filed under.
     *
     * The position name is sent alongside the id so a table can be read
     * without a second lookup, and so a person whose position was switched
     * off still shows what they are called.
     *
     * @return array<int, array<string, mixed>>
     */
    public function execute(): array
    {
        return SewingStaff::query()
            ->with('position')
            ->orderBy('display_order')
            ->orderBy('id')
            ->get()
            ->map(fn (SewingStaff $staff): array => [
                'id' => (int) $staff->id,
                'name' => (string) $staff->name,
                'sewing_position_id' => $staff->sewing_position_id !== null
                    ? (int) $staff->sewing_position_id
                    : null,
                'position_name' => $staff->position?->name,
                'display_order' => (int) $staff->display_order,
                'is_active' => (bool) $staff->is_active,
            ])
            ->values()
            ->all();
    }
}
