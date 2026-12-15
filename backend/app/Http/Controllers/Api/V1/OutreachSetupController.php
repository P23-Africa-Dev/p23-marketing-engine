<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Services\WhatsApp\WhatsAppClient;
use App\Support\OrgContext;
use Illuminate\Http\JsonResponse;

/**
 * Outreach in the marketing engine is draft-only. The Smart Leads UI still
 * reads sender settings, domains, inboxes and the Factory23 link, so these
 * endpoints answer with a clean "not set up" state; anything that would
 * connect a domain, inbox or external CRM is refused with a clear message.
 */
class OutreachSetupController extends Controller
{
    private const NOT_AVAILABLE = 'Outreach sending isn\'t set up in the Marketing Engine yet. Copy drafts and send them from your own mailbox.';

    public function senderSettings(WhatsAppClient $whatsapp): JsonResponse
    {
        return response()->json(['data' => [
            'sender_mode' => 'platform',
            'reply_to_email' => (string) config('mail.from.address'),
            'org_verified_from_email' => null,
            'org_verified_domain' => null,
            'verification_status' => 'pending',
            'org_connection_status' => 'not_connected',
            'platform_from_email' => null,
            'integrity_status' => null,
            'integrity_checks' => [],
            'integrity_checked_at' => null,
            'default_inbox' => null,
            'setup' => [
                'can_send' => false,
                'can_send_platform' => false,
                'can_send_organization' => false,
                'recommended_mode' => 'platform',
                'domain_connected' => false,
                'domain_verified' => false,
                'integrity_status' => null,
                'confirmed_inbox_count' => 0,
                'blocking_reasons' => [self::NOT_AVAILABLE],
            ],
            'support_request' => null,
            'quota' => null,
            'sms' => ['configured' => false, 'from' => null, 'quota' => null],
            'whatsapp' => [
                'configured' => $whatsapp->isConfigured(),
                'from' => WhatsAppSetting::for(OrgContext::workspace()->id)->number_info['display_phone_number'] ?? null,
                'quota' => null,
            ],
        ]]);
    }

    public function domain(): JsonResponse
    {
        return response()->json(['data' => null]);
    }

    public function inboxes(): JsonResponse
    {
        return response()->json(['data' => []]);
    }

    public function setupRequest(): JsonResponse
    {
        return response()->json(['data' => null]);
    }

    public function notAvailable(): JsonResponse
    {
        return response()->json(['message' => self::NOT_AVAILABLE, 'code' => 'outreach_not_configured'], 422);
    }

    /**
     * The Sales Engine could mirror leads into an external Factory23 CRM;
     * here the CRM is native, so that link never exists.
     */
    public function factory23Status(): JsonResponse
    {
        return response()->json(['data' => [
            'configured' => false,
            'global_enabled' => false,
            'organization_enabled' => false,
            'f23_company_id' => null,
            'linked' => false,
            'token_linked' => false,
            'can_sync' => false,
            'block_reason' => 'native_crm',
            'block_message' => 'Leads are saved to the built-in CRM.',
        ]]);
    }
}
