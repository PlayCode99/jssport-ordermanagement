<?php

declare(strict_types=1);

namespace App\Domain\Payroll\Actions;

use App\Models\SewingStaff;

class DeleteSewingStaffAction
{
    /**
     * Nothing points at a sewing hand yet, so there is nothing to strand by
     * removing one. Once wages are recorded against them, this is where the
     * guard goes — the same shape as the one on a position, naming what uses
     * them and offering ปิดการใช้งาน instead.
     */
    public function execute(SewingStaff $staff): void
    {
        $staff->delete();
    }
}
