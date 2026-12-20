<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AvatarController;
use App\Http\Controllers\Api\Crm\CrmController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\InvitationController;
use App\Http\Controllers\Api\Legacy\AnalyticsController;
use App\Http\Controllers\Api\Legacy\BrnSubmissionController;
use App\Http\Controllers\Api\Legacy\ConsultationController;
use App\Http\Controllers\Api\Legacy\ContactSubmissionController;
use App\Http\Controllers\Api\Legacy\EbookController;
use App\Http\Controllers\Api\Legacy\EventController;
use App\Http\Controllers\Api\Legacy\FormDraftController;
use App\Http\Controllers\Api\Legacy\QuizSubmissionController;
use App\Http\Controllers\Api\Legacy\ResourceHubController;
use App\Http\Controllers\Api\Legacy\SyncStatusController;
use App\Http\Controllers\Api\Legacy\WebhookController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Controllers\Api\TeamController;
use App\Http\Controllers\Api\V1\AnalyticsController as WebAnalyticsController;
use App\Http\Controllers\Api\V1\BusinessRuleSettingsController;
use App\Http\Controllers\Api\V1\CampaignController;
use App\Http\Controllers\Api\V1\ChatController;
use App\Http\Controllers\Api\V1\CompanyController;
use App\Http\Controllers\Api\V1\CountryController;
use App\Http\Controllers\Api\V1\Crm\CrmEmailController;
use App\Http\Controllers\Api\V1\Crm\EmailDraftAssistController;
use App\Http\Controllers\Api\V1\Crm\LeadFieldController;
use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\DiscoveryController;
use App\Http\Controllers\Api\V1\EmailAccountController;
use App\Http\Controllers\Api\V1\EmailAccountOAuthController;
use App\Http\Controllers\Api\V1\EmailSequenceController;
use App\Http\Controllers\Api\V1\EmailUnsubscribeController;
use App\Http\Controllers\Api\V1\GeoController;
use App\Http\Controllers\Api\V1\IcpProfileController;
use App\Http\Controllers\Api\V1\InsightsController;
use App\Http\Controllers\Api\V1\LeadFeedbackController;
use App\Http\Controllers\Api\V1\MetricsController;
use App\Http\Controllers\Api\V1\OpportunityController;
use App\Http\Controllers\Api\V1\OutreachController;
use App\Http\Controllers\Api\V1\OutreachSetupController;
use App\Http\Controllers\Api\V1\RecentActivityController;
use App\Http\Controllers\Api\V1\ReminderController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\ResendInboundWebhookController;
use App\Http\Controllers\Api\V1\SignalTypeController;
use App\Http\Controllers\Api\V1\SocialAccountController;
use App\Http\Controllers\Api\V1\SocialListeningController;
use App\Http\Controllers\Api\V1\UsageController;
use App\Http\Controllers\Api\V1\WhatsAppController;
use App\Http\Controllers\Api\V1\WhatsAppConversationController;
use App\Http\Controllers\Api\V1\WhatsAppWebhookController;
use App\Http\Middleware\EnsureEbookAccess;
use App\Http\Middleware\VerifyLegacyWebhook;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API routes — all prefixed with /api/v1 (see bootstrap/app.php)
|--------------------------------------------------------------------------
*/

Route::get('/health', HealthController::class)->name('health');

// Mailbox OAuth consent returns here (Google / Microsoft / Zoho); the signed
// state carries the user, so no bearer token is needed.
Route::get('/email-accounts/oauth/{provider}/callback', [EmailAccountOAuthController::class, 'callback'])
    ->whereIn('provider', ['google', 'microsoft', 'zoho'])
    ->middleware('throttle:api')
    ->name('email-accounts.oauth.callback');

// Social account OAuth consent returns here; the one-time state carries the admin.
Route::get('/social-accounts/oauth/{provider}/callback', [SocialAccountController::class, 'callback'])
    ->whereIn('provider', ['meta', 'google', 'linkedin', 'x', 'tiktok'])
    ->middleware('throttle:api')
    ->name('social-accounts.oauth.callback');

// Resend inbound (email.received) for CRM reply routing; verified by signature.
Route::post('/webhooks/resend/inbound', ResendInboundWebhookController::class)
    ->middleware('throttle:api')
    ->name('webhooks.resend.inbound');

// Meta WhatsApp Cloud API webhook: GET handshake, POST events (verified by
// X-Hub-Signature-256). Not throttled: Meta delivers in bursts and retries.
// Unsubscribe link in sequence emails: signed, public. GET asks, POST (or one-click) confirms.
Route::get('/email/unsubscribe', [EmailUnsubscribeController::class, 'show'])->middleware('throttle:30,1')->name('email.unsubscribe');
Route::post('/email/unsubscribe', [EmailUnsubscribeController::class, 'confirm'])->middleware('throttle:30,1')->name('email.unsubscribe.confirm');

Route::get('/webhooks/whatsapp', [WhatsAppWebhookController::class, 'verify'])->name('webhooks.whatsapp.verify');
Route::post('/webhooks/whatsapp', [WhatsAppWebhookController::class, 'receive'])->name('webhooks.whatsapp.receive');

// WhatsApp attachments: short-lived signed links from the message payload.
Route::get('/whatsapp/media/{message}', [WhatsAppConversationController::class, 'media'])
    ->whereNumber('message')->middleware('signed')->name('whatsapp.media');

// Profile photos (see User::avatarUrl); names are random, so no auth.
Route::get('/avatars/{file}', AvatarController::class)
    ->where('file', '[A-Za-z0-9_-]+\\.(?:jpe?g|png|webp)')
    ->name('avatars.show');

