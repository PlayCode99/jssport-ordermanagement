<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingPosition;
use Illuminate\Validation\ValidationException;

class DeleteSewingPositionAction
{
    /**
     * A position with people filed under it is not deleted.
     *
     * The database would refuse it anyway (restrictOnDelete), but it would
     * refuse with a foreign-key error nobody can read. This says which
     * position, how many people, and what to do instead.
     */
    public function execute(SewingPosition $position): void
    {
        $staffCount = $position->staff()->count();

        if ($staffCount > 0) {
            throw ValidationException::withMessages([
                'sewing_position' => sprintf(
                    'ลบไม่ได้ เพราะยังมีพนักงานอยู่ในตำแหน่งนี้ %d คน ย้ายตำแหน่งพนักงานก่อน หรือปิดการใช้งานแทน',
                    $staffCount,
                ),
            ]);
        }

        $position->delete();
    }
}
