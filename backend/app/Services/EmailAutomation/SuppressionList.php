<?php

namespace App\Services\EmailAutomation;

use App\Models\EmailAutomation\EmailSequenceEnrollment;
use App\Models\EmailAutomation\EmailSuppression;
use Illuminate\Support\Facades\URL;

/**
 * Addresses automated email must never go to again. Unsubscribing (the link
 * in every sequence email), a bounce, or a team member adds one; every active
 * sequence enrolment for the address stops at once.
 */
class SuppressionList
{
    public const REASONS = ['unsubscribe', 'bounce', 'complaint', 'manual'];

    public static function normalize(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    public function isSuppressed(int $organizationId, string $email): bool
    {
        return EmailSuppression::query()->where('organization_id', $organizationId)
            ->where('email', self::normalize($email))->exists();
    }

    public function add(int $organizationId, string $email, string $reason, ?string $source = null, ?int $userId = null): EmailSuppression
    {
        $email = self::normalize($email);
        $row = EmailSuppression::query()->firstOrCreate(
            ['organization_id' => $organizationId, 'email' => $email],
            ['reason' => $reason, 'source' => $source, 'created_by_user_id' => $userId],
        );

        EmailSequenceEnrollment::query()->where('email', $email)->where('status', 'active')
            ->whereHas('sequence', fn ($q) => $q->where('organization_id', $organizationId))
            ->update(['status' => 'exited', 'exit_reason' => $reason === 'unsubscribe' ? 'unsubscribed' : 'suppressed',
                'next_send_at' => null, 'finished_at' => now()]);

        return $row;
    }

    /** The signed link at the foot of every sequence email (never expires; tampering breaks the signature). */
    public function unsubscribeUrl(int $organizationId, string $email): string
    {
        return URL::signedRoute('email.unsubscribe', ['o' => $organizationId, 'e' => rtrim(strtr(base64_encode(self::normalize($email)), '+/', '-_'), '=')]);
    }

    public static function decodeEmail(string $encoded): ?string
    {
        $email = base64_decode(strtr($encoded, '-_', '+/'), true);

        return $email !== false && filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null;
    }
}
