<?php

declare(strict_types=1);

namespace App\Http\Controllers\Payroll;

use App\Domain\Payroll\Actions\ListOrderWagesAction;
use App\Domain\Payroll\Actions\ListSewingStaffAction;
use App\Domain\Payroll\Actions\SaveOrderWageAction;
use App\Domain\Payroll\Actions\ShowOrderWageAction;
use App\Enums\AccessRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\SaveOrderWageRequest;
use App\Models\Order;
use App\Support\UserAccessControl;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class OrderWageController extends Controller
{
    /**
     * Who may decide what people are paid.
     *
     * The menu is hidden from everybody else, but a hidden menu is not a
     * lock: the address is guessable and the save endpoint takes a plain
     * POST. The floor must not be able to write its own wages.
     */
    private const ALLOWED_ROLES = [
        AccessRole::Owner,
        AccessRole::AdminSystem,
    ];

    private function authorizePayroll(Request $request): void
    {
        $user = $request->user();

        if ($user === null || ! in_array(
            UserAccessControl::resolveAccessRole($user),
            self::ALLOWED_ROLES,
            true,
        )) {
            throw new AccessDeniedHttpException('ไม่มีสิทธิ์เข้าถึงการคำนวนค่าแรง');
        }
    }

    public function index(Request $request, ListOrderWagesAction $listWages): Response
    {
        $this->authorizePayroll($request);

        return Inertia::render('Payroll/WageCalculation', [
            'rows' => $listWages->execute(),
        ]);
    }

    public function show(
        Request $request,
        Order $order,
        ShowOrderWageAction $showWage,
        ListSewingStaffAction $listStaff,
    ): JsonResponse {
        $this->authorizePayroll($request);

        return response()->json(
            $showWage->execute($order) + ['staff' => $listStaff->execute()],
        );
    }

    public function store(
        SaveOrderWageRequest $request,
        Order $order,
        SaveOrderWageAction $saveWage,
        ShowOrderWageAction $showWage,
        ListOrderWagesAction $listWages,
    ): JsonResponse {
        $this->authorizePayroll($request);

        $validated = $request->validated();

        $saveWage->execute(
            $order,
            $validated['items'],
            (bool) $validated['complete'],
            $request->user()?->id,
        );

        return response()->json(
            $showWage->execute($order) + ['rows' => $listWages->execute()],
        );
    }
}
