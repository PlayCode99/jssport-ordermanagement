<?php

declare(strict_types=1);

namespace App\Support\Orders;

use App\Enums\RoutingStationName;
use App\Enums\RoutingStatus;
use App\Models\Order;
use App\Models\OrderRouting;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * When ห้องตรวจสอบ finished with an order.
 *
 * This is the date the floor's work is counted as done, and payroll reads the
 * wage round off it: a bill passed on 30 November is paid in November even if
 * the counter does not sit down with the paper until December. One definition
 * in one place, because the list, the round and the printed slip all have to
 * name the same day or the paperwork contradicts itself.
 *
 * A bill sent back and passed again carries the later date: ProcessQcInspectionAction
 * stamps completed_at afresh on every pass, so what is stored is always the
 * pass that counted, and the rework is paid in the round it was finished in.
 */
final class QcInspection
{
    /**
     * The day QC passed this order, read off routings already in memory.
     *
     * Needs the routings relation loaded; callers that have the order anyway
     * should eager-load it rather than letting this fetch one order at a time.
     */
    public static function completedAt(Order $order): ?CarbonInterface
    {
        $qc = $order->routings
            ->first(fn (OrderRouting $routing): bool => $routing->station_name === RoutingStationName::Qc
                && $routing->status === RoutingStatus::Completed);

        return $qc?->completed_at;
    }

    /**
     * The passed QC steps, as a query: the rows whose completed_at is the
     * date above.
     *
     * @return Builder<OrderRouting>
     */
    public static function passedQuery(): Builder
    {
        return OrderRouting::query()
            ->where('station_name', RoutingStationName::Qc->value)
            ->where('status', RoutingStatus::Completed->value)
            ->whereNotNull('completed_at');
    }

    /**
     * Narrow a routings query to the orders QC passed inside one wage round.
     *
     * Written to be used inside whereHas('order.routings', ...) as well as on
     * a plain routings query, so the round is spelled out once.
     *
     * @param  Builder<OrderRouting>  $routings
     */
    public static function inRound(Builder $routings, ?int $year, ?int $month): void
    {
        $routings
            ->where('station_name', RoutingStationName::Qc->value)
            ->where('status', RoutingStatus::Completed->value)
            ->whereNotNull('completed_at');

        if ($year !== null) {
            $routings->whereYear('completed_at', $year);
        }

        if ($month !== null) {
            $routings->whereMonth('completed_at', $month);
        }
    }
}
