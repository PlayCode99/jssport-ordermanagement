<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Domain\Payroll\WageSheetBuilder;
use App\Models\Order;
use App\Models\OrderWageCalculation;
use App\Models\OrderWageItem;

class ShowOrderWageAction
{
    public function __construct(private readonly WageSheetBuilder $sheetBuilder) {}

    /**
     * One bill's wage sheet, ready to tick.
     *
     * While it is still รอคำนวนบิล the steps are read off the costing every
     * time, so a sheet that was re-split or re-priced before anybody got to
     * it reads as it stands today — and anything already ticked is laid back
     * over the top, so half-finished work is not lost.
     *
     * Once it is เสร็จสิ้น the stored rows are the answer and the costing is
     * not consulted at all. That is the whole point of closing it: what
     * somebody was paid does not move afterwards.
     *
     * @return array<string, mixed>
     */
    public function execute(Order $order): array
    {
        $calculation = OrderWageCalculation::query()
            ->with(['items.assignments.staff', 'revisions.user', 'completedBy'])
            ->where('order_id', $order->id)
            ->first();

        $items = $calculation?->isCompleted() === true
            ? $this->storedItems($calculation)
            : $this->liveItems($order, $calculation);

        return [
            'order' => [
                'id' => (int) $order->id,
                'order_code' => (string) $order->order_code,
                'job_name' => (string) ($order->job_name ?? ''),
                'customer_name' => (string) ($order->customer?->customer_name ?? ''),
                'branch_name' => (string) ($order->branch?->branch_name ?? ''),
                'due_date' => $order->due_date?->toIso8601String(),
            ],
            'status' => $calculation?->status ?? OrderWageCalculation::STATUS_PENDING,
            'completed_at' => $calculation?->completed_at?->toIso8601String(),
            'completed_by' => $calculation?->completedBy?->name,
            'items' => $items,
            'revisions' => $this->revisions($calculation),
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function storedItems(OrderWageCalculation $calculation): array
    {
        return $calculation->items
            ->sortBy([['display_order', 'asc'], ['id', 'asc']])
            ->map(fn (OrderWageItem $item): array => [
                'sheet_key' => (string) $item->sheet_key,
                'sheet_label' => (string) $item->sheet_label,
                'operation_name' => (string) $item->operation_name,
                'unit_price' => (float) $item->unit_price,
                'quantity' => (int) $item->quantity,
                'total_wage' => (float) $item->total_wage,
                'is_done' => (bool) $item->is_done,
                'is_manual' => (bool) $item->is_manual,
                'staff_ids' => $item->assignments
                    ->map(fn ($assignment): int => (int) $assignment->sewing_staff_id)
                    ->values()
                    ->all(),
            ])
            ->values()
            ->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function liveItems(Order $order, ?OrderWageCalculation $calculation): array
    {
        // What was ticked last time, by the step it was ticked against.
        $saved = [];
        $typed = [];

        foreach ($calculation?->items ?? [] as $item) {
            $key = $item->sheet_key.'|'.$item->operation_name;
            $staffIds = $item->assignments
                ->map(fn ($assignment): int => (int) $assignment->sewing_staff_id)
                ->values()
                ->all();

            $saved[$key] = [
                'is_done' => (bool) $item->is_done,
                'staff_ids' => $staffIds,
            ];

            // A typed step is not in the costing, so rebuilding the list
            // from the costing would simply lose it. Saving a half-read
            // sheet and coming back to it must not quietly drop the work
            // somebody added because the rate card had no name for it.
            if ($item->is_manual) {
                $typed[$key] = [
                    'sheet_key' => (string) $item->sheet_key,
                    'sheet_label' => (string) $item->sheet_label,
                    'operation_name' => (string) $item->operation_name,
                    'unit_price' => (float) $item->unit_price,
                    'quantity' => (int) $item->quantity,
                    'total_wage' => (float) $item->total_wage,
                    'display_order' => (int) $item->display_order,
                    'is_manual' => true,
                    'is_done' => (bool) $item->is_done,
                    'staff_ids' => $staffIds,
                ];
            }
        }

        $live = array_map(static function (array $row) use ($saved): array {
            $previous = $saved[$row['sheet_key'].'|'.$row['operation_name']] ?? null;

            return $row + [
                'is_done' => (bool) ($previous['is_done'] ?? false),
                'is_manual' => false,
                'staff_ids' => $previous['staff_ids'] ?? [],
            ];
        }, $this->sheetBuilder->execute($order));

        // Typed steps sit after the costing's own, under their sheet.
        foreach ($typed as $key => $step) {
            $alreadyPriced = array_filter(
                $live,
                static fn (array $row): bool => $key === $row['sheet_key'].'|'.$row['operation_name'],
            );

            if ($alreadyPriced === []) {
                $live[] = $step;
            }
        }

        usort(
            $live,
            static fn (array $a, array $b): int => [$a['sheet_key'], $a['display_order']]
                <=> [$b['sheet_key'], $b['display_order']],
        );

        return $live;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function revisions(?OrderWageCalculation $calculation): array
    {
        return collect($calculation?->revisions ?? [])
            ->sortByDesc('created_at')
            ->map(fn ($revision): array => [
                'id' => (int) $revision->id,
                'user_name' => $revision->user?->name ?? 'ไม่ทราบผู้แก้ไข',
                'total_before' => (float) $revision->total_before,
                'total_after' => (float) $revision->total_after,
                'changes' => array_values(array_map('strval', (array) $revision->changes)),
                'created_at' => $revision->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();
    }
}
