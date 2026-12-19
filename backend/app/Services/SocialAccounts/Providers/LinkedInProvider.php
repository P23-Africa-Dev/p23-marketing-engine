<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialOAuth;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/** LinkedIn Pages the connecting member administers (Community Management API). */
class LinkedInProvider extends SocialProvider
{
    private const API = 'https://api.linkedin.com/rest/';

    /** Rest.li values (List(…), (timeRange:…)) are written into the URL as they are. */
    private function get(string $pathAndQuery, string $token): array
    {
        return $this->ok(Http::timeout(30)->acceptJson()->withToken($token)->withHeaders([
            'LinkedIn-Version' => (string) SocialOAuth::provider('linkedin')['api_version'],
            'X-Restli-Protocol-Version' => '2.0.0',
        ])->get(self::API.$pathAndQuery), 'LinkedIn');
    }

    public function discover(array $tokens): array
    {
        $acls = $this->get('organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=100', $tokens['access_token'])['elements'] ?? [];

        $accounts = [];
        foreach ($acls as $acl) {
            $urn = (string) ($acl['organization'] ?? '');
            $id = substr($urn, strrpos($urn, ':') + 1);
            if ($id === '') {
                continue;
            }
            $org = $this->get('organizations/'.$id, $tokens['access_token']);
            $vanity = $org['vanityName'] ?? null;
            $accounts[] = [
                'provider' => 'linkedin', 'platform' => 'linkedin', 'external_id' => $id,
                'name' => $org['localizedName'] ?? null, 'handle' => $vanity,
                'url' => $vanity ? 'https://www.linkedin.com/company/'.$vanity : null,
                'access_token' => $tokens['access_token'], 'refresh_token' => $tokens['refresh_token'],
                'token_expires_at' => $tokens['expires_in'] ? now()->addSeconds($tokens['expires_in']) : null,
                'scopes' => $tokens['scopes'], 'meta' => ['urn' => $urn],
            ];
        }

        return $accounts;
    }

    public function sync(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $token = (string) $a->access_token;
        $urn = rawurlencode('urn:li:organization:'.$a->external_id);
        // LinkedIn keeps daily figures for the last 12 months.
        $from = $from->max(CarbonImmutable::now('UTC')->subMonths(12)->addDay());
        $range = sprintf('(timeRange:(start:%d,end:%d),timeGranularityType:DAY)', $from->startOfDay()->getTimestampMs(), $to->addDay()->startOfDay()->getTimestampMs());

        foreach ($this->get("organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity={$urn}&timeIntervals={$range}", $token)['elements'] ?? [] as $e) {
            $day = CarbonImmutable::createFromTimestampMs($e['timeRange']['start'], 'UTC')->toDateString();
            $s = $e['totalShareStatistics'] ?? [];
            $this->metric($a, $day, 'views', $s['impressionCount'] ?? null);
            $this->metric($a, $day, 'reach', $s['uniqueImpressionsCount'] ?? null);
            $this->metric($a, $day, 'link_clicks', $s['clickCount'] ?? null);
            $this->metric($a, $day, 'engagements', ($s['clickCount'] ?? 0) + ($s['likeCount'] ?? 0) + ($s['commentCount'] ?? 0) + ($s['shareCount'] ?? 0));
        }

        foreach ($this->get("organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity={$urn}&timeIntervals={$range}", $token)['elements'] ?? [] as $e) {
            $day = CarbonImmutable::createFromTimestampMs($e['timeRange']['start'], 'UTC')->toDateString();
            $g = $e['followerGains'] ?? [];
            $this->metric($a, $day, 'follower_gain', ($g['organicFollowerGain'] ?? 0) + ($g['paidFollowerGain'] ?? 0));
        }

        $size = $this->get("networkSizes/{$urn}?edgeType=COMPANY_FOLLOWED_BY_MEMBER", $token);
        $this->snapshot($a, 'followers', $size['firstDegreeSize'] ?? null);

        $posts = $this->get("posts?author={$urn}&q=author&count=".min(100, (int) config('social_accounts.max_posts')).'&sortBy=LAST_MODIFIED', $token)['elements'] ?? [];
        $stats = [];
        if ($posts) {
            $shares = array_filter(array_map(fn ($p) => str_starts_with($p['id'], 'urn:li:share:') ? rawurlencode($p['id']) : null, $posts));
            $ugc = array_filter(array_map(fn ($p) => str_starts_with($p['id'], 'urn:li:ugcPost:') ? rawurlencode($p['id']) : null, $posts));
            $query = "organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity={$urn}"
                .($shares ? '&shares=List('.implode(',', $shares).')' : '').($ugc ? '&ugcPosts=List('.implode(',', $ugc).')' : '');
            foreach ($this->get($query, $token)['elements'] ?? [] as $e) {
                $stats[$e['share'] ?? $e['ugcPost'] ?? ''] = $e['totalShareStatistics'] ?? [];
            }
        }
        foreach ($posts as $p) {
            $s = $stats[$p['id']] ?? [];
            $content = $p['content'] ?? [];
            $format = match (true) {
                isset($content['media']) => str_contains((string) ($content['media']['id'] ?? ''), 'video') ? 'Video' : 'Image',
                isset($content['multiImage']) => 'Carousel',
                isset($content['article']) => 'Article',
                isset($content['document']) => 'Document',
                isset($content['poll']) => 'Poll',
                default => 'Text',
            };
            $this->post($a, (string) $p['id'], 'https://www.linkedin.com/feed/update/'.$p['id'], $format, $p['commentary'] ?? null,
                isset($p['publishedAt']) ? CarbonImmutable::createFromTimestampMs($p['publishedAt'], 'UTC') : null, [
                    'views' => (int) ($s['impressionCount'] ?? 0), 'reach' => (int) ($s['uniqueImpressionsCount'] ?? 0),
                    'clicks' => (int) ($s['clickCount'] ?? 0), 'likes' => (int) ($s['likeCount'] ?? 0),
                    'comments' => (int) ($s['commentCount'] ?? 0), 'shares' => (int) ($s['shareCount'] ?? 0),
                    'engagements' => (int) (($s['clickCount'] ?? 0) + ($s['likeCount'] ?? 0) + ($s['commentCount'] ?? 0) + ($s['shareCount'] ?? 0)),
                ], self::firstLink($content['article']['source'] ?? null, $p['commentary'] ?? null));
        }

        return $this->skippedAndReset();
    }
}
