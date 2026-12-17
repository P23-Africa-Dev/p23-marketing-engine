<?php

namespace App\Services\Analytics;

use Illuminate\Support\Str;

/**
 * Which social platform, if any, a CRM lead came from, from what is recorded:
 *
 * 1. "visit": the lead's matched website visit came from a social platform;
 * 2. "self_reported": the lead answered "How did you hear about us?" with a
 *    social platform ("TikTok/Instagram" = social, platform unknown);
 * 3. "social_listening": the lead was saved from Social Listening.
 *
 * Returns null when nothing recorded points to social media.
 */
class SocialLeads
{
    /** @return array{platform: ?string, via: string}|null */
    public function of(object $lead): ?array
    {
        $visitPlatform = $lead->visit['platform'] ?? null;
        if ($visitPlatform !== null && ($lead->visit['matched_by'] ?? 'none') !== 'none') {
            return ['platform' => (string) $visitPlatform, 'via' => 'visit'];
        }

        $answer = Str::lower(trim((string) ($lead->meta['referral_source'] ?? '')));
        $answers = (array) config('analytics.social_referral_answers');
        if ($answer !== '' && array_key_exists($answer, $answers)) {
            return ['platform' => $answers[$answer], 'via' => 'self_reported'];
        }

        if ($lead->capture_method === 'social_listening' || in_array($lead->source, ['social_media', 'social_listening'], true)) {
            $platform = Str::lower((string) ($lead->channel ?? ''));

            return ['platform' => in_array($platform, TrafficSourceClassifier::platformKeys(), true) ? $platform : null, 'via' => 'social_listening'];
        }

        return null;
    }
}
