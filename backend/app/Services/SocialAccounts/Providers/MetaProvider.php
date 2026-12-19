<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialApiException;
use App\Services\SocialAccounts\SocialOAuth;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/** Facebook Pages and their linked Instagram professional accounts (Graph API). */
class MetaProvider extends SocialProvider
{
    private function graph(): string
    {
        return 'https://graph.facebook.com/'.SocialOAuth::provider('meta')['graph_version'];
    }

    private function get(string $path, array $query, string $token): array
    {
        return $this->ok(Http::timeout(30)->acceptJson()->get($this->graph().'/'.ltrim($path, '/'), $query + ['access_token' => $token]), 'Meta');
    }

    public function discover(array $tokens): array
    {
        $pages = $this->get('me/accounts', [
            'fields' => 'id,name,link,access_token,instagram_business_account{id,username,name}',
            'limit' => 100,
        ], $tokens['access_token'])['data'] ?? [];

        $accounts = [];
        foreach ($pages as $page) {
            $common = ['provider' => 'meta', 'access_token' => $page['access_token'], 'refresh_token' => null, 'token_expires_at' => null, 'scopes' => $tokens['scopes']];
            $accounts[] = $common + [
                'platform' => 'facebook', 'external_id' => (string) $page['id'], 'name' => $page['name'] ?? null,
                'handle' => null, 'url' => $page['link'] ?? 'https://www.facebook.com/'.$page['id'], 'meta' => [],
            ];
            if ($ig = $page['instagram_business_account'] ?? null) {
                $accounts[] = $common + [
                    'platform' => 'instagram', 'external_id' => (string) $ig['id'], 'name' => $ig['name'] ?? $ig['username'] ?? null,
                    'handle' => isset($ig['username']) ? '@'.$ig['username'] : null,
                    'url' => isset($ig['username']) ? 'https://www.instagram.com/'.$ig['username'] : null,
                    'meta' => ['page_id' => (string) $page['id']],
                ];
            }
        }

        return $accounts;
    }

    public function sync(SocialAccount $account, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $account->platform === 'instagram' ? $this->syncInstagram($account, $from, $to) : $this->syncPage($account, $from, $to);

        return $this->skippedAndReset();
    }

    private function syncPage(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): void
    {
        $token = (string) $a->access_token;
        foreach ((array) config('social_accounts.metrics.facebook') as $ours => $theirs) {
            // The Graph API returns at most 93 days per request.
            for ($start = $from; $start->lte($to); $start = $start->addDays(90)) {
                $end = $start->addDays(89)->min($to);
                try {
                    $data = $this->get($a->external_id.'/insights', [
                        'metric' => $theirs, 'period' => 'day',
                        'since' => $start->startOfDay()->getTimestamp(), 'until' => $end->addDay()->startOfDay()->getTimestamp(),
                    ], $token)['data'] ?? [];
                } catch (SocialApiException $e) {
                    if ($e->auth) {
                        throw $e;
                    }
                    $this->skip($ours, $e->getMessage());

                    continue 2;
                }
                foreach ($data[0]['values'] ?? [] as $v) {
                    // A day's value is stamped with the end of that day.
                    $day = CarbonImmutable::parse($v['end_time'])->subDay()->toDateString();
                    $this->metric($a, $day, $ours, is_numeric($v['value'] ?? null) ? $v['value'] : null);
                }
            }
        }

        $page = $this->get($a->external_id, ['fields' => 'followers_count,fan_count,link,name'], $token);
        $this->snapshot($a, 'followers', $page['followers_count'] ?? $page['fan_count'] ?? null);

        $posts = $this->get($a->external_id.'/posts', [
            'fields' => 'id,permalink_url,created_time,message,status_type,shares,attachments{unshimmed_url,url},reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)',
            'limit' => min(100, (int) config('social_accounts.max_posts')),
        ], $token)['data'] ?? [];
        foreach ($posts as $p) {
            $this->post($a, (string) $p['id'], $p['permalink_url'] ?? null, match ($p['status_type'] ?? '') {
                'added_photos' => 'Image', 'added_video' => 'Video', 'shared_story' => 'Link', 'mobile_status_update' => 'Text', default => 'Post',
            }, $p['message'] ?? null, isset($p['created_time']) ? CarbonImmutable::parse($p['created_time']) : null, [
                'likes' => (int) ($p['reactions']['summary']['total_count'] ?? 0),
                'comments' => (int) ($p['comments']['summary']['total_count'] ?? 0),
                'shares' => (int) ($p['shares']['count'] ?? 0),
            ], self::firstLink($p['attachments']['data'][0]['unshimmed_url'] ?? null, $p['attachments']['data'][0]['url'] ?? null, $p['message'] ?? null));
        }
    }

