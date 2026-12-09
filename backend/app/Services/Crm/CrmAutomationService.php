<?php

namespace App\Services\Crm;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmReminder;
use App\Models\User;
use App\Support\OrgContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * CRM automation command centre and analytics dashboard
 * (guides/crm-mvp-backend-handshake.md, lib/api/contracts/crm-*.ts).
 */
class CrmAutomationService
{
    public const DEFAULT_SETTINGS = [
        'inactivity_threshold_days' => 7,
        'reminder_lead_hours' => 2,
        'overdue_escalation_enabled' => true,
        'hot_triggers' => [
            'repeated_enquiry' => true,
            'meeting_requested' => true,
            'quote_requested' => true,
        ],
        'recovery_min_days' => 30,
        'recovery_max_days' => 60,
        'recovery_auto_task_enabled' => true,
    ];

    /** @var array<int, array<string, mixed>> */
    private array $settingsCache = [];

    public function __construct(private readonly CrmLeadService $leads) {}

    /**
     * @return array<string, mixed>
     */
    public function settings(): array
    {
        $orgId = OrgContext::require()->id;

        return $this->settingsCache[$orgId] ??= array_replace_recursive(
            self::DEFAULT_SETTINGS,
            (array) json_decode((string) DB::table('crm_automation_settings')->where('organization_id', $orgId)->value('settings'), true),
        );
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateSettings(array $data): array
    {
        $orgId = OrgContext::require()->id;
        $merged = array_replace_recursive($this->settings(), $data);
        if ($merged['recovery_max_days'] < $merged['recovery_min_days']) {
            throw ValidationException::withMessages(['recovery_max_days' => 'The recovery window must end after it starts.']);
        }

        DB::table('crm_automation_settings')->updateOrInsert(
            ['organization_id' => $orgId],
            ['settings' => json_encode($merged), 'updated_at' => now(), 'created_at' => now()],
        );
        unset($this->settingsCache[$orgId]);

        return $this->settings();
    }

    private function bucket(Carbon $due): string
    {
        if ($due->isPast()) {
            return 'overdue';
        }

        return $due->isToday() ? 'due_today' : 'upcoming';
    }

    /**
     * @return array<int, string>
     */
    private function closedSlugs(): array
    {
        return CrmLabel::query()->where('organization_id', OrgContext::require()->id)
            ->where(fn (Builder $q) => $q->where('is_won', true)->orWhere('is_lost', true))
            ->pluck('slug')->all();
    }

    private function lostSlugs(): array
    {
        return CrmLabel::query()->where('organization_id', OrgContext::require()->id)
            ->where('is_lost', true)->pluck('slug')->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function dashboard(User $user): array
    {
        $this->leads->ensureDefaults();
        $settings = $this->settings();
        $visible = fn () => $this->leads->visibleLeads($user);
        $visibleIds = $visible()->select('id');

        $reminders = CrmReminder::query()->where('organization_id', OrgContext::require()->id)
            ->whereIn('crm_lead_id', $visibleIds)->whereNull('completed_at')
            ->with(['lead', 'owner'])->orderBy('due_at')->limit(100)->get()
            ->map(fn (CrmReminder $r) => [
                'id' => (string) $r->id,
                'lead_id' => $r->crm_lead_id,
                'lead_name' => $r->lead?->name ?? 'Deleted lead',
                'company_name' => $r->lead?->company_name,
                'owner_id' => $r->owner_id,
                'owner_name' => $r->owner?->name ?? 'Unassigned',
                'note' => $r->note,
                'due_at' => $r->due_at->toIso8601String(),
                'bucket' => $this->bucket($r->due_at),
                'completed_at' => null,
            ])->values();

        $hot = $visible()->where('is_hot', true)->whereNotIn('status', $this->closedSlugs())
            ->with('assignee')->orderByDesc('hot_triggered_at')->limit(50)->get()
            ->map(fn (CrmLead $l) => [
                'lead_id' => $l->id, 'lead_name' => $l->name, 'company_name' => $l->company_name,
                'phone' => $l->phone, 'email' => $l->email, 'owner_id' => $l->assigned_to_user_id,
                'owner_name' => $l->assignee?->name, 'hot_trigger_reason' => $l->hot_trigger_reason ?? 'Hot lead',
                'triggered_at' => ($l->hot_triggered_at ?? $l->updated_at)->toIso8601String(),
            ])->values();

        $cutoff = now()->subDays((int) $settings['inactivity_threshold_days']);
        $inactive = $visible()->whereNotIn('status', $this->closedSlugs())->where('last_activity_at', '<', $cutoff)
            ->with('assignee')->orderBy('last_activity_at')->limit(50)->get()
            ->map(fn (CrmLead $l) => [
                'lead_id' => $l->id, 'lead_name' => $l->name, 'company_name' => $l->company_name,
                'stage' => $l->status, 'owner_id' => $l->assigned_to_user_id,
                'owner_name' => $l->assignee?->name ?? 'Unassigned',
                'last_activity_at' => $l->last_activity_at->toIso8601String(),
                'days_inactive' => (int) $l->last_activity_at->diffInDays(now()),
            ])->values();

        $recovery = $visible()->whereIn('status', $this->lostSlugs())->whereNotNull('lost_at')
            ->where('lost_at', '<=', now()->subDays((int) $settings['recovery_min_days']))
            ->where('lost_at', '>=', now()->subDays((int) $settings['recovery_max_days']))
            ->whereIn('recovery_status', ['eligible', 'in_progress'])
            ->with('assignee')->orderBy('lost_at')->limit(50)->get()
            ->map(fn (CrmLead $l) => [
                'lead_id' => $l->id, 'lead_name' => $l->name, 'company_name' => $l->company_name,
                'owner_id' => $l->assigned_to_user_id, 'owner_name' => $l->assignee?->name ?? 'Unassigned',
                'lost_at' => $l->lost_at->toIso8601String(),
                'days_since_lost' => (int) $l->lost_at->diffInDays(now()),
                'recovery_status' => $l->recovery_status ?? 'eligible',
            ])->values();

        return [
            'reminders' => $reminders->all(),
            'hot_leads' => $hot->all(),
            'inactive_leads' => $inactive->all(),
            'recovery_queue' => $recovery->all(),
            'counts' => [
                'overdue_reminders' => $reminders->where('bucket', 'overdue')->count(),
                'due_today_reminders' => $reminders->where('bucket', 'due_today')->count(),
                'hot_leads' => $hot->count(),
                'inactive_leads' => $inactive->count(),
                'eligible_recovery' => $recovery->where('recovery_status', 'eligible')->count(),
            ],
        ];
    }

    private function visibleReminder(User $user, int $id): CrmReminder
    {
        return CrmReminder::query()->where('organization_id', OrgContext::require()->id)
            ->whereIn('crm_lead_id', $this->leads->visibleLeads($user)->select('id'))
            ->findOrFail($id);
    }

    /**
     * @return array<string, mixed>
     */
    public function completeReminder(User $user, int $id): array
    {
        $reminder = $this->visibleReminder($user, $id);
        $reminder->update(['completed_at' => $reminder->completed_at ?? now()]);
        CrmLead::query()->whereKey($reminder->crm_lead_id)->update(['last_activity_at' => now()]);

        return ['id' => (string) $reminder->id, 'completed_at' => $reminder->completed_at->toIso8601String()];
    }

    /**
     * @return array<string, mixed>
     */
    public function rescheduleReminder(User $user, int $id, string $dueAt): array
    {
        $reminder = $this->visibleReminder($user, $id);
        $reminder->update(['due_at' => Carbon::parse($dueAt)]);

        return ['id' => (string) $reminder->id, 'due_at' => $reminder->due_at->toIso8601String()];
    }

    /**
     * @return array<string, mixed>
     */
    public function claimHotLead(User $user, int $leadId, ?int $ownerId): array
    {
        $lead = $this->leads->findVisible($user, $leadId);
        $owner = $this->leads->canManage($user) && $ownerId ? $ownerId : $user->id;
        abort_unless(User::query()->whereKey($owner)->exists(), 422, 'Choose a valid owner.');

        $lead->update(['assigned_to_user_id' => $owner, 'last_activity_at' => now()]);
        CrmLeadActivity::query()->create([
            'organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id, 'created_by_user_id' => $user->id,
            'type' => 'automation_trigger', 'title' => 'Hot lead claimed',
            'description' => 'Hot lead claimed by '.(User::query()->find($owner)?->name ?? 'a teammate'), 'happened_at' => now(),
        ]);

        return ['lead_id' => $lead->id, 'owner_id' => $owner];
    }

    /**
     * @return array<string, mixed>
     */
    public function startRecovery(User $user, int $leadId): array
    {
        $lead = $this->leads->findVisible($user, $leadId);
        $lead->update(['recovery_status' => 'in_progress', 'last_activity_at' => now()]);

        if ($this->settings()['recovery_auto_task_enabled']) {
            $lead->reminders()->create([
                'organization_id' => $lead->organization_id,
                'owner_id' => $lead->assigned_to_user_id ?? $user->id,
                'note' => 'Re-engage lost lead: '.$lead->name,
                'due_at' => now()->addDay(),
            ]);
        }
        CrmLeadActivity::query()->create([
            'organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id, 'created_by_user_id' => $user->id,
            'type' => 'automation_trigger', 'title' => 'Recovery started',
            'description' => 'Lost-lead recovery started', 'happened_at' => now(),
        ]);

        return ['lead_id' => $lead->id, 'recovery_status' => 'in_progress'];
    }

    /**
     * GET /crm/analytics/dashboard (crmAnalyticsResponseSchema).
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function analytics(User $user, array $filters): array
    {
        $this->leads->ensureDefaults();
        [$from, $to] = $this->range($filters);
        $span = $from->diffInSeconds($to);
        [$prevFrom, $prevTo] = [$from->copy()->subSeconds($span), $from->copy()];

        $base = function (Carbon $start, Carbon $end) use ($user, $filters) {
            $query = $this->leads->filter($user, array_filter([
                'source' => $filters['source'] ?? null,
                'status' => $filters['stage'] ?? null,
                'assigned_to_user_id' => $filters['owner_id'] ?? null,
            ], fn ($v) => filled($v) && $v !== 'all'))->reorder();

            return $query->whereBetween('crm_leads.created_at', [$start, $end]);
        };

        $current = $base($from, $to)->get(['id', 'status', 'source', 'capture_method', 'assigned_to_user_id', 'converted_at', 'lost_at', 'is_hot']);
        $previous = $base($prevFrom, $prevTo)->get(['id', 'status']);
        $labels = CrmLabel::query()->where('organization_id', OrgContext::require()->id)->orderBy('sort_order')->get();
        $won = $labels->where('is_won', true)->pluck('slug')->all();
        $lost = $labels->where('is_lost', true)->pluck('slug')->all();

        $delta = function (int $now, int $before): float {
            if ($before === 0) {
                return $now > 0 ? 100.0 : 0.0;
            }

            return round(($now - $before) / $before * 100, 1);
        };

        $kpis = [['key' => 'total', 'label' => 'Total Leads', 'count' => $current->count(), 'delta_pct' => $delta($current->count(), $previous->count())]];
        foreach (['new' => 'New', 'contacted' => 'Contacted', 'qualified' => 'Qualified', 'converted' => 'Converted', 'lost' => 'Lost'] as $key => $label) {
            $slugs = match ($key) {
                'converted' => $won ?: ['converted'],
                'lost' => $lost ?: ['lost'],
                default => [$key],
            };
            $now = $current->whereIn('status', $slugs)->count();
            $kpis[] = ['key' => $key, 'label' => $label, 'count' => $now, 'delta_pct' => $delta($now, $previous->whereIn('status', $slugs)->count())];
        }

        // Funnel: a lead counts toward every open stage up to the one it reached.
        $open = $labels->reject(fn (CrmLabel $l) => $l->is_lost)->values();
        $order = $open->pluck('slug')->flip();
        $total = $current->count();
        $funnel = $open->map(function (CrmLabel $label, int $index) use ($current, $order, $total) {
            $count = $current->filter(fn ($l) => isset($order[$l->status]) && $order[$l->status] >= $index)->count();

            return [
                'stage' => $label->slug, 'label' => $label->name, 'count' => $count,
                'conversion_pct' => $total > 0 ? (int) round($count / $total * 100) : 0, 'color' => $label->color,
            ];
        })->values()->all();

        $distribution = $labels->map(fn (CrmLabel $l) => [
            'stage' => $l->slug, 'label' => $l->name, 'count' => $current->where('status', $l->slug)->count(), 'color' => $l->color,
        ])->values()->all();

        $sourceLabels = ['website' => 'Website', 'social_media' => 'Social Media', 'referral' => 'Referral', 'manual' => 'Manual', 'bulk_import' => 'Bulk Import', 'smart_lead' => 'Smart Leads'];
        $sources = $current->groupBy(fn ($l) => $this->normalizeSource($l->source, $l->capture_method));
        $breakdown = collect($sourceLabels)->map(function (string $label, string $key) use ($sources, $won) {
            $group = $sources->get($key, collect());
            $converted = $group->whereIn('status', $won)->count();

            return [
                'source' => $key, 'label' => $label, 'volume' => $group->count(), 'converted' => $converted,
                'conversion_rate_pct' => $group->count() > 0 ? (int) round($converted / $group->count() * 100) : 0,
            ];
        })->values()->all();

        $reminderQuery = fn () => CrmReminder::query()->where('organization_id', OrgContext::require()->id)
            ->whereIn('crm_lead_id', $this->leads->visibleLeads($user)->select('id'))
            ->whereBetween('created_at', [$from, $to]);
        $generated = $reminderQuery()->count();
        $completed = $reminderQuery()->whereNotNull('completed_at')->count();
        $overdue = $reminderQuery()->whereNull('completed_at')->where('due_at', '<', now())->count();
        $inactiveDays = (int) $this->settings()['inactivity_threshold_days'];

        $roi = [
            'reminders_generated' => $generated,
            'reminders_completed' => $completed,
            'reminders_pending' => $generated - $completed,
            'reminders_overdue' => $overdue,
            'completion_rate_pct' => $generated > 0 ? (int) round($completed / $generated * 100) : 0,
            'hot_leads_identified' => $current->where('is_hot', true)->count(),
            'inactive_alerts_triggered' => $this->leads->visibleLeads($user)->whereNotIn('status', array_merge($won, $lost))
                ->where('last_activity_at', '<', now()->subDays($inactiveDays))->count(),
            'lost_leads_recovered' => $this->leads->visibleLeads($user)->where('recovery_status', 'recovered')
                ->whereBetween('updated_at', [$from, $to])->count(),
        ];

        $owners = $current->pluck('assigned_to_user_id')->filter()->unique();
        $users = User::query()->whereIn('id', $owners)->get()->keyBy('id');
        $leaderboard = $owners->map(function ($ownerId) use ($current, $users, $won, $lost, $from, $to) {
            $assigned = $current->where('assigned_to_user_id', $ownerId);
            $conversions = $assigned->whereIn('status', $won)->count();
            $reminders = CrmReminder::query()->where('organization_id', OrgContext::require()->id)->where('owner_id', $ownerId)
                ->whereBetween('created_at', [$from, $to]);

            return [
                'rep_id' => (int) $ownerId,
                'rep_name' => $users[$ownerId]?->name ?? 'Unknown',
                'assigned_leads' => $assigned->count(),
                'completed_follow_ups' => (clone $reminders)->whereNotNull('completed_at')->count(),
                'overdue_tasks' => (clone $reminders)->whereNull('completed_at')->where('due_at', '<', now())->count(),
                'conversions' => $conversions,
                'conversion_rate_pct' => $assigned->count() > 0 ? (int) round($conversions / $assigned->count() * 100) : 0,
                'lost_leads' => $assigned->whereIn('status', $lost)->count(),
            ];
        })->sortByDesc('conversions')->values()->all();

        return [
            'kpis' => $kpis,
            'funnel' => $funnel,
            'pipeline_distribution' => $distribution,
            'source_breakdown' => $breakdown,
            'automation_roi' => $roi,
            'rep_leaderboard' => $leaderboard,
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array{0: Carbon, 1: Carbon}
     */
    private function range(array $filters): array
    {
        $to = filled($filters['to'] ?? null) ? Carbon::parse($filters['to'])->endOfDay() : now();
        if (($filters['preset'] ?? null) === 'custom' || (filled($filters['from'] ?? null) && blank($filters['preset'] ?? null))) {
            $from = filled($filters['from'] ?? null) ? Carbon::parse($filters['from'])->startOfDay() : $to->copy()->subDays(30);
        } else {
            $days = match ($filters['preset'] ?? '30d') {
                '7d' => 7, '90d' => 90, default => 30,
            };
            $from = $to->copy()->subDays($days);
        }

        return [$from, $to];
    }

    private function normalizeSource(?string $source, ?string $capture): string
    {
        if (in_array($capture, ['smart_lead'], true)) {
            return 'smart_lead';
        }
        $slug = str_replace(['-', ' '], '_', mb_strtolower((string) $source));

        return match (true) {
            $capture === 'social_listening', in_array($slug, ['social_media', 'social_listening', 'social'], true) => 'social_media',
            $capture === 'import', in_array($slug, ['bulk_import', 'import', 'csv'], true) => 'bulk_import',
            in_array($slug, ['website', 'website_form', 'web'], true) => 'website',
            in_array($slug, ['referral', 'partner'], true) => 'referral',
            default => 'manual',
        };
    }
}
