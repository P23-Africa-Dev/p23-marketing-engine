<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\Sync\LegacySyncService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WebhookController extends Controller
{
    /**
     * POST /api/v1/legacy/webhooks/ingest — changes pushed by the old site.
     * Applied synchronously so a 2xx means the mirror is up to date.
     */
    public function ingest(Request $request, LegacySyncService $sync): JsonResponse
    {
        $validated = $request->validate([
            'changes' => ['required', 'array', 'max:500'],
            'changes.*.resource' => ['required', 'string', 'max:64'],
            'changes.*.id' => ['required', 'integer'],
            'changes.*.action' => ['required', 'in:upsert,delete'],
            'changes.*.data' => ['nullable', 'array'],
        ]);

        return response()->json(['ok' => true] + $sync->applyWebhook($validated['changes']));
    }
}
