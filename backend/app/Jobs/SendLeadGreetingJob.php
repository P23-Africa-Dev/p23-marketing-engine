<?php

namespace App\Jobs;

use App\Models\Crm\CrmLead;
use App\Services\WhatsApp\WhatsAppLeadGreeter;
use App\Services\WhatsApp\WhatsAppSendRefused;
use App\Support\OrgContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

/**
 * Sends the WhatsApp welcome for one website enquiry (after the intake
 * transaction commits). Every rule is checked again here, at send time.
 */
class SendLeadGreetingJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public function __construct(public int $leadId, public string $ref)
    {
        $this->onQueue((string) config('whatsapp.queue', 'default'));
        $this->afterCommit();
    }

    public function handle(WhatsAppLeadGreeter $greeter): void
    {
        $lead = CrmLead::query()->find($this->leadId);
        if (! $lead) {
            return;
        }

        $previous = OrgContext::get();
        OrgContext::set(OrgContext::workspace());
        try {
            $result = $greeter->send($lead, $this->ref);
        } catch (WhatsAppSendRefused $e) {
            $result = $e->reason;
        } finally {
            OrgContext::set($previous);
        }

        if (is_string($result)) {
            Log::info('WhatsApp welcome not sent', ['lead_id' => $lead->id, 'ref' => $this->ref, 'reason' => $result]);
        }
    }
}
