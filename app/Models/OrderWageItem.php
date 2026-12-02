<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $order_wage_calculation_id
 * @property string $sheet_key
 * @property string $sheet_label
 * @property string $operation_name
 * @property string $unit_price
 * @property int $quantity
 * @property string $total_wage
 * @property bool $is_done
 * @property bool $is_manual
 * @property int $display_order
 */
class OrderWageItem extends Model
{
    use HasFactory;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'order_wage_calculation_id',
        'sheet_key',
        'sheet_label',
        'operation_name',
        'unit_price',
        'quantity',
        'total_wage',
        'is_done',
        'is_manual',
        'display_order',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_done' => 'boolean',
            'is_manual' => 'boolean',
            'quantity' => 'integer',
            'display_order' => 'integer',
            'unit_price' => 'decimal:2',
            'total_wage' => 'decimal:2',
        ];
    }

    /**
     * @return BelongsTo<OrderWageCalculation, $this>
     */
    public function calculation(): BelongsTo
    {
        return $this->belongsTo(OrderWageCalculation::class, 'order_wage_calculation_id');
    }

    /**
     * @return HasMany<OrderWageItemStaff, $this>
     */
    public function assignments(): HasMany
    {
        return $this->hasMany(OrderWageItemStaff::class, 'order_wage_item_id');
    }
}
