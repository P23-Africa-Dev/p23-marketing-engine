<?php

namespace App\Providers;

use App\Legacy\BridgeClient;
use App\Legacy\Sync\LegacyUpserter;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\CrmEmailMessage;
use App\Models\Customers\CustomerEngagement;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\Chat\IcpChatContextBuilder;
use App\Services\CompanyCache\CompanyCacheService;
use App\Services\Crm\CrmAutomationService;
use App\Services\Crm\CrmLeadService;
use App\Services\Customers\AutomationEventRecorder;
use App\Services\Discovery\Adapters\ApolloDiscoveryAdapter;
use App\Services\Discovery\Adapters\FylingsDiscoveryAdapter;
use App\Services\Discovery\Adapters\HunterDiscoveryAdapter;
use App\Services\Discovery\Adapters\MetaPagesDiscoveryAdapter;
use App\Services\Discovery\Adapters\MonoDiscoveryAdapter;
use App\Services\Discovery\Adapters\RedditDiscoveryAdapter;
use App\Services\Discovery\Adapters\SerperDiscoveryAdapter;
use App\Services\Discovery\Adapters\SerperPlacesDiscoveryAdapter;
use App\Services\Discovery\Adapters\XDiscoveryAdapter;
use App\Services\Discovery\Adapters\YoutubeDiscoveryAdapter;
use App\Services\Discovery\CompanyNameValidator;
use App\Services\Discovery\DiscoveryGeo;
use App\Services\Discovery\DiscoveryOrchestrator;
use App\Services\Discovery\DiscoveryProviderHealth;
use App\Services\Discovery\FactualListSynthesizer;
use App\Services\Discovery\LeadQueryNormalizer;
use App\Services\Discovery\PersonNameValidator;
use App\Services\Discovery\QueryIntentService;
use App\Services\Discovery\QueryVariationGenerator;
use App\Services\Enrichment\LeadProfileEnrichmentService;
use App\Services\Enrichment\ProfileUrlValidator;
use App\Services\Enrichment\WebsiteContactCrawler;
use App\Services\Extraction\ExtractionService;
use App\Services\Intent\Adapters\MetaGraphPagesAdapter;
use App\Services\Intent\Adapters\RedditNativeSocialAdapter;
use App\Services\Intent\Adapters\SerperJobBoardsAdapter;
use App\Services\Intent\Adapters\SerperLinkedInAdapter;
use App\Services\Intent\Adapters\SerperMetaAdapter;
use App\Services\Intent\Adapters\SerperNewsAdapter;
use App\Services\Intent\Adapters\SerperRedditAdapter;
use App\Services\Intent\Adapters\SerperXAdapter;
use App\Services\Intent\Adapters\XNativeSocialAdapter;
use App\Services\Intent\Adapters\YoutubeSocialAdapter;
use App\Services\Intent\SocialListeningOrchestrator;
use App\Services\Intent\SocialSignalEnricher;
use App\Services\Intent\SocialSourceHealth;
use App\Services\Llm\GlmClient;
use App\Services\Registry\CompaniesHouseRegistry;
use App\Services\Registry\DirectorLookup;
use App\Services\Registry\FranceRegistry;
use App\Services\Reporting\LeadMilestones;
use App\Services\Research\ResearchOrchestrator;
use App\Services\Scoring\ScoringService;
use App\Support\Settings\BusinessSettings;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(BridgeClient::class, fn () => BridgeClient::fromConfig());
        $this->app->singleton(LegacyUpserter::class);

        // CRM services memoise per-request lookups; scoped resets them per request/job.
        $this->app->scoped(CrmLeadService::class);
        $this->app->scoped(CrmAutomationService::class);

        // Customers: the event recorder holds per-request state (muting during backfills).
        $this->app->scoped(AutomationEventRecorder::class);

        // Smart Leads / Social Listening wiring, ported from the Sales Engine.
        // Shared per-run retrieval health: adapters record, the orchestrator reports.
        $this->app->singleton(DiscoveryProviderHealth::class);
        $this->app->singleton(SocialSourceHealth::class);

        // Company registers by country; add a country by adding its adapter here.
        $this->app->bind(DirectorLookup::class, fn ($app) => new DirectorLookup(
            registries: [
                $app->make(CompaniesHouseRegistry::class),
                $app->make(FranceRegistry::class),
            ],
            geo: $app->make(DiscoveryGeo::class),
            crawler: $app->make(WebsiteContactCrawler::class),
        ));

        $this->app->singleton(DiscoveryOrchestrator::class, function ($app) {
            return new DiscoveryOrchestrator(
                sources: [
                    $app->make(SerperDiscoveryAdapter::class),
                    $app->make(SerperPlacesDiscoveryAdapter::class),
                    $app->make(MonoDiscoveryAdapter::class),
                    $app->make(FylingsDiscoveryAdapter::class),
                    $app->make(ApolloDiscoveryAdapter::class),
                    $app->make(HunterDiscoveryAdapter::class),
                    $app->make(YoutubeDiscoveryAdapter::class),
                    $app->make(XDiscoveryAdapter::class),
                    $app->make(RedditDiscoveryAdapter::class),
                    $app->make(MetaPagesDiscoveryAdapter::class),
                ],
                cache: $app->make(CompanyCacheService::class),
                extraction: $app->make(ExtractionService::class),
                scoring: $app->make(ScoringService::class),
                queryIntent: $app->make(QueryIntentService::class),
                personNameValidator: $app->make(PersonNameValidator::class),
                companyNameValidator: $app->make(CompanyNameValidator::class),
                factualListSynthesizer: $app->make(FactualListSynthesizer::class),
                enrichment: $app->make(LeadProfileEnrichmentService::class),
                queryVariationGenerator: $app->make(QueryVariationGenerator::class),
                profileUrlValidator: $app->make(ProfileUrlValidator::class),
                leadQueryNormalizer: $app->make(LeadQueryNormalizer::class),
                providerHealth: $app->make(DiscoveryProviderHealth::class),
            );
        });

        $this->app->singleton(ResearchOrchestrator::class, function ($app) {
            return new ResearchOrchestrator(
                sources: [
                    $app->make(SerperDiscoveryAdapter::class),
                    $app->make(MonoDiscoveryAdapter::class),
                    $app->make(FylingsDiscoveryAdapter::class),
                    $app->make(ApolloDiscoveryAdapter::class),
                    $app->make(HunterDiscoveryAdapter::class),
                    $app->make(YoutubeDiscoveryAdapter::class),
                    $app->make(XDiscoveryAdapter::class),
                    $app->make(RedditDiscoveryAdapter::class),
                    $app->make(MetaPagesDiscoveryAdapter::class),
                ],
                glm: $app->make(GlmClient::class),
                icpChatContext: $app->make(IcpChatContextBuilder::class),
            );
        });

        $this->app->singleton(SocialListeningOrchestrator::class, function ($app) {
            return new SocialListeningOrchestrator(
                sources: [
                    $app->make(SerperNewsAdapter::class),
                    $app->make(SerperJobBoardsAdapter::class),
                    $app->make(SerperLinkedInAdapter::class),
                    $app->make(SerperXAdapter::class),
                    $app->make(SerperRedditAdapter::class),
                    $app->make(SerperMetaAdapter::class),
                    $app->make(MetaGraphPagesAdapter::class),
                    $app->make(YoutubeSocialAdapter::class),
                    $app->make(XNativeSocialAdapter::class),
                    $app->make(RedditNativeSocialAdapter::class),
                ],
                enricher: $app->make(SocialSignalEnricher::class),
                glm: $app->make(GlmClient::class),
            );
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Settings → Business rules override their config defaults; queue
        // workers pick up a save before their next job.
        BusinessSettings::boot();
        Queue::before(fn () => BusinessSettings::refresh());

        $this->trackLeadEngagement();
        $this->expireDashboardOnChange();

        // Reset links point at the Next.js page: /reset-password/{token}?email=...
        ResetPassword::createUrlUsing(function (User $user, string $token): string {
            return config('marketing.frontend_url').'/reset-password/'.$token
                .'?email='.urlencode($user->getEmailForPasswordReset());
        });

        RateLimiter::for('login', function (Request $request) {
            $email = strtolower((string) $request->input('email'));

            return [
                Limit::perMinute(5)->by('login:'.$email.'|'.$request->ip()),
                Limit::perMinute(30)->by('login-ip:'.$request->ip()),
            ];
        });

        RateLimiter::for('password-reset', fn (Request $request) => Limit::perMinute(6)->by($request->ip()));

        RateLimiter::for('invitations', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));

        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)->by($request->user()?->id ?: $request->ip()));
    }

    /**
     * Executive dashboard funnel: the first two-way contact with a lead marks
     * it Engaged (App\Services\Reporting\LeadMilestones).
     */
    private function trackLeadEngagement(): void
    {
        CrmLeadActivity::created(function (CrmLeadActivity $activity) {
            if ($activity->created_by_user_id && in_array($activity->type, LeadMilestones::ENGAGING_ACTIVITY_TYPES, true)) {
                app(LeadMilestones::class)->markEngaged($activity->crm_lead_id, $activity->happened_at ?? $activity->created_at);
            }
        });
        CrmEmailMessage::created(function (CrmEmailMessage $message) {
            app(LeadMilestones::class)->markEngaged($message->lead_id, $message->sent_at ?? $message->received_at ?? $message->created_at);
        });
        WhatsAppMessage::created(function (WhatsAppMessage $message) {
            if ($message->direction === WhatsAppMessage::DIRECTION_IN || $message->sent_by_user_id) {
                app(LeadMilestones::class)->markEngaged($message->crm_lead_id, $message->created_at);
            }
        });
    }

    /**
     * The Executive dashboard is cached briefly per user; any change to the
     * facts behind it starts a new cache generation.
     */
    private function expireDashboardOnChange(): void
    {
        $bump = static function (): void {
            try {
                Cache::add('reporting:version', 0);
                Cache::increment('reporting:version');
            } catch (\Throwable) {
                // A cache outage must never block a CRM write.
            }
        };
        foreach (['saved', 'deleted'] as $event) {
            CrmLead::{$event}($bump);
            CustomerEngagement::{$event}($bump);
        }
        CrmLeadActivity::created($bump);
    }
}
