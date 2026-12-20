<?php

namespace App\Services\Customers;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmPipeline;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Models\Customers\LegacyLink;
use App\Models\Legacy\LegacyBrnSubmission;
use App\Models\Legacy\LegacyConsultationApplication;
use App\Models\Legacy\LegacyConsultationPayment;
use App\Models\Legacy\LegacyContactDraft;
use App\Models\Legacy\LegacyContactSubmission;
use App\Models\Legacy\LegacyEvent;
use App\Models\Legacy\LegacyEventFeedback;
use App\Models\Legacy\LegacyModel;
use App\Models\Legacy\LegacyPlaybookDownload;
use App\Models\Legacy\LegacyQuizDraft;
use App\Models\Legacy\LegacyQuizSubmission;
use App\Models\Legacy\LegacySalesBookDownload;
use App\Models\Legacy\LegacyScheduledSession;
use App\Models\Legacy\LegacySeat;
use App\Models\Legacy\LegacyUltimateFundingDownload;
use App\Models\Organization;
use App\Models\User;
use App\Notifications\NewWebsiteLeadNotification;
use App\Services\Crm\CrmLeadService;
use App\Services\Notification\OperationalAlerts;
use App\Services\WhatsApp\WhatsAppLeadGreeter;
use App\Support\Crm\LeadOrigin;
use App\Support\OrgContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Brings the old P23 Africa website's records into the sales system. The
 * legacy_* mirror stays read-only; legacy_links records where each record went.
 *
 *  intent     contact forms, readiness assessments, consultation
 *             applications, pending BRN                              → CRM lead
 *  purchase   paid consultation, approved BRN                       → customer + engagement
 *  signal     event seats/feedback, ebook downloads by customers    → customer timeline (health)
 *
 * Unfinished assessments and contact forms become a lead only once abandoned
 * (see unfinishedForm). Page visits, clicks and IP / user-agent / keystroke
 * data are never copied. Every mapper is idempotent: re-running it changes nothing.
 */
class LegacyIntakeService
{
    /** @var array<string, class-string<LegacyModel>> */
    public const MODELS = [
        'contact_submissions' => LegacyContactSubmission::class,
        'consultation_applications' => LegacyConsultationApplication::class,
        'consultation_payments' => LegacyConsultationPayment::class,
        'scheduled_sessions' => LegacyScheduledSession::class,
        'brn_submissions' => LegacyBrnSubmission::class,
        'quiz_submissions' => LegacyQuizSubmission::class,
        'quiz_drafts' => LegacyQuizDraft::class,
        'contact_drafts' => LegacyContactDraft::class,
        'ultimate_funding_downloads' => LegacyUltimateFundingDownload::class,
        'seats' => LegacySeat::class,
        'event_feedback' => LegacyEventFeedback::class,
        'playbook_downloads' => LegacyPlaybookDownload::class,
        'sales_book_downloads' => LegacySalesBookDownload::class,
    ];

    /** Capture method of leads made from abandoned website forms. */
    public const UNFINISHED_CAPTURE = 'website_form_draft';

    private bool $dryRun = false;

    /** Email the assigned rep about new leads (off for historical backfills). */
    private bool $notify = true;

    private Organization $org;

    public function __construct(
        private readonly CustomerConversionService $conversion,
        private readonly CustomerHealthService $health,
        private readonly CustomerMatcher $matcher,
        private readonly AutomationEventRecorder $events,
        private readonly WebsiteLeadAssigner $assigner,
        private readonly WhatsAppLeadGreeter $greeter,
    ) {}

    /**
     * @return list<string>
     */
    public function enabledResources(): array
    {
        if (! config('customers.intake.enabled', true)) {
            return [];
        }

        return array_values(array_intersect((array) config('customers.intake.resources', []), array_keys(self::MODELS)));
    }

    /**
     * @param  list<int>|null  $legacyIds  null = every row (optionally since a date)
     * @param  bool  $notify  email reps about new leads (live intake); false for backfills
     * @return array<string, int> outcome counts
     */
    public function process(string $resource, ?array $legacyIds = null, ?Carbon $since = null, bool $dryRun = false, bool $notify = true): array
    {
        if (! $notify && ! OperationalAlerts::isMuted()) {
            // Backfills bring in history: no "turned hot" alerts for it.
            return OperationalAlerts::muted(fn () => $this->process($resource, $legacyIds, $since, $dryRun, false));
        }
        $this->notify = $notify;
        if (! in_array($resource, $this->enabledResources(), true)) {
            return [];
        }

        $model = self::MODELS[$resource];
        $counts = [];
        $previousOrg = OrgContext::get();
        $this->org = OrgContext::workspace();
        OrgContext::set($this->org);
        $this->dryRun = $dryRun;

        try {
            $query = $model::query()
                ->when($legacyIds !== null, fn ($q) => $q->whereIn('legacy_id', $legacyIds))
                ->when($since, fn ($q) => $q->where(fn ($w) => $w->where('legacy_created_at', '>=', $since)->orWhere('legacy_updated_at', '>=', $since)))
                ->orderBy('legacy_id');

            $query->chunkById(200, function ($records) use ($resource, &$counts) {
                foreach ($records as $record) {
                    try {
                        $outcome = $this->dryRun
                            ? $this->preview($resource, $record)
                            : DB::transaction(fn () => $this->handle($resource, $record));
                    } catch (Throwable $e) {
                        $outcome = 'failed';
                        Log::warning('Legacy intake failed', ['resource' => $resource, 'legacy_id' => $record->legacy_id, 'error' => $e->getMessage()]);
                    }
                    $counts[$outcome] = ($counts[$outcome] ?? 0) + 1;
                }
            });
        } finally {
            OrgContext::set($previousOrg);
            $this->dryRun = false;
        }

        return $counts;
    }

    private function handle(string $resource, LegacyModel $record): string
    {
        return match ($resource) {
            'contact_submissions' => $this->contact($record),
            'consultation_applications' => $this->consultationApplication($record),
            'consultation_payments' => $this->consultationPayment($record),
            'scheduled_sessions' => $this->scheduledSession($record),
            'brn_submissions' => $this->brn($record),
            'quiz_submissions' => $this->readinessAssessment($record),
            'quiz_drafts', 'contact_drafts' => $this->unfinishedForm($resource, $record),
            'ultimate_funding_downloads' => $this->fundingDirectory($record),
            'seats' => $this->seat($record),
            'event_feedback' => $this->feedback($record),
            'playbook_downloads', 'sales_book_downloads' => $this->download($resource, $record),
            default => 'skipped',
        };
    }

