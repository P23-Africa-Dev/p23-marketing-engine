# Analytics API · /analytics

Build one Website read and **five separate social reads**, each scoped to one linked listing. Every response supplies the same widget layout under `data`. This lets the future social selector switch accounts without changing chart or table types. Export the filtered table as CSV.

## New API list and payloads

Desktop and mobile share this contract. `app/m/(admin)/analytics/page.tsx` re-exports the desktop route. One data integration covers both. The following is the implementation checklist. All GETs and DELETEs have no body. All POSTs use JSON unless empty. Paths are relative to /api/v1. In this table P stands for one literal prefix from /analytics/social/linkedin, /analytics/social/x, /analytics/social/instagram, /analytics/social/youtube or /analytics/social/tiktok. Reject any other platform. See the six concrete read/export pairs below and the complete JSON examples near the end.

| New operation | Request payload | Success payload |
|---|---|---|
| GET /analytics/website | range, optional group | 200 Result with website data |
| GET /analytics/website/export | Same query | 200 nine-column CSV |
| GET P | listingId, range, optional group | 200 Result with exactly one account |
| GET P/export | Same query | 200 nine-column CSV for that account |
| GET P/listings | None | 200 data.items of Listing |
| POST P/connections | `{"listingId":null}` or existing ID string in listingId | 201 data.authorizationUrl and data.expiresAt |
| GET P/connections/callback | state and code or error | 303 browser redirect |
| GET P/connections/{connectionId}/accounts | Connection ID in path | 200 data.items of providerAccountId, displayName and nullable handle |
| POST P/listings | `{"connectionId":"con_3","providerAccountId":"82"}` | 201 new or 200 existing data containing Listing |
| POST P/listings/{id}/sync | Empty | 202 data.listingId and data.status |
| DELETE P/listings/{id} | Listing ID in path | 204 empty |
| GET P/listings/{id}/signals | range | 200 data.items of signalId, postId and nullable leadId |
| POST /analytics/website/events | Event JSON in Website collection gap | 202 data.eventId and data.duplicate. Conditional on missing upstream events. |

Implement the shared route logic once with a strict platform allowlist and separate provider adapters. Five provider imports are required even with shared handlers. Account discovery and linking belong to the management UI. They need no extra per-widget calls. No existing CRM or legacy response must change. For the planned selector, request the appropriate listing metadata first and use that ID in both the snapshot and export.

## What runs today

Paths are relative to `p23-marketing-engine/`, which serves port 3000. This audit covers the repository, without assuming that any remote API deployment matches it.

- `app/(dashboard)/(admin)/analytics/page.tsx` renders `components/analytics/analytics-view.tsx`. Its synchronous `getChannelAnalyticsSnapshot(channel,dateRange,pulseOffset)` in `lib/api/contracts/channel-analytics.ts` scales constants. There is no analytics fetch. Website and 30d are initial selections.
- Changing tab resets the chart to primary, clears donut hover and resets the table group. Changing range rebuilds the whole snapshot. The volume/rate switch, chart tooltip, donut hover, group filter, download and toast are local. Chart arrow, bar, secondary action and report row navigate via hero.secondaryCtaHref. Tracked targets are display text.
- Simulation adds 250 sessions or 500 impressions per click locally. Disable in production or replace with a refresh of the same GET. Never send synthetic activity to reporting storage. Changing simulateLabel alone leaves the original handler active.
- `lib/api/analytics.ts` is a separate CRM helper with fallback data. Its /crm/analytics/sources route is absent from the local route file. Neither helper is called here. The social fixture mixes platforms and includes a Facebook bar and six-platform copy. Exclude both from the five-platform API.
- **Minimum integration** involves replacing the synchronous provider with an authenticated query, passing response.data unchanged to existing widgets, adding loading/error/availability handling and selecting one social listing. Key requests by organization, user, range, channel, platform and listing. Reset stale group selections on account change. Discard late responses from prior selections. Keep local CSV or bind the button to the export route. Backend deployment alone cannot activate this page.

## Existing backend and gaps

`backend/bootstrap/app.php` mounts `backend/routes/api.php` under /api/v1. Paths below omit that prefix. Controller and service paths are under backend/app. No matching channel snapshot, owned-account analytics connection or nine-column report export appears in those routes.