Route::prefix('auth')->name('auth.')->group(function () {
    Route::post('/login', [AuthController::class, 'login'])
        ->middleware('throttle:login')->name('login');

    Route::middleware('throttle:password-reset')->group(function () {
        Route::post('/forgot-password', [PasswordResetController::class, 'sendLink'])->name('password.email');
        Route::get('/reset-password/{token}', [PasswordResetController::class, 'validateToken'])->name('password.validate');
        Route::post('/reset-password', [PasswordResetController::class, 'reset'])->name('password.reset');
    });

    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
        Route::get('/me', [AuthController::class, 'me'])->name('me');
        Route::match(['patch', 'post'], '/me', [AuthController::class, 'updateMe'])->name('me.update');
        Route::put('/password', [AuthController::class, 'changePassword'])->name('password.change');
    });
});

/*
| Settings › Organisation and Team
|
| Everyone in the workspace can see the team; owners and admins
| (admin|supervisor) rename the workspace, invite, change roles and remove.
*/
Route::middleware(['auth:sanctum', 'active', 'role:admin|supervisor|staff'])->prefix('organizations/current')->group(function () {
    Route::get('/members', [TeamController::class, 'members'])->name('team.members');
    Route::get('/invitations', [TeamController::class, 'invitations'])->name('team.invitations');

    Route::middleware('role:admin|supervisor')->group(function () {
        Route::patch('/', [OrganizationController::class, 'update'])->name('organization.update');
        Route::patch('/members/{user}', [TeamController::class, 'updateMember'])->whereNumber('user')->name('team.members.update');
        Route::delete('/members/{user}', [TeamController::class, 'removeMember'])->whereNumber('user')->name('team.members.remove');
        Route::post('/invitations', [TeamController::class, 'invite'])->name('team.invitations.store');
        Route::post('/invitations/{invitation}/resend', [TeamController::class, 'resend'])->whereNumber('invitation')->name('team.invitations.resend');
        Route::delete('/invitations/{invitation}', [TeamController::class, 'revoke'])->whereNumber('invitation')->name('team.invitations.revoke');
    });
});

// The page an invitation email links to (no account yet).
Route::middleware('throttle:invitations')->prefix('invitations')->name('invitations.')->group(function () {
    Route::post('/preview', [InvitationController::class, 'preview'])->name('preview');
    Route::post('/accept', [InvitationController::class, 'accept'])->name('accept');
});

