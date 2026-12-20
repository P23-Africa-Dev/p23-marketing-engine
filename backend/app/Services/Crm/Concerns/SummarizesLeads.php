<?php

namespace App\Services\Crm\Concerns;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Lead;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Reporting\LeadMilestones;
use App\Support\Crm\LeadOrigin;
use App\Support\CustomerEngines;
use App\Support\Reporting\CrmMetricDefinitions;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Lead summaries and analytics for the CRM pages.
 *
 * Part of {@see CrmLeadService}: split out by section
 * only; it uses the service's constants, properties and helpers.
 */
trait SummarizesLeads
{
    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    /**
     * The kanban board in one request: every stage's real total and GBP value
     * under the active filters, plus its first page of cards. Further cards
     * come from the list endpoint with status + page, in the same order.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function board(User $user, array $filters, int $perStage): array
    {
        $this->ensureDefaults();
        $filters = Arr::except($filters, ['uncategorized', 'page', 'per_page']);
        $labels = $this->labels()->orderBy('sort_order')->get();

        if (filled($filters['status'] ?? null) && $filters['status'] !== 'all') {
            $labels = $labels->where('slug', $filters['status'])->values();
        } else {
            unset($filters['status']);
        }

        $totals = $this->filter($user, $filters)->reorder()->toBase()
            ->selectRaw('status, budget_currency, COUNT(*) as aggregate, SUM(budget_amount) as budget')
            ->groupBy('status', 'budget_currency')->get();
        $counts = $totals->groupBy('status')->map(fn ($rows) => (int) $rows->sum('aggregate'));
        $values = $totals->groupBy('status')->map(fn ($rows) => round($rows->sum(
            fn ($r) => CustomerEngines::toGbp($r->budget !== null ? (float) $r->budget : null, $r->budget_currency)
        ), 2));

        return [
            'total' => (int) $counts->sum(),
            'per_stage' => $perStage,
            'stages' => $labels->map(fn (CrmLabel $l) => [
                'status' => $l->slug, 'name' => $l->name, 'color' => $l->color,
                'count' => (int) ($counts[$l->slug] ?? 0),
                'value_gbp' => (float) ($values[$l->slug] ?? 0),
                'items' => ($counts[$l->slug] ?? 0) === 0 ? [] : $this->applySort($this->filter($user, $filters + ['status' => $l->slug]), $filters['sort'] ?? null)
                    ->limit($perStage)->get()->map(fn (CrmLead $lead) => $this->serialize($lead))->values()->all(),
            ])->values()->all(),
            'uncategorized' => (int) $counts->except($labels->pluck('slug')->all())->sum(),
        ];
    }

    /** SQL for the date a lead really arrived (falls back to created_at before the milestone migration). */
    private function acquiredColumn(): string
    {
        return LeadMilestones::ready() ? 'COALESCE(acquired_at, created_at)' : 'created_at';
    }

    public function pipelineSummary(User $user, array $filters): array
    {
        $this->ensureDefaults();
        $filters = Arr::except($filters, ['status', 'uncategorized']);
        $counts = $this->filter($user, $filters)->reorder()->toBase()
            ->selectRaw('status, COUNT(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status');
        $labels = $this->labels()->orderBy('sort_order')->get();

        return [
            'total' => (int) $counts->sum(),
            'stages' => $labels->map(fn (CrmLabel $l) => [
                'status' => $l->slug, 'name' => $l->name, 'color' => $l->color, 'count' => (int) ($counts[$l->slug] ?? 0),
            ])->values()->all(),
            'uncategorized' => (int) $counts->except($labels->pluck('slug')->all())->sum(),
        ];
    }

    /**
     * The lead sources for the filter and the add/edit forms, with counts.
     *
     * @return array<string, mixed>
     */
    public function leadSources(User $user): array
    {
        $counts = $this->visibleLeads($user)->toBase()->selectRaw('origin, COUNT(*) as total')
            ->groupBy('origin')->pluck('total', 'origin');

        return [
            'groups' => collect(LeadOrigin::GROUPS)->map(fn ($label, $key) => [
                'key' => $key, 'label' => $label,
                'count' => (int) collect(LeadOrigin::ORIGINS)->filter(fn ($o) => $o['group'] === $key)
                    ->keys()->sum(fn ($origin) => (int) ($counts[$origin] ?? 0)),
            ])->values()->all(),
            'sources' => collect(LeadOrigin::options())->map(fn ($o) => $o + ['count' => (int) ($counts[$o['key']] ?? 0)])->all(),
        ];
    }

