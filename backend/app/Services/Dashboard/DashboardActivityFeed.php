<?php

namespace App\Services\Dashboard;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Customers\CustomerEngagement;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Reporting\LeadMilestones;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Recent Activity: what happened in the period, newest first, merged from the
 * CRM and Customers (one entry per fact):
 *
 * - Lead: a new lead arrived, or a lead moved stage (before Qualified).
 * - Opportunity: a lead reached Qualified or later, or Smart Leads / Social
 *   Listening produced a lead.
 * - Deal: a B2B Market Entry or Membership engagement started (deal won).
 * - Programme: a paid programme was bought (e.g. a paid consultation).
 *
 * Staff see events for their own leads and customers only.
 */
class DashboardActivityFeed
{
    public const CATEGORIES = ['Lead', 'Opportunity', 'Deal', 'Programme'];

    public function __construct(
        private readonly CrmLeadService $crm,
        private readonly LeadMilestones $milestones,
    ) {}

    /**
     * @return Collection<int, array{id: string, title: string, actor: string, category: string, happened_at: CarbonImmutable, href: ?string}>
     */
    public function events(User $user, CarbonImmutable $start, CarbonImmutable $end, ?string $category = null, int $limit = 1000): Collection
    {
        $orgId = (int) $this->crm->org()->id;
        $manage = $this->crm->canManage($user);
        $labels = CrmLabel::query()->where('organization_id', $orgId)->get()->keyBy('slug');
        $sets = $this->milestones->stageSets($orgId);

        $events = collect();
        $want = fn (string $c) => $category === null || $category === $c;

        // New leads, dated by when they first contacted P23.
        if ($want('Lead') || $want('Opportunity')) {
            $this->crm->visibleLeads($user)
                ->whereNotNull('acquired_at')->where('acquired_at', '>=', $start)->where('acquired_at', '<', $end)
                ->with('creator:id,name')
                ->orderByDesc('acquired_at')->limit($limit)
                ->get(['id', 'name', 'company_name', 'source', 'capture_method', 'discovery_lead_id', 'social_signal_id', 'created_by_user_id', 'acquired_at'])
                ->each(function (CrmLead $lead) use ($events, $want) {
                    $discovered = $lead->discovery_lead_id || $lead->social_signal_id;
                    $cat = $discovered ? 'Opportunity' : 'Lead';
                    if (! $want($cat)) {
                        return;
                    }
                    $events->push([
                        'id' => 'lead-'.$lead->id,
                        'title' => ($discovered ? 'New opportunity: ' : 'New lead: ').$this->leadName($lead),
                        'actor' => $this->origin($lead),
                        'category' => $cat,
                        'happened_at' => CarbonImmutable::parse($lead->acquired_at),
                        'href' => '/crm/leads?leadId='.$lead->id,
                    ]);
                });
        }

        // Stage moves. Won moves are reported once, by the engagement below.
        if ($want('Lead') || $want('Opportunity')) {
            DB::table('crm_lead_activities as a')
                ->join('crm_leads as l', 'l.id', '=', 'a.crm_lead_id')
                ->leftJoin('users as u', 'u.id', '=', 'a.created_by_user_id')
                ->where('a.organization_id', $orgId)->where('a.type', 'stage_change')
                ->whereNull('l.deleted_at')
                ->when(! $manage, fn ($q) => $q->where(fn ($w) => $w->where('l.created_by_user_id', $user->id)->orWhere('l.assigned_to_user_id', $user->id)))
                ->whereRaw('COALESCE(a.happened_at, a.created_at) >= ?', [$start])
                ->whereRaw('COALESCE(a.happened_at, a.created_at) < ?', [$end])
                ->orderByRaw('COALESCE(a.happened_at, a.created_at) DESC')->limit($limit)
                ->get(['a.id', 'a.meta', 'a.happened_at', 'a.created_at', 'l.id as lead_id', 'l.name', 'l.company_name', 'u.name as user_name'])
                ->each(function ($row) use ($events, $labels, $sets, $want) {
                    $to = json_decode((string) $row->meta, true)['to'] ?? null;
                    $label = $to ? $labels->get($to) : null;
                    if (! $to || $label?->is_won) {
                        return;
                    }
                    $cat = in_array($to, $sets['qualifying'], true) ? 'Opportunity' : 'Lead';
                    if (! $want($cat)) {
                        return;
                    }
                    $name = $row->company_name ?: $row->name;
                    $events->push([
                        'id' => 'stage-'.$row->id,
                        'title' => $name.' moved to '.($label?->name ?? Str::headline($to)),
                        'actor' => $row->user_name ?: 'CRM automation',
                        'category' => $cat,
                        'happened_at' => CarbonImmutable::parse($row->happened_at ?? $row->created_at),
                        'href' => '/crm/leads?leadId='.$row->lead_id,
                    ]);
                });
        }

        // Won deals and programme purchases.
        if ($want('Deal') || $want('Programme')) {
            CustomerEngagement::query()->notCancelled()
                ->where('organization_id', $orgId)->whereNull('cancelled_at')
                ->where('starts_at', '>=', $start)->where('starts_at', '<', $end)
                ->when(! $manage, fn ($q) => $q->where(fn ($w) => $w
                    ->whereHas('customer', fn ($c) => $c->where('owner_user_id', $user->id))
                    ->orWhereHas('lead', fn ($l) => $l->where('created_by_user_id', $user->id)->orWhere('assigned_to_user_id', $user->id))))
                ->with(['customer:id,name', 'lead:id,assigned_to_user_id', 'lead.assignee:id,name'])
                ->orderByDesc('starts_at')->limit($limit)
                ->get()
                ->each(function (CustomerEngagement $e) use ($events, $want) {
                    $cat = $e->engine === 'paid_programmes' ? 'Programme' : 'Deal';
                    if (! $want($cat)) {
                        return;
                    }
                    $value = (float) $e->value_usd > 0 ? ' · $'.number_format((float) $e->value_usd) : '';
                    $events->push([
                        'id' => 'engagement-'.$e->id,
                        'title' => ($cat === 'Programme' ? 'Programme purchase: ' : 'Deal won: ').$e->product_name.' · '.($e->customer?->name ?? 'Customer').$value,
                        'actor' => str_starts_with((string) $e->source, 'legacy') ? 'P23 website' : ($e->lead?->assignee?->name ?? 'CRM'),
                        'category' => $cat,
                        'happened_at' => CarbonImmutable::parse($e->starts_at),
                        'href' => '/customers?customer='.$e->customer_id,
                    ]);
                });
        }

        return $events->sortByDesc(fn ($e) => $e['happened_at']->getTimestamp().'.'.str_pad((string) crc32($e['id']), 10, '0', STR_PAD_LEFT))
            ->values()->take($limit);
    }

