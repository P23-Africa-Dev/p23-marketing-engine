<?php

namespace App\Services\Notification;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Crm\CrmLead;
use App\Models\EmailAccount;
use App\Support\Roles;
use Closure;

/**
 * Bell notifications for things that go wrong or need a person, raised as
 * they happen:
 *
 * - a lead turns hot after it was created (its score crossed the hot
 *   threshold, or a reply or booking triggered it): its owner, or admins and
 *   supervisors when nobody owns it. A lead created hot and unassigned also
 *   goes to admins and supervisors; one created hot with an owner is
 *   already covered by the assignment and new-lead alerts.
 * - new possible duplicates were found: admins and supervisors.
 * - a mailbox stopped working (sign-in expired or the connection failed):
 *   the person who connected it, once per breakage.
 *
 * Backfills and bulk rescoring run inside {@see self::muted()} so history
 * does not flood the bell.
 */
class OperationalAlerts
{
    private static bool $muted = false;

    public function __construct(private readonly NotificationService $notifications) {}

    /**
     * Run without raising these alerts.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public static function muted(Closure $callback): mixed
    {
        $was = self::$muted;
        self::$muted = true;
        try {
            return $callback();
        } finally {
            self::$muted = $was;
        }
    }

    public static function isMuted(): bool
    {
        return self::$muted;
    }

    public function leadTurnedHot(CrmLead $lead, bool $isNew): void
    {
        if (self::$muted) {
            return;
        }

        $ownerId = (int) $lead->assigned_to_user_id;
        if ($isNew && $ownerId !== 0) {
            return;
        }

        $actorId = (int) auth()->id();
        $company = $lead->company_name ? " ({$lead->company_name})" : '';
        $reason = $lead->hot_trigger_reason ? " {$lead->hot_trigger_reason}." : '';
        $payload = [
            'type' => 'lead.turned_hot',
            'category' => NotificationCategory::LEAD->value,
            'priority' => NotificationPriority::HIGH->value,
            'title' => 'Hot lead: '.$lead->name,
            'message' => $ownerId !== 0
                ? "{$lead->name}{$company} is now hot.{$reason} Get in touch while they are interested."
                : "{$lead->name}{$company} is hot and nobody owns it yet.{$reason} Assign it so someone follows up.",
            'action_url' => '/crm/leads?leadId='.$lead->id,
            'reference_type' => 'crm_lead',
            'reference_id' => $lead->id,
        ];

        if ($ownerId !== 0) {
            if ($ownerId !== $actorId) {
                $this->notifications->notifyUser($ownerId, $payload);
            }

            return;
        }

        $this->notifications->notifyCompanyRoles((int) $lead->organization_id, [Roles::ADMIN, Roles::SUPERVISOR], $payload, $actorId ? [$actorId] : []);
    }

    public function duplicatesFound(int $organizationId, int $count): void
    {
        if (self::$muted || $count < 1) {
            return;
        }

        $this->notifications->notifyCompanyRoles($organizationId, [Roles::ADMIN, Roles::SUPERVISOR], [
            'type' => 'crm.duplicates_found',
            'category' => NotificationCategory::CRM->value,
            'priority' => NotificationPriority::NORMAL->value,
            'title' => $count === 1 ? 'A possible duplicate lead' : "{$count} possible duplicate leads",
            'message' => ($count === 1 ? 'Two leads share' : "{$count} pairs of leads share")
                .' an email or phone number. Merge them or keep both so reports and follow-ups stay right.',
            'action_url' => '/duplicates',
            'reference_type' => 'crm_duplicate_review',
        ]);
    }

    public function mailboxBroken(EmailAccount $account): void
    {
        if (self::$muted || ! $account->user_id) {
            return;
        }

        $expired = $account->status === 'expired';
        $this->notifications->notifyUser((int) $account->user_id, [
            'type' => 'email.account_'.($expired ? 'expired' : 'error'),
            'category' => NotificationCategory::SYSTEM->value,
            'priority' => NotificationPriority::HIGH->value,
            'title' => ($expired ? 'Mailbox signed out: ' : 'Mailbox not working: ').$account->email,
            'message' => ($expired
                ? 'The sign-in for this mailbox expired.'
                : 'P23 could not reach this mailbox'.($account->last_error_message ? ': '.mb_strimwidth((string) $account->last_error_message, 0, 140, '…') : '.'))
                .' Emails from it, sequence emails included, will not send until you reconnect it in Settings.',
            'action_url' => '/settings?section=email-accounts',
            'reference_type' => 'email_account',
            'reference_id' => $account->id,
        ]);
    }
}