    /**
     * What processing would do, without writing.
     */
    private function preview(string $resource, LegacyModel $record): string
    {
        $link = $this->link($resource, $record->legacy_id);

        return match ($resource) {
            'contact_submissions' => $record->status !== 'submitted' ? 'skipped' : ($link ? 'unchanged' : 'would_create_lead'),
            'consultation_applications' => in_array($record->status, [null, 'draft'], true) ? 'skipped' : ($link ? 'unchanged' : 'would_link_lead'),
            'consultation_payments' => $record->status !== 'successful' ? 'skipped' : ($link ? 'unchanged' : 'would_create_customer'),
            'brn_submissions' => $record->status === 'approved' && $record->tier
                ? ($link?->customer_engagement_id ? 'unchanged' : 'would_create_customer')
                : ($record->status === 'declined' ? 'skipped' : ($link ? 'unchanged' : 'would_create_lead')),
            'quiz_submissions' => blank($record->email) ? 'skipped' : ($link ? 'unchanged' : 'would_create_lead'),
            'quiz_drafts', 'contact_drafts' => $link ? 'unchanged' : ($this->abandoned($record) && ! $this->finishedLater($resource, $record) ? 'would_create_lead' : 'waiting'),
            'ultimate_funding_downloads' => ! $record->payment_completed ? 'skipped' : ($link ? 'unchanged' : 'would_create_lead'),
            'seats' => blank($record->email) ? 'skipped' : ($this->contactByEmail($record->email)
                ? ($link ? 'unchanged' : 'would_add_signal')
                : ($link?->crm_lead_id ? 'unchanged' : 'would_create_or_merge_lead')),
            default => $this->contactByEmail($record->email ?? $record->sender_email ?? null) ? ($link ? 'unchanged' : 'would_add_signal') : 'skipped',
        };
    }

    // -----------------------------------------------------------------
    // Intent → CRM leads
    // -----------------------------------------------------------------

    private function contact(LegacyContactSubmission $c): string
    {
        if ($c->status !== 'submitted' || blank($c->email)) {
            return $this->skip('contact_submissions', $c->legacy_id, 'draft or no email');
        }

        $pd = is_array($c->project_details) ? $c->project_details : [];
        $budget = $c->budget_range !== null ? (float) $c->budget_range : null;
        $routes = (array) config('customers.intake.budget_routes');
        [$priority, $hot, $route] = match (true) {
            $budget !== null && $budget > (float) $routes['discovery_above'] => ['high', true, 'discovery'],
            $budget !== null && $budget >= (float) $routes['consultation_from'] => ['medium', false, 'consultation'],
            default => ['low', false, 'resources'],
        };
        $markets = array_values(array_filter((array) ($pd['expansion_markets'] ?? [])));
        $services = array_values(array_filter((array) $c->services));

        [$lead, $outcome] = $this->intakeLead('contact_submissions', $c->legacy_id, [
            'name' => $c->name ?: Str::before((string) $c->email, '@'),
            'email' => $c->email,
            'phone' => $this->phone($c->country_code, $c->phone),
            'company_name' => $c->company_name,
            'website' => $pd['company_website'] ?? null,
            'position' => $pd['role'] ?? null,
            'industry' => $pd['industry'] ?? null,
            'location' => $markets !== [] ? implode(', ', array_slice($markets, 0, 3)) : null,
            'source' => 'website',
            'capture_method' => 'website_form',
            'channel' => 'website',
            'priority' => $priority,
            'is_hot' => $hot,
            'hot_trigger_reason' => $hot ? 'Discovery-call budget (over £'.number_format((float) $routes['discovery_above']).')' : null,
            'budget_amount' => $budget,
            'budget_currency' => $pd['budget_currency'] ?? 'GBP',
            'engine' => 'b2b_market_entry',
            'summary' => Str::limit(trim((string) ($pd['business_description'] ?? $c->message)), 4900, ''),
            'meta' => array_filter([
                'legacy' => ['resource' => 'contact_submissions', 'id' => $c->legacy_id],
                'interests' => $services,
                'expansion_markets' => $markets,
                'start_timeline' => $pd['start_timeline'] ?? null,
                'referral_source' => $pd['referral_source'] ?? null,
                'budget_route' => $route,
                'additional_notes' => $pd['additional_notes'] ?? null,
            ], fn ($v) => $v !== null && $v !== []),
        ], [
            'title' => 'Website enquiry received',
            'description' => trim(implode(' · ', array_filter([
                $services !== [] ? implode(', ', $services) : null,
                $budget !== null ? 'Budget £'.number_format($budget) : null,
                $pd['start_timeline'] ?? null,
            ]))),
            'happened_at' => $c->submitted_at ?? $c->legacy_created_at,
        ]);

        $discovery = $pd['discovery_request'] ?? null;
        if (is_array($discovery) && ! empty($discovery['preferred_date'])) {
            $due = Carbon::parse(substr((string) $discovery['preferred_date'], 0, 10).' '.substr((string) ($discovery['preferred_time'] ?? '09:00'), 0, 5));
            $this->leadActivity($lead, 'contact_submissions:'.$c->legacy_id.':discovery', [
                'type' => 'follow_up',
                'title' => 'Discovery call '.(($discovery['status'] ?? '') === 'scheduled' ? 'scheduled' : 'requested'),
                'description' => $due->format('j M Y, H:i').' '.($discovery['timezone'] ?? '').(! empty($discovery['meet_link']) ? ' · '.$discovery['meet_link'] : ''),
                'happened_at' => $c->submitted_at ?? now(),
                'due_at' => $due,
            ]);
        }

        return $outcome;
    }