| Existing surface | Reusable evidence | Gap |
|---|---|---|
| GET /legacy/clicks and /legacy/clicks/export, GET /legacy/expansion-guide and /legacy/expansion-guide/export | Http/Controllers/Api/Legacy/AnalyticsController queries mirrored page visits. Summary has total_visits, unique_visitors, total_pages, avg_time_on_page. Also devices, top pages, countries, cities, browsers, daily and detailed records. Expansion is admin-only. | Visit rows differ from distinct sessions. Daily series uses 14 days. Device, country, page_route, browser and search filters affect detail separately from summary. Existing CSV has different columns. |
| LegacyResources, LegacySyncService and migration 2026_12_08_130000_create_legacy_mirror_tables.php | page_visits is pull-based (push=false). legacy_page_visits has nullable session_id, referrer, page_url, route_name, is_unique_visitor and time_on_page. Downloads, event clicks and consultations can corroborate actions. | Verify property ownership before using mirrored data. Need reliable visitor identity, event IDs, page and placement mapping, intent, forms, performance measures and CRM joins. Avoid counting mirror and live copies twice. |
| GET /crm/analytics/dashboard, /crm/leads/analytics and /crm/leads/pipeline | CrmAutomationService::analytics groups sources and stages, compares periods and accepts preset, from/to, source, stage, owner_id. CrmLeadService::leadsAnalytics supplies budget_total and lead counts. | Generic social_media loses platform and post identity. Lead budget is insufficient for attributed open deal value. Need a unique conversion-to-touch link and valued opportunities. |
| GET /social-listening/signals, /filters, /metrics, /settings and POST /social-listening/signals/{id}/sync-to-crm | V1/SocialListeningController filters signals by source_label and active ideal customer profile (ICP). Metrics count detected, high-score and synced signals, with weekly comparisons. SocialSignalResource exposes lead_id and native_crm_lead_id. | Monitoring public mentions does not establish account ownership or impressions. Metrics can return 422 without an active ICP. Need listing/post identity, range, provider permissions and a scoped signal join. Never assign all organization signals to each listing. |

## New read and export routes

Use the configured Laravel base including /api/v1 once. All GETs have no body. Use Accept application/json for reads and text/csv for downloads. Send Authorization Bearer with the active token. Apply auth:sanctum, active, analytics role authorization and org.resolve. Restrict account administration to authorized admins. Enforce organization and CRM visibility on every join and export. Scope caches identically. If using X-Organization-Id validate membership server-side.

| Channel | GET snapshot | GET CSV | Required scope |
|---|---|---|---|
| Website | /analytics/website | /analytics/website/export | Authorized web properties |
| LinkedIn | /analytics/social/linkedin | /analytics/social/linkedin/export | One LinkedIn listing |
| Twitter / X | /analytics/social/x | /analytics/social/x/export | One X listing |
| Instagram | /analytics/social/instagram | /analytics/social/instagram/export | One Instagram listing |
| YouTube | /analytics/social/youtube | /analytics/social/youtube/export | One channel listing |
| TikTok | /analytics/social/tiktok | /analytics/social/tiktok/export | One TikTok listing |

- `range=7d|30d|90d|all` defaults to 30d. Include current UTC date through the captured cutoff and N−1 previous dates. Use inclusive start, exclusive end and compare the matching elapsed portion of the preceding N dates. All means earliest retained valid data through cutoff. Return zero deltas and indicate no comparison in meta for all.
- `listingId` is a required opaque string for each social read/export. Reject absent IDs, foreign accounts and platform mismatches. No bare social endpoint or all-platform wildcard. Obtain IDs from the account routes below.
- Optional `group` matches a filterOptions string exactly, URL encoded. Omission or the first option returns every row **within this scope**. Filter only reportTable.rows and CSV, preserving overall cards and options. Social “All Platforms” is a compatibility sentinel within one listing. Platform changes use another path. Normally fetch all rows once and filter locally. No pagination because the view assumes complete arrays.
- Return 200 application/json with the following envelope. meta is proposed for diagnostics outside the current widget object. Dates are RFC 3339 UTC. Platform is null on Website and required on social. Fields in unavailable use dotted widget paths. Return no fabricated observations.

```ts
type Platform = "linkedin" | "x" | "instagram" | "youtube" | "tiktok"
type Result = {
  success: true
  data: ChannelAnalyticsSnapshot
  meta: {
    range: AnalyticsDateRange
    from: string
    to: string
    refreshedAt: string
    platform: Platform | null
    listingId: string | null
    comparisonAvailable: boolean
    unavailable: string[]
  }
}
```

Example requests follow. The same URLs with /export inserted before the question mark produce files.

```http
GET /api/v1/analytics/website?range=30d&group=B2B%20Market%20Entry HTTP/1.1
Accept: application/json
Authorization: Bearer <token>
```

```http
GET /api/v1/analytics/social/x?range=7d&listingId=lst_82&group=X%20%28Twitter%29 HTTP/1.1
Accept: application/json
Authorization: Bearer <token>
```

## Exact widget schema for every read

Copied from `lib/api/contracts/channel-analytics.ts`. Keep camelCase, required fields and nine-element tuple order. Use JSON numbers for numeric fields, integer counts, stable string IDs unique within arrays and CSS hex colors. Format strings in en-US, for example "12,400", "$52,000", "3m 04s", "2.89%". Numeric rates are percentage units (2.89 means 2.89%). The view adds percent signs to numeric rates. Preserve hidden fields such as row.leads and revenueUsd. In this view revenue fields represent attributed pipeline in USD.

