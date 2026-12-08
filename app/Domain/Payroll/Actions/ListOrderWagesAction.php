<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Enums\OrderStatus;
use App\Enums\RoutingStatus;
use App\Models\Order;
use App\Models\OrderWageCalculation;
use App\Support\Orders\QcInspection;

class ListOrderWagesAction
{
    /**
     * The bills whose wages are waiting to be read off, newest first.
     *
     * A bill arrives here the moment ห้องตรวจสอบ passes it, which is when the
     * work is finished and the sheet comes back with names written on it. It
     * carries no row of its own until somebody saves one, so this reads the
     * orders and hangs whatever has been saved beside them — nothing is
     * created just by looking at the list.
     *
     * @return array<int, array<string, mixed>>
     */
    public function execute(): array
    {
        $orders = Order::query()
            // routings come along because the date this list shows, and the
            // round the wages fall in, is read off the QC step.
            ->with(['customer', 'branch', 'routings'])
            ->whereIn('order_status', [OrderStatus::Shipping->value, OrderStatus::Completed->value])
            // Passing QC is what sends a bill here. A bill that reached
            // จัดส่ง another way has no finished work to pay for yet.
            ->whereHas('routings', fn ($query) => $query
                ->where('station_name', 'qc')
                ->where('status', RoutingStatus::Completed->value))
            ->orderByDesc('id')
            ->get();

        $calculations = OrderWageCalculation::query()
            ->whereIn('order_id', $orders->pluck('id'))
            ->get()
            ->keyBy('order_id');

        return $orders
            ->map(function (Order $order) use ($calculations): array {
                $calculation = $calculations->get($order->id);

                return [
                    'order_id' => (int) $order->id,
                    'order_code' => (string) $order->order_code,
                    'job_name' => (string) ($order->job_name ?? ''),
                    'customer_name' => (string) ($order->customer?->customer_name ?? ''),
                    'branch_name' => (string) ($order->branch?->branch_name ?? ''),
                    // The day ห้องตรวจสอบ finished with it — not the day it
                    // was promised to the customer. This is the date the
                    // wage round is counted from, so the list shows the
                    // same one payroll pays against.
                    'qc_completed_at' => QcInspection::completedAt($order)?->toIso8601String(),
                    'status' => $calculation?->status ?? OrderWageCalculation::STATUS_PENDING,
                    'total_wage' => (float) ($calculation?->total_wage ?? 0),
                    'completed_at' => $calculation?->completed_at?->toIso8601String(),
                ];
            })
            ->values()
            ->all();
    }
}
