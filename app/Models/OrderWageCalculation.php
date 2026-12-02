<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $order_id
 * @property string $status
 * @property string $total_wage
 * @property CarbonImmutable|null $completed_at
 * @property int|null $completed_by_user_id
 */
class OrderWageCalculation extends Model
{
    use HasFactory;

    /** รอคำนวนบิล — the figures still follow the order's rate card. */
    public const STATUS_PENDING = 'pending';

    /** เสร็จสิ้น — the figures are frozen as stored. */
    public const STATUS_COMPLETED = 'completed';

    /**
     * @var list<string>
     */
    protected $fillable = [
        'order_id',
        'status',
        'total_wage',
        'completed_at',
        'completed_by_user_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'completed_at' => 'datetime',
            'total_wage' => 'decimal:2',
        ];
    }

    public function isCompleted(): bool
    {
        return $this->status === self::STATUS_COMPLETED;
    }

    /**
     * @return BelongsTo<Order, $this>
     */
    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    /**
     * @return HasMany<OrderWageItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(OrderWageItem::class);
    }

    /**
     * @return HasMany<OrderWageRevision, $this>
     */
    public function revisions(): HasMany
    {
        return $this->hasMany(OrderWageRevision::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function completedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by_user_id');
    }
}
