<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/**
 * An X account (API v2). X reports figures per post only, so period totals
 * count the posts published in the period (config social_accounts.counting).
 */
class XProvider extends SocialProvider
{
    private function get(string $path, array $query, string $token): array
    {
        return $this->ok(Http::timeout(30)->acceptJson()->withToken($token)->get('https://api.x.com/2/'.$path, $query), 'X');
    }

    public function discover(array $tokens): array
    {
        $u = $this->get('users/me', ['user.fields' => 'public_metrics,username,name'], $tokens['access_token'])['data'] ?? null;
        if (! $u) {
            return [];
        }

        return [[
            'provider' => 'x', 'platform' => 'x', 'external_id' => (string) $u['id'], 'name' => $u['name'] ?? null,
            'handle' => '@'.$u['username'], 'url' => 'https://x.com/'.$u['username'],
            'access_token' => $tokens['access_token'], 'refresh_token' => $tokens['refresh_token'],
            'token_expires_at' => $tokens['expires_in'] ? now()->addSeconds($tokens['expires_in']) : null,
            'scopes' => $tokens['scopes'], 'meta' => [],
        ]];
    }

    public function sync(SocialAccount $a, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $token = (string) $a->access_token;
        $me = $this->get('users/me', ['user.fields' => 'public_metrics'], $token)['data'] ?? [];
        $this->snapshot($a, 'followers', $me['public_metrics']['followers_count'] ?? null);

        $tweets = $this->get("users/{$a->external_id}/tweets", [
            'max_results' => max(5, min(100, (int) config('social_accounts.max_posts'))),
            'exclude' => 'retweets,replies',
            'tweet.fields' => 'created_at,public_metrics,text,attachments,entities',
        ], $token)['data'] ?? [];
        foreach ($tweets as $t) {
            $m = $t['public_metrics'] ?? [];
            $this->post($a, (string) $t['id'], 'https://x.com/i/web/status/'.$t['id'], isset($t['attachments']) ? 'Media' : 'Text', $t['text'] ?? null,
                isset($t['created_at']) ? CarbonImmutable::parse($t['created_at']) : null, [
                    'views' => (int) ($m['impression_count'] ?? 0), 'likes' => (int) ($m['like_count'] ?? 0),
                    'comments' => (int) ($m['reply_count'] ?? 0), 'shares' => (int) (($m['retweet_count'] ?? 0) + ($m['quote_count'] ?? 0)),
                    'saves' => (int) ($m['bookmark_count'] ?? 0),
                ], self::firstLink(...array_map(fn ($u) => $u['unwound_url'] ?? $u['expanded_url'] ?? null, $t['entities']['urls'] ?? [])));
        }

        return $this->skippedAndReset();
    }
}
