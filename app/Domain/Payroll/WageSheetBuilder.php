<?php

declare(strict_types=1);

namespace App\Domain\Payroll;

use App\Models\GarmentType;
use App\Models\Order;
use App\Support\Production\ProductionCostCalculation;

/**
 * The steps a bill's wages can be read off, taken from the very same costing
 * the production sheet prints.
 *
 * It does not work anything out of its own: ProductionCostCalculation already
 * decides which sheets a bill produces, which steps each sheet is made of,
 * and which rate — child or adult — each sheet is costed at. Re-deriving any
 * of that here would be a second formula to keep in step with the first, and
 * the floor would eventually be paid on different numbers from the ones on
 * the paper in their hand.
 *
 * One step of one sheet is worth its rate times that sheet's quantity, which
 * is the same arithmetic the sheet's own รวมค่าแรง used to show.
 */
class WageSheetBuilder
{
    use ProductionCostCalculation;

    /**
     * @return array<int, array<string, mixed>>
     */
    public function execute(Order $order): array
    {
        // Built here rather than behind a typed helper, the same way the
        // production board builds it: groupBy's key type does not survive a
        // declared return type, and the costing wants it exactly like this.
        $garmentTypesByCategory = GarmentType::query()
            ->with(['operations' => fn ($query) => $query
                ->where('is_active', true)
                ->orderBy('display_order')
                ->orderBy('id')])
            ->where('is_active', true)
            ->orderBy('display_order')
            ->orderBy('id')
            ->get()
            ->groupBy('category');

        $summary = $this->buildProductionPricingSummary($order, $garmentTypesByCategory);

        if ($summary === null) {
            return [];
        }

        $rows = [];
        $displayOrder = 0;

        foreach ($summary['groups'] ?? [] as $group) {
            if (! is_array($group)) {
                continue;
            }

            $quantity = (int) ($group['quantity'] ?? 0);
            // Which of the two rates this sheet is billed at. 'size_group' is
            // the costing's own answer; the tier the sheet is cut at is a
            // separate thing and is not what the money follows.
            $rateKey = ($group['size_group'] ?? 'adults') === 'kids'
                ? 'child_price'
                : 'adult_price';

            foreach ($group['components'] ?? [] as $component) {
                if (! is_array($component)) {
                    continue;
                }

                $name = trim((string) ($component['name'] ?? ''));

                if ($name === '') {
                    continue;
                }

                $unitPrice = round((float) ($component[$rateKey] ?? 0), 2);

                $rows[] = [
                    'sheet_key' => (string) ($group['key'] ?? ''),
                    'sheet_label' => trim((string) ($group['label'] ?? '')),
                    'operation_name' => $name,
                    'unit_price' => $unitPrice,
                    'quantity' => $quantity,
                    'total_wage' => round($unitPrice * $quantity, 2),
                    'display_order' => $displayOrder++,
                ];
            }
        }

        return $rows;
    }
}