    /**
     * A finished African Market Entry Readiness Assessment. The tier sets the
     * priority (the readier the company, the closer it is to buying market
     * entry work); the score, tier and biggest risk go on the lead as
     * meta.readiness_assessment (latest assessment wins) and in the activity.
     */
    private function readinessAssessment(LegacyQuizSubmission $q): string
    {
        if (blank($q->email)) {
            return $this->skip('quiz_submissions', $q->legacy_id, 'no email');
        }

        $markets = $q->markets();
        $score = $q->scoreLabel();
        $tier = $q->tier_name ?: (LegacyQuizSubmission::TIERS[$q->tier_id] ?? null);
        // Settings → Business rules → Website lead intake.
        $tierId = (string) $q->tier_id;
        $priority = in_array($tierId, (array) config('customers.intake.assessment_high_tiers', []), true)
            ? 'high' : ($tierId === 'tier1' || $tierId === '' ? 'low' : 'medium');
        $hot = in_array($tierId, (array) config('customers.intake.assessment_hot_tiers', []), true);
        $headline = trim(implode(' · ', array_filter([
            $score ? 'Score '.$score : null,
            $tier,
            $q->biggest_risk_category ? 'Biggest risk: '.$q->biggest_risk_category : null,
        ])));

        [$lead, $outcome] = $this->intakeLead('quiz_submissions', $q->legacy_id, [
            'name' => $q->full_name ?: Str::before((string) $q->email, '@'),
            'email' => $q->email,
            'phone' => filled($q->phone) ? trim((string) $q->phone) : null,
            'company_name' => $q->company_name,
            'website' => $q->website,
            'position' => $q->role,
            'industry' => $q->industry,
            'location' => $markets !== [] ? implode(', ', array_slice($markets, 0, 3)) : null,
            'source' => 'website',
            'capture_method' => 'quiz_form',
            'channel' => 'website',
            'priority' => $priority,
            'is_hot' => $hot,
            'hot_trigger_reason' => $hot ? 'Readiness assessment: '.($tier ?? 'top tier').($score ? ' ('.$score.')' : '') : null,
            'engine' => 'b2b_market_entry',
            'summary' => Str::limit(trim(implode("\n\n", array_filter([
                $headline !== '' ? 'Readiness assessment: '.$headline.'.' : null,
                $q->expansion_plans ? trim((string) $q->expansion_plans) : null,
            ]))), 4900, ''),
            'meta' => array_filter([
                'legacy' => ['resource' => 'quiz_submissions', 'id' => $q->legacy_id],
                'expansion_markets' => $markets,
                'readiness_assessment' => $this->assessmentMeta($q),
            ], fn ($v) => $v !== null && $v !== []),
        ], [
            'title' => 'Readiness assessment completed',
            'description' => $headline !== '' ? $headline : null,
            'happened_at' => $q->legacy_created_at,
        ]);

        // A lead that already existed (another form, an earlier assessment) still
        // shows the latest assessment, without touching what a rep has edited.
        $meta = (array) $lead->meta;
        $current = $meta['readiness_assessment'] ?? null;
        $incoming = $this->assessmentMeta($q);
        if (! is_array($current) || (string) ($current['submitted_at'] ?? '') <= (string) ($incoming['submitted_at'] ?? '')) {
            if ($current != $incoming) {
                $meta['readiness_assessment'] = $incoming;
                $lead->forceFill(['meta' => $meta])->saveQuietly();
            }
        }

        return $outcome;
    }

    /**
     * @return array<string, mixed>
     */
    private function assessmentMeta(LegacyQuizSubmission $q): array
    {
        return [
            'legacy_id' => $q->legacy_id,
            'total_score' => $q->total_score,
            'max_score' => $q->max_score,
            'percentage' => $q->percentage,
            'tier_id' => $q->tier_id,
            'tier_name' => $q->tier_name,
            'biggest_risk_category' => $q->biggest_risk_category,
            'cat5_na' => (bool) $q->cat5_na,
            'submitted_at' => $q->legacy_created_at?->toIso8601String(),
        ];
    }

    private function consultationApplication(LegacyConsultationApplication $a): string
    {
        if (in_array($a->status, [null, '', 'draft'], true) || blank($a->email)) {
            return $this->skip('consultation_applications', $a->legacy_id, 'draft or no email');
        }

        $lead = $this->leadForConsultation($a);
        $stage = match ($a->status) {
            'payment_assistance' => 'Payment assistance requested',
            'paid' => 'Consultation paid',
            'scheduled' => 'Consultation scheduled',
            'completed' => 'Consultation completed',
            'cancelled' => 'Consultation cancelled',
            default => 'Consultation application submitted',
        };

        if ($lead) {
            $this->leadActivity($lead, 'consultation_applications:'.$a->legacy_id.':'.$a->status, [
                'type' => 'enquiry',
                'title' => $stage,
                'description' => Str::limit(trim(implode(' · ', array_filter([
                    implode(', ', (array) $a->selected_goals),
                    implode(', ', (array) $a->selected_challenges),
                ]))), 500, ''),
                'happened_at' => $a->legacy_updated_at ?? now(),
            ]);
            $this->ensureOwner($lead);
            $this->writeLink('consultation_applications', $a->legacy_id, ['crm_lead_id' => $lead->id, 'outcome' => 'merged']);

            return 'merged';
        }

        [, $outcome] = $this->intakeLead('consultation_applications', $a->legacy_id, [
            'name' => $a->name ?: Str::before((string) $a->email, '@'),
            'email' => $a->email,
            'phone' => $a->phone,
            'company_name' => $a->company,
            'website' => $a->website_or_handle,
            'industry' => $a->industry,
            'source' => 'website',
            'capture_method' => 'consultation_form',
            'channel' => 'website',
            'priority' => 'medium',
            'engine' => 'paid_programmes',
            'summary' => Str::limit((string) $a->business_description, 4900, ''),
            'meta' => [
                'legacy' => ['resource' => 'consultation_applications', 'id' => $a->legacy_id],
                'interests' => array_values((array) $a->selected_goals),
                'challenges' => array_values((array) $a->selected_challenges),
            ],
        ], ['title' => $stage, 'happened_at' => $a->submitted_at ?? $a->legacy_created_at]);

        return $outcome;
    }

    private function fundingDirectory(LegacyUltimateFundingDownload $d): string
    {
        if (! $d->payment_completed || blank($d->email)) {
            return $this->skip('ultimate_funding_downloads', $d->legacy_id, 'not paid');
        }

        $contact = $this->contactByEmail($d->email);
        if ($contact || config('customers.intake.funding_directory_creates_customer')) {
            $customer = $contact?->customer ?? $this->conversion->findOrCreateCustomer($this->org->id, [
                'name' => $d->company ?: $d->name, 'email' => $d->email, 'country' => $d->country,
                'customer_since' => $d->payment_date ?? $d->legacy_created_at,
            ]);
            $this->conversion->addContacts($customer, [['name' => $d->name, 'email' => $d->email]], 'legacy');
            $engagement = $this->purchase($customer, [
                'engine' => 'paid_programmes',
                'product_name' => 'Ultimate Funding Directory',
                'value' => (float) ($d->amount_paid ?: 50),
                'currency' => 'USD',
                'starts_at' => $d->payment_date ?? $d->legacy_created_at,
                'source' => 'legacy_funding',
                'source_ref' => 'funding:'.$d->legacy_id,
            ], 'Bought the Ultimate Funding Directory');
            $this->writeLink('ultimate_funding_downloads', $d->legacy_id, ['customer_id' => $customer->id, 'customer_engagement_id' => $engagement->id, 'outcome' => 'created']);

            return 'customer';
        }

        [, $outcome] = $this->intakeLead('ultimate_funding_downloads', $d->legacy_id, [
            'name' => $d->name ?: Str::before((string) $d->email, '@'),
            'email' => $d->email,
            'company_name' => $d->company,
            'location' => $d->country,
            'source' => 'funding_directory',
            'capture_method' => 'website_purchase',
            'channel' => 'website',
            'priority' => 'medium',
            'engine' => 'paid_programmes',
            'summary' => 'Bought the Ultimate Funding Directory ($'.number_format((float) ($d->amount_paid ?: 50)).'). Warm lead for a paid consultation or programme.',
            'meta' => ['legacy' => ['resource' => 'ultimate_funding_downloads', 'id' => $d->legacy_id]],
        ], ['title' => 'Bought the Ultimate Funding Directory', 'happened_at' => $d->payment_date ?? $d->legacy_created_at]);

        return $outcome;
    }

