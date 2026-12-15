<?php

namespace App\Services\Customers;

use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use Illuminate\Support\Str;

/**
 * Finds the existing customer a company, email or website belongs to, so a
 * second deal (or a website purchase) lands on the same account.
 */
class CustomerMatcher
{
    private const LEGAL_SUFFIXES = [
        'ltd', 'limited', 'inc', 'incorporated', 'llc', 'plc', 'co', 'company', 'corp', 'corporation',
        'group', 'holdings', 'the', 'gmbh', 'sa', 'pty', 'llp', 'nig', 'ng',
    ];

    public static function normalizeName(?string $name): ?string
    {
        $name = Str::lower(Str::ascii(trim((string) $name)));
        if ($name === '') {
            return null;
        }
        $name = preg_replace('/[^a-z0-9 ]+/', ' ', $name) ?? '';
        $words = array_filter(explode(' ', $name), fn ($w) => $w !== '' && ! in_array($w, self::LEGAL_SUFFIXES, true));
        $normalized = implode(' ', $words);

        return mb_strlen($normalized) >= 2 ? $normalized : null;
    }

    public static function domainFromUrl(?string $url): ?string
    {
        $url = trim((string) $url);
        if ($url === '') {
            return null;
        }
        if (! preg_match('#^https?://#i', $url)) {
            $url = 'https://'.$url;
        }
        $host = parse_url($url, PHP_URL_HOST);
        if (! is_string($host) || ! str_contains($host, '.')) {
            return null;
        }
        $host = Str::lower(preg_replace('/^www\./i', '', $host) ?? $host);
        // A LinkedIn/Instagram page is not a company domain.
        foreach (['linkedin.com', 'instagram.com', 'facebook.com', 'x.com', 'twitter.com', 'tiktok.com', 'youtube.com'] as $social) {
            if ($host === $social || str_ends_with($host, '.'.$social)) {
                return null;
            }
        }

        return $host;
    }

    public static function domainFromEmail(?string $email): ?string
    {
        $email = Str::lower(trim((string) $email));
        if (! str_contains($email, '@')) {
            return null;
        }
        $domain = substr($email, strrpos($email, '@') + 1);

        return self::isFreeEmailDomain($domain) || ! str_contains($domain, '.') ? null : $domain;
    }

    public static function isFreeEmailDomain(string $domain): bool
    {
        return in_array(Str::lower($domain), (array) config('customers.free_email_domains', []), true);
    }

    /**
     * @param  array{name?: ?string, website?: ?string, emails?: array<int, ?string>}  $hints
     */
    public function find(int $organizationId, array $hints): ?Customer
    {
        $emails = array_values(array_filter(array_map(fn ($e) => Str::lower(trim((string) $e)), $hints['emails'] ?? [])));

        // 1. A known contact's exact email.
        if ($emails !== []) {
            $customerId = CustomerContact::query()->where('organization_id', $organizationId)
                ->whereIn('email', $emails)->value('customer_id');
            if ($customerId && ($customer = Customer::query()->find($customerId))) {
                return $customer;
            }
        }

        // 2. The company domain (website, then company email domains).
        $domains = array_values(array_unique(array_filter([
            self::domainFromUrl($hints['website'] ?? null),
            ...array_map(fn ($e) => self::domainFromEmail($e), $emails),
        ])));
        if ($domains !== []) {
            $customer = Customer::query()->where('organization_id', $organizationId)->whereIn('domain', $domains)->oldest('id')->first();
            if ($customer) {
                return $customer;
            }
        }

        // 3. The normalised company name.
        $normalized = self::normalizeName($hints['name'] ?? null);
        if ($normalized !== null) {
            return Customer::query()->where('organization_id', $organizationId)->where('normalized_name', $normalized)->oldest('id')->first();
        }

        return null;
    }
}