    /** "Just now", "8 min ago", "3 h ago", "2 d ago", then the date. */
    public static function relativeTime(CarbonImmutable $at, CarbonImmutable $now): string
    {
        $seconds = max(0, $now->getTimestamp() - $at->getTimestamp());

        return match (true) {
            $seconds < 60 => 'Just now',
            $seconds < 3600 => intdiv($seconds, 60).' min ago',
            $seconds < 86400 => intdiv($seconds, 3600).' h ago',
            $seconds < 7 * 86400 => intdiv($seconds, 86400).' d ago',
            default => $at->format($at->isSameYear($now) ? 'j M' : 'j M Y'),
        };
    }

    private function leadName(CrmLead $lead): string
    {
        return $lead->company_name && $lead->company_name !== $lead->name
            ? $lead->name.' ('.$lead->company_name.')'
            : (string) $lead->name;
    }

    /** Who or what brought the lead in. */
    private function origin(CrmLead $lead): string
    {
        return match (true) {
            (bool) $lead->discovery_lead_id => 'Smart Leads',
            (bool) $lead->social_signal_id => 'Social Listening',
            $lead->capture_method === 'brn_form' => 'NOEL54 application',
            $lead->capture_method === 'event_seat' => 'Event booking',
            $lead->capture_method === 'consultation_form' => 'Consultation form',
            $lead->capture_method === 'website_purchase' => 'Funding Directory',
            $lead->capture_method === 'website_form' => 'Website',
            $lead->capture_method === 'whatsapp' => 'WhatsApp',
            default => $lead->creator?->name ?? 'CRM',
        };
    }
}
