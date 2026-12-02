<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $order_wage_item_id
 * @property int $sewing_staff_id
 * @property string $share_amount
 */
class OrderWageItemStaff extends Model
{
    use HasFactory;

    protected $table = 'order_wage_item_staff';

    /**
     * @var list<string>
     */
    protected $fillable = [
        'order_wage_item_id',
        'sewing_staff_id',
        'share_amount',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['share_amount' => 'decimal:2'];
    }

    /**
     * @return BelongsTo<OrderWageItem, $this>
     */
    public function item(): BelongsTo
    {
        return $this->belongsTo(OrderWageItem::class, 'order_wage_item_id');
    }

    /**
     * @return BelongsTo<SewingStaff, $this>
     */
    public function staff(): BelongsTo
    {
        return $this->belongsTo(SewingStaff::class, 'sewing_staff_id');
    }
}
