<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingPosition;

class UpsertSewingPositionAction
{
    /**
     * @param  array<string, mixed>  $data
     */
    public function execute(array $data, ?SewingPosition $position = null): SewingPosition
    {
        $model = $position ?? new SewingPosition;

        $model->fill([
            'name' => trim((string) ($data['name'] ?? '')),
            'display_order' => $this->displayOrder($data, $position),
            'is_active' => (bool) ($data['is_active'] ?? true),
        ]);

        $model->save();

        return $model->fresh();
    }

    /**
     * Where it sits in the list the counter reads. A new one goes to the end,
     * where it was just added; one being renamed keeps the place it had,
     * rather than being sent to the front by a form that never asked.
     *
     * @param  array<string, mixed>  $data
     */
    private function displayOrder(array $data, ?SewingPosition $position): int
    {
        if (isset($data['display_order']) && $data['display_order'] !== '') {
            return (int) $data['display_order'];
        }

        if ($position !== null) {
            return (int) $position->display_order;
        }

        return ((int) SewingPosition::query()->max('display_order')) + 1;
    }
}
