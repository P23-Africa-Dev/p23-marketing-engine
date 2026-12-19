<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/**
 * YouTube channels (Data API v3 + Analytics API v2). The APIs do not offer
 * thumbnail impressions or impression click-through, so those are never shown.
 */
class YouTubeProvider extends SocialProvider
{
    private function get(string $url, array $query, string $token): array
    {
        return $this->ok(Http::timeout(30)->acceptJson()->withToken($token)->get($url, $query), 'YouTube');
    }

    public function discover(array $tokens): array
    {
        $items = $this->get('https://www.googleapis.com/youtube/v3/channels', [
            'part' => 'snippet,contentDetails', 'mine' => 'true', 'maxResults' => 50,
        ], $tokens['access_token'])['items'] ?? [];

        return array_map(fn ($c) => [
            'provider' => 'google', 'platform' => 'youtube', 'external_id' => (string) $c['id'],
            'name' => $c['snippet']['title'] ?? null,
            'handle' => $c['snippet']['customUrl'] ?? null,
            'url' => 'https://www.youtube.com/channel/'.$c['id'],
            'access_token' => $tokens['access_token'], 'refresh_token' => $tokens['refresh_token'],
            'token_expires_at' => $tokens['expires_in'] ? now()->addSeconds($tokens['expires_in']) : null,
            'scopes' => $tokens['scopes'],
            'meta' => ['uploads' => $c['contentDetails']['relatedPlaylists']['uploads'] ?? null],
        ], $items);
    }

    public function sync(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $token = (string) $a->access_token;
        $report = $this->get('https://youtubeanalytics.googleapis.com/v2/reports', [
            'ids' => 'channel=='.$a->external_id,
            'startDate' => $from->toDateString(), 'endDate' => $to->toDateString(),
            'metrics' => 'views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost',
            'dimensions' => 'day', 'sort' => 'day',
        ], $token);
        $cols = array_column($report['columnHeaders'] ?? [], 'name');
        foreach ($report['rows'] ?? [] as $row) {
            $r = array_combine($cols, $row);
            $day = (string) $r['day'];
            $this->metric($a, $day, 'views', $r['views'] ?? null);
            $this->metric($a, $day, 'watch_minutes', $r['estimatedMinutesWatched'] ?? null);
            $this->metric($a, $day, 'engagements', ($r['likes'] ?? 0) + ($r['comments'] ?? 0) + ($r['shares'] ?? 0));
            $this->metric($a, $day, 'follower_gain', ($r['subscribersGained'] ?? 0) - ($r['subscribersLost'] ?? 0));
        }

        $channel = $this->get('https://www.googleapis.com/youtube/v3/channels', ['part' => 'statistics,contentDetails', 'id' => $a->external_id], $token)['items'][0] ?? [];
        if (empty($channel['statistics']['hiddenSubscriberCount'])) {
            $this->snapshot($a, 'followers', $channel['statistics']['subscriberCount'] ?? null);
        } else {
            $this->skip('followers', 'The channel hides its subscriber count.');
        }

        $uploads = $channel['contentDetails']['relatedPlaylists']['uploads'] ?? ($a->meta['uploads'] ?? null);
        if ($uploads) {
            $ids = array_map(fn ($i) => $i['contentDetails']['videoId'], $this->get('https://www.googleapis.com/youtube/v3/playlistItems', [
                'part' => 'contentDetails', 'playlistId' => $uploads, 'maxResults' => min(50, (int) config('social_accounts.max_posts')),
            ], $token)['items'] ?? []);
            if ($ids) {
                foreach ($this->get('https://www.googleapis.com/youtube/v3/videos', ['part' => 'snippet,statistics', 'id' => implode(',', $ids)], $token)['items'] ?? [] as $v) {
                    $s = $v['statistics'] ?? [];
                    $this->post($a, (string) $v['id'], 'https://www.youtube.com/watch?v='.$v['id'], 'Video', $v['snippet']['title'] ?? null,
                        isset($v['snippet']['publishedAt']) ? CarbonImmutable::parse($v['snippet']['publishedAt']) : null, [
                            'views' => (int) ($s['viewCount'] ?? 0), 'likes' => (int) ($s['likeCount'] ?? 0), 'comments' => (int) ($s['commentCount'] ?? 0),
                        ], self::firstLink($v['snippet']['description'] ?? null));
                }
            }
        }

        return $this->skippedAndReset();
    }
}
