<?php

namespace App\Support\Crm;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;

/**
 * Where a CRM lead came from: one key per real way leads reach P23.
 *
 * Every lead stores its origin (crm_leads.origin), worked out on save from
 * how it was captured (capture_method) and, for leads typed in or imported,
 * the source the person gave (source). The add form, the lead details, the
 * source filter, the lead lists and CRM analytics all read this one value,
 * so a lead shows the same source everywhere.
 *
 * channel is a separate fact: the medium the person used (website, LinkedIn,
 * WhatsApp...), not where the lead came from.
 */
final class LeadOrigin
{
    /**
     * In display order. group: shown together in the filter.
     * manual: a person may choose it when adding or editing a lead by hand.
     *
     * @var array<string, array{label: string, group: string, manual: bool, how: string}>
     */
    public const ORIGINS = [
        'website_contact' => ['label' => 'Website · Contact form', 'group' => 'website', 'manual' => false, 'how' => 'Sent the contact form on p23africa.com.'],
        'website_assessment' => ['label' => 'Website · Readiness assessment', 'group' => 'website', 'manual' => false, 'how' => 'Completed the African Market Entry Readiness Assessment on p23africa.com.'],
        'website_unfinished' => ['label' => 'Website · Unfinished form', 'group' => 'website', 'manual' => false, 'how' => 'Started the readiness assessment or contact form on p23africa.com, left an email, but did not finish. Becomes the finished form\'s source if they complete it later.'],
        'website_consultation' => ['label' => 'Website · Consultation', 'group' => 'website', 'manual' => false, 'how' => 'Applied for a consultation on p23africa.com.'],
        'funding_directory' => ['label' => 'Website · Funding Directory', 'group' => 'website', 'manual' => false, 'how' => 'Bought Funding Directory access on p23africa.com.'],
        'website_other' => ['label' => 'Website · Other', 'group' => 'website', 'manual' => true, 'how' => 'Came through the website, recorded by hand or in an import.'],
        'noel54' => ['label' => 'NOEL54 / BRN application', 'group' => 'partnerships', 'manual' => false, 'how' => 'Applied for NOEL54 / BRN membership.'],
        'event' => ['label' => 'Event booking', 'group' => 'events', 'manual' => false, 'how' => 'Booked a seat at a P23 event.'],
        'whatsapp' => ['label' => 'WhatsApp', 'group' => 'direct', 'manual' => false, 'how' => 'Messaged P23 on WhatsApp.'],
        'smart_leads' => ['label' => 'Smart Leads', 'group' => 'prospecting', 'manual' => false, 'how' => 'Found by Smart Leads prospecting.'],
        'social_listening' => ['label' => 'Social Listening', 'group' => 'prospecting', 'manual' => false, 'how' => 'Found by Social Listening.'],
        'customer_expansion' => ['label' => 'Existing customer', 'group' => 'customers', 'manual' => false, 'how' => 'A new opportunity with an existing customer.'],
        'referral' => ['label' => 'Referral', 'group' => 'direct', 'manual' => true, 'how' => 'Referred by someone (or a partner).'],
        'cold_outreach' => ['label' => 'Cold outreach', 'group' => 'prospecting', 'manual' => true, 'how' => 'P23 reached out first.'],
        'import' => ['label' => 'Bulk import', 'group' => 'other', 'manual' => false, 'how' => 'Imported from a spreadsheet; the file\'s own source is kept as the detail.'],
        'manual' => ['label' => 'Added manually', 'group' => 'other', 'manual' => true, 'how' => 'Typed in by a team member.'],
    ];

    /** Filter-only groups: one choice that matches several origins. */
    public const GROUPS = [
        'website' => 'Website (all forms)',
    ];

    /** How the lead was captured → origin. These are system facts. */
    private const BY_CAPTURE = [
        'website_form' => 'website_contact',
        'consultation_form' => 'website_consultation',
        'quiz_form' => 'website_assessment',
        'website_form_draft' => 'website_unfinished',
        'website_purchase' => 'funding_directory',
        'brn_form' => 'noel54',
        'event_seat' => 'event',
        'whatsapp' => 'whatsapp',
        'smart_lead' => 'smart_leads',
        'social_listening' => 'social_listening',
        'customer' => 'customer_expansion',
    ];

