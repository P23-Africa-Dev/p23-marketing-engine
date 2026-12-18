<?php

namespace App\Legacy;

use App\Models\Legacy\LegacyBlog;
use App\Models\Legacy\LegacyBrnSubmission;
use App\Models\Legacy\LegacyCategory;
use App\Models\Legacy\LegacyChatMessage;
use App\Models\Legacy\LegacyClick;
use App\Models\Legacy\LegacyConsultationApplication;
use App\Models\Legacy\LegacyConsultationPayment;
use App\Models\Legacy\LegacyContactDraft;
use App\Models\Legacy\LegacyContactSubmission;
use App\Models\Legacy\LegacyEvent;
use App\Models\Legacy\LegacyEventClick;
use App\Models\Legacy\LegacyEventClickLog;
use App\Models\Legacy\LegacyEventFeedback;
use App\Models\Legacy\LegacyEventUpdateHistory;
use App\Models\Legacy\LegacyModel;
use App\Models\Legacy\LegacyPageVisit;
use App\Models\Legacy\LegacyPlaybookDownload;
use App\Models\Legacy\LegacyQuizDraft;
use App\Models\Legacy\LegacyQuizSubmission;
use App\Models\Legacy\LegacySalesBookDownload;
use App\Models\Legacy\LegacyScheduledSession;
use App\Models\Legacy\LegacySeat;
use App\Models\Legacy\LegacyTrackedEvent;
use App\Models\Legacy\LegacyUltimateFundingDownload;
use InvalidArgumentException;

/**
 * Resource keys MUST match App\Bridge\BridgeResources on the old site.
 *
 *  - model:    mirror model
 *  - push:     old site pushes changes in real time (else pull only)
 *  - children: resources whose rows are deleted with the parent because the
 *              old database cascades them without model events
 *              ([resource => foreign key holding the parent's legacy id])
 */
final class LegacyResources
{
    public const RESOURCES = [
        'events' => ['model' => LegacyEvent::class, 'push' => true, 'children' => [
            'seats' => 'event_id',
            'event_feedback' => 'event_id',
            'event_update_histories' => 'event_id',
            'event_clicks' => 'event_id',
            'event_click_logs' => 'event_id',
        ]],
        'seats' => ['model' => LegacySeat::class, 'push' => true],
        'event_feedback' => ['model' => LegacyEventFeedback::class, 'push' => true],
        'event_update_histories' => ['model' => LegacyEventUpdateHistory::class, 'push' => true],
        'event_clicks' => ['model' => LegacyEventClick::class, 'push' => false],
        'event_click_logs' => ['model' => LegacyEventClickLog::class, 'push' => false],

        'blogs' => ['model' => LegacyBlog::class, 'push' => true],
        'categories' => ['model' => LegacyCategory::class, 'push' => true],

        'playbook_downloads' => ['model' => LegacyPlaybookDownload::class, 'push' => true],
        'sales_book_downloads' => ['model' => LegacySalesBookDownload::class, 'push' => true],
        'ultimate_funding_downloads' => ['model' => LegacyUltimateFundingDownload::class, 'push' => true],

        'contact_submissions' => ['model' => LegacyContactSubmission::class, 'push' => true],

        'consultation_applications' => ['model' => LegacyConsultationApplication::class, 'push' => true, 'children' => [
            'consultation_payments' => 'consultation_application_id',
            'scheduled_sessions' => 'consultation_application_id',
            'chat_messages' => 'consultation_application_id',
        ]],
        'consultation_payments' => ['model' => LegacyConsultationPayment::class, 'push' => true],
        'scheduled_sessions' => ['model' => LegacyScheduledSession::class, 'push' => true],
        'chat_messages' => ['model' => LegacyChatMessage::class, 'push' => true],

        'brn_submissions' => ['model' => LegacyBrnSubmission::class, 'push' => true],

        // Finished readiness assessments.
        'quiz_submissions' => ['model' => LegacyQuizSubmission::class, 'push' => true],
        // Unfinished assessments and contact forms, saved step by step.
        'quiz_drafts' => ['model' => LegacyQuizDraft::class, 'push' => true],
        'contact_drafts' => ['model' => LegacyContactDraft::class, 'push' => true],

        'page_visits' => ['model' => LegacyPageVisit::class, 'push' => false],
        'clicks' => ['model' => LegacyClick::class, 'push' => false],
        // CTA clicks (website release with data-track); synced only when legacy.optional_resources says so.
        'tracked_events' => ['model' => LegacyTrackedEvent::class, 'push' => false],
    ];

    /**
     * @return array{model: class-string<LegacyModel>, push: bool, children?: array<string, string>}
     */
    public static function get(string $resource): array
    {
        if (! isset(self::RESOURCES[$resource])) {
            throw new InvalidArgumentException("Unknown legacy resource [{$resource}].");
        }

        return self::RESOURCES[$resource];
    }

    public static function exists(string $resource): bool
    {
        return isset(self::RESOURCES[$resource]);
    }

    /**
     * @return list<string>
     */
    public static function keys(): array
    {
        return array_values(array_filter(
            array_keys(self::RESOURCES),
            fn (string $key) => (bool) config("legacy.optional_resources.{$key}", true),
        ));
    }

    /**
     * @return class-string<LegacyModel>
     */
    public static function model(string $resource): string
    {
        return self::get($resource)['model'];
    }
}