    // -----------------------------------------------------------------
    // Purchases → customers
    // -----------------------------------------------------------------

    private function consultationPayment(LegacyConsultationPayment $p): string
    {
        if ($p->status !== 'successful') {
            return $this->skip('consultation_payments', $p->legacy_id, 'payment '.$p->status);
        }
        $application = LegacyConsultationApplication::query()->where('legacy_id', $p->consultation_application_id)->first();
        if (! $application || blank($application->email)) {
            return $this->skip('consultation_payments', $p->legacy_id, 'application missing');
        }

        $lead = $this->leadForConsultation($application);
        $customer = $this->conversion->findOrCreateCustomer($this->org->id, [
            'name' => $application->company ?: $application->name,
            'industry' => $application->industry,
            'website' => $application->website_or_handle,
            'email' => $application->email,
            'phone' => $application->phone,
            'owner_user_id' => $lead?->assigned_to_user_id,
            'customer_since' => $p->paid_at ?? $p->legacy_created_at,
        ], [$application->email]);
        $this->conversion->addContacts($customer, [[
            'name' => $application->name, 'email' => $application->email, 'phone' => $application->phone,
        ]], 'legacy');

        // A consultation-only lead closes as won with this purchase; a market-entry
        // lead stays open as the expansion opportunity ("land and expand").
        $closesLead = $lead && ($lead->engine ?? null) === 'paid_programmes' && ! $lead->converted_at;
        $engagement = $this->purchase($customer, [
            'crm_lead_id' => $closesLead ? $lead->id : null,
            'engine' => 'paid_programmes',
            'product_name' => 'Paid Strategy Consultation',
            'value' => (float) $p->amount,
            'currency' => $p->currency ?: 'GBP',
            'starts_at' => $p->paid_at ?? $p->legacy_created_at,
            'source' => 'legacy_consultation',
            'source_ref' => 'payment:'.$p->legacy_id,
            'meta' => ['payment_method' => $p->payment_method, 'legacy_application_id' => $application->legacy_id],
        ], 'Paid strategy consultation');

        if ($lead) {
            $lead->forceFill(['customer_id' => $customer->id])->saveQuietly();
            if ($closesLead) {
                $this->closeLeadAsWon($lead, $engagement->starts_at);
            }
        }
        $this->writeLink('consultation_payments', $p->legacy_id, [
            'crm_lead_id' => $lead?->id, 'customer_id' => $customer->id, 'customer_engagement_id' => $engagement->id, 'outcome' => 'created',
        ]);

        return 'customer';
    }

    private function brn(LegacyBrnSubmission $b): string
    {
        $name = $b->full_name ?: $b->name;
        if (blank($b->email)) {
            return $this->skip('brn_submissions', $b->legacy_id, 'no email');
        }

        if ($b->status === 'declined') {
            $link = $this->link('brn_submissions', $b->legacy_id);
            if ($link?->lead) {
                $this->leadActivity($link->lead, 'brn_submissions:'.$b->legacy_id.':declined', [
                    'type' => 'note', 'title' => 'NOEL54 application declined', 'happened_at' => $b->legacy_updated_at ?? now(),
                ]);
            }

            return $link ? 'unchanged' : $this->skip('brn_submissions', $b->legacy_id, 'declined');
        }

        [$lead, $outcome] = $this->intakeLead('brn_submissions', $b->legacy_id, [
            'name' => $name ?: Str::before((string) $b->email, '@'),
            'email' => $b->email,
            'phone' => $this->phone($b->country_code, $b->phone),
            'company_name' => $b->company_name,
            'website' => $b->website,
            'position' => $b->position,
            'industry' => $b->industry,
            'location' => $b->country,
            'source' => 'noel54',
            'capture_method' => 'brn_form',
            'channel' => 'website',
            'priority' => 'medium',
            'engine' => 'membership',
            'summary' => Str::limit(trim((string) ($b->goals ?: $b->offer_value)), 4900, ''),
            'meta' => array_filter([
                'legacy' => ['resource' => 'brn_submissions', 'id' => $b->legacy_id],
                'annual_revenue' => $b->annual_revenue,
                'number_of_employees' => $b->number_of_employees,
                'b2b_interest' => $b->b2b_interest,
            ], fn ($v) => $v !== null && $v !== ''),
        ], ['title' => 'NOEL54 membership application', 'happened_at' => $b->legacy_created_at]);

        if ($b->status !== 'approved' || blank($b->tier)) {
            return $outcome;
        }

        $tier = Str::lower((string) $b->tier);
        $customer = $this->conversion->findOrCreateCustomer($this->org->id, [
            'name' => $b->company_name ?: $name,
            'industry' => $b->industry,
            'country' => $b->country,
            'website' => $b->website,
            'email' => $b->email,
            'phone' => $b->phone,
            'owner_user_id' => $lead->assigned_to_user_id,
            'customer_since' => $b->legacy_updated_at ?? now(),
        ], [$b->email]);
        $this->conversion->addContacts($customer, [['name' => $name, 'email' => $b->email, 'phone' => $b->phone, 'role' => $b->position]], 'legacy');
        // A lead the team already won by hand has its engagement: give it the tier instead of adding a second one.
        $wonByHand = CustomerEngagement::query()->where('crm_lead_id', $lead->id)->first();
        if ($wonByHand) {
            $wonByHand->forceFill([
                'tier' => $wonByHand->tier ?? $tier,
                'billing_type' => 'term',
                'ends_at' => $wonByHand->ends_at ?? ($wonByHand->starts_at ?? now())->copy()->addMonths(12),
            ])->save();
            $this->writeLink('brn_submissions', $b->legacy_id, [
                'crm_lead_id' => $lead->id, 'customer_id' => $wonByHand->customer_id, 'customer_engagement_id' => $wonByHand->id, 'outcome' => 'merged',
            ]);

            return 'merged';
        }

        $engagement = $this->purchase($customer, [
            'crm_lead_id' => $lead->converted_at ? null : $lead->id,
            'engine' => 'membership',
            'product_name' => 'NOEL54 '.ucfirst($tier).' membership',
            'tier' => $tier,
            'billing_type' => 'term',
            'value' => (float) (config('customers.membership_tiers')[$tier] ?? 0) ?: null,
            'currency' => 'USD',
            'starts_at' => $b->legacy_updated_at ?? now(),
            'source' => 'legacy_brn',
            'source_ref' => 'brn:'.$b->legacy_id,
        ], 'NOEL54 membership approved ('.ucfirst($tier).')');
        $lead->forceFill(['customer_id' => $customer->id])->saveQuietly();
        if (! $lead->converted_at) {
            $this->closeLeadAsWon($lead, $engagement->starts_at);
        }
        $this->writeLink('brn_submissions', $b->legacy_id, [
            'crm_lead_id' => $lead->id, 'customer_id' => $customer->id, 'customer_engagement_id' => $engagement->id, 'outcome' => 'created',
        ]);

        return 'customer';
    }

