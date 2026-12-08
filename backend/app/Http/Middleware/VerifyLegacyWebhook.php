<?php

namespace App\Http\Middleware;

use App\Legacy\BridgeSignature;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Accepts only webhooks signed by the old P23 Africa site.
 */
class VerifyLegacyWebhook
{
    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('legacy.secret');

        if (! config('legacy.enabled') || $secret === '') {
            return response()->json(['message' => 'Legacy bridge is disabled.', 'code' => 'bridge_disabled'], 503);
        }

        $valid = BridgeSignature::verify(
            $secret,
            $request->header(BridgeSignature::TIMESTAMP_HEADER),
            $request->header(BridgeSignature::SIGNATURE_HEADER),
            $request->method(),
            $request->getRequestUri(),
            (string) $request->getContent(),
            (int) config('legacy.max_skew', 300),
        );

        if (! $valid) {
            return response()->json(['message' => 'Invalid bridge signature.', 'code' => 'bridge_bad_signature'], 401);
        }

        return $next($request);
    }
}
