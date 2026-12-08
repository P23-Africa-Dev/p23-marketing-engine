<?php

namespace App\Legacy;

/**
 * HMAC-SHA256 signing shared with the old P23 Africa site
 * (mirror of App\Bridge\BridgeSignature there — keep them identical).
 *
 * Signed string: "{timestamp}\n{METHOD}\n{path?query}\n{raw body}"
 */
final class BridgeSignature
{
    public const TIMESTAMP_HEADER = 'X-Bridge-Timestamp';

    public const SIGNATURE_HEADER = 'X-Bridge-Signature';

    public static function sign(string $secret, int $timestamp, string $method, string $pathWithQuery, string $body): string
    {
        $payload = $timestamp."\n".strtoupper($method)."\n".$pathWithQuery."\n".$body;

        return 'sha256='.hash_hmac('sha256', $payload, $secret);
    }

    /**
     * @return array<string, string>
     */
    public static function headers(string $secret, string $method, string $pathWithQuery, string $body, ?int $timestamp = null): array
    {
        $timestamp ??= time();

        return [
            self::TIMESTAMP_HEADER => (string) $timestamp,
            self::SIGNATURE_HEADER => self::sign($secret, $timestamp, $method, $pathWithQuery, $body),
        ];
    }

    public static function verify(
        string $secret,
        ?string $timestamp,
        ?string $signature,
        string $method,
        string $pathWithQuery,
        string $body,
        int $maxSkew,
    ): bool {
        if ($timestamp === null || $signature === null || ! ctype_digit($timestamp)) {
            return false;
        }

        if (abs(time() - (int) $timestamp) > $maxSkew) {
            return false;
        }

        return hash_equals(self::sign($secret, (int) $timestamp, $method, $pathWithQuery, $body), $signature);
    }
}
