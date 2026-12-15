<?php

namespace App\Services\WhatsApp;

use RuntimeException;

/**
 * A Graph API error, classified so callers can react without parsing
 * Meta's codes: retry later, stop messaging a number, or alert an admin.
 */
class WhatsAppApiException extends RuntimeException
{
    public const KIND_NOT_ON_WHATSAPP = 'not_on_whatsapp';

    public const KIND_WINDOW_CLOSED = 'window_closed';

    public const KIND_RATE_LIMITED = 'rate_limited';

    public const KIND_OPTED_OUT_MARKETING = 'opted_out_marketing';

    public const KIND_AUTH = 'auth';

    public const KIND_TEMPLATE = 'template';

    public const KIND_NETWORK = 'network';

    public const KIND_NOT_CONFIGURED = 'not_configured';

    public const KIND_OTHER = 'other';

    public function __construct(
        string $message,
        public readonly string $kind = self::KIND_OTHER,
        public readonly ?int $metaCode = null,
        public readonly ?int $httpStatus = null,
    ) {
        parent::__construct($message);
    }

    /**
     * @param  array<string, mixed>|null  $error  Meta's `error` object
     */
    public static function fromMeta(?array $error, int $httpStatus): self
    {
        $code = isset($error['code']) ? (int) $error['code'] : null;
        $detail = trim((string) ($error['error_data']['details'] ?? ''));
        $message = trim((string) ($error['message'] ?? 'WhatsApp request failed'));
        if ($detail !== '' && ! str_contains($message, $detail)) {
            $message .= ': '.$detail;
        }

        return new self(self::friendly($code, $message), self::classify($code, $httpStatus), $code, $httpStatus);
    }

    public static function classify(?int $code, ?int $httpStatus = null): string
    {
        return match (true) {
            $code === 131026 => self::KIND_NOT_ON_WHATSAPP,
            $code === 131047 => self::KIND_WINDOW_CLOSED,
            in_array($code, [4, 80007, 130429, 131048, 131056, 133016], true) => self::KIND_RATE_LIMITED,
            $code === 131050 => self::KIND_OPTED_OUT_MARKETING,
            in_array($code, [190, 10, 200, 3], true) => self::KIND_AUTH,
            $code !== null && $code >= 132000 && $code < 133000 => self::KIND_TEMPLATE,
            $code === null && ($httpStatus === null || $httpStatus >= 500) => self::KIND_NETWORK,
            in_array($code, [1, 2, 131000, 131016], true) => self::KIND_NETWORK,
            default => self::KIND_OTHER,
        };
    }

    /** Plain-language reason for the rep. */
    public static function friendly(?int $code, string $fallback): string
    {
        return match (self::classify($code)) {
            self::KIND_NOT_ON_WHATSAPP => 'This number is not on WhatsApp (or cannot receive messages).',
            self::KIND_WINDOW_CLOSED => 'More than 24 hours since their last reply. Send an approved template instead.',
            self::KIND_RATE_LIMITED => 'WhatsApp is rate-limiting this number. The message will be retried.',
            self::KIND_OPTED_OUT_MARKETING => 'This person has stopped marketing messages from businesses.',
            self::KIND_AUTH => 'The WhatsApp access token is invalid or expired. An admin needs to update it.',
            self::KIND_TEMPLATE => 'The template was rejected by WhatsApp ('.$fallback.').',
            default => $fallback,
        };
    }

    public function retryable(): bool
    {
        return in_array($this->kind, [self::KIND_RATE_LIMITED, self::KIND_NETWORK], true);
    }
}
