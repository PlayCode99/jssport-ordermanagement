<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\OrderWageCalculation;
use App\Models\OrderWageItemStaff;
use App\Models\SewingStaff;
use Carbon\CarbonImmutable;

class ListStaffWagesAction
{
    /**
     * What each sewing hand earned in a month.
     *
     * Only closed readings count. A bill still รอคำนวนบิล has figures that
     * can move, and a payroll figure that moves after somebody has read it
     * is worse than one that is not there yet.
     *
     * The month is the month the reading was closed in, not the month the
     * bill was opened: that is the day the money was settled, so a bill
     * taken in one month and finished in the next is paid in the one it was
     * finished in.
     *
     * @return array<string, mixed>
     */
    public function execute(?int $year, ?int $month, ?int $staffId): array
    {
        $closed = OrderWageCalculation::query()
            ->where('status', OrderWageCalculation::STATUS_COMPLETED)
            ->whereNotNull('completed_at');

        if ($year !== null) {
            $closed->whereYear('completed_at', $year);
        }

        if ($month !== null) {
            $closed->whereMonth('completed_at', $month);
        }

        $calculationIds = $closed->pluck('id');

        $assignments = OrderWageItemStaff::query()
            ->with(['staff.position', 'item.calculation.order'])
            ->whereHas('item', fn ($query) => $query->whereIn('order_wage_calculation_id', $calculationIds))
            ->when($staffId !== null, fn ($query) => $query->where('sewing_staff_id', $staffId))
            ->get();

        $byStaff = [];

        foreach ($assignments as $assignment) {
            $staff = $assignment->staff;

            if ($staff === null) {
                continue;
            }

            $id = (int) $staff->id;
            $byStaff[$id] ??= [
                'staff_id' => $id,
                'name' => (string) $staff->name,
                'position_name' => $staff->position?->name,
                'total_wage' => 0.0,
                'item_count' => 0,
                // Which bills the money came from, which is the only way a
                // figure can be checked against the paperwork.
                'orders' => [],
            ];

            $byStaff[$id]['total_wage'] += (float) $assignment->share_amount;
            $byStaff[$id]['item_count']++;

            $order = $assignment->item?->calculation?->order;
            $orderCode = (string) ($order?->order_code ?? '-');
            $byStaff[$id]['orders'][$orderCode] ??= [
                'order_code' => $orderCode,
                'job_name' => (string) ($order?->job_name ?? '-'),
                'completed_at' => $assignment->item?->calculation?->completed_at?->toIso8601String(),
                'total_wage' => 0.0,
                'items' => [],
            ];
            $byStaff[$id]['orders'][$orderCode]['total_wage'] += (float) $assignment->share_amount;
            $byStaff[$id]['orders'][$orderCode]['items'][] = [
                'sheet_label' => (string) ($assignment->item?->sheet_label ?? ''),
                'operation_name' => (string) ($assignment->item?->operation_name ?? ''),
                'share_amount' => round((float) $assignment->share_amount, 2),
            ];
        }

        $rows = array_values(array_map(static function (array $row): array {
            $row['total_wage'] = round($row['total_wage'], 2);
            $row['orders'] = array_values(array_map(static function (array $order): array {
                $order['total_wage'] = round($order['total_wage'], 2);

                return $order;
            }, $row['orders']));

            return $row;
        }, $byStaff));

        usort($rows, static fn (array $a, array $b): int => $b['total_wage'] <=> $a['total_wage']);

        return [
            'rows' => $rows,
            'grand_total' => round(array_sum(array_column($rows, 'total_wage')), 2),
            'staff' => SewingStaff::query()
                ->with('position')
                ->orderBy('display_order')
                ->orderBy('id')
                ->get()
                ->map(fn (SewingStaff $staff): array => [
                    'id' => (int) $staff->id,
                    'name' => (string) $staff->name,
                    'position_name' => $staff->position?->name,
                ])
                ->values()
                ->all(),
            // The months there is anything to show, so the filter never
            // offers an empty one.
            'months' => OrderWageCalculation::query()
                ->where('status', OrderWageCalculation::STATUS_COMPLETED)
                ->whereNotNull('completed_at')
                ->pluck('completed_at')
                ->map(fn (?CarbonImmutable $at): ?string => $at?->format('Y-m'))
                ->filter()
                ->unique()
                ->sortDesc()
                ->values()
                ->all(),
        ];
    }
}