/*
| Legacy P23 Africa website (mirror + bridge)
*/
Route::prefix('legacy')->name('legacy.')->group(function () {
    // Pushed by the old site; authenticated by HMAC signature, not a user token.
    Route::post('/webhooks/ingest', [WebhookController::class, 'ingest'])
        ->middleware(VerifyLegacyWebhook::class)
        ->withoutMiddleware('throttle:api')
        ->name('webhooks.ingest');

    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::get('/sync-status', SyncStatusController::class)->name('sync-status');

        // Content › Contact submissions — admin|supervisor; deleting is admin only.
        Route::middleware('role:admin|supervisor')->prefix('contacts')->name('contacts.')->group(function () {
            Route::get('/', [ContactSubmissionController::class, 'index'])->name('index');
            Route::get('/stats', [ContactSubmissionController::class, 'stats'])->name('stats');
            Route::get('/export', [ContactSubmissionController::class, 'export'])->name('export');
            Route::get('/{contact}', [ContactSubmissionController::class, 'show'])->whereNumber('contact')->name('show');

            Route::middleware('role:admin')->group(function () {
                Route::post('/bulk-delete', [ContactSubmissionController::class, 'bulkDestroy'])->name('bulk-destroy');
                Route::delete('/{contact}', [ContactSubmissionController::class, 'destroy'])->whereNumber('contact')->name('destroy');
            });
        });

        // Applications › BRN — admin|supervisor.
        Route::middleware('role:admin|supervisor')->prefix('brn')->name('brn.')->group(function () {
            Route::get('/', [BrnSubmissionController::class, 'index'])->name('index');
            Route::get('/stats', [BrnSubmissionController::class, 'stats'])->name('stats');
            Route::get('/{brn}', [BrnSubmissionController::class, 'show'])->whereNumber('brn')->name('show');
            Route::post('/{brn}/approve', [BrnSubmissionController::class, 'approve'])->whereNumber('brn')->name('approve');
            Route::post('/{brn}/decline', [BrnSubmissionController::class, 'decline'])->whereNumber('brn')->name('decline');
            Route::delete('/{brn}', [BrnSubmissionController::class, 'destroy'])->whereNumber('brn')->name('destroy');
        });

        // Unfinished website forms (Readiness assessments / Contacts › Incomplete) — admin|supervisor; read-only.
        Route::middleware('role:admin|supervisor')->prefix('{form}/incomplete')->whereIn('form', ['assessments', 'contacts'])->name('drafts.')->controller(FormDraftController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('/stats', 'stats')->name('stats');
            Route::get('/export', 'export')->name('export');
            Route::get('/{draft}', 'show')->whereNumber('draft')->name('show');
        });

        // Applications › Readiness assessments — admin|supervisor; read-only.
        Route::middleware('role:admin|supervisor')->prefix('assessments')->name('assessments.')->group(function () {
            Route::get('/', [QuizSubmissionController::class, 'index'])->name('index');
            Route::get('/stats', [QuizSubmissionController::class, 'stats'])->name('stats');
            Route::get('/export', [QuizSubmissionController::class, 'export'])->name('export');
            Route::get('/{assessment}', [QuizSubmissionController::class, 'show'])->whereNumber('assessment')->name('show');
        });

        // Content › Events — any staff role (same as the old dashboard).
        Route::middleware('role:admin|supervisor|staff')->prefix('events')->name('events.')->group(function () {
            Route::get('/', [EventController::class, 'index'])->name('index');
            Route::get('/stats', [EventController::class, 'stats'])->name('stats');
            Route::get('/booking-fields', [EventController::class, 'bookingFields'])->name('booking-fields');
            Route::post('/', [EventController::class, 'store'])->name('store');
            Route::prefix('/{event}')->whereNumber('event')->group(function () {
                Route::get('/', [EventController::class, 'show'])->name('show');
                Route::post('/', [EventController::class, 'update'])->name('update'); // POST: multipart uploads
                Route::delete('/', [EventController::class, 'destroy'])->name('destroy');
                Route::get('/bookings', [EventController::class, 'bookings'])->name('bookings');
                Route::get('/bookings/export', [EventController::class, 'exportBookings'])->name('bookings.export');
                Route::get('/feedback', [EventController::class, 'feedback'])->name('feedback');
                Route::get('/clicks', [EventController::class, 'clicks'])->name('clicks');
                Route::get('/history', [EventController::class, 'updateHistory'])->name('history');
                Route::post('/send-reminder', [EventController::class, 'sendReminder'])->name('send-reminder');
                Route::post('/send-feedback', [EventController::class, 'sendFeedback'])->name('send-feedback');
            });
        });

        // Content › Resource Hub — any staff role.
        Route::middleware('role:admin|supervisor|staff')->prefix('resource-hub')->name('resource-hub.')->group(function () {
            Route::get('/blogs', [ResourceHubController::class, 'blogs'])->name('blogs.index');
            Route::post('/blogs', [ResourceHubController::class, 'storeBlog'])->name('blogs.store');
            Route::get('/blogs/{blog}', [ResourceHubController::class, 'showBlog'])->whereNumber('blog')->name('blogs.show');
            Route::post('/blogs/{blog}', [ResourceHubController::class, 'updateBlog'])->whereNumber('blog')->name('blogs.update');
            Route::delete('/blogs/{blog}', [ResourceHubController::class, 'destroyBlog'])->whereNumber('blog')->name('blogs.destroy');
            Route::get('/categories', [ResourceHubController::class, 'categories'])->name('categories.index');
            Route::post('/categories', [ResourceHubController::class, 'storeCategory'])->name('categories.store');
            Route::post('/categories/{category}', [ResourceHubController::class, 'updateCategory'])->whereNumber('category')->name('categories.update');
            Route::delete('/categories/{category}', [ResourceHubController::class, 'destroyCategory'])->whereNumber('category')->name('categories.destroy');
        });

        // Content › Ebook downloads — any staff role; the paid Ultimate
        // Funding list is admin|supervisor, as on the old dashboard.
        Route::prefix('ebooks')->name('ebooks.')->group(function () {
            $types = 'playbook|sales-book|ultimate-funding';
            Route::middleware('role:admin|supervisor|staff')->group(function () {
                Route::get('/stats', [EbookController::class, 'stats'])->name('stats');
                Route::post('/sales-book/resend-pending', [EbookController::class, 'resendPending'])->name('sales-book.resend');
                Route::post('/sales-book/{id}/phone', [EbookController::class, 'updatePhone'])->whereNumber('id')->name('sales-book.phone');
            });
            Route::middleware(EnsureEbookAccess::class)->group(function () use ($types) {
                Route::get('/{type}', [EbookController::class, 'index'])->where('type', $types)->name('index');
                Route::get('/{type}/export', [EbookController::class, 'export'])->where('type', $types)->name('export');
                Route::delete('/{type}/{id}', [EbookController::class, 'destroy'])->where('type', $types)->whereNumber('id')->name('destroy');
            });
        });

        // Applications › Consultations — admin|supervisor.
        Route::middleware('role:admin|supervisor')->prefix('consultations')->name('consultations.')->group(function () {
            Route::get('/', [ConsultationController::class, 'index'])->name('index');
            Route::get('/stats', [ConsultationController::class, 'stats'])->name('stats');
            Route::post('/bulk-delete', [ConsultationController::class, 'bulkDestroy'])->name('bulk-destroy');
            Route::prefix('/{consultation}')->whereNumber('consultation')->group(function () {
                Route::get('/', [ConsultationController::class, 'show'])->name('show');
                Route::delete('/', [ConsultationController::class, 'destroy'])->name('destroy');
                Route::post('/reply', [ConsultationController::class, 'reply'])->name('reply');
                Route::post('/messages/{message}/read', [ConsultationController::class, 'markMessageRead'])->whereNumber('message')->name('messages.read');
                Route::post('/payment-instructions', [ConsultationController::class, 'paymentInstructions'])->name('payment-instructions');
                Route::post('/mark-paid', [ConsultationController::class, 'markPaid'])->name('mark-paid');
                Route::post('/schedule', [ConsultationController::class, 'schedule'])->name('schedule');
            });
        });

        // Applications › Click reports — any staff role; Expansion guide — admin.
        Route::middleware('role:admin|supervisor|staff')->prefix('clicks')->name('clicks.')->group(function () {
            Route::get('/', [AnalyticsController::class, 'clicks'])->name('index');
            Route::get('/export', [AnalyticsController::class, 'exportClicks'])->name('export');
            Route::post('/backfill-countries', [AnalyticsController::class, 'backfillCountries'])->name('backfill-countries');
        });
        Route::middleware('role:admin')->prefix('expansion-guide')->name('expansion.')->group(function () {
            Route::get('/', [AnalyticsController::class, 'expansion'])->name('index');
            Route::get('/export', [AnalyticsController::class, 'exportExpansion'])->name('export');
        });
    });
});

