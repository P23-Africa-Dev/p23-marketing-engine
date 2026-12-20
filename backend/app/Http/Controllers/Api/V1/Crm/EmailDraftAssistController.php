<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Crm;

use App\Http\Controllers\Controller;
use App\Services\Crm\CrmLeadService;
use App\Services\Email\EmailDraftAssistant;
use App\Support\OrgContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * POST /crm/emails/assist: enhance or regenerate an email draft.
 */
class EmailDraftAssistController extends Controller
{
    public function __invoke(Request $request, EmailDraftAssistant $assistant, CrmLeadService $leads): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['required', 'in:enhance,regenerate'],
            'lead_id' => ['nullable', 'integer'],
            'subject' => ['nullable', 'string', 'max:250'],
            'body_text' => ['nullable', 'string', 'max:20000', 'required_if:mode,enhance'],
            'user_note' => ['nullable', 'string', 'max:1000'],
        ]);

        if (! $assistant->isAvailable()) {
            return response()->json(['message' => 'AI drafting is not set up on this server.'], 503);
        }

        $lead = isset($data['lead_id']) ? $leads->findVisible($request->user(), (int) $data['lead_id']) : null;

        try {
            $draft = $assistant->assist(
                $data['mode'],
                $lead,
                $data['subject'] ?? null,
                $data['body_text'] ?? null,
                $data['user_note'] ?? null,
                $request->user()->name,
                OrgContext::require(),
            );
        } catch (\Throwable $e) {
            Log::warning('Email draft assist failed', ['error' => $e->getMessage()]);

            return response()->json(['message' => 'The AI could not write a draft just now. Try again in a moment.'], 502);
        }

        return response()->json(['data' => $draft]);
    }
}