```ts
export type AnalyticsChannel = "website" | "social";
export type AnalyticsDateRange = "7d" | "30d" | "90d" | "all";

export interface ChannelBarDatum {
  id: string;
  label: string;
  primaryValue: number;
  secondaryRate: number;
  secondaryLabel: string;
  conversions: number;
  revenueUsd: number;
  revenueFormatted: string;
  color: string;
}

export interface ChannelDonutSegment {
  id: string;
  name: string;
  percentage: number;
  count: number;
  color: string;
  highlightMetric: string;
}

export interface ChannelFunnelStage {
  id: string;
  stage: string;
  count: number;
  percentage: number;
  note: string;
}

export interface TrackedAssetItem {
  id: string;
  label: string;
  target: string;
  tag: string;
  clicks: number;
  secondaryCount: number;
  secondaryLabel: string;
  ctrPct: number;
}

export interface ChannelReportRow {
  id: string;
  name: string;
  group: string;
  tag: string;
  volume: number;
  metricA: string;
  metricB: string;
  clicks: number;
  ratePct: number;
  leads: number;
  revenueUsd: number;
  revenueFormatted: string;
}

export interface ChannelAnalyticsSnapshot {
  channel: AnalyticsChannel;
  eyebrow: string;
  title: string;
  subtitle: string;
  hero: {
    label: string;
    primaryValue: number;
    primaryFormatted: string;
    secondaryBadge: string;
    deltaPct: number;
    subtext: string;
    simulateLabel: string;
    secondaryCtaLabel: string;
    secondaryCtaHref: string;
  };
  bar1: {
    label: string;
    valueFormatted: string;
    subtext: string;
    deltaPct: number;
  };
  bar2Left: {
    label: string;
    valueFormatted: string;
    subValue: string;
    deltaPct: number;
  };
  bar2Right: {
    label: string;
    valueFormatted: string;
    subValue: string;
  };
  barChart: {
    title: string;
    primaryMetricLabel: string;
    secondaryMetricLabel: string;
    items: ChannelBarDatum[];
  };
  donut: {
    title: string;
    subtitle: string;
    centerLabel: string;
    totalFormatted: string;
    segments: ChannelDonutSegment[];
  };
  funnel: {
    title: string;
    subtitle: string;
    stages: ChannelFunnelStage[];
  };
  trackedAssets: {
    title: string;
    subtitle: string;
    items: TrackedAssetItem[];
  };
  reportTable: {
    title: string;
    subtitle: string;
    filterLabel: string;
    filterAllLabel: string;
    filterOptions: string[];
    columns: [string, string, string, string, string, string, string, string, string];
    rows: ChannelReportRow[];
  };
}

```

## Website tab

Set channel to website, eyebrow to “P23 Website Intelligence”, title to “Website Traffic & Conversion Analytics” and subtitle to a short description of traffic, attribution and conversion coverage. Keep labels and section captions from the website branch of the contract. Set secondaryCtaLabel to “Inspect CRM Leads” and secondaryCtaHref to /crm/leads?source=website. Only trusted internal links are permitted.

| Widget | Exact mapping and meaning | Support today |
|---|---|---|
| Website Sessions & Visitors | hero.primaryValue = sessions, primaryFormatted = grouped count, secondaryBadge = “8,500 unique”, deltaPct = session growth. subtext combines average session duration, bounce rate and Core Web Vitals score /100. | Partial page telemetry. Need distinct users, grouped visits, bounce definition and a documented performance score source. |
| Website-Attributed Pipeline | bar1.valueFormatted = open attributed USD, subtext includes number of verified conversions, deltaPct compares pipeline. | Partial CRM leads. Missing deal values and attribution. |
| Conversion Rate (CVR) | bar2Left.valueFormatted = qualified conversions / sessions as %, subValue = “35 leads”, deltaPct = change in rate. | Missing session-to-lead join. |
| Engaged Sessions | bar2Right.valueFormatted = engaged share, subValue = pages/visit and average session time. | Partial duration and session keys. Need engagement events. |
| Landing Page Performance | barChart.items by entry page family. Market Entry, Membership, Programmes, Expansion Guide, Consultation, Resource Hub. primaryValue = Sessions, secondaryRate = Conversion Rate (%), secondaryLabel like “3.4% CVR”. Tooltip includes leads and pipeline. | Top routes exist. Need first-page grouping, conversions and deals per group. |
| Traffic Acquisition Split | donut.centerLabel = Total Sessions. totalFormatted = session count. Organic Search (SEO), Direct & Brand, Referral & Partner, Paid Search (SEM), Email & Newsletter segments each include count, session share and highlightMetric like “3.3% CVR”. | Partial referrer and URL inputs. Need campaign rules and conversion attribution. |
| Website Conversion Funnel | Five stages below with stage title, integer count, share of total sessions and explanatory note. Last note includes pipeline. | CRM stages alone cannot supply pre-lead behavior. |
| Tracked CTAs & Conversion Events | trackedAssets.items for strategy call, playbook, membership application, syllabus and other tracked actions. Supply label, target path/placement, category tag, clicks, distinct clicking visitors as secondaryCount, secondaryLabel “unique”, ctrPct. Subtitle totals clicks and weighted CTR. | Partial downloads/clicks. Need measurable exposures, unique identity and placement IDs. |
| Landing Page & Attribution Breakdown | One row per normalized landing path and engine, top source tag, all nine cells below. Sort descending sessions then ID. | Existing click detail lacks engine, lead attribution and pipeline. |