    private function syncInstagram(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): void
    {
        $token = (string) $a->access_token;
        $map = (array) config('social_accounts.metrics.instagram');
        $gain = $map['follower_gain'] ?? null;
        unset($map['follower_gain']);

        // Totals are only available per request window, so ask one day at a time.
        for ($day = $from; $day->lte($to); $day = $day->addDay()) {
            if ($map === []) {
                break;
            }
            $values = $this->instagramDay($a, $token, $map, $day);
            foreach ($values as $ours => $value) {
                $this->metric($a, $day->toDateString(), $ours, $value);
            }
        }

        // New followers per day (the platform keeps the last 30 days, not today).
        if ($gain) {
            try {
                $since = $from->max(CarbonImmutable::now('UTC')->subDays(29));
                $data = $this->get($a->external_id.'/insights', [
                    'metric' => $gain, 'period' => 'day',
                    'since' => $since->startOfDay()->getTimestamp(), 'until' => $to->startOfDay()->getTimestamp(),
                ], $token)['data'] ?? [];
                foreach ($data[0]['values'] ?? [] as $v) {
                    $this->metric($a, CarbonImmutable::parse($v['end_time'])->subDay()->toDateString(), 'follower_gain', $v['value'] ?? null);
                }
            } catch (SocialApiException $e) {
                if ($e->auth) {
                    throw $e;
                }
                $this->skip('follower_gain', $e->getMessage());
            }
        }

        $profile = $this->get($a->external_id, ['fields' => 'followers_count,media_count,username'], $token);
        $this->snapshot($a, 'followers', $profile['followers_count'] ?? null);

        $media = $this->get($a->external_id.'/media', [
            'fields' => 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count',
            'limit' => min(100, (int) config('social_accounts.max_posts')),
        ], $token)['data'] ?? [];
        foreach ($media as $m) {
            $metrics = ['likes' => (int) ($m['like_count'] ?? 0), 'comments' => (int) ($m['comments_count'] ?? 0)];
            try {
                foreach ($this->get($m['id'].'/insights', ['metric' => 'views,reach,saved,shares,total_interactions'], $token)['data'] ?? [] as $row) {
                    $key = ['saved' => 'saves', 'total_interactions' => 'engagements'][$row['name']] ?? $row['name'];
                    $metrics[$key] = $row['values'][0]['value'] ?? ($row['total_value']['value'] ?? null);
                }
            } catch (SocialApiException $e) {
                if ($e->auth) {
                    throw $e;
                }
                // Some media (e.g. old or album children) have no insights; keep the public counts.
            }
            $format = match (true) {
                ($m['media_product_type'] ?? '') === 'REELS' => 'Reel',
                ($m['media_product_type'] ?? '') === 'STORY' => 'Story',
                ($m['media_type'] ?? '') === 'CAROUSEL_ALBUM' => 'Carousel',
                ($m['media_type'] ?? '') === 'VIDEO' => 'Video',
                default => 'Image',
            };
            $this->post($a, (string) $m['id'], $m['permalink'] ?? null, $format, $m['caption'] ?? null,
                isset($m['timestamp']) ? CarbonImmutable::parse($m['timestamp']) : null, array_filter($metrics, fn ($v) => $v !== null));
        }
    }

    /**
     * One day's totals. If the platform rejects one of the metric names, ask
     * for each separately once so the others still arrive.
     *
     * @param  array<string, string>  $map  ours => theirs (shrinks as metrics are rejected)
     * @return array<string, float|int>
     */
    private function instagramDay(SocialAccount $a, string $token, array &$map, CarbonImmutable $day): array
    {
        $query = fn (array $metrics) => $this->get($a->external_id.'/insights', [
            'metric' => implode(',', $metrics), 'metric_type' => 'total_value', 'period' => 'day',
            'since' => $day->startOfDay()->getTimestamp(), 'until' => $day->addDay()->startOfDay()->getTimestamp(),
        ], $token)['data'] ?? [];

        try {
            $rows = $query(array_values($map));
        } catch (SocialApiException $e) {
            if ($e->auth || $e->apiCode !== 100) {
                throw $e;
            }
            $rows = [];
            foreach ($map as $ours => $theirs) {
                try {
                    $rows = array_merge($rows, $query([$theirs]));
                } catch (SocialApiException $inner) {
                    if ($inner->auth) {
                        throw $inner;
                    }
                    $this->skip($ours, $inner->getMessage());
                    unset($map[$ours]);
                }
            }
        }

        $byTheirs = array_flip($map);
        $out = [];
        foreach ($rows as $row) {
            if (isset($byTheirs[$row['name'] ?? '']) && is_numeric($row['total_value']['value'] ?? null)) {
                $out[$byTheirs[$row['name']]] = $row['total_value']['value'];
            }
        }

        return $out;
    }
}
