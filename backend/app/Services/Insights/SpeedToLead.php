<?php

namespace App\Services\Insights;

use App\Models\Crm\CrmLead;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\Reporting\LeadMilestones;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * How fast the team first responds to a new lead.
 *
 * - The clock starts when the lead is in the CRM: the later of when the
 *   person got in touch (acquired_at) and when the CRM record was created, so
 *   leads imported later are not counted as slow.
 * - The first response is the earliest of: a call, email, WhatsApp or meeting
 *   logged by a team member; an email sent to the lead from the CRM (sequence
 *   emails excluded); a WhatsApp message sent by a team member (automatic
 *   greetings excluded).
 * - Hours are clock hours, nights and weekends included.
 * - The target is Settings → Insights → Response-time target.
 */
class SpeedToLead
{
    /**
     * First response time per lead id (only responses at or after the CRM record was created).
     *
     * @param  list<int>  $leadIds
     * @return array<int, CarbonImmutable>
     */
    public function firstResponses(array $leadIds): array
    {
        $out = [];
        $keep = function (iterable $rows) use (&$out) {
            foreach ($rows as $r) {
                $at = CarbonImmutable::parse($r->at, 'UTC');
                if (! isset($out[$r->lead_id]) || $at->lt($out[$r->lead_id])) {
                    $out[$r->lead_id] = $at;
                }
            }
        };

        foreach (array_chunk($leadIds, 500) as $chunk) {
            $keep(DB::table('crm_lead_activities as a')->join('crm_leads as l', 'l.id', '=', 'a.crm_lead_id')
                ->whereIn('a.crm_lead_id', $chunk)
                ->whereIn('a.type', LeadMilestones::ENGAGING_ACTIVITY_TYPES)
                ->whereNotNull('a.created_by_user_id')
                ->whereRaw('COALESCE(a.happened_at, a.created_at) >= l.created_at')
                ->groupBy('a.crm_lead_id')
                ->selectRaw('a.crm_lead_id AS lead_id, MIN(COALESCE(a.happened_at, a.created_at)) AS at')->get());

            $keep(DB::table('crm_email_messages as m')->join('crm_leads as l', 'l.id', '=', 'm.lead_id')
                ->whereIn('m.lead_id', $chunk)
                ->where('m.direction', 'sent')->where('m.status', '!=', 'failed')->whereNull('m.deleted_at')
                ->whereNotIn('m.id', DB::table('email_sequence_sends')->whereNotNull('crm_email_message_id')->select('crm_email_message_id'))
                ->whereRaw('COALESCE(m.sent_at, m.created_at) >= l.created_at')
                ->groupBy('m.lead_id')
                ->selectRaw('m.lead_id AS lead_id, MIN(COALESCE(m.sent_at, m.created_at)) AS at')->get());

            $keep(DB::table('whatsapp_messages as w')->join('crm_leads as l', 'l.id', '=', 'w.crm_lead_id')
                ->whereIn('w.crm_lead_id', $chunk)
                ->where('w.direction', WhatsAppMessage::DIRECTION_OUT)->where('w.status', '!=', WhatsAppMessage::STATUS_FAILED)
                ->whereNotNull('w.sent_by_user_id')
                ->whereRaw('COALESCE(w.sent_at, w.created_at) >= l.created_at')
                ->groupBy('w.crm_lead_id')
                ->selectRaw('w.crm_lead_id AS lead_id, MIN(COALESCE(w.sent_at, w.created_at)) AS at')->get());
        }

        return $out;
    }

    /** When the response clock started for a lead. */
    public static function clockStart(CrmLead $lead): CarbonImmutable
    {
        $created = CarbonImmutable::parse($lead->created_at);
        $acquired = $lead->acquired_at ? CarbonImmutable::parse($lead->acquired_at) : $created;

        return $acquired->gt($created) ? $acquired : $created;
    }

    /**
     * Open leads that have had no response for longer than the target, oldest first.
     *
     * @return Collection<int, array{lead: CrmLead, waitingHours: float}>
     */
    public function overdue(int $organizationId, ?CarbonImmutable $now = null, bool $hotOnly = false, int $lookbackDays = 30): Collection
    {
        $now ??= CarbonImmutable::now();
        $sla = max(1, (int) config('insights.speed_to_lead.sla_hours'));
        $leads = CrmLead::query()->where('organization_id', $organizationId)
            ->whereNull('converted_at')->whereNull('lost_at')
            ->where('created_at', '>=', $now->subDays($lookbackDays))
            ->where('created_at', '<=', $now->subHours($sla))
            ->when($hotOnly, fn ($q) => $q->where('is_hot', true))
            ->with('assignee:id,name,email')
            ->get();
        $responses = $this->firstResponses($leads->pluck('id')->all());

        return $leads->reject(fn (CrmLead $l) => isset($responses[$l->id]))
            ->map(fn (CrmLead $l) => ['lead' => $l, 'waitingHours' => round(self::clockStart($l)->diffInMinutes($now) / 60, 1)])
            ->filter(fn ($row) => $row['waitingHours'] >= $sla)
            ->sortByDesc('waitingHours')
            ->values();
    }
}
