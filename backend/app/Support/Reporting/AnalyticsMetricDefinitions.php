<?php

namespace App\Support\Reporting;

use App\Services\Analytics\SocialPostAttribution;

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

    private const RULES = 'Change the rule in Settings › Business rules › Website analytics.';

    /** The current "engaged visit" rule, from Settings. */
    private static function engagedRule(): string
    {
        return (int) config('analytics.engaged_min_pages', 2).' or more pages, or at least '.(int) config('analytics.engaged_min_seconds', 30).' seconds measured on a page';
    }

    /** The current high-intent pages, from Settings. */
    private static function highIntentRule(): string
    {
        $routes = array_values((array) config('analytics.high_intent_routes'));
        $shown = array_map(fn ($r) => str_replace('_', ' ', (string) $r), array_slice($routes, 0, 6));

        return count($routes).' pages count as high-intent'.($shown ? ' ('.implode(', ', $shown).(count($routes) > 6 ? '…' : '').')' : '');
    }

    /** The rules shared by every leads / CVR / stated budget column. @return array<string, array{what: string, how: string, note: string}> */
    private static function leadColumns(string $prefix, string $unit): array
    {
        $ip = (int) config('analytics.ip_match_hours', 24);

        return [
            "{$prefix}.col.leads" => [
                'what' => 'CRM leads that came from these '.$unit.'.',
                'how' => "A lead counts when its website form was matched to one of these visits: same website session, else the same visitor, else the same IP address in the {$ip} hours before the form was sent.",
                'note' => 'Leads that match no visit are counted nowhere in this table, never guessed.',
            ],
            "{$prefix}.col.cvr" => [
                'what' => 'How many of these '.$unit.' became a lead.',
                'how' => 'Leads ÷ visits in this row.',
                'note' => 'Example: 10 leads from 457 visits = 2.19%.',
            ],
            "{$prefix}.col.budget" => [
                'what' => 'What these leads said they could spend. Not money received.',
                'how' => 'The budgets the leads typed into the website form (the contact form\'s budget question), added up in pounds. Leads marked lost in the CRM are left out; forms without a budget question add £0.',
                'note' => 'Click the row to see each lead and their budget.',
            ],
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    private static function visitColumns(string $prefix, string $unit): array
    {
        return [
            "{$prefix}.col.visits" => [
                'what' => 'Website visits in this row.',
                'how' => self::SESSION,
                'note' => '',
            ],
            "{$prefix}.col.engaged" => [
                'what' => 'Visits where the person really looked around.',
                'how' => 'Visits with '.self::engagedRule().'.',
                'note' => self::RULES,
            ],
            "{$prefix}.col.avgTime" => [
                'what' => 'Average time spent on a page.',
                'how' => 'Measured seconds ÷ page views where the time was measured. The website measures a page\'s time when the visitor moves on to another page, so one-page visits have none.',
                'note' => '"—" means no time was measured for this row.',
            ],
            "{$prefix}.col.highIntent" => [
                'what' => 'Visits that viewed at least one high-intent page.',
                'how' => self::highIntentRule().'.',
                'note' => 'This can be higher than Engaged: a one-page visit straight to a service or playbook page (common for bio links) is high-intent but not engaged. '.self::RULES,
            ],
            ...self::leadColumns($prefix, $unit),
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    private static function websiteColumns(bool $ctaTracking): array
    {
        return [
            'website.col.sessions' => [
                'what' => 'Visits that began on this page.',
                'how' => self::SESSION,
                'note' => '',
            ],
            'website.col.avgTime' => [
                'what' => 'Average time spent on this page.',
                'how' => 'From page views of this page where the website measured the time (when the visitor moved on to another page).',
                'note' => '"—" means no time was measured on this page in the period.',
            ],
            'website.col.bounce' => [
                'what' => 'Visits that left after this page.',
                'how' => 'Sessions that viewed only this page ÷ sessions that began on it.',
                'note' => '',
            ],
            'website.col.ctaClicks' => [
                'what' => 'Tracked button clicks on this page.',
                'how' => $ctaTracking ? 'Clicks on the buttons the website tracks (book, download, apply, register, contact, WhatsApp, email).' : 'Shows "—" until the website starts storing button clicks.',
                'note' => '',
            ],
            ...self::leadColumns('website', 'sessions'),
        ];
    }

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
                'what' => 'Stated budget: what website leads said they could spend. Not money received.',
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
                'note' => 'Only leads matched to their visit count towards a page. Hover a bar for its leads and their stated budget (in pounds). Click a bar for the details.',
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
            ...self::websiteColumns($ctaTracking),
            'website.table' => [
                'what' => 'Every landing page with its full results.',
                'how' => 'Per page people arrived on: the engine it belongs to, the source that sent most of its visits, sessions, average measured time on the page, bounce rate, '
                    .($ctaTracking ? 'tracked button clicks on the page' : 'tracked button clicks ("—" until the website starts storing them)')
                    .', leads matched to visits that began on the page, CVR (those leads ÷ sessions) and their stated budget (in pounds).',
                'note' => 'Average time shows "—" when the website measured no time on that page in the period. General = pages not tied to one engine (home, about, contact, events, resources).',
            ],
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function social(bool $connected, bool $formats = false): array
    {
        $connect = 'Account figures (impressions, reach, engagements) appear once the account is connected in Settings › Connected social accounts.';

        return [
            'social.hero' => [
                'what' => 'Website visits that came from social media.',
                'how' => self::SESSION.' A visit counts as social when its link carries a social UTM tag (e.g. utm_source=ig) or it was sent from a social site (instagram.com, l.instagram.com, facebook.com, linkedin.com, tiktok.com, youtube.com, x.com/t.co, threads…).',
                'note' => ($connected ? 'Views in the line below are what the connected platforms report for the period (posts published in it, for X and TikTok). ' : $connect.' ').self::PREV,
            ],
            'social.pipeline' => [
                'what' => 'Stated budget: what leads from social media said they could spend. Not money received.',
                'how' => 'CRM leads that first arrived in this period and either came to the website from social media (matched to their visit), said they heard of P23 on a social platform, or were saved from Social Listening. Stated budgets in pounds; lost leads left out.',
                'note' => self::PREV,
            ],
            'social.engagementRate' => [
                'what' => 'How much people interacted with P23\'s posts.',
                'how' => 'Engagements (reactions/likes, comments, shares/reposts, saves; LinkedIn also counts clicks) ÷ views or impressions, added up across connected accounts for the period. X and TikTok report per post, so they count the posts published in the period.',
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
                'note' => 'Hover a bar for its leads and their stated budget; click it to open that platform\'s page.',
            ],
            'social.mix' => $formats ? [
                'what' => 'Which post formats people engaged with.',
                'how' => 'Engagements on posts published in the period, by format (video, image, carousel, text, story), from connected accounts.',
                'note' => '',
            ] : [
                'what' => 'Where social visitors landed on the website.',
                'how' => 'Website sessions from social media, by the page they arrived on. The largest 4 pages are shown; the rest are added together.',
                'note' => $connected ? 'Post formats show here once connected accounts have posts with engagements in the period.' : 'Post formats show here once an account is connected.',
            ],
            'social.funnel' => [
                'what' => 'How social attention turns into leads.',
                'how' => ($connected ? 'Views → engagements (connected accounts) → ' : '').'website visits from social → engaged visits (2+ pages or 30+ seconds) → leads from social.',
                'note' => 'Only stages that are actually measured are shown. Each percentage is of the first stage.',
            ],
            'social.campaigns' => [
                'what' => 'Tagged social links and how they performed.',
                'how' => 'Website sessions whose link carried a utm_campaign (or, without one, a utm_source) from social media: visits, different visitors, and the rate of those visits that became a lead.',
                'note' => 'Tag every link you post (utm_source, utm_medium=social, utm_campaign) to see it here.',
            ],
            ...self::visitColumns('social', 'visits from social media'),
            'social.table' => [
                'what' => 'Results by platform and tagged link.',
                'how' => 'One row per platform and campaign tag (untagged = visits from the platform without a tag, e.g. a profile or bio link): website visits, engaged visits, average measured time on the page, visits that viewed a high-intent page, the leads matched to those visits, CVR (those leads ÷ visits) and their stated budget. Click a row to see the leads and how each figure is worked out.',
                'note' => $connected ? 'Each connected platform\'s own page lists its top posts.' : 'Views and engagements per post appear on each platform\'s page once its account is connected.',
            ],
        ];
    }

    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function platform(string $label, bool $connected, string $counting = 'daily', string $viewsLabel = 'Views'): array
    {
        $needs = "Shows \"—\" until P23's {$label} account is connected in Settings › Connected social accounts.";
        $views = strtolower($viewsLabel);
        $window = $counting === 'posts'
            ? "{$label} only reports figures per post, so the period counts the posts published in it (each with its lifetime figures so far)."
            : "Added up from the daily figures {$label} reports for the period.";

        return [
            'platform.hero' => [
                'what' => "Website visits that came from {$label}.",
                'how' => self::SESSION." A visit counts when its link is tagged for {$label} or it was sent from a {$label} site or app.",
                'note' => ($connected ? "Link clicks, when shown, are the clicks {$label} itself counted on P23's posts and profile; they can differ from visits (some never load the page, and in-app browsers may hide where a visit came from). " : '').self::PREV,
            ],
            'platform.engagement' => [
                'what' => "How much people interacted with P23's {$label} posts.",
                'how' => "Engagements ÷ {$views}. Engagements = reactions/likes, comments, shares/reposts and saves".($label === 'LinkedIn' ? ', plus clicks (as LinkedIn counts them)' : '').". {$window}",
                'note' => $connected ? 'The change compares with the previous period of the same length.' : $needs,
            ],
            'platform.followers' => [
                'what' => "P23's {$label} audience.",
                'how' => "The latest follower (or subscriber) count {$label} reported up to the end of the period, and the change in the period"
                    .($counting === 'posts' ? ' (from the counts recorded each day since the account was connected).' : ' as '.$label.' reports it.'),
                'note' => $connected ? 'A count hidden by the platform shows "—".' : $needs,
            ],
            'platform.leads' => [
                'what' => "Stated budget: what leads from {$label} said they could spend. Not money received.",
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
                'how' => 'Website sessions from the platform by the page they arrived on. The largest 4 pages are shown; the rest are added together.',
                'note' => '',
            ],
            'platform.funnel' => [
                'what' => "How {$label} attention turns into leads.",
                'how' => ($connected ? "{$viewsLabel} → engagements ({$window}) → " : '').'website visits → engaged visits → visits to a high-intent page → leads matched to those visits.',
                'note' => 'Only measured stages are shown. Each percentage is of the first stage.',
            ],
            'platform.posts' => [
                'what' => $connected ? "P23's best {$label} posts." : "Tagged {$label} links.",
                'how' => $connected
                    ? "Posts published in the period, ranked by engagements, with their lifetime {$views} and engagements as {$label} reports them. Without posts in the period, tagged links are shown instead."
                    : "Website sessions from {$label} grouped by campaign tag (utm_campaign), with leads matched to them.",
                'note' => $connected ? '' : $needs,
            ],
            ...self::visitColumns('platform', "visits from {$label}"),
            'platform.table' => [
                'what' => "Results for each tagged {$label} link or page.",
                'how' => 'Per campaign tag (or landing page when untagged): visits, engaged visits, average measured time, leads and their stated budget. Click a row for the leads behind it.',
                'note' => 'Tag every link you post (utm_source, utm_medium=social, utm_campaign) to see it here.',
            ],
            'platform.website' => [
                'what' => "What {$label} sent to p23africa.com, measured by P23's own website tracking.",
                'how' => 'Always on: it doesn\'t need the account connected. Visits, engagement, landing pages, tagged links and the leads matched to those visits.',
                'note' => 'Figures from the account itself (followers, '.$views.', engagement, posts) are in "From your '.$label.' account".',
            ],
            'platform.account' => [
                'what' => "Figures {$label} itself reports for P23's account.",
                'how' => $connected ? "{$window} A figure {$label} didn't report shows \"—\", never 0. Zeros are shown only when {$label} reported zero." : $needs,
                'note' => 'Only accounts ticked "Counts in Analytics" in Settings › Social accounts are included.',
            ],
            'platform.account.posts' => [
                'what' => "P23's best {$label} posts in the period.",
                'how' => "Posts published in the period, ranked by engagements, with their lifetime {$views} and engagements as {$label} reports them. "
                    .'Visits and leads are credited to a post only when the visit came through the tracked link in that post: same utm_campaign, and the same utm_content when the link has one. Nothing is inferred from timing.',
                'note' => in_array(strtolower($label), SocialPostAttribution::NO_POST_LINKS, true)
                    ? "{$label} posts can't carry links: visits from your tagged bio and story links are credited to the account instead."
                    : 'Use "Copy tracked link" below for each post. Without utm_content, a campaign shared by several posts can\'t be credited to any one of them.',
            ],
        ];
    }
}