/*
| Smart Leads, Social Listening and CRM
|
| Same paths and response shapes as the Sales Engine API the dashboard was
| built against (lib/api/sales-engine.ts, lib/api/crm.ts). Smart Leads and
| Social Listening logic is ported from the Sales Engine; the CRM from the
| Factory23 CRM. Every staff role can use them; CRM visibility is scoped in
| CrmLeadService (staff see their own leads).
*/
Route::middleware(['auth:sanctum', 'active', 'role:admin|supervisor|staff', 'org.resolve'])->group(function () {
    Route::get('/countries', [CountryController::class, 'index']);
    Route::get('/geo/places', [GeoController::class, 'places'])->middleware('throttle:60,1');

    // ICP profiles
    Route::post('/icp-profiles/suggest-search-brief', [IcpProfileController::class, 'suggestSearchBrief'])->middleware('throttle:20,1');
    Route::get('/icp-profiles/options', [IcpProfileController::class, 'options']);
    Route::get('/icp-profiles/active', [IcpProfileController::class, 'active']);
    Route::get('/icp-profiles', [IcpProfileController::class, 'index']);
    Route::post('/icp-profiles', [IcpProfileController::class, 'store']);
    Route::get('/icp-profiles/{id}', [IcpProfileController::class, 'show'])->whereNumber('id');
    Route::patch('/icp-profiles/{id}', [IcpProfileController::class, 'update'])->whereNumber('id');
    Route::delete('/icp-profiles/{id}', [IcpProfileController::class, 'destroy'])->whereNumber('id');
    Route::post('/icp-profiles/{id}/activate', [IcpProfileController::class, 'activate'])->whereNumber('id');
    Route::post('/icp-profiles/{id}/duplicate', [IcpProfileController::class, 'duplicate'])->whereNumber('id');

    // Smart Leads chat + discovery
    Route::post('/chat/sessions', [ChatController::class, 'storeSession']);
    Route::get('/chat/sessions/current', [ChatController::class, 'currentSession']);
    Route::get('/chat/sessions/{id}/messages', [ChatController::class, 'messages'])->whereNumber('id');
    Route::delete('/chat/sessions/{id}/messages', [ChatController::class, 'clearMessages'])->whereNumber('id');
    Route::post('/chat/sessions/{id}/messages', [ChatController::class, 'postMessage'])->whereNumber('id')->middleware('throttle:30,1');
    Route::post('/chat/messages/{id}/feedback', [ChatController::class, 'feedback'])->whereNumber('id');

    Route::post('/discovery/runs', [DiscoveryController::class, 'store'])->middleware('throttle:20,1');
    Route::get('/discovery/runs/{id}', [DiscoveryController::class, 'show'])->whereNumber('id');
    Route::post('/discovery/runs/{id}/cancel', [DiscoveryController::class, 'cancel'])->whereNumber('id')->middleware('throttle:30,1');

    Route::get('/companies', [CompanyController::class, 'index']);
    Route::get('/companies/{id}', [CompanyController::class, 'show'])->whereNumber('id');
    Route::get('/leads', [CompanyController::class, 'leads']);
    Route::post('/leads/feedback', [LeadFeedbackController::class, 'storeMany']);
    Route::post('/leads/{id}/feedback', [LeadFeedbackController::class, 'store'])->whereNumber('id');

    Route::get('/metrics', [MetricsController::class, 'index']);
    Route::get('/metrics/trend', [MetricsController::class, 'trend']);
    Route::get('/usage', [UsageController::class, 'show']);

    Route::get('/opportunities', [OpportunityController::class, 'index']);
    Route::get('/opportunities/export', [OpportunityController::class, 'export'])->middleware('throttle:10,1');
    Route::get('/opportunities/{id}/recent-activity', [RecentActivityController::class, 'forOpportunity'])->whereNumber('id')->middleware('throttle:30,1');
    Route::get('/leads/{id}/recent-activity', [RecentActivityController::class, 'forLead'])->whereNumber('id')->middleware('throttle:30,1');

    // Outreach: AI drafts. Sending/domains/inboxes are not set up (draft-only).
    Route::get('/outreach/recent', [OutreachController::class, 'recent']);
    Route::post('/outreach/draft', [OutreachController::class, 'draft'])->middleware('throttle:30,1');
    Route::get('/outreach/activities/{id}', [OutreachController::class, 'show'])->whereNumber('id');
    Route::post('/outreach/activities/{id}/regenerate', [OutreachController::class, 'regenerate'])->whereNumber('id')->middleware('throttle:30,1');
    Route::post('/outreach/activities/{id}/send', [OutreachController::class, 'sendActivity'])->whereNumber('id');
    Route::delete('/outreach/activities/{id}', [OutreachController::class, 'destroy'])->whereNumber('id');
    Route::get('/outreach/sender-settings', [OutreachSetupController::class, 'senderSettings']);
    Route::put('/outreach/sender-settings', [OutreachSetupController::class, 'notAvailable']);
    Route::get('/outreach/domain', [OutreachSetupController::class, 'domain']);
    Route::post('/outreach/domain', [OutreachSetupController::class, 'notAvailable']);
    Route::post('/outreach/domain/verify', [OutreachSetupController::class, 'notAvailable']);
    Route::post('/outreach/domain/integrity-recheck', [OutreachSetupController::class, 'notAvailable']);
    Route::delete('/outreach/domain', [OutreachSetupController::class, 'domain']);
    Route::get('/outreach/inboxes', [OutreachSetupController::class, 'inboxes']);
    Route::post('/outreach/inboxes', [OutreachSetupController::class, 'notAvailable']);
    Route::post('/outreach/inboxes/{id}/{action}', [OutreachSetupController::class, 'notAvailable'])->whereIn('action', ['confirm', 'resend', 'default']);
    Route::delete('/outreach/inboxes/{id}', [OutreachSetupController::class, 'notAvailable']);
    Route::get('/outreach/setup-request', [OutreachSetupController::class, 'setupRequest']);
    Route::post('/outreach/setup-request', [OutreachSetupController::class, 'notAvailable']);
    Route::get('/integrations/factory23/status', [OutreachSetupController::class, 'factory23Status']);
    Route::post('/integrations/factory23/ensure', [OutreachSetupController::class, 'factory23Status']);

    // Social Listening
    Route::get('/signal-types', [SignalTypeController::class, 'index']);
    Route::get('/signal-types/manage', [SignalTypeController::class, 'manage']);
    Route::post('/signal-types', [SignalTypeController::class, 'store']);
    Route::put('/signal-types/{key}', [SignalTypeController::class, 'update']);
    Route::delete('/signal-types/{key}', [SignalTypeController::class, 'destroy']);

    Route::prefix('social-listening')->group(function () {
        Route::get('/signals', [SocialListeningController::class, 'indexSignals']);
        Route::get('/filters', [SocialListeningController::class, 'filters']);
        Route::get('/signals/{id}', [SocialListeningController::class, 'showSignal'])->whereNumber('id');
        Route::get('/metrics', [SocialListeningController::class, 'metrics']);
        Route::get('/settings', [SocialListeningController::class, 'showSettings']);
        Route::put('/settings', [SocialListeningController::class, 'updateSettings']);
        Route::post('/runs', [SocialListeningController::class, 'storeRun'])->middleware('throttle:10,60');
        Route::post('/runs/bootstrap', [SocialListeningController::class, 'bootstrapRun'])->middleware('throttle:10,60');
        Route::get('/runs/{id}', [SocialListeningController::class, 'showRun'])->whereNumber('id');
        Route::post('/signals/{id}/outreach', [SocialListeningController::class, 'createOutreach'])->whereNumber('id')->middleware('throttle:30,1');
        Route::post('/signals/{id}/reminder', [SocialListeningController::class, 'setReminder'])->whereNumber('id');
        Route::post('/signals/{id}/sync-to-crm', [SocialListeningController::class, 'syncToCrm'])->whereNumber('id');
        Route::post('/signals/{id}/dismiss', [SocialListeningController::class, 'dismiss'])->whereNumber('id');
    });

    Route::get('/reminders', [ReminderController::class, 'index']);
    Route::patch('/reminders/{id}', [ReminderController::class, 'update'])->whereNumber('id');
    Route::delete('/reminders/{id}', [ReminderController::class, 'destroy'])->whereNumber('id');

    // Connected mailboxes (Factory23): Gmail, Microsoft 365, Zoho or IMAP/SMTP.
    Route::prefix('email-accounts')->name('email-accounts.')->group(function () {
        Route::get('/', [EmailAccountController::class, 'index'])->name('index');
        Route::post('/', [EmailAccountController::class, 'store'])->middleware('throttle:api')->name('store');
        Route::get('/oauth/{provider}/authorize', [EmailAccountOAuthController::class, 'authorize'])
            ->whereIn('provider', ['google', 'microsoft', 'zoho'])->middleware('throttle:api')->name('oauth.authorize');
        Route::get('/{account}', [EmailAccountController::class, 'show'])->whereNumber('account')->name('show');
        Route::patch('/{account}', [EmailAccountController::class, 'update'])->whereNumber('account')->middleware('throttle:api')->name('update');
        Route::delete('/{account}', [EmailAccountController::class, 'destroy'])->whereNumber('account')->middleware('throttle:api')->name('destroy');
        Route::post('/{account}/test', [EmailAccountController::class, 'test'])->whereNumber('account')->middleware('throttle:api')->name('test');
        Route::post('/{account}/refresh', [EmailAccountController::class, 'refresh'])->whereNumber('account')->middleware('throttle:api')->name('refresh');
    });

    // Executive dashboard (/dashboard): docs/dashboard.md.
    Route::prefix('dashboard')->name('dashboard.')->controller(DashboardController::class)->group(function () {
        Route::get('/executive', 'executive')->name('executive');
        Route::get('/executive/export', 'export')->middleware('throttle:20,1')->name('executive.export');
        Route::get('/activity', 'activity')->name('activity');
    });

    // In-app notifications (the bell): the signed-in user's own.
    Route::prefix('notifications')->name('notifications.')->controller(NotificationController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('/unread-count', 'unreadCount')->name('unread-count');
        Route::patch('/read', 'markRead')->middleware('throttle:api')->name('read');
        Route::patch('/read-all', 'markAllRead')->middleware('throttle:api')->name('read-all');
        Route::delete('/{id}', 'destroy')->whereNumber('id')->middleware('throttle:api')->name('destroy');
    });

    // Settings → Business rules: read by everyone, changed by admins.
    Route::prefix('settings/rules')->name('settings.rules.')->controller(BusinessRuleSettingsController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('/changes', 'changes')->name('changes');
        Route::middleware(['role:admin', 'throttle:30,1'])->group(function () {
            Route::put('/{group}', 'update')->name('update');
            Route::post('/{group}/reset', 'reset')->name('reset');
        });
    });

    // Admins, plus any team member an admin assigned the social setup to.
    Route::prefix('social-accounts')->name('social-accounts.')->middleware('social.manage')->controller(SocialAccountController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::put('/apps/{provider}', 'saveApp')->whereIn('provider', ['meta', 'google', 'linkedin', 'x', 'tiktok'])->middleware('throttle:20,1')->name('apps.save');
        Route::delete('/apps/{provider}', 'removeApp')->whereIn('provider', ['meta', 'google', 'linkedin', 'x', 'tiktok'])->name('apps.remove');
        Route::middleware('role:admin')->group(function () {
            Route::get('/assignees', 'assignees')->name('assignees.index');
            Route::post('/assignees', 'assign')->middleware('throttle:20,1')->name('assignees.store');
            Route::delete('/assignees/{user}', 'unassign')->name('assignees.destroy');
        });
        Route::get('/oauth/{provider}/authorize', 'authorize')->whereIn('provider', ['meta', 'google', 'linkedin', 'x', 'tiktok'])->middleware('throttle:api')->name('oauth.authorize');
        Route::post('/{account}/sync', 'sync')->middleware('throttle:20,1')->name('sync');
        Route::patch('/{account}', 'update')->middleware('throttle:60,1')->name('update');
        Route::delete('/{account}', 'destroy')->name('destroy');
    });

    // Email Automation (/email-automation): sequences, enrolments and the suppression list; admins and supervisors.
    Route::prefix('email-sequences')->name('email-sequences.')->middleware('role:admin|supervisor')->controller(EmailSequenceController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::post('/', 'store')->middleware('throttle:api')->name('store');
        Route::get('/suppressions', 'suppressions')->name('suppressions.index');
        Route::post('/suppressions', 'suppress')->middleware('throttle:api')->name('suppressions.store');
        Route::delete('/suppressions/{suppression}', 'unsuppress')->whereNumber('suppression')->middleware('throttle:api')->name('suppressions.destroy');
        Route::get('/{sequence}', 'show')->whereNumber('sequence')->name('show');
        Route::put('/{sequence}', 'update')->whereNumber('sequence')->middleware('throttle:api')->name('update');
        Route::post('/{sequence}/status', 'status')->whereNumber('sequence')->middleware('throttle:api')->name('status');
        Route::delete('/{sequence}', 'destroy')->whereNumber('sequence')->middleware('throttle:api')->name('destroy');
        Route::post('/{sequence}/enroll', 'enroll')->whereNumber('sequence')->middleware('throttle:20,1')->name('enroll');
        Route::delete('/{sequence}/enrollments/{enrollment}', 'removeEnrollment')->whereNumber(['sequence', 'enrollment'])->middleware('throttle:api')->name('enrollments.destroy');
    });

    // Reports (/reports): generate, save, schedule and download; admins and supervisors.
    Route::prefix('reports')->name('reports.')->middleware('role:admin|supervisor')->controller(ReportController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::post('/generate', 'generate')->middleware('throttle:20,1')->name('generate');
        Route::post('/saved', 'store')->middleware('throttle:api')->name('saved.store');
        Route::put('/saved/{report}', 'update')->whereNumber('report')->middleware('throttle:api')->name('saved.update');
        Route::delete('/saved/{report}', 'destroy')->whereNumber('report')->middleware('throttle:api')->name('saved.destroy');
        Route::post('/saved/{report}/run', 'runSaved')->whereNumber('report')->middleware('throttle:20,1')->name('saved.run');
        Route::get('/runs/{run}/download', 'download')->whereNumber('run')->middleware('throttle:60,1')->name('runs.download');
    });

    // Campaigns (/campaigns): performance by utm_campaign, and the campaign list; admins and supervisors.
    Route::prefix('campaigns')->name('campaigns.')->middleware('role:admin|supervisor')->controller(CampaignController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('/export', 'export')->middleware('throttle:20,1')->name('export');
        Route::post('/', 'store')->middleware('throttle:api')->name('store');
        Route::patch('/{campaign}', 'update')->whereNumber('campaign')->middleware('throttle:api')->name('update');
        Route::delete('/{campaign}', 'destroy')->whereNumber('campaign')->middleware('throttle:api')->name('destroy');
    });

    // Insights (/insights): what changed, speed to lead, pipeline velocity, source quality, demand, content; admins and supervisors.
    Route::prefix('insights')->name('insights.')->middleware('role:admin|supervisor')->controller(InsightsController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('/anomalies', 'anomalies')->name('anomalies');
    });

    // Analytics page (/analytics): website, social media and each platform; admins and supervisors.
    Route::prefix('analytics')->name('analytics.')->middleware('role:admin|supervisor')->controller(WebAnalyticsController::class)->group(function () {
        Route::get('/details', 'details')->name('details');
        Route::get('/website', 'website')->name('website');
        Route::get('/website/export', 'exportWebsite')->middleware('throttle:20,1')->name('website.export');
        Route::get('/social', 'social')->name('social');
        Route::get('/social/export', 'exportSocial')->middleware('throttle:20,1')->name('social.export');
        Route::get('/social/{platform}', 'platform')->where('platform', '[a-z]+')->name('social.platform');
        Route::get('/social/{platform}/export', 'exportPlatform')->where('platform', '[a-z]+')->middleware('throttle:20,1')->name('social.platform.export');
    });

    // Customers (envelope: { success, message, errors, data }): post-sale accounts.
    Route::prefix('customers')->name('customers.')->controller(CustomerController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::post('/', 'store')->middleware('throttle:api')->name('store');
        Route::get('/overview', 'overview')->name('overview');
        Route::get('/owners', 'owners')->name('owners');
        Route::get('/export', 'export')->middleware('throttle:10,1')->name('export');
        Route::get('/audience/preview', 'audiencePreview')->name('audience.preview');
        Route::get('/audience/segments', 'segments')->name('audience.segments');
        Route::get('/legacy-links', 'legacyLinks')->name('legacy-links');
        Route::prefix('/{id}')->whereNumber('id')->group(function () {
            Route::get('/', 'show')->name('show');
            Route::patch('/', 'update')->middleware('throttle:api')->name('update');
            Route::delete('/', 'destroy')->middleware('throttle:api')->name('destroy');
            Route::get('/timeline', 'timeline')->name('timeline');
            Route::post('/deals', 'storeDeal')->middleware('throttle:api')->name('deals.store');
            Route::post('/activities', 'storeActivity')->middleware('throttle:api')->name('activities.store');
            Route::post('/contacts', 'storeContact')->middleware('throttle:api')->name('contacts.store');
            Route::patch('/contacts/{contactId}', 'updateContact')->whereNumber('contactId')->middleware('throttle:api')->name('contacts.update');
            Route::delete('/contacts/{contactId}', 'destroyContact')->whereNumber('contactId')->middleware('throttle:api')->name('contacts.destroy');
            Route::post('/engagements', 'storeEngagement')->middleware('throttle:api')->name('engagements.store');
            Route::patch('/engagements/{engagementId}', 'updateEngagement')->whereNumber('engagementId')->middleware('throttle:api')->name('engagements.update');
        });
    });

    // CRM (envelope: { success, message, errors, data })
    Route::prefix('crm')->name('crm.')->controller(CrmController::class)->group(function () {
        Route::get('/discovery-pending', 'pending');

        // Custom lead fields (Factory23): managers create/approve; staff propose.
        Route::get('/lead-fields', [LeadFieldController::class, 'index'])->name('lead-fields.index');
        Route::post('/lead-fields', [LeadFieldController::class, 'store'])->middleware('throttle:api')->name('lead-fields.store');
        Route::post('/lead-fields/reorder', [LeadFieldController::class, 'reorder'])->middleware('throttle:api')->name('lead-fields.reorder');
        Route::patch('/lead-fields/{leadField}', [LeadFieldController::class, 'update'])->middleware('throttle:api')->name('lead-fields.update');
        Route::post('/lead-fields/{leadField}/approve', [LeadFieldController::class, 'approve'])->middleware('throttle:api')->name('lead-fields.approve');
        Route::post('/lead-fields/{leadField}/decline', [LeadFieldController::class, 'decline'])->middleware('throttle:api')->name('lead-fields.decline');
        Route::post('/lead-fields/{leadField}/archive', [LeadFieldController::class, 'archive'])->middleware('throttle:api')->name('lead-fields.archive');
        Route::post('/lead-fields/{leadField}/restore', [LeadFieldController::class, 'restore'])->middleware('throttle:api')->name('lead-fields.restore');
        Route::delete('/lead-fields/{leadField}', [LeadFieldController::class, 'destroy'])->middleware('throttle:api')->name('lead-fields.destroy');

        // Lead email (Factory23): send, reply and sync through the user's connected mailbox.
        Route::get('/emails/activity', [CrmEmailController::class, 'activity'])->name('emails.activity');
        Route::post('/emails/assist', EmailDraftAssistController::class)->middleware('throttle:20,1')->name('emails.assist');
        Route::get('/emails/attachments/{attachment}', [CrmEmailController::class, 'downloadAttachment'])->name('emails.attachments.download');
        Route::get('/emails/gmail/labels', [CrmEmailController::class, 'listLabels'])->name('emails.gmail.labels.index');
        Route::post('/emails/gmail/labels', [CrmEmailController::class, 'createLabel'])->middleware('throttle:api')->name('emails.gmail.labels.store');
        Route::patch('/emails/gmail/labels/{label}', [CrmEmailController::class, 'updateLabel'])->middleware('throttle:api')->name('emails.gmail.labels.update');
        Route::delete('/emails/gmail/labels/{label}', [CrmEmailController::class, 'destroyLabel'])->middleware('throttle:api')->name('emails.gmail.labels.destroy');
        Route::get('/leads/{lead}/emails', [CrmEmailController::class, 'index'])->whereNumber('lead')->name('leads.emails.index');
        Route::get('/leads/{lead}/emails/threads/{thread}', [CrmEmailController::class, 'showThread'])->whereNumber('lead')->name('leads.emails.threads.show');
        Route::post('/leads/{lead}/emails/send', [CrmEmailController::class, 'send'])->whereNumber('lead')->middleware('throttle:api')->name('leads.emails.send');
        Route::post('/leads/{lead}/emails/threads/{thread}/reply', [CrmEmailController::class, 'reply'])->whereNumber('lead')->middleware('throttle:api')->name('leads.emails.reply');
        Route::patch('/leads/{lead}/emails/messages/{message}/read', [CrmEmailController::class, 'markRead'])->whereNumber('lead')->name('leads.emails.messages.read');
        Route::patch('/leads/{lead}/emails/messages/{message}/unread', [CrmEmailController::class, 'markUnread'])->whereNumber('lead')->name('leads.emails.messages.unread');
        Route::post('/leads/{lead}/emails/messages/{message}/move', [CrmEmailController::class, 'moveMessage'])->whereNumber('lead')->middleware('throttle:api')->name('leads.emails.messages.move');
        Route::post('/leads/{lead}/emails/messages/{message}/labels', [CrmEmailController::class, 'modifyLabels'])->whereNumber('lead')->middleware('throttle:api')->name('leads.emails.messages.labels');
        Route::delete('/leads/{lead}/emails/messages/{message}', [CrmEmailController::class, 'destroy'])->whereNumber('lead')->name('leads.emails.messages.destroy');
        Route::post('/leads/{lead}/emails/attachments', [CrmEmailController::class, 'uploadAttachment'])->whereNumber('lead')->middleware('throttle:api')->name('leads.emails.attachments.upload');

        Route::put('/settings', 'updateSettings');
        Route::post('/leads/from-discovery', 'saveDiscovery')->middleware('throttle:30,1');
        Route::post('/leads/from-social-signal', 'saveSignals')->middleware('throttle:30,1');

        Route::get('/assignees', 'assignees');
        Route::get('/leads', 'index');
        Route::post('/leads', 'store');
        Route::get('/leads/check-duplicate', 'checkDuplicate');
        Route::patch('/leads/bulk', 'bulkUpdate');
        Route::post('/leads/bulk-delete', 'bulkDestroy');
        Route::get('/leads/pipeline', 'pipeline');
        Route::get('/leads/trend', 'trend');
        Route::get('/leads/board', 'board');
        Route::get('/leads/analytics', 'analytics');
        Route::get('/leads/sources', 'sources');
        Route::get('/leads/agent-uploads-overview', 'uploads');
        Route::post('/leads/import/preview', 'importPreview');
        Route::post('/leads/import', 'import');
        Route::get('/leads/export', 'export')->middleware('throttle:10,1');
        Route::get('/leads/{id}', 'show')->whereNumber('id');
        Route::patch('/leads/{id}/native', 'update')->whereNumber('id');
        Route::patch('/leads/{id}', 'update')->whereNumber('id');
        Route::delete('/leads/{id}', 'destroy')->whereNumber('id');
        Route::post('/leads/{id}/notes', 'storeNote')->whereNumber('id');
        Route::post('/leads/{id}/activities', 'storeActivity')->whereNumber('id');
        Route::get('/leads/{id}/timeline', 'timeline')->whereNumber('id');
        Route::post('/leads/{id}/timeline', 'storeTimeline')->whereNumber('id');

        Route::get('/pipelines', 'pipelines');
        Route::post('/pipelines', 'storePipeline');
        Route::patch('/pipelines/{id}', 'updatePipeline')->whereNumber('id');
        Route::post('/pipelines/{id}/delete', 'deletePipeline')->whereNumber('id');
        Route::post('/pipelines/{id}/set-default', 'setDefaultPipeline')->whereNumber('id');
        Route::get('/preferences', 'preferences');
        Route::put('/preferences/preferred-pipeline', 'setPreferredPipeline');

        Route::get('/labels', 'labels');
        Route::post('/labels', 'storeLabel');
        Route::post('/labels/reorder', 'reorderLabels');
        Route::patch('/labels/{id}', 'updateLabel')->whereNumber('id');
        Route::post('/labels/{id}/delete', 'deleteLabel')->whereNumber('id');

        Route::get('/duplicates', 'duplicateReviews');
        Route::post('/duplicates/{id}/merge', 'mergeDuplicate')->whereNumber('id');
        Route::post('/duplicates/{id}/keep-both', 'keepBothDuplicate')->whereNumber('id');
        Route::delete('/duplicates/{id}', 'dismissDuplicate')->whereNumber('id');

        Route::get('/automation/dashboard', 'automationDashboard');
        Route::post('/automation/reminders/{id}/complete', 'completeReminder')->whereNumber('id');
        Route::patch('/automation/reminders/{id}', 'rescheduleReminder')->whereNumber('id');
        Route::post('/automation/hot-leads/{id}/claim', 'claimHotLead')->whereNumber('id');
        Route::post('/automation/recovery/{id}/start', 'startRecovery')->whereNumber('id');
        Route::get('/automation/settings', 'automationSettings');
        Route::put('/automation/settings', 'updateAutomationSettings');
        Route::get('/analytics/dashboard', 'analyticsDashboard');
    });

    // WhatsApp Business: settings, templates, inbox and the lead tab.
    Route::prefix('whatsapp')->name('whatsapp.')->group(function () {
        Route::get('/status', [WhatsAppController::class, 'status'])->name('status');
        Route::get('/settings', [WhatsAppController::class, 'settings'])->name('settings');
        Route::put('/settings', [WhatsAppController::class, 'updateSettings'])->middleware('throttle:api')->name('settings.update');
        Route::post('/templates/sync', [WhatsAppController::class, 'syncTemplates'])->middleware('throttle:10,1')->name('templates.sync');
        Route::post('/templates/starter', [WhatsAppController::class, 'createStarterTemplate'])->middleware('throttle:5,1')->name('templates.starter');

        Route::get('/conversations', [WhatsAppConversationController::class, 'index'])->name('conversations.index');
        Route::prefix('/conversations/{id}')->whereNumber('id')->name('conversations.')->group(function () {
            Route::get('/', [WhatsAppConversationController::class, 'show'])->name('show');
            Route::patch('/', [WhatsAppConversationController::class, 'update'])->name('update');
            Route::get('/messages', [WhatsAppConversationController::class, 'messages'])->name('messages');
            Route::post('/messages', [WhatsAppConversationController::class, 'send'])->middleware('throttle:60,1')->name('send');
            Route::post('/read', [WhatsAppConversationController::class, 'markRead'])->name('read');
            Route::post('/lead', [WhatsAppConversationController::class, 'createLead'])->name('lead');
        });
    });
    Route::get('/crm/leads/{id}/whatsapp', [WhatsAppConversationController::class, 'forLead'])->whereNumber('id')->name('crm.leads.whatsapp');
    Route::post('/crm/leads/{id}/whatsapp', [WhatsAppConversationController::class, 'startForLead'])->whereNumber('id')->middleware('throttle:60,1')->name('crm.leads.whatsapp.start');
});
