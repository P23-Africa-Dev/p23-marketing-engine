<?php

namespace App\Services\SocialAccounts\Providers;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialAccountMetric;
use App\Models\Social\SocialPost;
use App\Services\SocialAccounts\SocialApiException;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Response;

/**
 * Reads one provider's accounts and figures.
 *
 *  - discover(): the accounts a fresh token gives access to
 *  - sync(): daily account metrics for [from, to], today's follower count and
 *    recent posts with their lifetime figures. Returns the metrics the
 *    platform would not give, so the account can say so.
 */
abstract class SocialProvider
{
    /** @var array<string, string> metric => reason */
    protected array $skipped = [];

    /**
     * @param  array{access_token: string, refresh_token: ?string, expires_in: ?int, scopes: list<string>}  $tokens
     * @return list<array<string, mixed>> SocialAccount attributes
     */
    abstract public function discover(array $tokens): array;

    /** @return array<string, string> skipped metrics */
    abstract public function sync(SocialAccount $account, CarbonImmutable $from, CarbonImmutable $to): array;

    protected function metric(SocialAccount $account, string $date, string $metric, float|int|null $value): void
    {
        if ($value === null) {
            return;
        }
        SocialAccountMetric::updateOrCreate(
            ['social_account_id' => $account->id, 'date' => $date, 'metric' => $metric],
            ['value' => $value],
        );
    }

    /** A running total (followers) recorded for today. */
    protected function snapshot(SocialAccount $account, string $metric, float|int|null $value): void
    {
        $this->metric($account, CarbonImmutable::now('UTC')->toDateString(), $metric, $value);
    }

    /** @param  array<string, int|float>  $metrics */
    protected function post(SocialAccount $account, string $id, ?string $url, ?string $format, ?string $title, ?CarbonImmutable $published, array $metrics): void
    {
        if (! isset($metrics['engagements'])) {
            $metrics['engagements'] = (int) (($metrics['likes'] ?? 0) + ($metrics['comments'] ?? 0) + ($metrics['shares'] ?? 0) + ($metrics['saves'] ?? 0));
        }
        SocialPost::updateOrCreate(
            ['social_account_id' => $account->id, 'external_id' => $id],
            [
                'url' => $url ? mb_substr($url, 0, 1000) : null,
                'format' => $format,
                'title' => $title !== null ? mb_substr(trim(preg_replace('/\s+/u', ' ', $title)), 0, 500) : null,
                'published_at' => $published?->utc(),
                'metrics' => array_map(fn ($v) => is_numeric($v) ? $v + 0 : $v, $metrics),
                'synced_at' => now(),
            ],
        );
    }

    /** @return array<string, mixed> */
    protected function ok(Response $response, string $label): array
    {
        if ($response->successful()) {
            return (array) $response->json();
        }

        $body = (array) $response->json();
        $err = $body['error'] ?? [];
        $code = is_array($err) ? ($err['code'] ?? null) : null;
        $message = is_array($err) ? ($err['message'] ?? null) : (is_string($err) ? $err : null);
        $message ??= $body['message'] ?? $body['detail'] ?? $body['title'] ?? ('HTTP '.$response->status());
        $auth = $response->status() === 401 || in_array((int) $code, [190, 102], true)
            || ($response->status() === 403 && is_string($message) && stripos($message, 'token') !== false);

        throw new SocialApiException("{$label}: {$message}", $auth, is_numeric($code) ? (int) $code : $response->status());
    }

    protected function skip(string $metric, string $reason): void
    {
        $this->skipped[$metric] = mb_substr($reason, 0, 200);
    }

    /** @return array<string, string> */
    protected function skippedAndReset(): array
    {
        $s = $this->skipped;
        $this->skipped = [];

        return $s;
    }
}
