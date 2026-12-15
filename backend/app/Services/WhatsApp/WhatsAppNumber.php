<?php

namespace App\Services\WhatsApp;

use App\Services\Enrichment\PhoneNumberNormalizer;

/**
 * Turns the phone numbers people type into WhatsApp ids (E.164 digits,
 * no "+"). Reuses the enrichment normaliser, so national trunk zeros
 * ("+44 07911 123456") and country hints ("Lagos, Nigeria") are handled
 * the same way everywhere.
 */
class WhatsAppNumber
{
    public function __construct(private readonly PhoneNumberNormalizer $normalizer) {}

    /**
     * WhatsApp id ("447911123456") or null when the number is not usable.
     */
    public function waId(?string $phone, ?string $locationHint = null): ?string
    {
        $phone = trim((string) $phone);
        if ($phone === '') {
            return null;
        }

        $country = $locationHint ? $this->normalizer->countryFromLocation($locationHint) : null;
        $e164 = $this->normalizer->toE164($phone, $country);
        if ($e164 === null) {
            return null;
        }

        $digits = ltrim($e164, '+');

        return strlen($digits) >= 8 && strlen($digits) <= 15 ? $digits : null;
    }

    public static function e164(string $waId): string
    {
        return '+'.ltrim($waId, '+');
    }
}
