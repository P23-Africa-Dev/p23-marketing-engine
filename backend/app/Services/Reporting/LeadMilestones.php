<?php

namespace App\Services\Reporting;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The dates a lead reached each Conversion Funnel stage, kept on the lead so
 * every report counts the same way:
 *
 * - acquired_at: when the person first contacted P23 (the original website
 *   submission or booking, not the date it was imported into the CRM).
 * - engaged_at: the first two-way contact. A call, email, WhatsApp message or
 *   meeting logged by the team, an email or WhatsApp exchanged with the lead,
 *   or the lead moved past the first stage.
 * - qualified_at: the lead first reached the Qualified stage or any later
 *   stage (won included).
 * - converted_at: won (already on the lead).
 *
 * Milestones are only ever set once: moving a lead back does not erase them.
 */
class LeadMilestones
{
    /** Activity types the team logs when they actually reach the lead. */
    public const ENGAGING_ACTIVITY_TYPES = ['call', 'email', 'whatsapp', 'meeting'];

    private static bool $ready = false;

    /** @var array<int, array{qualifying: list<string>, engaging: list<string>}> */
    private array $stageSets = [];

    /** The milestone columns exist (false only while older migrations run). */
    public static function ready(): bool
    {
        return self::$ready = self::$ready || Schema::hasColumn('crm_leads', 'acquired_at');
    }

    /**
     * Called by CrmLead::saving when a lead is created or its stage changes.
     */
    public function applyStage(CrmLead $lead, ?CrmLabel $label): void
    {
        $lead->acquired_at ??= now();
        if (! $label || $label->is_lost) {
            return;
        }
        $at = $label->is_won ? ($lead->converted_at ?? now()) : now();
        $sets = $this->stageSets((int) $lead->organization_id);

        if ($label->is_won || in_array($label->slug, $sets['qualifying'], true)) {
            $lead->qualified_at ??= $at;
            $lead->engaged_at ??= $at;
        } elseif (in_array($label->slug, $sets['engaging'], true)) {
            $lead->engaged_at ??= $at;
        }
    }

    /** First two-way contact; earlier evidence wins, later evidence is ignored. */
    public function markEngaged(?int $leadId, mixed $at = null): void
    {
        if (! $leadId || ! self::ready()) {
            return;
        }
        $at = $at ? Carbon::parse($at) : now();
        DB::table('crm_leads')->where('id', $leadId)
            ->where(fn ($q) => $q->whereNull('engaged_at')->orWhere('engaged_at', '>', $at))
            ->update(['engaged_at' => $at]);
    }

    /**
     * Stage slugs that count as Qualified (the "qualified" stage and every
     * later, non-lost stage) and as Engaged (any stage after the first).
     *
     * @return array{qualifying: list<string>, engaging: list<string>}
     */
    public function stageSets(int $organizationId): array
    {
        if (isset($this->stageSets[$organizationId])) {
            return $this->stageSets[$organizationId];
        }
        $labels = CrmLabel::query()->where('organization_id', $organizationId)->orderBy('sort_order')->orderBy('id')->get();
        $threshold = $labels->firstWhere('slug', 'qualified')?->sort_order;
        $open = $labels->reject(fn (CrmLabel $l) => $l->is_lost);

        $qualifying = $open->filter(fn (CrmLabel $l) => $l->is_won || ($threshold !== null && $l->sort_order >= $threshold));
        $engaging = $open->reject(fn (CrmLabel $l) => $l->is_default);

        return $this->stageSets[$organizationId] = [
            'qualifying' => $qualifying->pluck('slug')->values()->all(),
            'engaging' => $engaging->pluck('slug')->values()->all(),
        ];
    }

    public function forget(): void
    {
        $this->stageSets = [];
    }