    /**
     * Factory23 leadsAnalytics: totals, week-over-week growth, Mon–Sun trend.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function leadsAnalytics(User $user, array $filters): array
    {
        $query = fn () => $this->filter($user, $filters)->reorder();
        $now = now();
        $weekStart = $now->copy()->startOfWeek();
        $elapsed = $weekStart->diffInSeconds($now);
        $lastWeekStart = $weekStart->copy()->subWeek();

        // Dated by when each lead really arrived, so an import of old website
        // records does not read as "new this week".
        $at = $this->acquiredColumn();
        $between = fn (Builder $q, Carbon $from, Carbon $to) => $q->whereRaw("$at >= ? AND $at <= ?", [$from->toDateTimeString(), $to->toDateTimeString()]);

        $thisWeek = $between($query(), $weekStart, $now)->count();
        $lastWeek = $between($query(), $lastWeekStart, $lastWeekStart->copy()->addSeconds($elapsed))->count();
        $growth = $lastWeek > 0 ? round(($thisWeek - $lastWeek) / $lastWeek * 100, 1) : ($thisWeek > 0 ? 100.0 : 0.0);

        $daily = $between($query(), $weekStart, $weekStart->copy()->endOfWeek())->toBase()
            ->selectRaw("$at as arrived_at")->get()
            ->groupBy(fn ($l) => Carbon::parse($l->arrived_at)->toDateString())->map->count();

        $trend = [];
        $highlight = null;
        $best = 0;
        for ($d = 0; $d < 7; $d++) {
            $date = $weekStart->copy()->addDays($d);
            $value = (int) ($daily[$date->toDateString()] ?? 0);
            $trend[] = ['day' => $date->format('D'), 'date' => $date->toDateString(), 'value' => $value];
            if ($value > $best) {
                $best = $value;
                $highlight = $date->format('D');
            }
        }

        $team = $query()->whereNotNull('created_by_user_id')->toBase();
        $top = (clone $team)->select('created_by_user_id')->selectRaw('COUNT(*) as total')
            ->groupBy('created_by_user_id')->orderByDesc('total')->orderBy('created_by_user_id')->first();
        $creator = $top ? User::query()->find($top->created_by_user_id) : null;

        return [
            'team_total' => $team->count(),
            'top_creator' => $creator ? [
                'id' => $creator->id, 'name' => $creator->name,
                'avatar_url' => $creator->avatarUrl(), 'total' => (int) $top->total,
            ] : null,
            'total_leads' => $query()->count(),
            'budget_total' => (float) $query()->sum('budget_amount'),
            'week_growth_percent' => abs($growth),
            'week_growth_direction' => $growth > 0 ? 'up' : ($growth < 0 ? 'down' : 'flat'),
            'daily_trend' => $trend,
            'month_new_leads' => $between($query(), $now->copy()->startOfMonth(), $now)->count(),
            'month_label' => $now->format('F'),
            'highlight_day' => $highlight,
            // Texts for the Pipeline page's ⓘ hints (they quote the current settings).
            'definitions' => CrmMetricDefinitions::all(),
        ];
    }

    public function leadsTrend(User $user, array $filters, string $period = 'week', ?string $date = null): array
    {
        unset($filters['created_from'], $filters['created_to']);

        $period = $period === 'month' ? 'month' : 'week';
        $anchor = $date !== null && $date !== ''
            ? Carbon::createFromFormat('Y-m-d', $date, (string) config('app.timezone'))->startOfDay()
            : now()->startOfDay();

        if ($period === 'month') {
            $start = $anchor->copy()->startOfMonth()->startOfDay();
            $end = $anchor->copy()->endOfMonth()->endOfDay();
        } else {
            $start = $anchor->copy()->startOfWeek(Carbon::MONDAY)->startOfDay();
            $end = $start->copy()->addDays(6)->endOfDay();
        }

        $query = $this->filter($user, $filters)->reorder()->toBase();
        $at = $this->acquiredColumn();
        $counts = (clone $query)
            ->whereRaw("$at BETWEEN ? AND ?", [$start->toDateTimeString(), $end->toDateTimeString()])
            ->selectRaw("DATE($at) as day, COUNT(*) as total")
            ->groupByRaw("DATE($at)")
            ->pluck('total', 'day');

        $weekdayLabels = [1 => 'Mon', 2 => 'Tues', 3 => 'Weds', 4 => 'Thurs', 5 => 'Fri', 6 => 'Sat', 0 => 'Sun'];
        $today = now()->startOfDay();
        $points = [];
        $total = 0;
        $highlightDate = null;
        $highlightValue = 0;

        for ($day = $start->copy(); $day->lte($end); $day->addDay()) {
            $key = $day->toDateString();
            $isFuture = $day->gt($today);
            $value = $isFuture ? 0 : (int) ($counts[$key] ?? 0);
            $total += $value;

            $points[] = [
                'date' => $key,
                'label' => $period === 'month' ? (string) $day->day : ($weekdayLabels[$day->dayOfWeek] ?? $day->format('D')),
                'value' => $value,
                'is_future' => $isFuture,
            ];

            if ($value > $highlightValue) {
                $highlightValue = $value;
                $highlightDate = $key;
            }
        }

        $earliest = (clone $query)->min(DB::raw($at));

        return [
            'period' => $period,
            'start' => $start->toDateString(),
            'end' => $end->toDateString(),
            'label' => $this->trendPeriodLabel($period, $start, $end),
            'points' => $points,
            'total' => $total,
            'highlight_date' => $highlightDate,
            'is_current' => $today->betweenIncluded($start, $end),
            'has_next' => $end->copy()->addDay()->startOfDay()->lte($today),
            'earliest_date' => $earliest !== null ? Carbon::parse((string) $earliest)->toDateString() : null,
        ];
    }

    /** "17 to 23 Nov 2026", "28 Sep to 4 Oct 2026", "29 Dec 2025 to 4 Jan 2026", "October 2026". */
    private function trendPeriodLabel(string $period, Carbon $start, Carbon $end): string
    {
        if ($period === 'month') {
            return $start->format('F Y');
        }

        if ($start->year !== $end->year) {
            return $start->format('j M Y').' to '.$end->format('j M Y');
        }

        if ($start->month !== $end->month) {
            return $start->format('j M').' to '.$end->format('j M Y');
        }

        return $start->format('j').' to '.$end->format('j M Y');
    }

