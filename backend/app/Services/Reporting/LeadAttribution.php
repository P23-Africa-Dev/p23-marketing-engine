<?php

namespace App\Services\Reporting;

use Illuminate\Support\Str;

/**
 * Places a lead in exactly one Lead Source Split slice (config/reporting.php):
 *
 * 1. Referrals: answered "Referrals" to "How did you hear about us?", or the
 *    lead's source is referral.
 * 2. Events: booked a seat at a P23 event, or the source is event.
 * 3. Partnerships: a NOEL54 / BRN membership application, or a partner source.
 * 4. Website: the contact form, consultation form or a Funding Directory purchase.
 * 5. Others: everything else (WhatsApp, manual entry, Smart Leads, imports, unknown).
 *
 * Shared with /analytics.
 */
class LeadAttribution
{
    /** @return array<string, array{label: string, color: string}> */
    public function slices(): array
    {
        return (array) config('reporting.sources');
    }

    /**
     * @param  array<string, mixed>|null  $meta
     */
    public function sliceFor(?string $source, ?string $captureMethod, ?array $meta): string
    {
        $rules = (array) config('reporting.attribution');
        $source = Str::lower(trim((string) $source));
        $capture = Str::lower(trim((string) $captureMethod));
        $answer = Str::lower(trim((string) ($meta['referral_source'] ?? '')));

        $in = fn (string $value, string $key) => $value !== '' && in_array($value, (array) ($rules[$key] ?? []), true);

        return match (true) {
            $in($answer, 'referral_answers') || $in($source, 'referral_sources') => 'referrals',
            $in($capture, 'event_capture_methods') || $in($source, 'event_sources') => 'events',
            $in($capture, 'partnership_capture_methods') || $in($source, 'partnership_sources') => 'partnerships',
            $in($capture, 'website_capture_methods') || $in($source, 'website_sources') => 'website',
            default => 'others',
        };
    }
}