Proposed measurement rules where fixtures are ambiguous follow. Group sessions by organization, property and session ID. For new collection rotate after 30 minutes of inactivity. Count distinct pseudonymous visitors across the window. Assign the first page and its source once. Use tagged email, paid search, organic search, external referral then direct fallback in order. Map pages to engine separately from chart family. Use session start for window membership, sum active seconds per session, average across sessions, and divide page views by sessions for pages/visit. Bounce means one page without engagement or conversion. For the table average time on the landing page itself. Source ties use ascending display label.

Funnel order is **Total Sessions → Engaged Visits (>30s) → High-Intent Page Views → Form / CTA Initiated → Qualified Lead / Booking**. Count distinct sessions meeting each milestone. Use >30 active seconds for engagement, flag pricing, market entry and syllabus views for intent, record a form start or CTA activation, and link a verified qualification or confirmed booking once per converting session. Count direct conversions even if intermediate events are missing. The fixture note also mentions two pages or >60% scroll. Use a note matching the selected rule. CTA CTR uses clicks divided by rendered exposures. Never infer exposures from clicks.

### Website collection gap

If upstream tracking lacks these events, add **POST /api/v1/analytics/website/events** for a trusted server-side collector. This is a proposed input contract, independent of the screen. Authenticate the collector with a property-scoped credential, resolve organization from that credential, and reject unowned property IDs. One event per request.

```json
{"eventId":"ev_38","propertyId":"site_1","visitorId":"v_23","sessionId":"s_81","occurredAt":"2026-12-15T12:04:10Z","type":"cta_click","path":"/membership/apply","assetId":"apply_top","referrerHost":"example.org","utm":{"source":"newsletter","medium":"email","campaign":"winter"},"activeSeconds":null,"score":null,"conversionId":null}
```

All keys required. IDs, timestamp, type and path are strings. referrerHost and utm may be null. When present utm contains three strings. type is page_view, active_time, cta_view, cta_click, form_start, conversion or performance_score. Require assetId string for CTA events, nonnegative integer incremental activeSeconds for active_time, approved numeric score 0–100 for performance_score and an opaque conversionId for conversion. Other event-specific fields null. Join conversionId to trusted CRM/booking evidence server-side. Average valid score samples only under a consistent scoring definition. Strip query secrets and personal details. Deduplicate by propertyId and eventId. Return 202 `{"success":true,"data":{"eventId":"ev_38","duplicate":false}}` with duplicate true on replay. An existing warehouse import can supply the same facts without this HTTP route.

## Social Media tab · individual accounts

Each row specifies a distinct response specialization of Result. All five require the full social widget mapping below. Use only the selected listing’s posts, audience, signals, attributed deals and links. Set meta.platform to the path key, meta.listingId to the requested ID, data.channel to social and barChart.items to **one** item with that key and display label. Use the exact display label for report row group and tracked asset tag. Include the selected platform and account name in the subtitle. No other platform may appear in the payload.

| GET path and example query | Current evidence under backend/app/Services/Intent | Missing connector and response details |
|---|---|---|
| /analytics/social/linkedin?listingId=li_1&range=30d | SocialListeningOrchestrator includes linkedin_public. | Link a page, import page and post insights. Label LinkedIn, example Carousel, target “LinkedIn Carousel · utm_campaign=wa_q4”, secondaryCount = shares, secondaryLabel “shares”. |
| /analytics/social/x?listingId=x_1&range=30d | x_mentions, plus x_native in SocialSourceHealth. | Link X account. Import posts and thread metrics, count each underlying post once. Label X (Twitter), format Thread, target includes fintech_intel, secondaryLabel “reposts”. Normalize Twitter aliases to x. |
| /analytics/social/instagram?listingId=ig_1&range=30d | Meta page listening offers no evidence of an Instagram insights connection. | Link Instagram account and media IDs. Label Instagram, format Video Reel, target includes summit_26, secondaryLabel “saves”. |
| /analytics/social/youtube?listingId=yt_1&range=30d | SocialSourceHealth lists youtube as automatic when configured. Listening settings recognize youtube. | Link channel and video IDs. Label YouTube, format Long Video, target includes exec_webinar, secondaryLabel “subs” for attributable subscribers gained. Keep views separate from impressions. |
| /analytics/social/tiktok?listingId=tt_1&range=30d | No TikTok source found in listening source selection. | Link TikTok account and short video IDs. Label TikTok, format Short Video. Fixture supplies a row but no tracked asset. Proposed secondaryLabel “shares” when measured. |

### Metrics required separately from each of the five connectors

