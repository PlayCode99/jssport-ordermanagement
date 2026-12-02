<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\Order;
use App\Models\OrderWageCalculation;
use Illuminate\Support\Collection;

class MapOrderWageWorkersAction
{
    /**
     * Who did each step of each bill, for the production sheet to print.
     *
     * The sheet has always had two blank ผู้ทำ columns for the floor to write
     * names into by hand. Once ห้องตรวจสอบ has passed the bill and the wages
     * have been read off, those names exist — so printing the same sheet
     * again fills them in, and that printout is the wage document. One sheet,
     * one layout, blank before the work and filled after it.
     *
     * Only closed readings. A bill still รอคำนวนบิล has names that can still
     * change, and a sheet handed over with a name on it is read as settled.
     *
     * @param  Collection<int, Order>  $orders
     * @return array<int, array<string, array<string, mixed>>> order id → "sheet_key|step" → workers
     */
    public function execute(Collection $orders): array
    {
        if ($orders->isEmpty()) {
            return [];
        }

        $calculations = OrderWageCalculation::query()
            ->with(['items.assignments.staff'])
            ->whereIn('order_id', $orders->pluck('id'))
            ->where('status', OrderWageCalculation::STATUS_COMPLETED)
            ->get();

        $map = [];

        foreach ($calculations as $calculation) {
            $steps = [];

            foreach ($calculation->items as $item) {
                if (! $item->is_done) {
                    continue;
                }

                $workers = $item->assignments
                    ->map(fn ($assignment): ?array => $assignment->staff === null ? null : [
                        'name' => (string) $assignment->staff->name,
                        'share' => round((float) $assignment->share_amount, 2),
                    ])
                    ->filter()
                    ->values()
                    ->all();

                if ($workers === []) {
                    continue;
                }

                $steps[$item->sheet_key.'|'.$item->operation_name] = [
                    'workers' => $workers,
                    'total' => round((float) $item->total_wage, 2),
                    // A typed step is not on the rate card, so the sheet has
                    // no row for it. It carries its own name and rate so the
                    // sheet can add one — otherwise work that was paid for
                    // would be missing from the paper it was paid against.
                    'is_manual' => (bool) $item->is_manual,
                    'sheet_key' => (string) $item->sheet_key,
                    'operation_name' => (string) $item->operation_name,
                    'unit_price' => round((float) $item->unit_price, 2),
                ];
            }

            if ($steps !== []) {
                $map[(int) $calculation->order_id] = $steps;
            }
        }

        return $map;
    }
}
