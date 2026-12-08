<?php

namespace App\Legacy;

use App\Legacy\Exceptions\BridgeException;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Signed HTTP client for the old site's /api/bridge/v1 API.
 */
class BridgeClient
{
    public function __construct(
        private readonly string $baseUrl,
        private readonly string $secret,
        private readonly int $timeout = 20,
    ) {}

    /** @var array<string, string>|null */
    private ?array $actor = null;

    /**
     * Attribute the next calls to a Marketing Engine user (shown in the old
     * site's activity log). Returns a copy; the original is unchanged.
     */
    public function as(User $user): self
    {
        $clone = clone $this;
        $clone->actor = ['email' => $user->email, 'name' => $user->name, 'role' => (string) $user->primaryRole()];

        return $clone;
    }

    /**
     * @return array<string, mixed>
     */
    public function delete(string $path): array
    {
        return $this->send('DELETE', $path);
    }

    public static function fromConfig(): self
    {
        $baseUrl = (string) config('legacy.base_url');
        $secret = (string) config('legacy.secret');

        if (! config('legacy.enabled') || $baseUrl === '' || $secret === '') {
            throw new BridgeException('The legacy bridge is not configured (LEGACY_BRIDGE_ENABLED / LEGACY_BASE_URL / LEGACY_BRIDGE_SECRET).', 503);
        }

        return new self($baseUrl, $secret, (int) config('legacy.timeout', 20));
    }

    /**
     * @param  array<string, scalar|null>  $query
     * @return array<string, mixed>
     */
    public function get(string $path, array $query = []): array
    {
        return $this->send('GET', $path, $query);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function post(string $path, array $payload = []): array
    {
        return $this->send('POST', $path, [], $payload);
    }

    /**
     * @param  array<string, scalar|null>  $query
     * @param  array<string, mixed>|null  $payload
     * @return array<string, mixed>
     */
    private function send(string $method, string $path, array $query = [], ?array $payload = null): array
    {
        $query = array_filter($query, fn ($v) => $v !== null && $v !== '');
        $url = $this->baseUrl.'/api/bridge/v1/'.ltrim($path, '/')
            .($query !== [] ? '?'.http_build_query($query, '', '&', PHP_QUERY_RFC3986) : '');

        $parts = parse_url($url);
        $pathWithQuery = ($parts['path'] ?? '/').(isset($parts['query']) ? '?'.$parts['query'] : '');
        $body = $payload === null ? '' : json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        $request = Http::timeout($this->timeout)
            ->acceptJson()
            ->withHeaders(BridgeSignature::headers($this->secret, $method, $pathWithQuery, $body));

        if ($this->actor !== null) {
            $request = $request->withHeaders(['X-Acting-User' => json_encode($this->actor)]);
        }

        if ($payload !== null) {
            $request = $request->withBody($body, 'application/json');
        }

        try {
            /** @var Response $response */
            $response = $request->send($method, $url);
        } catch (ConnectionException $e) {
            throw new BridgeException('Could not reach the P23 Africa website: '.$e->getMessage(), 502, previous: $e);
        }

        if ($response->failed()) {
            $message = $response->json('message') ?: 'The P23 Africa website returned an error.';

            throw new BridgeException((string) $message, $response->status() >= 500 ? 502 : $response->status(), $response->json('errors') ?? []);
        }

        return (array) $response->json();
    }
}
