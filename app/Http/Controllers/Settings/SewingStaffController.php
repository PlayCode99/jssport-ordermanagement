<?php

declare(strict_types=1);

namespace App\Http\Controllers\Settings;

use App\Domain\Payroll\Actions\DeleteSewingStaffAction;
use App\Domain\Payroll\Actions\ListSewingPositionsAction;
use App\Domain\Payroll\Actions\ListSewingStaffAction;
use App\Domain\Payroll\Actions\UpsertSewingStaffAction;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSewingStaffRequest;
use App\Http\Requests\UpdateSewingStaffRequest;
use App\Models\SewingStaff;
use Illuminate\Http\JsonResponse;
use Inertia\Inertia;
use Inertia\Response;

class SewingStaffController extends Controller
{
    public function index(
        ListSewingStaffAction $listStaff,
        ListSewingPositionsAction $listPositions,
    ): Response {
        return Inertia::render('settings/data/sewing-staff/index', [
            'rows' => $listStaff->execute(),
            // The positions a person can be filed under, so the form can
            // offer them without a second request.
            'positions' => $listPositions->execute(),
        ]);
    }

    public function store(
        StoreSewingStaffRequest $request,
        UpsertSewingStaffAction $upsert,
        ListSewingStaffAction $listStaff,
    ): JsonResponse {
        $upsert->execute($request->validated());

        return response()->json(['rows' => $listStaff->execute()]);
    }

    public function update(
        UpdateSewingStaffRequest $request,
        SewingStaff $sewingStaff,
        UpsertSewingStaffAction $upsert,
        ListSewingStaffAction $listStaff,
    ): JsonResponse {
        $upsert->execute($request->validated(), $sewingStaff);

        return response()->json(['rows' => $listStaff->execute()]);
    }

    public function destroy(
        SewingStaff $sewingStaff,
        DeleteSewingStaffAction $delete,
        ListSewingStaffAction $listStaff,
    ): JsonResponse {
        $delete->execute($sewingStaff);

        return response()->json(['rows' => $listStaff->execute()]);
    }
}