    /**
     * @return array<string, mixed>
     */
    public function agentUploadsOverview(User $user): array
    {
        $query = fn () => $this->filter($user, ['source' => 'agent_upload'])->reorder();
        $top = $query()->toBase()->select('created_by_user_id')->selectRaw('COUNT(*) as total')
            ->whereNotNull('created_by_user_id')->groupBy('created_by_user_id')->orderByDesc('total')->first();
        $agent = $top ? User::query()->find($top->created_by_user_id) : null;

        return [
            'total_uploaded_leads' => $query()->count(),
            'top_agent' => $agent ? [
                'id' => $agent->id, 'name' => $agent->name, 'email' => $agent->email,
                'avatar_url' => $agent->avatarUrl(), 'total_uploads' => (int) $top->total,
            ] : null,
            'recent_leads' => $query()->with('creator')->latest('id')->limit(5)->get()->map(fn (CrmLead $l) => [
                'id' => $l->id, 'name' => $l->name, 'status' => $l->status, 'source' => $l->source,
                'created_at' => $l->created_at?->toIso8601String(), 'creator' => $this->actor($l->creator),
            ])->all(),
            'source_filter' => 'agent_upload',
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function assignees(): array
    {
        return User::query()->where('status', User::STATUS_ACTIVE)->orderBy('name')->get()
            ->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email,
                'role' => match ($u->primaryRole()) {
                    Roles::ADMIN => 'owner', Roles::SUPERVISOR => 'admin', default => 'agent',
                },
            ])->all();
    }
}
