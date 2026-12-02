<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingPosition;
use App\Models\SewingStaff;

class UpsertSewingStaffAction
{
    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, ?SewingStaff $staff = null): SewingStaff
    {
        $model = $staff ?? new SewingStaff;

        $model->fill([
            'name' => trim((string) ($data['name'] ?? '')),
            'sewing_position_id' => $this->positionId($data, $staff),
            'display_order' => $this->displayOrder($data, $staff),
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);

        $model->save();

        return $model->fresh(['position']);
    }

    /**
     * The position this person is filed under, checked against the list the
     * shop actually keeps. One that has since been deleted is stored as none
     * rather than as a number pointing at nothing.
     *
     * @param  array<string, mixed>  $data
     */
    private function positionId(array $data, ?SewingStaff $staff): ?int
    {
        if (! array_key_exists('sewing_position_id', $data)) {
            return $staff?->sewing_position_id;
        }

        $given = $data['sewing_position_id'];

        if ($given === null || $given === '' || $given === 'none') {
            return null;
        }

        $id = (int) $given;

        return SewingPosition::query()->whereKey($id)->exists() ? $id : null;
    }

    /**
     * A new hand goes to the end of the list; an existing one keeps the place
     * they already had.
     *
     * @param  array<string, mixed>  $data
     */
    private function displayOrder(array $data, ?SewingStaff $staff): int
    {
        if (isset($data['display_order']) && $data['display_order'] !== '') {
            return (int) $data['display_order'];
        }

        if ($staff !== null) {
            return (int) $staff->display_order;
        }

        return ((int) SewingStaff::query()->max('display_order')) + 1;
    }
}