    // -----------------------------------------------------------------
    // Signals → customer timeline
    // -----------------------------------------------------------------

    private function scheduledSession(LegacyScheduledSession $s): string
    {
        $payment = LegacyLink::query()->where('legacy_resource', 'consultation_payments')
            ->whereIn('legacy_id', LegacyConsultationPayment::query()->where('consultation_application_id', $s->consultation_application_id)->pluck('legacy_id'))
            ->whereNotNull('customer_id')->first();
        if (! $payment?->customer) {
            return $this->skip('scheduled_sessions', $s->legacy_id, 'no customer yet');
        }
        $when = $s->session_date
            ? Carbon::parse(substr((string) $s->session_date, 0, 10).' '.substr((string) ($s->session_time ?: '09:00'), 0, 5))
            : ($s->legacy_created_at ?? now());

        return $this->signal('scheduled_sessions', $s->legacy_id, $payment->customer, [
            'type' => 'meeting',
            'title' => 'Strategy consultation session'.($s->status === 'cancelled' ? ' (cancelled)' : ''),
            'body' => trim($when->format('j M Y, H:i').' '.($s->timezone ?? '')),
            'happened_at' => $when->isFuture() ? now() : $when,
            'meta' => ['status' => $s->status, 'session_at' => $when->toIso8601String()],
        ]);
    }

    /**
     * An event seat booking: a customer's booking goes on their timeline; a
     * known lead gets the booking logged; anyone else becomes a new CRM lead
     * from Events (dated by the booking, so reports count it when it happened).
     */
    private function seat(LegacySeat $s): string
    {
        if (blank($s->email)) {
            return $this->skip('seats', $s->legacy_id, 'no email');
        }
        $event = LegacyEvent::query()->where('legacy_id', $s->event_id)->first();
        $title = 'Booked a seat: '.($event?->title ?? 'P23 event');
        $when = $s->legacy_created_at ?? now();
        $eventDate = $event?->event_date ? Carbon::parse($event->event_date)->format('j M Y') : null;

        $contact = $this->contactByEmail($s->email);
        if ($contact) {
            return $this->signal('seats', $s->legacy_id, $contact->customer, [
                'type' => 'event',
                'title' => $title,
                'body' => trim(($s->name ?: $contact->name).($eventDate ? ' · '.$eventDate : '')),
                'happened_at' => $when,
                'meta' => ['event_id' => $s->event_id],
            ]);
        }

        if ($this->link('seats', $s->legacy_id)?->crm_lead_id) {
            return 'unchanged';
        }
        $known = app(CrmLeadService::class)->findDuplicate(Str::lower(trim((string) $s->email)), null);
        if ($known) {
            $this->leadActivity($known, 'seats:'.$s->legacy_id, [
                'type' => 'enquiry', 'title' => $title, 'description' => $eventDate, 'happened_at' => $when,
            ]);
            $this->writeLink('seats', $s->legacy_id, ['crm_lead_id' => $known->id, 'outcome' => 'merged']);

            return 'merged';
        }

        [, $outcome] = $this->intakeLead('seats', $s->legacy_id, [
            'name' => $s->name ?: Str::before((string) $s->email, '@'),
            'email' => $s->email,
            'phone' => $s->phone ?: null,
            'company_name' => $s->organization ?: null,
            'position' => $s->job_title ?: null,
            'industry' => $s->industry ?: null,
            'location' => $s->location ?: null,
            'source' => 'event',
            'capture_method' => 'event_seat',
            'channel' => 'website',
            'priority' => 'low',
            'summary' => Str::limit(trim((string) $s->expectations), 4900, '') ?: null,
            'meta' => array_filter([
                'legacy' => ['resource' => 'seats', 'id' => $s->legacy_id],
                'event' => array_filter(['id' => $s->event_id, 'title' => $event?->title, 'date' => $event?->event_date ? Carbon::parse($event->event_date)->toDateString() : null]),
                'referral_source' => $s->referral_source ?: null,
            ], fn ($v) => $v !== null && $v !== []),
        ], ['title' => $title, 'description' => $eventDate, 'happened_at' => $when]);

        return $outcome;
    }

    private function feedback(LegacyEventFeedback $f): string
    {
        $contact = $this->contactByEmail($f->email);
        if (! $contact) {
            return $this->skip('event_feedback', $f->legacy_id, 'not a customer contact');
        }
        $event = LegacyEvent::query()->where('legacy_id', $f->event_id)->first();
        $rating = is_numeric($f->rating) ? (float) $f->rating : null;

        return $this->signal('event_feedback', $f->legacy_id, $contact->customer, [
            'type' => 'feedback',
            'title' => 'Event feedback'.($rating !== null ? ': '.rtrim(rtrim(number_format($rating, 1), '0'), '.').'/5' : '').' · '.($event?->title ?? 'P23 event'),
            'body' => Str::limit((string) $f->comments, 300),
            'happened_at' => $f->legacy_created_at ?? now(),
            'meta' => ['rating' => $rating, 'event_id' => $f->event_id],
        ]);
    }

    private function download(string $resource, LegacyModel $d): string
    {
        $contact = $this->contactByEmail($d->email);
        if (! $contact) {
            return $this->skip($resource, $d->legacy_id, 'not a customer contact');
        }
        $title = $resource === 'playbook_downloads' ? "Founders' Playbook" : 'Sales Book';

        return $this->signal($resource, $d->legacy_id, $contact->customer, [
            'type' => 'content',
            'title' => 'Downloaded the '.$title,
            'body' => $d->name ?: $contact->name,
            'happened_at' => $d->legacy_created_at ?? now(),
        ]);
    }

    // -----------------------------------------------------------------
    // Building blocks
    // -----------------------------------------------------------------