| Response block | Values required for that account | Existing support and gap |
|---|---|---|
| Header and hero | “P23 Social Media Intelligence”, “Social Media Reach & Attribution Analytics”, “Total Reach & Impressions”. primaryValue and primaryFormatted = impressions, secondaryBadge like “8,000 reach”, deltaPct compares impressions. subtext includes engagement rate, interactions and high-intent signals. “Open Social Listening” links to /social-listening. | Only signal scoring exists. Filter visible signals by listing, active ICP, time and configured minimum score. Need owned impressions and distinct reach. |
| bar1 Social-Attributed Pipeline | Formatted open USD, distinct sourced leads and inbound DM context in subtext, pipeline growth. | Partial signal-to-CRM sync. Need post, click, conversation and deal links. |
| bar2Left Avg. Engagement Rate | Formatted interactions / impressions %, interaction count in subValue, rate delta. | Need approved interaction counts by content. |
| bar2Right Link Clicks & CTR | Formatted link clicks / impressions %, link and inbound DM counts in subValue. | Missing owned link and message telemetry. |
| Platform Performance | Impressions vs Engagement Rate (%). One platform bar with impressions, numeric rate, “6.9% Eng”, converted lead count and pipeline tooltip. | New rollup for each account. |
| Content Format Engagement Mix | Engagements total and segments by creative format with count, interaction share, color and format engagement rate. Examples include thought leadership carousels, founder clips, market intel threads, webinar recaps and partner spotlights. | Need a mutually exclusive post classification. Include Other for unmapped formats. |
| Social Discovery to Lead Funnel | Total Impressions → Unique Audience Reach → Engagements & Shares → Profile & Link Clicks → CRM Leads & Inbound DMs. Counts and notes, each % relative to impressions. | Missing account-level sequence. Use link clicks including tagged profile links, exclude profile views. Last count deduplicates inbound conversations converted to leads. These measures have different units. |
| Top Tracked Campaigns & Links | Label, platform and campaign target, tag, clicks, platform-specific secondaryCount and secondaryLabel above, CTR. Subtitle totals link clicks and weighted CTR. | Need tagged URLs and asset counters. |
| Social Campaign & Platform Telemetry Report | One row per post or explicitly grouped campaign, format tag, nine columns below, leads and raw pipeline. Sort descending impressions then ID. | New report and CSV for each listing. Never return both a campaign subtotal and its constituent posts as separate additive rows. |

Persist scheduled imports keyed by organization, platform, listing, provider content ID and UTC bucket. Upsert retries. Convert cumulative counters to interval increments before combining. Record freshness, supported measures and provider revisions. Obtain deduplicated reach over the requested interval directly or from authorized unique IDs. Adding daily reach overcounts repeat viewers. Define interactions as measured reactions, comments, shares/reposts and saves counted once, excluding link clicks and subscriber gains. Count inbound DM threads once. Provider permissions vary. The table describes desired measures and makes no guarantee that any provider exposes every field.

### Social listing connection and listening drill-down

A listing is an authorized owned account. A listening signal is a discovered post. Keep their IDs separate. For **each** literal platform key above, define P as /api/v1/analytics/social/{platform}. These new routes manage only listings of that platform. Never expose provider tokens or accept a platform override in the body.

```ts
type Listing = {
  id: string
  platform: Platform
  providerAccountId: string
  displayName: string
  handle: string | null
  status: "syncing" | "connected" | "reauth_required" | "failed"
  lastSyncedAt: string | null
  capabilities: string[]
}
```

| Method and path | Request and response |
|---|---|
| GET P/listings | No parameters. 200 `{success:true,data:{items:Listing[]}}`. Empty array shows Connect. capabilities lists supported names from impressions, reach, engagements, linkClicks, dms, shares, reposts, saves, subs, signals. |
| POST P/connections | JSON `{"listingId":null}` for new authorization, existing listing ID string for reconnect. 201 `{"success":true,"data":{"authorizationUrl":"https://provider.example/authorize?...","expiresAt":"2026-12-16T11:10:00Z"}}`. |
| GET P/connections/callback | Provider redirects with code and state, or error and state. Validate short-lived single-use state bound to actor, organization and platform. Exchange server-side, encrypt credentials and discover authorized accounts. 303 to /analytics?platform=x&connectionId=con_3 substituting actual values. On denial use /analytics?platform=x&connectionError=denied. |
| GET P/connections/{connectionId}/accounts | 200 `{"success":true,"data":{"items":[{"providerAccountId":"82","displayName":"P23","handle":"@p23"}]}}`. handle may be null. Only the initiating admin may select. |
| POST P/listings | JSON `{"connectionId":"con_3","providerAccountId":"82"}`. Verify selection, upsert by organization, platform and provider account, enqueue initial import. 201 for new or 200 for existing `{success:true,data:Listing}`. Reconnect must match original account. |
| POST P/listings/{id}/sync | Empty body. 202 `{"success":true,"data":{"listingId":"lst_82","status":"syncing"}}`. Coalesce concurrent imports. Poll GET P/listings for completion. |
| DELETE P/listings/{id} | No body. Revoke the listing grant, stop imports, remove access to reports. 204 empty. |
| GET P/listings/{id}/signals?range=30d | Same range rules. 200 `{"success":true,"data":{"items":[{"signalId":41,"postId":"p8","leadId":12}]}}`. leadId is nullable native CRM integer. Reuse GET /social-listening/signals/{id} for details. |

