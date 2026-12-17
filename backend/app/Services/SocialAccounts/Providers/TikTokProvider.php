<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialApiException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/**
 * A TikTok account (Display API v2). TikTok reports figures per video only,
 * so period totals count the videos published in the period.
 */
class TikTokProvider extends SocialProvider
{
    private const API = 'https://open.tiktokapis.com/v2/';

    /** TikTok answers 200 with error.code != "ok" on failures. */
    private function checked(array $body): array
    {
        $code = $body['error']['code'] ?? 'ok';
        if ($code !== 'ok') {
            throw new SocialApiException('TikTok: '.($body['error']['message'] ?? $code), in_array($code, ['access_token_invalid', 'scope_not_authorized'], true));
        }

        return $body['data'] ?? [];
    }

    public function discover(array $tokens): array
    {
        $u = $this->checked($this->ok(Http::timeout(30)->acceptJson()->withToken($tokens['access_token'])->get(self::API.'user/info/', [
            'fields' => 'open_id,display_name,username,profile_deep_link,follower_count',
        ]), 'TikTok'))['user'] ?? null;
        if (! $u) {
            return [];
        }

        return [[
            'provider' => 'tiktok', 'platform' => 'tiktok', 'external_id' => (string) $u['open_id'], 'name' => $u['display_name'] ?? null,
            'handle' => isset($u['username']) ? '@'.$u['username'] : null,
            'url' => $u['profile_deep_link'] ?? (isset($u['username']) ? 'https://www.tiktok.com/@'.$u['username'] : null),
            'access_token' => $tokens['access_token'], 'refresh_token' => $tokens['refresh_token'],
            'token_expires_at' => $tokens['expires_in'] ? now()->addSeconds($tokens['expires_in']) : null,
            'scopes' => $tokens['scopes'], 'meta' => [],
        ]];
    }

    public function sync(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $token = (string) $a->access_token;
        $u = $this->checked($this->ok(Http::timeout(30)->acceptJson()->withToken($token)->get(self::API.'user/info/', [
            'fields' => 'open_id,follower_count,likes_count,video_count',
        ]), 'TikTok'))['user'] ?? [];
        $this->snapshot($a, 'followers', $u['follower_count'] ?? null);

        $max = (int) config('social_accounts.max_posts');
        $cursor = null;
        $seen = 0;
        do {
            $data = $this->checked($this->ok(Http::timeout(30)->acceptJson()->withToken($token)
                ->post(self::API.'video/list/?fields=id,title,video_description,create_time,share_url,view_count,like_count,comment_count,share_count',
                    array_filter(['max_count' => 20, 'cursor' => $cursor], fn ($v) => $v !== null)), 'TikTok'));
            foreach ($data['videos'] ?? [] as $v) {
                $seen++;
                $this->post($a, (string) $v['id'], $v['share_url'] ?? null, 'Video', ($v['title'] ?? '') ?: ($v['video_description'] ?? null),
                    isset($v['create_time']) ? CarbonImmutable::createFromTimestamp((int) $v['create_time'], 'UTC') : null, [
                        'views' => (int) ($v['view_count'] ?? 0), 'likes' => (int) ($v['like_count'] ?? 0),
                        'comments' => (int) ($v['comment_count'] ?? 0), 'shares' => (int) ($v['share_count'] ?? 0),
                    ]);
            }
            $cursor = $data['cursor'] ?? null;
        } while (! empty($data['has_more']) && $seen < $max && $cursor !== null);

        return $this->skippedAndReset();
    }
}