    /**
     * Find or create the CRM lead for an intent record. Returns the lead and
     * the outcome: created (new lead), merged (existing lead or customer
     * expansion), or unchanged (already processed).
     *
     * @param  array<string, mixed>  $attributes
     * @param  array<string, mixed>  $activity  title, description?, happened_at
     * @return array{0: CrmLead, 1: string}
     */
    private function intakeLead(string $resource, int $legacyId, array $attributes, array $activity): array
    {
        $ref = $resource.':'.$legacyId;
        $link = $this->link($resource, $legacyId);
        if ($link?->lead) {
            // The same record re-sent (e.g. budget edited): only ever raise the urgency.
            $this->escalate($link->lead, $attributes);
            $this->ensureOwner($link->lead);

            return [$link->lead, 'unchanged'];
        }

        $crm = app(CrmLeadService::class);
        $crm->ensureDefaults();
        $attributes['email'] = filled($attributes['email'] ?? null) ? Str::lower(trim((string) $attributes['email'])) : null;
        $customer = $this->customerByEmail($attributes['email']);
        $lead = $crm->findDuplicate($attributes['email'], $attributes['phone'] ?? null);
        $outcome = 'merged';

        if ($lead) {
            $fill = [];
            foreach (['phone', 'company_name', 'website', 'position', 'industry', 'budget_amount', 'budget_currency', 'engine'] as $field) {
                if (blank($lead->{$field}) && filled($attributes[$field] ?? null)) {
                    $fill[$field] = $attributes[$field];
                }
            }
            if ($fill !== []) {
                $lead->forceFill($fill)->saveQuietly();
            }
            $this->escalate($lead, $attributes);
            // They finished a form they had abandoned: the lead takes the finished form's source.
            if ($lead->capture_method === self::UNFINISHED_CAPTURE && ($attributes['capture_method'] ?? null) !== self::UNFINISHED_CAPTURE) {
                $lead->forceFill([
                    'source' => $attributes['source'] ?? $lead->source,
                    'capture_method' => $attributes['capture_method'] ?? null,
                    'channel' => $attributes['channel'] ?? $lead->channel,
                    'origin' => LeadOrigin::resolve($attributes['source'] ?? $lead->source, $attributes['capture_method'] ?? null),
                ])->saveQuietly();
                $finishedDraft = true;
            }
            if (! $lead->assigned_to_user_id && ($owner = $customer?->owner_user_id ?? $this->assigner->next($this->org->id)?->id)) {
                $lead->forceFill(['assigned_to_user_id' => $owner])->saveQuietly();
            }
            $activity['title'] = (! empty($finishedDraft) ? 'Finished the form: ' : 'New website enquiry: ').$activity['title'];
        } else {
            $lead = new CrmLead;
            $lead->forceFill(array_merge($attributes, [
                'organization_id' => $this->org->id,
                'pipeline_id' => CrmPipeline::query()->where('organization_id', $this->org->id)
                    ->where('engine', $attributes['engine'] ?? null)->orderBy('sort_order')->value('id'),
                'customer_id' => $customer?->id,
                // An existing customer's enquiry goes to their account owner; others rotate.
                'assigned_to_user_id' => $customer?->owner_user_id ?? $this->assigner->next($this->org->id)?->id,
                'hot_triggered_at' => ($attributes['is_hot'] ?? false) ? now() : null,
                'last_activity_at' => $activity['happened_at'] ?? now(),
                // Reports date a lead by the original submission, not the import.
                'acquired_at' => $activity['happened_at'] ?? now(),
                'meta' => array_merge($attributes['meta'] ?? [], $customer ? ['customer_id' => $customer->id] : []),
            ]));
            $lead->save();
            $outcome = 'created';
        }

        $this->leadActivity($lead, $ref, array_merge(['type' => 'enquiry'], $activity));

        if ($customer && ! $lead->customer_id) {
            $lead->forceFill(['customer_id' => $customer->id])->saveQuietly();
        }
        if ($customer) {
            // The strongest upsell signal: an existing customer asking for more.
            $this->conversion->activity($customer, [
                'type' => 'enquiry',
                'title' => 'Customer submitted a new enquiry',
                'body' => trim(($attributes['name'] ?? '').' · '.($activity['description'] ?? $activity['title']), ' ·'),
                'happened_at' => $activity['happened_at'] ?? now(),
                'source' => 'legacy',
                'source_ref' => 'legacy:'.$ref,
                'meta' => ['crm_lead_id' => $lead->id],
            ]);
            $this->health->refresh($customer->fresh());
        }

        $this->writeLink($resource, $legacyId, ['crm_lead_id' => $lead->id, 'customer_id' => $customer?->id, 'outcome' => $outcome]);
        $happened = $activity['happened_at'] ?? null;
        // Only fresh enquiries page a rep; a re-synced old record is assigned silently.
        if (! $happened || Carbon::parse($happened)->gte(now()->subDays(7))) {
            $this->notifyAssignee($lead->fresh(), $resource);
            if ($this->notify) {
                // Welcome on WhatsApp (settings decide; never throws, sent after commit).
                $this->greeter->queueFor($lead, $resource, $legacyId, $happened);
            }
        }

        return [$lead, $outcome];
    }

    /**
     * Leads imported before assignment existed get an owner (silently): the
     * customer's account owner, else the next rep in the rotation.
     */
    private function ensureOwner(CrmLead $lead): void
    {
        if ($lead->assigned_to_user_id) {
            return;
        }
        $owner = $lead->customer?->owner_user_id ?? $this->assigner->next($this->org->id)?->id;
        if ($owner) {
            $lead->forceFill(['assigned_to_user_id' => $owner])->saveQuietly();
        }
    }

    private const PRIORITY_RANK = ['low' => 0, 'medium' => 1, 'high' => 2, 'urgent' => 3];

    /**
     * A repeat or edited enquiry can raise a lead's priority, budget and hot
     * flag, never lower them (the rep may have adjusted them by hand).
     *
     * @param  array<string, mixed>  $attributes
     */
    /**
     * Legacy ids of unfinished forms that are due to become leads: still in
     * progress, with an email, untouched for the abandon delay, not yet linked.
     *
     * @return list<int>
     */
    public function abandonedDraftIds(string $resource): array
    {
        if (! in_array($resource, ['quiz_drafts', 'contact_drafts'], true) || ! in_array($resource, $this->enabledResources(), true)) {
            return [];
        }
        $cutoff = now()->subHours(max(1, (int) config('customers.intake.draft_abandon_hours', 24)));

        return self::MODELS[$resource]::query()
            ->where('status', 'in_progress')
            ->whereNotNull('email')->where('email', '!=', '')
            ->whereRaw('COALESCE(last_activity_at, legacy_updated_at, legacy_created_at) <= ?', [$cutoff->format('Y-m-d H:i:s')])
            ->whereNotIn('legacy_id', LegacyLink::query()->where('legacy_resource', $resource)->select('legacy_id'))
            ->orderBy('legacy_id')->limit(500)->pluck('legacy_id')->map(fn ($id) => (int) $id)->all();
    }

    private function abandoned(LegacyModel $draft): bool
    {
        $last = $draft->last_activity_at ?? $draft->legacy_updated_at ?? $draft->legacy_created_at;

        return $draft->status === 'in_progress' && filled($draft->email)
            && $last !== null && $last->lte(now()->subHours(max(1, (int) config('customers.intake.draft_abandon_hours', 24))));
    }