    /**
     * Fill missing milestones from history (idempotent). Also moves
     * converted_at back to the start of the lead's engagement when intake
     * stamped the import time instead.
     *
     * @return array{leads: int, acquired: int, engaged: int, qualified: int, converted: int}
     */
    public function backfill(): array
    {
        $this->forget();
        $counts = ['leads' => 0, 'acquired' => 0, 'engaged' => 0, 'qualified' => 0, 'converted' => 0];

        DB::table('crm_leads')->orderBy('id')
            ->select(['id', 'organization_id', 'status', 'created_at', 'stage_entered_at', 'converted_at', 'acquired_at', 'engaged_at', 'qualified_at'])
            ->chunkById(500, function (Collection $leads) use (&$counts) {
                $ids = $leads->pluck('id')->all();
                $activities = DB::table('crm_lead_activities')->whereIn('crm_lead_id', $ids)
                    ->get(['crm_lead_id', 'type', 'created_by_user_id', 'happened_at', 'created_at', 'meta'])
                    ->groupBy('crm_lead_id');
                $emails = DB::table('crm_email_messages')->whereIn('lead_id', $ids)->whereNull('deleted_at')
                    ->selectRaw('lead_id, MIN(COALESCE(sent_at, received_at, created_at)) as first_at')
                    ->groupBy('lead_id')->pluck('first_at', 'lead_id');
                $whatsapp = DB::table('whatsapp_messages')->whereIn('crm_lead_id', $ids)
                    ->where(fn ($q) => $q->where('direction', 'in')->orWhereNotNull('sent_by_user_id'))
                    ->selectRaw('crm_lead_id, MIN(created_at) as first_at')
                    ->groupBy('crm_lead_id')->pluck('first_at', 'crm_lead_id');
                $engagementStarts = DB::table('customer_engagements')->whereIn('crm_lead_id', $ids)->whereNull('deleted_at')
                    ->whereNotNull('starts_at')->pluck('starts_at', 'crm_lead_id');

                foreach ($leads as $lead) {
                    $counts['leads']++;
                    $sets = $this->stageSets((int) $lead->organization_id);
                    $acts = $activities->get($lead->id, collect());
                    $min = fn (iterable $dates) => collect($dates)->filter()->map(fn ($d) => Carbon::parse($d))->sort()->first();
                    $update = [];

                    $converted = $lead->converted_at ? Carbon::parse($lead->converted_at) : null;
                    $started = isset($engagementStarts[$lead->id]) ? Carbon::parse($engagementStarts[$lead->id]) : null;
                    if ($converted && $started && $started->lt($converted)) {
                        $converted = $started;
                        $update['converted_at'] = $started;
                        $counts['converted']++;
                    }

                    $acquired = $lead->acquired_at ? Carbon::parse($lead->acquired_at) : null;
                    if (! $acquired) {
                        $acquired = $min(array_merge(
                            [$lead->created_at],
                            $acts->where('type', 'enquiry')->pluck('happened_at')->all(),
                        ));
                        $update['acquired_at'] = $acquired;
                        $counts['acquired']++;
                    }

                    $stageTo = fn (array $slugs) => $acts->where('type', 'stage_change')
                        ->filter(fn ($a) => in_array(json_decode((string) $a->meta, true)['to'] ?? null, $slugs, true))
                        ->map(fn ($a) => $a->happened_at ?? $a->created_at)->all();
                    $currentIn = fn (array $slugs) => in_array($lead->status, $slugs, true) ? ($lead->stage_entered_at ?? $lead->created_at) : null;
                    $clamp = fn (?Carbon $d) => $d && $acquired && $d->lt($acquired) ? $acquired : $d;

                    if (! $lead->qualified_at) {
                        $qualified = $clamp($min(array_merge($stageTo($sets['qualifying']), [$currentIn($sets['qualifying']), $converted])));
                        if ($qualified) {
                            $update['qualified_at'] = $qualified;
                            $counts['qualified']++;
                        }
                    }

                    if (! $lead->engaged_at) {
                        $engaged = $clamp($min(array_merge(
                            $acts->whereNotNull('created_by_user_id')->whereIn('type', self::ENGAGING_ACTIVITY_TYPES)
                                ->map(fn ($a) => $a->happened_at ?? $a->created_at)->all(),
                            $stageTo($sets['engaging']),
                            [$currentIn($sets['engaging']), $emails[$lead->id] ?? null, $whatsapp[$lead->id] ?? null,
                                $update['qualified_at'] ?? $lead->qualified_at, $converted],
                        )));
                        if ($engaged) {
                            $update['engaged_at'] = $engaged;
                            $counts['engaged']++;
                        }
                    }

                    if ($update !== []) {
                        DB::table('crm_leads')->where('id', $lead->id)->update($update);
                    }
                }
            });

        return $counts;
    }
}
