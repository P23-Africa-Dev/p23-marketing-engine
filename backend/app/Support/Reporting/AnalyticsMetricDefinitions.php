<?php

namespace App\Support\Reporting;

/**
 * Plain-English definitions of every /analytics figure, sent with each
 * response (data.definitions) for the ⓘ hints and written into the CSV
 * export. They describe the code that computes them (WebsiteAnalyticsService,
 * SocialAnalyticsService, SocialPlatformAnalyticsService): change both together.
 *
 * Each entry: what (one line), how (how it is counted), note (source, limits).
 */
final class AnalyticsMetricDefinitions
{
    private const PREV = 'The change compares with the same length of time just before. "All time" has no earlier period, so no change is shown.';

    private const SESSION = 'A session is one person\'s visit to p23africa.com: their page views with no gap longer than 30 minutes. Bots and automated tools are removed using the same rules as the website.';

    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function website(bool $ctaTracking): array
    {
        return [
            'website.hero' => [
                'what' => 'How many real visits the website had, and by how many people.',
                'how' => self::SESSION.' Visitors = different devices (the website\'s visitor id, or IP address + browser when there is none).',
                'note' => 'Pages per session = page views ÷ sessions. Bounce rate = sessions that saw only one page ÷ sessions. Average time on page uses only page views where the website measured the time (it started measuring on 15 Dec 2026). '.self::PREV,
            ],
            'website.pipeline' => [
                'what' => 'Budget of the leads that came in through website forms.',
                'how' => 'CRM leads created from a website form (contact, consultation, NOEL/BRN, event seat, Funding Directory purchase) that first arrived in this period. Their stated budgets are added up in British pounds; lost leads are left out.',
                'note' => '"Matched to their visit" = leads tied to the browsing session that brought them (by the website\'s session or visitor id, or the same IP address within the 24 hours before the form was sent). '.self::PREV,
            ],
            'website.cvr' => [
                'what' => 'How many website visits turned into a lead.',
                'how' => 'Website leads that arrived in the period ÷ sessions in the period.',
                'note' => 'Example: 12 leads from 4,000 sessions = 0.3%. The change is the relative change of the rate. '.self::PREV,
            ],
            'website.engaged' => [
                'what' => 'Visits where the person really looked around.',
                'how' => 'Sessions with 2 or more pages, or at least 30 seconds measured on a page.',
                'note' => 'The percentage is engaged sessions ÷ all sessions.',
            ],
            'website.landingPages' => [
                'what' => 'The pages people arrived on, and how well each turned visits into leads.',
                'how' => 'The 6 pages that started the most sessions. Sessions = visits that began on the page. CVR = leads whose visit began on the page ÷ those sessions.',
                'note' => 'Only leads matched to their visit count towards a page. Hover a bar for its leads and pipeline (stated budgets, in pounds).',
            ],
            'website.sources' => [
                'what' => 'Where the visits came from.',
                'how' => 'Each session is classed by its first page: UTM tags in the link win (e.g. utm_source=ig = Instagram), then the site that sent the visitor (Google = Organic Search, instagram.com = Social Media…). No referring site, or p23africa.com itself = Direct & Brand. Any other site = Referral.',
                'note' => 'The 5 largest classes are shown; the rest are added together as Other. CVR = matched leads from that source ÷ its sessions.',
            ],
            'website.funnel' => [
                'what' => 'How visits narrow down to leads.',
                'how' => 'Sessions → engaged sessions → engaged sessions that viewed a high-intent page (services, market entry, playbooks, membership, contact, events) → '
                    .($ctaTracking ? 'sessions that clicked a tracked button' : 'forms sent, bookings and downloads (button clicks are not stored yet)')
                    .' → website leads. Each percentage is of all sessions.',
                'note' => 'Stages are counted separately, so a lead from a short visit still counts as a lead.',
            ],
            'website.ctas' => $ctaTracking ? [
                'what' => 'The buttons people clicked most.',
                'how' => 'Clicks on buttons the website tracks (book a consultation, download a playbook, apply, register, contact, WhatsApp, email). Unique = different visitors who clicked.',
                'note' => 'CTR = clicks ÷ sessions that viewed the button\'s page.',
            ] : [
                'what' => 'Actions people completed on the website.',
                'how' => 'Counted from the website\'s own records in this period: contact enquiries sent, consultation applications, NOEL/BRN applications, playbook and sales book downloads, Funding Directory purchases and event seats booked. People = different email addresses.',
                'note' => 'Rate = completed ÷ sessions that viewed that form\'s page (none when the form is on many pages). Individual button clicks will show here once the website starts storing them.',
            ],
            'website.table' => [
                'what' => 'Every landing page with its full results.',
                'how' => 'Per page people arrived on: the engine it belongs to, the source that sent most of its visits, sessions, average measured time on the page, bounce rate, '
                    .($ctaTracking ? 'tracked button clicks on the page' : 'tracked button clicks ("—" until the website starts storing them)')
                    .', CVR (matched leads ÷ sessions) and pipeline (their stated budgets, in pounds).',
                'note' => 'Average time shows "—" when the website measured no time on that page in the period. General = pages not tied to one engine (home, about, contact, events, resources).',
            ],
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function social(bool $connected): array
    {
        $connect = 'Account figures (impressions, reach, engagements) appear once the account is connected in Settings › Connected social accounts.';

        return [
            'social.hero' => $connected ? [
                'what' => 'How many times P23\'s posts were seen across connected accounts.',
                'how' => 'Impressions reported by each connected platform for the period, added up. The badge is reach (different people), where the platform reports it.',
                'note' => self::PREV,
            ] : [
                'what' => 'Website visits that came from social media.',
                'how' => self::SESSION.' A visit counts as social when its link carries a social UTM tag (e.g. utm_source=ig) or it was sent from a social site (instagram.com, l.instagram.com, facebook.com, linkedin.com, tiktok.com, youtube.com, x.com/t.co, threads…).',
                'note' => $connect.' '.self::PREV,
            ],
            'social.pipeline' => [
                'what' => 'Budget of the leads that social media brought in.',
                'how' => 'CRM leads that first arrived in this period and either came to the website from social media (matched to their visit), said they heard of P23 on a social platform, or were saved from Social Listening. Stated budgets in pounds; lost leads left out.',
                'note' => self::PREV,
            ],
            'social.engagementRate' => [
                'what' => 'How much people interacted with P23\'s posts.',
                'how' => 'Engagements (reactions, comments, shares, saves) ÷ impressions, across connected accounts.',
                'note' => $connected ? self::PREV : 'Shows "—" until an account is connected: '.$connect,
            ],
            'social.engagedVisits' => [
                'what' => 'Social visitors who really looked around the website.',
                'how' => 'Website sessions from social media with 2 or more pages, or at least 30 seconds measured on a page.',
                'note' => 'The percentage is engaged ÷ all visits from social.',
            ],
            'social.platforms' => [
                'what' => 'Website visits and leads from each platform.',
                'how' => 'Website sessions that came from each of the six platforms, and visit-to-lead rate = leads matched to those visits ÷ visits.',
                'note' => 'Hover a bar for its leads and pipeline.',
            ],
            'social.mix' => $connected ? [
                'what' => 'Which post formats people engaged with.',
                'how' => 'Engagements on posts published in the period, by format (video, image, carousel, text, story), from connected accounts.',
                'note' => '',
            ] : [
                'what' => 'Where social visitors landed on the website.',
                'how' => 'Website sessions from social media, by the page they arrived on. The largest 4 pages are shown; the rest are added together.',
                'note' => 'Post formats show here once an account is connected.',
            ],
            'social.funnel' => [
                'what' => 'How social attention turns into leads.',
                'how' => ($connected ? 'Impressions → engagements (connected accounts) → ' : '').'website visits from social → engaged visits (2+ pages or 30+ seconds) → leads from social.',
                'note' => 'Only stages that are actually measured are shown. Each percentage is of the first stage.',
            ],
            'social.campaigns' => [
                'what' => 'Tagged social links and how they performed.',
                'how' => 'Website sessions whose link carried a utm_campaign (or, without one, a utm_source) from social media: visits, different visitors, and the rate of those visits that became a lead.',
                'note' => 'Tag every link you post (utm_source, utm_medium=social, utm_campaign) to see it here.',
            ],
            'social.table' => [
                'what' => 'Results by platform and tagged link.',
                'how' => $connected
                    ? 'Published posts with the impressions, engagements and link clicks the platform reports, plus the leads matched to visits from them.'
                    : 'One row per platform and campaign tag (untagged = visits from the platform without a tag, e.g. a profile or bio link): website visits, engaged visits, average measured time on the page, visits that viewed a high-intent page, CVR (matched leads ÷ visits) and their pipeline.',
                'note' => 'Impressions and engagements per post appear once accounts are connected.',
            ],
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function platform(string $label, bool $connected): array
    {
        $needs = "Shows \"—\" until P23's {$label} account is connected in Settings › Connected social accounts.";

        return [
            'platform.hero' => [
                'what' => $connected ? "How many times P23's {$label} posts were seen." : "Website visits that came from {$label}.",
                'how' => $connected
                    ? "Impressions {$label} reports for the period. The badge is reach (different people) where {$label} reports it."
                    : self::SESSION." A visit counts when its link is tagged for {$label} or it was sent from a {$label} site or app.",
                'note' => self::PREV,
            ],
            'platform.engagement' => [
                'what' => "Interactions on P23's {$label} posts.",
                'how' => "Reactions, comments, shares and saves {$label} reports for posts in the period.",
                'note' => $connected ? self::PREV : $needs,
            ],
            'platform.followers' => [
                'what' => "P23's {$label} audience.",
                'how' => "Followers (or subscribers) {$label} reports, and how many were gained in the period.",
                'note' => $connected ? '' : $needs,
            ],
            'platform.leads' => [
                'what' => "Budget of the leads {$label} brought in.",
                'how' => "CRM leads that first arrived in this period and either came to the website from {$label} (matched to their visit), said they heard of P23 on {$label}, or were found on {$label} by Social Listening. Stated budgets in pounds; lost leads left out.",
                'note' => self::PREV,
            ],
            'platform.chart' => [
                'what' => "Visits from {$label} over the period.",
                'how' => 'The period is split into equal parts; each bar is the website sessions from the platform in that part. Rate = engaged sessions ÷ sessions.',
                'note' => 'Hover a bar for its leads.',
            ],
            'platform.mix' => [
                'what' => "Where {$label} visitors landed.",
                'how' => 'Website sessions from the platform by the page they arrived on.',
                'note' => $connected ? '' : 'Post formats show here once the account is connected.',
            ],
            'platform.funnel' => [
                'what' => "How {$label} attention turns into leads.",
                'how' => ($connected ? 'Impressions → engagements → ' : '').'website visits → engaged visits → leads matched to those visits.',
                'note' => 'Only measured stages are shown.',
            ],
            'platform.posts' => [
                'what' => $connected ? "P23's best {$label} posts." : "Tagged {$label} links.",
                'how' => $connected
                    ? 'Posts published in the period, ranked by engagements, with the figures the platform reports.'
                    : "Website sessions from {$label} grouped by campaign tag (utm_campaign), with leads matched to them.",
                'note' => $connected ? '' : $needs,
            ],
            'platform.table' => [
                'what' => "Results for each tagged {$label} link or page.",
                'how' => 'Per campaign tag (or landing page when untagged): visits, engaged visits, average measured time, leads and pipeline.',
                'note' => $connected ? '' : 'Post impressions and engagements: '.$needs,
            ],
        ];
    }
}