    /** A finished form from the same visitor arrived after the draft started. */
    private function finishedLater(string $resource, LegacyModel $draft): bool
    {
        $email = Str::lower(trim((string) $draft->email));
        $since = $draft->legacy_created_at;

        if ($resource === 'quiz_drafts') {
            return LegacyQuizSubmission::query()
                ->where(fn ($q) => $q->when(filled($draft->draft_key), fn ($w) => $w->where('draft_key', $draft->draft_key))
                    ->orWhere(fn ($w) => $w->whereRaw('LOWER(email) = ?', [$email])
                        ->when($since, fn ($x) => $x->where('legacy_created_at', '>=', $since))))
                ->exists();
        }

        return LegacyContactSubmission::query()
            ->where(fn ($q) => $q->when($draft->contact_submission_id, fn ($w) => $w->where('legacy_id', $draft->contact_submission_id))
                ->orWhere(fn ($w) => $w->whereRaw('LOWER(email) = ?', [$email])->where('status', 'submitted')
                    ->when($since, fn ($x) => $x->where('legacy_created_at', '>=', $since))))
            ->exists();
    }

    /**
     * An unfinished readiness assessment or contact form. Mirrored as it is
     * saved; it becomes a low-priority lead ("Website · Unfinished form") only
     * once abandoned with an email and never finished. If the visitor finishes
     * later, the finished form merges into the same lead and upgrades its source.
     */
    private function unfinishedForm(string $resource, LegacyModel $draft): string
    {
        if ($this->link($resource, $draft->legacy_id)) {
            return 'unchanged';
        }
        if ($draft->status === 'submitted') {
            return $this->skip($resource, $draft->legacy_id, 'finished on the website');
        }
        if (! $this->abandoned($draft)) {
            return 'waiting';
        }
        if ($this->finishedLater($resource, $draft)) {
            return $this->skip($resource, $draft->legacy_id, 'finished on the website');
        }

        $isQuiz = $resource === 'quiz_drafts';
        $answers = (array) $draft->answers;
        $last = $draft->last_activity_at ?? $draft->legacy_updated_at ?? $draft->legacy_created_at;
        $steps = $isQuiz ? LegacyQuizDraft::TOTAL_STEPS : LegacyContactDraft::TOTAL_STEPS;
        $stopped = 'Stopped at step '.max(1, (int) $draft->reached_step).' of '.$steps;

        if ($isQuiz) {
            /** @var LegacyQuizDraft $draft */
            $profile = $draft->profile();
            $markets = array_values(array_filter(array_map('strval', (array) ($profile['target_markets'] ?? []))));
            $answered = $draft->answeredQuestions();
            $form = 'readiness assessment';
            $detail = $stopped.($answered > 0 ? ', '.$answered.' of 14 questions answered' : '');
            $attrs = [
                'name' => $draft->full_name ?: Str::before((string) $draft->email, '@'),
                'phone' => filled($draft->phone) ? trim((string) $draft->phone) : null,
                'company_name' => $draft->company_name,
                'website' => $profile['website'] ?? null,
                'position' => $profile['role'] ?? null,
                'industry' => $profile['industry'] ?? null,
                'location' => $markets !== [] ? implode(', ', array_slice($markets, 0, 3)) : null,
                'summary' => trim('Started the readiness assessment but did not finish ('.$detail.").\n\n".trim((string) ($profile['expansion_plans'] ?? ''))),
                'meta' => ['expansion_markets' => $markets],
            ];
        } else {
            /** @var LegacyContactDraft $draft */
            $lines = [];
            foreach (LegacyContactDraft::FIELD_LABELS as $field => $label) {
                $value = $answers[$field] ?? null;
                $value = is_array($value) ? implode(', ', array_filter(array_map('strval', $value))) : trim((string) $value);
                if ($value !== '') {
                    $lines[] = $label.': '.$value;
                }
            }
            $markets = array_values(array_filter((array) ($answers['expansion_markets'] ?? [])));
            $form = 'contact form';
            $detail = $stopped;
            $attrs = [
                'name' => $draft->name ?: Str::before((string) $draft->email, '@'),
                'phone' => $this->phone($draft->country_code, $draft->phone),
                'company_name' => $draft->company_name,
                'website' => $answers['company_website'] ?? null,
                'position' => $answers['role'] ?? null,
                'industry' => $answers['industry'] ?? null,
                'location' => $markets !== [] ? implode(', ', array_slice(array_map('strval', $markets), 0, 3)) : null,
                'summary' => trim('Started the contact form but did not send it ('.$detail.').'.($lines !== [] ? "\n\n".implode("\n", $lines) : '')),
                'meta' => [
                    'interests' => array_values(array_filter((array) ($answers['selected_services'] ?? []))),
                    'expansion_markets' => $markets,
                    'start_timeline' => $answers['start_timeline'] ?? null,
                    'budget_range' => $answers['budget_range'] ?? null,
                ],
            ];
        }

        [, $outcome] = $this->intakeLead($resource, $draft->legacy_id, array_merge($attrs, [
            'email' => $draft->email,
            'source' => 'website',
            'capture_method' => self::UNFINISHED_CAPTURE,
            'channel' => 'website',
            'priority' => 'low',
            'is_hot' => false,
            'engine' => 'b2b_market_entry',
            'summary' => Str::limit((string) $attrs['summary'], 4900, ''),
            'meta' => array_filter(array_merge($attrs['meta'], [
                'legacy' => ['resource' => $resource, 'id' => $draft->legacy_id],
                'unfinished_form' => [
                    'form' => $isQuiz ? 'readiness_assessment' : 'contact_form',
                    'reached_step' => (int) $draft->reached_step,
                    'total_steps' => $steps,
                    'last_activity_at' => $last?->toIso8601String(),
                ],
            ]), fn ($v) => $v !== null && $v !== []),
        ]), [
            'title' => 'Left the '.$form.' unfinished',
            'description' => $detail,
            'happened_at' => $last,
        ]);

        return $outcome;
    }

    private function escalate(CrmLead $lead, array $attributes): void
    {
        $fill = [];
        $incoming = $attributes['priority'] ?? null;
        if ($incoming && (self::PRIORITY_RANK[$incoming] ?? 0) > (self::PRIORITY_RANK[$lead->priority] ?? 0)) {
            $fill['priority'] = $incoming;
        }
        if (isset($attributes['budget_amount']) && $attributes['budget_amount'] !== null
            && (float) $attributes['budget_amount'] > (float) ($lead->budget_amount ?? 0)
            && in_array($lead->budget_currency, [null, $attributes['budget_currency'] ?? null], true)) {
            $fill['budget_amount'] = $attributes['budget_amount'];
            $fill['budget_currency'] = $attributes['budget_currency'] ?? $lead->budget_currency;
        }
        if (($attributes['is_hot'] ?? false) && ! $lead->is_hot) {
            $fill += ['is_hot' => true, 'hot_trigger_reason' => $attributes['hot_trigger_reason'] ?? null, 'hot_triggered_at' => now()];
        }
        if ($fill !== []) {
            $lead->forceFill($fill)->saveQuietly();
        }
    }

