<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property string $name
 * @property int|null $sewing_position_id
 * @property int $display_order
 * @property bool $is_active
 * @property-read SewingPosition|null $position
 */
class SewingStaff extends Model
{
    use HasFactory;

    /** Spelled out: Laravel would otherwise look for `sewing_staffs`. */
    protected $table = 'sewing_staff';

    /**
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'sewing_position_id',
        'display_order',
        'is_active',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'display_order' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<SewingPosition, $this>
     */
    public function position(): BelongsTo
    {
        return $this->belongsTo(SewingPosition::class, 'sewing_position_id');
    }
}