Match signals by verified provider post ID or a canonical URL mapped to that listing. Store an organization-scoped bridge to signal ID and CRM lead. The current /social-listening link opens the general screen. Preserving the selected listing there requires that screen to consume the scoped signal route. This work is separate from account authorization.

## Report filters and CSV contract

Website uses filterLabel “Filter website reports by engine” and filterOptions ["All Engines","B2B Market Entry","Membership","Paid Programmes"]. Social uses “Filter social reports by platform” and ["All Platforms", selected display label] during single-listing rendering. filterAllLabel equals the first entry. The old fixture lists all five names. Use them for the future account selector, never to combine reports.

| Position and row key | Website columns | Social columns |
|---|---|---|
| 1 name | LANDING PAGE | CAMPAIGN / POST |
| 2 group | ENGINE | PLATFORM |
| 3 tag | TOP SOURCE | FORMAT |
| 4 volume | SESSIONS | IMPRESSIONS |
| 5 metricA | AVG. TIME | ENGAGEMENTS |
| 6 metricB | BOUNCE | ENG. RATE |
| 7 clicks | CTA CLICKS | LINK CLICKS |
| 8 ratePct | CVR | CTR |
| 9 revenueFormatted | PIPELINE | PIPELINE |

Example rows in JSON, one from each independent response, follow.

```json
{"id":"pg1","name":"/membership/apply","group":"Membership","tag":"Organic SEO","volume":1000,"metricA":"3m 04s","metricB":"28%","clicks":80,"ratePct":3,"leads":30,"revenueUsd":12000,"revenueFormatted":"$12,000"}
```

```json
{"id":"p8","name":"Market entry","group":"X (Twitter)","tag":"Thread","volume":10000,"metricA":"520","metricB":"5.2%","clicks":240,"ratePct":2.4,"leads":12,"revenueUsd":6500,"revenueFormatted":"$6,500"}
```

Return 200 text/csv;charset=utf-8, Content-Disposition attachment with filename `p23-website-analytics-{range}.csv` or `p23-social-media-analytics-{range}.csv`. Stream the current filtered order, headers from columns, no additional IDs, leads or raw dollars. Quote every cell, double internal quotes, use LF, protect untrusted text from spreadsheet formula execution. Keep volume and clicks ungrouped. Empty result returns header only.

```csv
"CAMPAIGN / POST","PLATFORM","FORMAT","IMPRESSIONS","ENGAGEMENTS","ENG. RATE","LINK CLICKS","CTR","PIPELINE"
"Market entry","X (Twitter)","Thread","10000","520","5.2%","240","2.4%","$6,500"
```

## Shared calculation and failure rules

These proposed rules replace fixture multipliers and inconsistent literal percentages.

- Assign each qualified lead or booking to its last tracked non-direct touch within 30 days before conversion, using direct only if no other touch exists. Resolve same-time ties by event ID. Preserve listing/post or landing page, session and CRM IDs. Credit the originating reporting cohort. Join a booking and lead for the same conversion once. Count each open deal once through its primary attributed lead at cutoff. Use stored USD values or historical FX conversion. Website and social must never both claim the same deal.
- Compute percentages as 100 × numerator / denominator, round once to two decimals and use 0 for a measured zero denominator. Use sums before division. Reconcile donut counts and shares to totals, omitting zero segments. deltaPct compares current and previous values as relative change, with 100 for new activity over zero and 0 for both zero. Send signed values. Some badges prepend “+” unconditionally and need a small rendering fix for declines.
- Valid empty scopes return the full object with zero values, five zero stages, empty detail arrays and all headers. For unavailable text use “Unavailable”. For a missing numeric observation omit the affected optional display item from its array and list its path in meta.unavailable. If a required numeric field or entire source is unavailable, return 503 until the UI can represent missing values. Never substitute sample traffic, another account or a measured zero. If the active ICP is missing, mark only the high-intent signal text unavailable.
- Error shape for JSON and failed downloads is `{"success":false,"message":"Invalid range","errors":{"range":["Use 7d, 30d, 90d or all"]}}`. Use 401 unauthenticated, 403 role denied, 404 inaccessible listing, 409 sync pending or reconnect required, 422 invalid parameters, 429 throttled, 503 unavailable data. Supply Retry-After for temporary throttling. Avoid revealing provider credentials in errors.

## Acceptance checks

Exercise four ranges for Website and all five social routes. Seed two accounts on the same platform and overlapping provider IDs on different platforms. Verify isolation through all widgets, signals and exports. Verify replayed events and repeated imports leave totals unchanged. Check that changing engine filters only rows, downloaded rows match visible order, 30 / 1,000 shows 3% CVR and 240 / 10,000 shows 2.4% CTR. Check revoked access, absent reach, measured zero, negative change, no active ICP, late responses and duplicate CRM attribution. Confirm the browser actually issues requests and no simulated increments reach production.

## Complete response examples

These synthetic 200 bodies show a single populated group. The example assumes the simulation handler has been replaced with a refresh.

