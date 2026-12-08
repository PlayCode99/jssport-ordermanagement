<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\Order;
use App\Models\OrderWageCalculation;
use App\Models\OrderWageItemStaff;
use App\Models\SewingPosition;
use App\Models\SewingStaff;
use App\Support\Orders\QcInspection;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

class ListStaffWagesAction
{
    /**
     * What each sewing hand earned in a month, for one trade or all of them.
     *
     * Only closed readings count. A bill still รอคำนวนบิล has figures that
     * can move, and a payroll figure that moves after somebody has read it
     * is worse than one that is not there yet.
     *
     * The month is the month ห้องตรวจสอบ passed the bill, not the month the
     * counter sat down with the paper: the work was finished on the floor
     * that day, so a bill passed on 30 November is paid in November even
     * when its wages are read off in December. A bill sent back and passed
     * again belongs to the round of the pass that counted, which is the one
     * the routing carries.
     *
     * @return array<string, mixed>
     */
    public function execute(
        ?int $year,
        ?int $month,
        ?int $staffId,
        ?int $positionId = null,
    ): array {
        // Still only closed readings: a bill that is รอคำนวนบิล has figures
        // that can move, and a payroll figure that moves after somebody has
        // read it is worse than one that is not there yet. What the round
        // picks on is the QC date, not this one.
        $calculationIds = OrderWageCalculation::query()
            ->where('status', OrderWageCalculation::STATUS_COMPLETED)
            ->whereNotNull('completed_at')
            ->whereHas(
                'order.routings',
                fn (Builder $routings) => QcInspection::inRound($routings, $year, $month),
            )
            ->pluck('id');

        $assignments = OrderWageItemStaff::query()
            ->with(['staff.position', 'item.calculation.order.routings'])
            ->whereHas('item', fn ($query) => $query->whereIn('order_wage_calculation_id', $calculationIds))
            ->when($staffId !== null, fn ($query) => $query->where('sewing_staff_id', $staffId))
            // Narrowed to one trade: with forty hands on the books, reading
            // the whole round to find the ช่างตัด is the slow way round.
            ->when($positionId !== null, fn ($query) => $query->whereHas(
                'staff',
                fn (Builder $staff) => $staff->where('sewing_position_id', $positionId),
            ))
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
                // The same date the round was picked on, so somebody
                // checking a person's money against the list can see why
                // each bill is in this month.
                'qc_completed_at' => $order instanceof Order
                    ? QcInspection::completedAt($order)?->toIso8601String()
                    : null,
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
                    // Carried so the name list can be cut down to the
                    // position that is being filtered on, without a round
                    // trip to the server for every change of mind.
                    'position_id' => $staff->sewing_position_id === null
                        ? null
                        : (int) $staff->sewing_position_id,
                    'position_name' => $staff->position?->name,
                ])
                ->values()
                ->all(),
            // The trades to filter by, in the order the shop arranged them.
            'positions' => SewingPosition::query()
                ->orderBy('display_order')
                ->orderBy('id')
                ->get()
                ->map(fn (SewingPosition $position): array => [
                    'id' => (int) $position->id,
                    'name' => (string) $position->name,
                ])
                ->values()
                ->all(),
            // The months there is anything to show, so the filter never
            // offers an empty one. Read off the same QC dates the rounds
            // are cut on, or the filter would offer a month that turns up
            // empty and hide one that has money in it.
            'months' => QcInspection::passedQuery()
                ->whereIn('order_id', OrderWageCalculation::query()
                    ->where('status', OrderWageCalculation::STATUS_COMPLETED)
                    ->whereNotNull('completed_at')
                    ->select('order_id'))
                ->pluck('completed_at')
                ->map(fn (?CarbonInterface $at): ?string => $at?->format('Y-m'))
                ->filter()
                ->unique()
                ->sortDesc()
                ->values()
                ->all(),
        ];
    }
}
