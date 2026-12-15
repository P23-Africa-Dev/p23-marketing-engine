<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\ProcessWhatsAppWebhookJob;
use App\Jobs\RelayWhatsAppWebhookJob;
use App\Models\WhatsApp\WhatsAppWebhookEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Meta WhatsApp Cloud API webhook.
 *
 * GET is Meta's subscription handshake (hub.verify_token). POST deliveries
 * are verified against the app secret (X-Hub-Signature-256), stored raw,
 * acknowledged at once, then processed and relayed to the old site in the
 * background. Verification fails closed: no secret, no processing.
 */
class WhatsAppWebhookController extends Controller
{
    public function verify(Request $request): Response
    {
        // PHP turns "hub.mode" into "hub_mode" in the query bag.
        $mode = (string) ($request->query('hub_mode') ?? $request->query('hub.mode') ?? '');
        $token = (string) ($request->query('hub_verify_token') ?? $request->query('hub.verify_token') ?? '');
        $challenge = (string) ($request->query('hub_challenge') ?? $request->query('hub.challenge') ?? '');
        $expected = (string) config('whatsapp.verify_token', '');

        if ($mode === 'subscribe' && $expected !== '' && hash_equals($expected, $token)) {
            return response($challenge, 200)->header('Content-Type', 'text/plain');
        }

        return response('Forbidden', 403);
    }

    public function receive(Request $request): JsonResponse
    {
        $secret = (string) config('whatsapp.app_secret', '');
        if ($secret === '') {
            Log::warning('WhatsApp webhook received but WHATSAPP_APP_SECRET is not set.');

            return response()->json(['ok' => false, 'message' => 'WhatsApp is not configured.'], 503);
        }

        $raw = $request->getContent();
        $signature = (string) $request->header('X-Hub-Signature-256', '');
        if (! self::signatureIsValid($secret, $raw, $signature)) {
            return response()->json(['ok' => false, 'message' => 'Invalid signature.'], 401);
        }

        $payload = json_decode($raw, true);
        $event = WhatsAppWebhookEvent::query()->create([
            'field' => is_array($payload) ? mb_substr((string) data_get($payload, 'entry.0.changes.0.field', ''), 0, 60) : null,
            'raw_body' => $raw,
            'signature' => mb_substr($signature, 0, 120),
            'status' => 'received',
        ]);

        ProcessWhatsAppWebhookJob::dispatch($event->id);
        if (config('whatsapp.relay_enabled') && config('whatsapp.relay_url')) {
            RelayWhatsAppWebhookJob::dispatch($event->id);
        }

        return response()->json(['ok' => true]);
    }

    public static function signatureIsValid(string $secret, string $raw, string $header): bool
    {
        $header = trim($header);
        if (! str_starts_with(strtolower($header), 'sha256=')) {
            return false;
        }
        $given = strtolower(substr($header, 7));

        return $given !== '' && hash_equals(hash_hmac('sha256', $raw, $secret), $given);
    }
}