### GET /api/v1/analytics/website?range=30d

```json
{
  "success": true,
  "data": {
    "channel": "website",
    "eyebrow": "P23 Website Intelligence",
    "title": "Website Traffic & Conversion Analytics",
    "subtitle": "Website performance for the selected period",
    "hero": {
      "label": "Website Sessions & Visitors",
      "primaryValue": 1000,
      "primaryFormatted": "1,000",
      "secondaryBadge": "700 unique",
      "deltaPct": 18.6,
      "subtext": "Avg. session 3m 42s · Bounce rate 28% · Core Web Vitals 96/100",
      "simulateLabel": "Refresh",
      "secondaryCtaLabel": "Inspect CRM Leads",
      "secondaryCtaHref": "/crm/leads?source=website"
    },
    "bar1": {"label":"Website-Attributed Pipeline","valueFormatted":"$12,000","subtext":"across 30 verified website conversions","deltaPct":21.4},
    "bar2Left": {"label":"Conversion Rate (CVR)","valueFormatted":"3%","subValue":"30 leads","deltaPct":0.64},
    "bar2Right": {"label":"Engaged Sessions","valueFormatted":"70%","subValue":"3.8 pages/visit · 3m 42s avg"},
    "barChart": {
      "title": "Landing Page Performance",
      "primaryMetricLabel": "Sessions",
      "secondaryMetricLabel": "Conversion Rate (%)",
      "items": [
        {
          "id": "membership",
          "label": "Membership",
          "primaryValue": 1000,
          "secondaryRate": 3,
          "secondaryLabel": "3% CVR",
          "conversions": 30,
          "revenueUsd": 12000,
          "revenueFormatted": "$12,000",
          "color": "#2ae9c9"
        }
      ]
    },
    "donut": {
      "title": "Traffic Acquisition Split",
      "subtitle": "Sessions by source",
      "centerLabel": "Total Sessions",
      "totalFormatted": "1,000",
      "segments": [{"id":"seo","name":"Organic Search (SEO)","percentage":100,"count":1000,"color":"#2ae9c9","highlightMetric":"3% CVR"}]
    },
    "funnel": {
      "title": "Website Conversion Funnel",
      "subtitle": "Sessions → Engaged → Intent → Form → Lead",
      "stages": [
        {"id":"wf-1","stage":"Total Sessions","count":1000,"percentage":100,"note":"Tracked sessions"},
        {"id":"wf-2","stage":"Engaged Visits (>30s)","count":700,"percentage":70,"note":"Over 30 active seconds"},
        {"id":"wf-3","stage":"High-Intent Page Views","count":320,"percentage":32,"note":"Pricing views"},
        {"id":"wf-4","stage":"Form / CTA Initiated","count":80,"percentage":8,"note":"CTA starts"},
        {"id":"wf-5","stage":"Qualified Lead / Booking","count":30,"percentage":3,"note":"$12,000 website-attributed pipeline"}
      ]
    },
    "trackedAssets": {
      "title": "Tracked CTAs & Conversion Events",
      "subtitle": "80 tracked clicks · 8% avg CTR",
      "items": [{"id":"apply_top","label":"Apply for P23 Membership","target":"/membership/apply","tag":"Membership","clicks":80,"secondaryCount":74,"secondaryLabel":"unique","ctrPct":8}]
    },
    "reportTable": {
      "title": "Landing Page & Attribution Breakdown",
      "subtitle": "Sessions by landing page",
      "filterLabel": "Filter website reports by engine",
      "filterAllLabel": "All Engines",
      "filterOptions": ["All Engines","B2B Market Entry","Membership","Paid Programmes"],
      "columns": ["LANDING PAGE","ENGINE","TOP SOURCE","SESSIONS","AVG. TIME","BOUNCE","CTA CLICKS","CVR","PIPELINE"],
      "rows": [
        {
          "id": "pg1",
          "name": "/membership/apply",
          "group": "Membership",
          "tag": "Organic SEO",
          "volume": 1000,
          "metricA": "3m 04s",
          "metricB": "28%",
          "clicks": 80,
          "ratePct": 3,
          "leads": 30,
          "revenueUsd": 12000,
          "revenueFormatted": "$12,000"
        }
      ]
    }
  },
  "meta": {
    "range": "30d",
    "from": "2026-11-17T00:00:00Z",
    "to": "2026-12-16T12:00:00Z",
    "refreshedAt": "2026-12-16T12:00:00Z",
    "platform": null,
    "listingId": null,
    "comparisonAvailable": true,
    "unavailable": []
  }
}
```

### GET /api/v1/analytics/social/x?listingId=lst_82&range=30d

The same envelope applies to each of the other four independent reads. Substitute the platform key, listing ID, display label, assets and measured values using the platform table. Never copy counters between accounts.

