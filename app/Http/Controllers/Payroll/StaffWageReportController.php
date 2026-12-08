<?php

declare(strict_types=1);

namespace App\Http\Controllers\Payroll;

use App\Domain\Payroll\Actions\ListStaffWagesAction;
use App\Enums\AccessRole;
use App\Http\Controllers\Controller;
use App\Support\UserAccessControl;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class StaffWageReportController extends Controller
{
    /** Same gate as the calculation screen: this is what people are paid. */
    private const ALLOWED_ROLES = [
        AccessRole::Owner,
        AccessRole::AdminSystem,
    ];

    public function index(Request $request, ListStaffWagesAction $listWages): Response
    {
        $user = $request->user();

        if ($user === null || ! in_array(
            UserAccessControl::resolveAccessRole($user),
            self::ALLOWED_ROLES,
            true,
        )) {
            throw new AccessDeniedHttpException('ไม่มีสิทธิ์เข้าถึงรายงานค่าแรง');
        }

        $validated = $request->validate([
            'year' => ['nullable', 'integer', 'min:2000', 'max:2200'],
            'month' => ['nullable', 'integer', 'min:1', 'max:12'],
            'staff_id' => ['nullable', 'integer', 'exists:sewing_staff,id'],
            'position_id' => ['nullable', 'integer', 'exists:sewing_positions,id'],
        ]);

        $now = now();
        // Defaults to the month being worked in, which is the one somebody
        // opening this screen almost always wants.
        $year = isset($validated['year']) ? (int) $validated['year'] : (int) $now->year;
        $month = isset($validated['month']) ? (int) $validated['month'] : (int) $now->month;
        $staffId = isset($validated['staff_id']) ? (int) $validated['staff_id'] : null;
        $positionId = isset($validated['position_id']) ? (int) $validated['position_id'] : null;

        return Inertia::render(
            'Payroll/WageReport',
            $listWages->execute($year, $month, $staffId, $positionId) + [
                'filters' => [
                    'year' => $year,
                    'month' => $month,
                    'staff_id' => $staffId,
                    'position_id' => $positionId,
                ],
            ],
        );
    }
}