    private function notifyAssignee(?CrmLead $lead, string $resource): void
    {
        if (! $this->notify || ! $lead?->assigned_to_user_id || ! config('customers.intake.notify_assignee', true)) {
            return;
        }
        $user = User::query()->find($lead->assigned_to_user_id);
        if (! $user || $user->status !== User::STATUS_ACTIVE) {
            return;
        }

        $user->notify(new NewWebsiteLeadNotification($lead, match ($resource) {
            'consultation_applications' => 'consultation application',
            'brn_submissions' => 'NOEL54 membership application',
            'quiz_submissions' => 'readiness assessment',
            'ultimate_funding_downloads' => 'Funding Directory buyer',
            'seats' => 'event seat booking',
            default => 'website enquiry',
        }));
    }

    /**
     * @param  array<string, mixed>  $data  engagement attributes (source + source_ref required)
     */
    private function purchase(Customer $customer, array $data, string $title): CustomerEngagement
    {
        $existing = CustomerEngagement::query()->where('organization_id', $customer->organization_id)
            ->where('source', $data['source'])->where('source_ref', $data['source_ref'])->first();
        if ($existing) {
            return $existing;
        }

        $engagement = $this->conversion->addEngagement($customer, $data, refresh: false);
        $this->conversion->activity($customer, [
            'type' => 'conversion',
            'title' => $title,
            'body' => trim(($engagement->value !== null ? $engagement->currency.' '.number_format((float) $engagement->value, 0).' · ' : '').'P23 Africa website'),
            'happened_at' => $engagement->starts_at ?? now(),
            'source' => 'legacy',
            'source_ref' => 'legacy:'.$data['source_ref'],
            'meta' => ['engagement_id' => $engagement->id],
        ]);
        $customer = $this->health->refresh($customer->fresh());
        $this->events->engagementStarted($customer, $engagement, now());

        return $engagement;
    }

    /**
     * Move the lead into the first won stage; the engagement already exists
     * (crm_lead_id), so the conversion hook only links it.
     */
    private function closeLeadAsWon(CrmLead $lead, mixed $wonAt = null): void
    {
        $won = CrmLabel::query()->where('organization_id', $lead->organization_id)->where('is_won', true)->orderBy('sort_order')->value('slug');
        if ($won && $lead->status !== $won) {
            if ($wonAt) {
                // The deal was won on the website (e.g. membership approved), not at import time.
                $lead->converted_at = Carbon::parse($wonAt);
            }
            $lead->status = $won;
            $lead->save();
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function signal(string $resource, int $legacyId, Customer $customer, array $data): string
    {
        if ($this->link($resource, $legacyId)) {
            return 'unchanged';
        }
        $this->conversion->activity($customer, array_merge($data, [
            'source' => 'legacy',
            'source_ref' => 'legacy:'.$resource.':'.$legacyId,
        ]));
        $this->health->refresh($customer->fresh());
        $this->writeLink($resource, $legacyId, ['customer_id' => $customer->id, 'outcome' => 'signal']);

        return 'signal';
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function leadActivity(CrmLead $lead, string $ref, array $data): void
    {
        $exists = CrmLeadActivity::query()->where('crm_lead_id', $lead->id)->where('meta->legacy_ref', $ref)->exists();
        if ($exists) {
            return;
        }
        CrmLeadActivity::query()->create([
            'organization_id' => $lead->organization_id,
            'crm_lead_id' => $lead->id,
            'type' => $data['type'] ?? 'enquiry',
            'title' => Str::limit((string) $data['title'], 250, ''),
            'description' => $data['description'] ?? null,
            'happened_at' => $data['happened_at'] ?? now(),
            'due_at' => $data['due_at'] ?? null,
            'meta' => ['legacy_ref' => $ref, 'source' => 'p23_website'],
        ]);
    }

    private function leadForConsultation(LegacyConsultationApplication $a): ?CrmLead
    {
        $desired = json_decode((string) $a->desired_outcomes, true);
        $contactId = is_array($desired) ? ($desired['contact_submission_id'] ?? null) : null;
        if ($contactId && ($lead = $this->link('contact_submissions', (int) $contactId)?->lead)) {
            return $lead;
        }
        if ($lead = $this->link('consultation_applications', $a->legacy_id)?->lead) {
            return $lead;
        }

        return app(CrmLeadService::class)->findDuplicate($a->email, $a->phone);
    }

    private function contactByEmail(?string $email): ?CustomerContact
    {
        $email = Str::lower(trim((string) $email));
        if ($email === '') {
            return null;
        }

        return CustomerContact::query()->with('customer')->where('email', $email)
            ->whereHas('customer')->orderBy('id')->first();
    }

    private function customerByEmail(?string $email): ?Customer
    {
        if (blank($email)) {
            return null;
        }

        return $this->contactByEmail($email)?->customer
            ?? (($domain = CustomerMatcher::domainFromEmail($email))
                ? Customer::query()->where('organization_id', $this->org->id)->where('domain', $domain)->first()
                : null);
    }

    private function phone(?string $countryCode, ?string $phone): ?string
    {
        $phone = trim((string) $phone);
        if ($phone === '') {
            return null;
        }
        if (str_starts_with($phone, '+') || blank($countryCode)) {
            return $phone;
        }

        return trim($countryCode).' '.$phone;
    }

    private function link(string $resource, int $legacyId): ?LegacyLink
    {
        return LegacyLink::query()->where('legacy_resource', $resource)->where('legacy_id', $legacyId)->first();
    }

    private function skip(string $resource, int $legacyId, string $note): string
    {
        if (! $this->dryRun) {
            $existing = $this->link($resource, $legacyId);
            if ($existing && $existing->outcome !== 'skipped') {
                return 'unchanged';
            }
            $this->writeLink($resource, $legacyId, ['outcome' => 'skipped', 'note' => $note]);
        }

        return 'skipped';
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function writeLink(string $resource, int $legacyId, array $data): void
    {
        $existing = $this->link($resource, $legacyId);
        $values = array_merge([
            'organization_id' => $this->org->id,
            'processed_at' => now(),
        ], array_filter($data, fn ($v) => $v !== null));
        if ($existing) {
            $existing->fill($values)->save();
        } else {
            LegacyLink::query()->create(array_merge(['legacy_resource' => $resource, 'legacy_id' => $legacyId], $values));
        }
    }
}