    /** A typed-in or imported source (normalised) → origin. */
    private const BY_SOURCE = [
        'website' => 'website_other', 'web' => 'website_other', 'website_form' => 'website_other', 'website_other' => 'website_other',
        'contact_form' => 'website_contact', 'website_contact' => 'website_contact',
        'consultation' => 'website_consultation', 'website_consultation' => 'website_consultation',
        'readiness_assessment' => 'website_assessment', 'website_assessment' => 'website_assessment',
        'unfinished_form' => 'website_unfinished', 'website_unfinished' => 'website_unfinished',
        'funding_directory' => 'funding_directory',
        'noel54' => 'noel54', 'brn' => 'noel54',
        'whatsapp' => 'whatsapp',
        'sales_engine' => 'smart_leads', 'smart_lead' => 'smart_leads', 'smart_leads' => 'smart_leads',
        'social_listening' => 'social_listening', 'social_media' => 'social_listening',
        'customer_expansion' => 'customer_expansion',
        'referral' => 'referral', 'referrals' => 'referral', 'partner' => 'referral', 'partnership' => 'referral',
        'cold_outreach' => 'cold_outreach', 'outreach' => 'cold_outreach',
        'manual' => 'manual', 'agent_upload' => 'manual', 'manager_upload' => 'manual',
    ];

    /** Old filter keys still found in saved links. */
    private const ALIASES = [
        'contact_form' => 'website_contact', 'consultation' => 'website_consultation', 'consultation_form' => 'website_consultation',
        'sales_engine' => 'smart_leads', 'smart_lead' => 'smart_leads', 'social_media' => 'social_listening', 'social' => 'social_listening',
        'bulk_import' => 'import', 'csv' => 'import', 'brn' => 'noel54', 'brn_form' => 'noel54', 'partnership' => 'noel54', 'partnerships' => 'noel54',
        'events' => 'event', 'event_seat' => 'event', 'referrals' => 'referral', 'web' => 'website', 'website_form' => 'website',
    ];

    public static function resolve(?string $source, ?string $captureMethod): string
    {
        $capture = self::slug($captureMethod);
        if (isset(self::BY_CAPTURE[$capture])) {
            return self::BY_CAPTURE[$capture];
        }

        $origin = self::BY_SOURCE[self::slug($source)] ?? self::byLabel($source);
        // A spreadsheet row marked as someone's upload is still an import.
        if ($origin === 'manual' && $capture === 'import') {
            return 'import';
        }
        if ($origin !== null) {
            return $origin;
        }

        return $capture === 'import' ? 'import' : 'manual';
    }

    /** A label as the CRM shows it (e.g. from an exported file) → its key. */
    private static function byLabel(?string $text): ?string
    {
        $text = Str::lower(trim((string) $text));
        foreach (self::ORIGINS as $key => $origin) {
            if ($text !== '' && Str::lower($origin['label']) === $text) {
                return $key;
            }
        }

        return null;
    }

    public static function label(?string $origin): string
    {
        return self::ORIGINS[$origin ?? '']['label'] ?? self::ORIGINS['manual']['label'];
    }

    /**
     * The source text a person typed or an import carried, when it says more
     * than the origin label (e.g. "Trade Event" on an imported lead).
     */
    public static function detail(?string $source, string $origin): ?string
    {
        $text = trim((string) $source);
        if ($text === '' || isset(self::BY_SOURCE[self::slug($text)]) || self::byLabel($text) !== null
            || in_array(self::slug($text), ['bulk_import', 'import'], true)) {
            return null;
        }

        return Str::limit($text, 80);
    }

    /** Can a person change this lead's source? Only for leads typed in or imported. */
    public static function isEditable(?string $captureMethod): bool
    {
        return ! isset(self::BY_CAPTURE[self::slug($captureMethod)]);
    }

    /** @return array<int, string> */
    public static function manualKeys(): array
    {
        return array_keys(array_filter(self::ORIGINS, fn ($o) => $o['manual']));
    }

    /** Filter a lead query by an origin key, a group key or an old alias. Returns false if unknown. */
    public static function apply(Builder $query, string $key): bool
    {
        $key = self::slug($key);
        $key = self::ALIASES[$key] ?? $key;

        if (isset(self::GROUPS[$key])) {
            $query->whereIn('crm_leads.origin', array_keys(array_filter(self::ORIGINS, fn ($o) => $o['group'] === $key)));

            return true;
        }
        if (isset(self::ORIGINS[$key])) {
            $query->where('crm_leads.origin', $key);

            return true;
        }

        return false;
    }

    /** @return array<int, array{key: string, label: string, how: string, manual: bool, group: string}> */
    public static function options(): array
    {
        return collect(self::ORIGINS)->map(fn ($o, $key) => [
            'key' => $key, 'label' => $o['label'], 'how' => $o['how'], 'manual' => $o['manual'], 'group' => $o['group'],
        ])->values()->all();
    }

    private static function slug(?string $value): string
    {
        return Str::of((string) $value)->trim()->lower()->replaceMatches('/[\s\-\/]+/', '_')->toString();
    }
}