```json
{
  "success": true,
  "data": {
    "channel": "social",
    "eyebrow": "P23 Social Media Intelligence",
    "title": "Social Media Reach & Attribution Analytics",
    "subtitle": "X (Twitter) · Example Ltd",
    "hero": {
      "label": "Total Reach & Impressions",
      "primaryValue": 10000,
      "primaryFormatted": "10,000",
      "secondaryBadge": "8,000 reach",
      "deltaPct": 24.8,
      "subtext": "Engagement rate 5.2% · 520 interactions · 9 high-intent signals",
      "simulateLabel": "Refresh",
      "secondaryCtaLabel": "Open Social Listening",
      "secondaryCtaHref": "/social-listening"
    },
    "bar1": {"label":"Social-Attributed Pipeline","valueFormatted":"$6,500","subtext":"12 leads including 4 inbound DM threads","deltaPct":19.2},
    "bar2Left": {"label":"Avg. Engagement Rate","valueFormatted":"5.2%","subValue":"520 interactions","deltaPct":1.12},
    "bar2Right": {"label":"Link Clicks & CTR","valueFormatted":"2.4%","subValue":"240 link clicks · 4 DMs"},
    "barChart": {
      "title": "Platform Performance",
      "primaryMetricLabel": "Impressions",
      "secondaryMetricLabel": "Engagement Rate (%)",
      "items": [
        {
          "id": "x",
          "label": "X (Twitter)",
          "primaryValue": 10000,
          "secondaryRate": 5.2,
          "secondaryLabel": "5.2% Eng",
          "conversions": 12,
          "revenueUsd": 6500,
          "revenueFormatted": "$6,500",
          "color": "#2ae9c9"
        }
      ]
    },
    "donut": {
      "title": "Content Format Engagement Mix",
      "subtitle": "Interactions by format on X",
      "centerLabel": "Engagements",
      "totalFormatted": "520",
      "segments": [{"id":"threads","name":"Market Intel Threads","percentage":100,"count":520,"color":"#2ae9c9","highlightMetric":"5.2% Eng"}]
    },
    "funnel": {
      "title": "Social Discovery to Lead Funnel",
      "subtitle": "Impressions → Reach → Engage → Clicks → CRM",
      "stages": [
        {"id":"sf-1","stage":"Total Impressions","count":10000,"percentage":100,"note":"X account impressions"},
        {"id":"sf-2","stage":"Unique Audience Reach","count":8000,"percentage":80,"note":"Distinct audience"},
        {"id":"sf-3","stage":"Engagements & Shares","count":520,"percentage":5.2,"note":"Measured interactions"},
        {"id":"sf-4","stage":"Profile & Link Clicks","count":240,"percentage":2.4,"note":"Tagged links"},
        {"id":"sf-5","stage":"CRM Leads & Inbound DMs","count":12,"percentage":0.12,"note":"$6,500 social-attributed pipeline"}
      ]
    },
    "trackedAssets": {
      "title": "Top Tracked Campaigns & Links",
      "subtitle": "240 total link clicks · 2.4% avg CTR",
      "items": [
        {
          "id": "p8",
          "label": "Market entry",
          "target": "X (Twitter) · utm_campaign=fintech_intel",
          "tag": "X (Twitter)",
          "clicks": 240,
          "secondaryCount": 28,
          "secondaryLabel": "reposts",
          "ctrPct": 2.4
        }
      ]
    },
    "reportTable": {
      "title": "Social Campaign & Platform Telemetry Report",
      "subtitle": "Posts for Example Ltd on X",
      "filterLabel": "Filter social reports by platform",
      "filterAllLabel": "All Platforms",
      "filterOptions": ["All Platforms","X (Twitter)"],
      "columns": ["CAMPAIGN / POST","PLATFORM","FORMAT","IMPRESSIONS","ENGAGEMENTS","ENG. RATE","LINK CLICKS","CTR","PIPELINE"],
      "rows": [
        {
          "id": "p8",
          "name": "Market entry",
          "group": "X (Twitter)",
          "tag": "Thread",
          "volume": 10000,
          "metricA": "520",
          "metricB": "5.2%",
          "clicks": 240,
          "ratePct": 2.4,
          "leads": 12,
          "revenueUsd": 6500,
          "revenueFormatted": "$6,500"
        }
      ]
    }
  },
  "meta": {
    "range": "30d",
    "from": "2026-11-17T00:00:00Z",
    "to": "2026-12-16T12:00:00Z",
    "refreshedAt": "2026-12-16T12:00:00Z",
    "platform": "x",
    "listingId": "lst_82",
    "comparisonAvailable": true,
    "unavailable": []
  }
}
```

## Summary

Website needs visits grouped into sessions, the pages people entered on, where they came from, what they clicked, how many became leads and the value of related open deals. Social needs the same kind of report separately for each linked LinkedIn, X, Instagram, YouTube or TikTok account. Connect an account, choose its listing ID and request only that platform for the chosen dates.

Return data containing the heading, hero, three smaller metric blocks, bar chart, donut, five funnel steps, tracked items and nine-column report. Include raw numbers and formatted labels exactly as specified. Export the matching rows as CSV. Existing records help with traffic and lead history. Account permissions, owned metrics and reliable conversion links still need work. The page also needs a small data integration because it currently generates every number locally.
