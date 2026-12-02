<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Domain\Payroll\WageSheetBuilder;
use App\Models\Order;
use App\Models\OrderWageCalculation;
use App\Models\OrderWageItem;
use App\Models\SewingStaff;
use Illuminate\Support\Facades\DB;

class SaveOrderWageAction
{
    public function __construct(private readonly WageSheetBuilder $sheetBuilder) {}

    /**
     * Writes back what came off the floor: which steps were really done, and
     * whose hands did them.
     *
     * The money is never taken from the browser. Only the ticks and the names
     * are; every figure is worked out here from the bill's own costing, so a
     * posted total cannot become a payment.
     *
     * A step's wage is its rate times the sheet's quantity, split evenly
     * between the people on it. The split is written down per person rather
     * than divided again on reading, and the last person absorbs the rounding
     * so the shares always add back up to the step exactly.
     *
     * @param  array<int, array<string, mixed>>  $rows  one entry per step: sheet_key, operation_name, is_done, staff_ids
     */
    public function execute(Order $order, array $rows, bool $complete, ?int $userId): OrderWageCalculation
    {
        return DB::transaction(function () use ($order, $rows, $complete, $userId): OrderWageCalculation {
            $calculation = OrderWageCalculation::query()->firstOrCreate(
                ['order_id' => $order->id],
                ['status' => OrderWageCalculation::STATUS_PENDING, 'total_wage' => 0],
            );
            $calculation->load('items.assignments');

            $wasCompleted = $calculation->isCompleted();
            $totalBefore = (float) $calculation->total_wage;
            $before = $this->snapshotForComparison($calculation);

            // The steps that exist, and what each is worth. A closed sheet
            // keeps the rows it was closed on; an open one is rebuilt from
            // the costing, so a sheet re-split since last time comes out
            // right instead of carrying a step that no longer exists.
            $catalogue = $wasCompleted
                ? $this->storedCatalogue($calculation)
                : $this->liveCatalogue($order);

            $posted = $this->postedByStep($rows);

            // Steps the rate card never listed. They cannot come from the
            // costing, so they are carried on the reading itself — for this
            // bill only, which is why they are flagged.
            foreach ($this->typedSteps($rows) as $stepKey => $step) {
                $catalogue[$stepKey] ??= $step;
            }
            $knownStaffIds = SewingStaff::query()->pluck('id')->map(fn ($id): int => (int) $id)->all();

            $total = 0.0;
            $keptItemIds = [];

            foreach ($catalogue as $stepKey => $step) {
                $entry = $posted[$stepKey] ?? ['is_done' => false, 'staff_ids' => []];
                $isDone = (bool) $entry['is_done'];
                // Only people the shop keeps, and nobody twice.
                $staffIds = array_values(array_unique(array_filter(
                    $entry['staff_ids'],
                    static fn (int $id): bool => in_array($id, $knownStaffIds, true),
                )));

                $item = OrderWageItem::query()->updateOrCreate(
                    [
                        'order_wage_calculation_id' => $calculation->id,
                        'sheet_key' => $step['sheet_key'],
                        'operation_name' => $step['operation_name'],
                    ],
                    [
                        'sheet_label' => $step['sheet_label'],
                        'unit_price' => $step['unit_price'],
                        'quantity' => $step['quantity'],
                        'total_wage' => $step['total_wage'],
                        'is_done' => $isDone,
                        'is_manual' => (bool) ($step['is_manual'] ?? false),
                        'display_order' => $step['display_order'],
                    ],
                );

                $keptItemIds[] = (int) $item->id;

                // A step nobody did, or one nobody was named against, pays
                // nothing — and carries no shares to be read later.
                $shares = $isDone && $staffIds !== []
                    ? $this->evenShares((float) $step['total_wage'], count($staffIds))
                    : [];

                $item->assignments()->whereNotIn('sewing_staff_id', $staffIds ?: [0])->delete();

                foreach ($staffIds as $index => $staffId) {
                    if ($shares === []) {
                        $item->assignments()->where('sewing_staff_id', $staffId)->delete();

                        continue;
                    }

                    $item->assignments()->updateOrCreate(
                        ['sewing_staff_id' => $staffId],
                        ['share_amount' => $shares[$index]],
                    );
                }

                $total += array_sum($shares);
            }

            // A step the costing no longer produces is not part of the bill.
            $calculation->items()->whereNotIn('id', $keptItemIds ?: [0])->delete();

            $calculation->fill([
                'total_wage' => round($total, 2),
                'status' => $complete
                    ? OrderWageCalculation::STATUS_COMPLETED
                    : $calculation->status,
            ]);

            if ($complete && ! $wasCompleted) {
                $calculation->completed_at = now();
                $calculation->completed_by_user_id = $userId;
            }

            $calculation->save();

            // Correcting a closed sheet is allowed; doing it unrecorded is
            // not. Money moving between people has to leave a trail.
            if ($wasCompleted) {
                $changes = $this->describeChanges($before, $calculation->fresh(['items.assignments']));

                if ($changes !== []) {
                    $calculation->revisions()->create([
                        'user_id' => $userId,
                        'total_before' => round($totalBefore, 2),
                        'total_after' => round($total, 2),
                        'changes' => $changes,
                    ]);
                }
            }

            return $calculation->fresh(['items.assignments.staff', 'revisions.user', 'completedBy']);
        });
    }

