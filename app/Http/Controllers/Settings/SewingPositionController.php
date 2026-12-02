<?php

declare(strict_types=1);

namespace App\Http\Controllers\Settings;

use App\Domain\Payroll\Actions\DeleteSewingPositionAction;
use App\Domain\Payroll\Actions\ListSewingPositionsAction;
use App\Domain\Payroll\Actions\UpsertSewingPositionAction;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSewingPositionRequest;
use App\Http\Requests\UpdateSewingPositionRequest;
use App\Models\SewingPosition;
use Illuminate\Http\JsonResponse;
use Inertia\Inertia;
use Inertia\Response;

class SewingPositionController extends Controller
{
    public function index(ListSewingPositionsAction $listPositions): Response
    {
        return Inertia::render('settings/data/sewing-positions/index', [
            'rows' => $listPositions->execute(),
        ]);
    }

    public function store(
        StoreSewingPositionRequest $request,
        UpsertSewingPositionAction $upsert,
        ListSewingPositionsAction $listPositions,
    ): JsonResponse {
        $upsert->execute($request->validated());

        return response()->json(['rows' => $listPositions->execute()]);
    }

    public function update(
        UpdateSewingPositionRequest $request,
        SewingPosition $sewingPosition,
        UpsertSewingPositionAction $upsert,
        ListSewingPositionsAction $listPositions,
    ): JsonResponse {
        $upsert->execute($request->validated(), $sewingPosition);

        return response()->json(['rows' => $listPositions->execute()]);
    }

    public function destroy(
        SewingPosition $sewingPosition,
        DeleteSewingPositionAction $delete,
        ListSewingPositionsAction $listPositions,
    ): JsonResponse {
        $delete->execute($sewingPosition);

        return response()->json(['rows' => $listPositions->execute()]);
    }
}
