<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingPosition;

class ListSewingPositionsAction
{
    /**
     * The shop's positions, in the order it arranged them, each with the
     * number of people under it — which is what makes deleting one a decision
     * rather than a guess.
     *
     * @return array<int, array<string, mixed>>
     */
    public function execute(): array
    {
        return SewingPosition::query()
            ->withCount('staff')
            ->orderBy('display_order')
            ->orderBy('id')
            ->get()
            ->map(fn (SewingPosition $position): array => [
                'id' => (int) $position->id,
                'name' => (string) $position->name,
                'display_order' => (int) $position->display_order,
                'is_active' => (bool) $position->is_active,
                'staff_count' => (int) ($position->staff_count ?? 0),
            ])
            ->values()
            ->all();
    }
}