    /**
     * An even split that still adds up: each share is rounded down to the
     * satang, and the last person takes whatever is left over, so two people
     * on a ฿0.05 step get 0.02 and 0.03 rather than 0.03 and 0.03.
     *
     * @return array<int, float>
     */
    private function evenShares(float $total, int $people): array
    {
        if ($people < 1) {
            return [];
        }

        $totalSatang = (int) round($total * 100);
        $each = intdiv($totalSatang, $people);
        $shares = array_fill(0, $people, $each);
        $shares[$people - 1] += $totalSatang - ($each * $people);

        return array_map(static fn (int $satang): float => round($satang / 100, 2), $shares);
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function liveCatalogue(Order $order): array
    {
        $catalogue = [];

        foreach ($this->sheetBuilder->execute($order) as $row) {
            $catalogue[$row['sheet_key'].'|'.$row['operation_name']] = $row;
        }

        return $catalogue;
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function storedCatalogue(OrderWageCalculation $calculation): array
    {
        $catalogue = [];

        foreach ($calculation->items as $item) {
            $catalogue[$item->sheet_key.'|'.$item->operation_name] = [
                'sheet_key' => (string) $item->sheet_key,
                'sheet_label' => (string) $item->sheet_label,
                'operation_name' => (string) $item->operation_name,
                'unit_price' => (float) $item->unit_price,
                'quantity' => (int) $item->quantity,
                'total_wage' => (float) $item->total_wage,
                'display_order' => (int) $item->display_order,
                'is_manual' => (bool) $item->is_manual,
            ];
        }

        return $catalogue;
    }

    /**
     * The steps on this reading that the costing knows nothing about.
     *
     * Their rate and count are read from the form, because there is nowhere
     * else to read them from. Everything the costing does produce is still
     * priced by the costing, so a typed figure can never overwrite a real
     * one: a name that already exists on the sheet is ignored here.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<string, array<string, mixed>>
     */
    private function typedSteps(array $rows): array
    {
        $typed = [];
        $order = 9000;

        foreach ($rows as $row) {
            if (! (bool) ($row['is_manual'] ?? false)) {
                continue;
            }

            $sheetKey = trim((string) ($row['sheet_key'] ?? ''));
            $name = trim((string) ($row['operation_name'] ?? ''));

            if ($sheetKey === '' || $name === '') {
                continue;
            }

            $unitPrice = round((float) ($row['unit_price'] ?? 0), 2);
            $quantity = max(0, (int) ($row['quantity'] ?? 0));

            $typed[$sheetKey.'|'.$name] = [
                'sheet_key' => $sheetKey,
                'sheet_label' => trim((string) ($row['sheet_label'] ?? '')) ?: $sheetKey,
                'operation_name' => $name,
                'unit_price' => $unitPrice,
                'quantity' => $quantity,
                'total_wage' => round($unitPrice * $quantity, 2),
                'display_order' => $order++,
                'is_manual' => true,
            ];
        }

        return $typed;
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<string, array{is_done: bool, staff_ids: array<int, int>}>
     */
    private function postedByStep(array $rows): array
    {
        $posted = [];

        foreach ($rows as $row) {
            $key = trim((string) ($row['sheet_key'] ?? '')).'|'.trim((string) ($row['operation_name'] ?? ''));

            $posted[$key] = [
                'is_done' => (bool) ($row['is_done'] ?? false),
                'staff_ids' => array_map('intval', array_values((array) ($row['staff_ids'] ?? []))),
            ];
        }

        return $posted;
    }

    /**
     * @return array<string, array{is_done: bool, staff: array<int, int>}>
     */
    private function snapshotForComparison(OrderWageCalculation $calculation): array
    {
        $snapshot = [];

        foreach ($calculation->items as $item) {
            $staff = $item->assignments
                ->map(fn ($assignment): int => (int) $assignment->sewing_staff_id)
                ->sort()
                ->values()
                ->all();

            $snapshot[$item->sheet_key.'|'.$item->operation_name] = [
                'is_done' => (bool) $item->is_done,
                'staff' => $staff,
            ];
        }

        return $snapshot;
    }

    /**
     * What a correction actually changed, in words a person can check.
     *
     * @param  array<string, array{is_done: bool, staff: array<int, int>}>  $before
     * @return array<int, string>
     */
    private function describeChanges(array $before, OrderWageCalculation $after): array
    {
        $names = SewingStaff::query()->pluck('name', 'id')->all();
        $changes = [];

        foreach ($after->items as $item) {
            $key = $item->sheet_key.'|'.$item->operation_name;
            $was = $before[$key] ?? ['is_done' => false, 'staff' => []];
            $nowStaff = $item->assignments
                ->map(fn ($assignment): int => (int) $assignment->sewing_staff_id)
                ->sort()
                ->values()
                ->all();
            $label = $item->sheet_label.' · '.$item->operation_name;

            if ($was['is_done'] !== (bool) $item->is_done) {
                $changes[] = $item->is_done
                    ? sprintf('%s — เปลี่ยนเป็น “ทำ”', $label)
                    : sprintf('%s — เปลี่ยนเป็น “ไม่ได้ทำ”', $label);
            }

            if ($was['staff'] !== $nowStaff) {
                $changes[] = sprintf(
                    '%s — ผู้ทำ จาก %s เป็น %s',
                    $label,
                    $this->nameList($was['staff'], $names),
                    $this->nameList($nowStaff, $names),
                );
            }
        }

        return $changes;
    }

    /**
     * @param  array<int, int>  $ids
     * @param  array<int, string>  $names
     */
    private function nameList(array $ids, array $names): string
    {
        if ($ids === []) {
            return 'ไม่มี';
        }

        return implode(', ', array_map(
            static fn (int $id): string => $names[$id] ?? ('#'.$id),
            $ids,
        ));
    }
}
