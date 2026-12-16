# Executive Dashboard API · /dashboard

The screen needs one consistent snapshot. Implement **GET /api/v1/dashboard/executive** to activate the existing read path. Both revenue dialogs open from that same response. The report button already makes a five-row CSV locally.

## New API list and payloads

All paths below include the version prefix. GET requests have no body. The complete JSON example near the end covers desktop and the installed mobile app.

| Priority | Method and route | Query or body | Successful response |
|---|---|---|---|
| Required for live reporting | GET /api/v1/dashboard/executive | range=30d&revPeriod=30D | 200 JSON `{success:true,data:ExecutiveDashboardData}` including all cards, lists and both dialogs |
| New server download | GET /api/v1/dashboard/executive/export | Same query | 200 text/csv with Metric, Value, Delta and five rows. Both clients can still export locally. |

The two endpoints should share a calculation service. Neither modal, chart hover nor engine selection needs another request. Keep sales recognition, historical lead milestones, enrolments and forecast inputs in server-side jobs or repositories. Do not let a reporting client submit calculated revenue or scores.

## Mobile Dashboard and shared services

`app/m/dashboard/page.tsx` mounts `components/mobile/screens/mobile-home.tsx`. MobileHome uses the same executive hook, periods, revenue chart, dialogs, two KPI tiles, engine carousel, hot leads, source split, funnel and activity list. The greeting uses device time and stored name and access_role. The hot lead URL is /crm/leads/{leadId} with /crm/leads fallback. Activity combines actor and relativeTime. Smart Leads and Email Automation are links. Mobile CSV omits the desktop's automatic plus sign.

### Existing CRM calls

Recent leads are independent of the dashboard period. The hook requires a session and company ID. `lib/api/native-crm.ts` uses MODULES_API_BASE_URL and an organization header when available. The /admin argument does not add an /admin URL prefix. Keep existing CRM responses intact. The following are the fields used here.

| Call relative to /api/v1 | Payload used by MobileHome |
|---|---|
| GET /crm/leads?company_id=7&per_page=5&page=1 | data.items contains up to five records with numeric id, name, nullable company_name and email, and status for the stage badge. data.pagination supplies next_page_url, prev_page_url and per_page. Show company, then email, then a dash. Link by id. |
| GET /crm/pipelines and GET /crm/preferences | Add Lead resolves the selected pipeline from available IDs, preferred_pipeline_id and company_default_pipeline_id. |
| POST /crm/leads | Add Lead submits the JSON below. Omit pipeline_id when unresolved. Return the existing LeadDetailData under data. The sheet opens /crm/leads/{data.lead.id}. |

```json
{"company_id":7,"pipeline_id":2,"name":"Ada Example","company_name":"Example Ltd","position":null,"email":"ada@example.org","phone":null,"location":null,"source":"manual","status":"new","next_action":null}
```

### Notification dependency

The mobile bell uses `lib/api/notifications.ts` through the onboarding API base (NEXT_PUBLIC_API_BASE_URL, default https://api.thefactory23.com/api/v1). These routes exist in sibling `the-factory/backend/src/routes/api.php` and are absent in the local marketing backend. Verify the deployed base and session. Only add compatible routes if the marketing backend must serve this traffic directly. Enforce recipient and company ownership. The badge polls every 30 seconds and the list hook every 60 seconds.

| Method and path relative to /api/v1 | Input | Response consumed |
|---|---|---|
| GET /notifications/unread-count | Optional company_id | data.unread_count integer |
| GET /notifications | company_id when known, per_page=30, optional is_read=0 | data.items and data.pagination as defined below |
| PATCH /notifications/read | `{"company_id":7,"notification_ids":[41]}` | Successful API envelope, data ignored |
| PATCH /notifications/read-all | `{"company_id":7}` | Successful API envelope, data ignored |
| DELETE /notifications/{id} | No body | Successful HTTP status, no body required |


```ts
export type NotificationCategory =
  | "task"
  | "tracking"
  | "project"
  | "payroll"
  | "crm"
  | "auth"
  | "onboarding"
  | "workforce"
  | "enterprise"
  | "all";

export type NotificationPriority = "low" | "normal" | "high" | "urgent" | "critical";

export type AppNotification = {
  id: number;
  user_id: number;
  company_id?: number | null;
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  reference_type?: string | null;
  reference_id?: number | null;
  action_url?: string | null;
  action_route?: string | null;
  metadata?: Record<string, unknown> | null;
  is_in_app_visible: boolean;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
  updated_at?: string;
};

export type NotificationPaginationData = {
  next_page_url: string | null;
  prev_page_url: string | null;
  per_page: number;
  current_page?: number;
  total?: number;
};

export type NotificationsListData = {
  items: AppNotification[];
  pagination: NotificationPaginationData;
};

```

## Evidence and current architecture

Paths below are relative to `p23-marketing-engine/`, the application serving port 3000. This is a source audit of the checked-in Laravel backend, not a claim about an external deployment.

- `app/(dashboard)/dashboard/page.tsx` mounts `components/dashboard/executive/executive-dashboard-view.tsx`. Follow its `widgets/` and `revenue-modals.tsx` for actual rendering. The unrelated role-based overview and workforce methods in `lib/api/dashboard.ts` are unused here.
- `hooks/use-executive-dashboard.ts` keys React Query by both selectors. It supplies generated placeholder data immediately and silently returns `buildExecutiveDashboardData` on network, parsing, HTTP or missing-data failure. A populated page proves nothing about connectivity. A truthy partial object bypasses fallback and can break rendering.
- `lib/api/sales-engine.ts` and `sales-engine-url.ts` choose the first populated base from `NEXT_PUBLIC_SALES_ENGINE_API_URL`, `NEXT_PUBLIC_API_BASE_URL`, then `https://api.salesengine.thefactory23.com/api/v1`. Point this at the API serving the new route, including /api/v1 exactly once. The sibling sales-engine backend registers /dashboard and /outreach/dashboard, neither matches this request.
- `backend/bootstrap/app.php` sets /api/v1. `backend/routes/api.php` has no executive snapshot or executive export. All existing paths below are GET relative to that prefix. Reuse scoped service queries internally to avoid combining unrelated HTTP responses.

## Screen inventory and support audit

| Surface and fields used | What exists | Required work |
|---|---|---|
| Welcome eyebrow, first name, greeting and prompt | Auth store user.name, /auth/me. View trims and capitalizes first word, defaults to Emmanuel. | No additional identity field. Prompt and buttons are local. |
| Global period, independent Revenue Flow period, export toast, View Email Automation | Local state and /email-automation?source=dashboard link | Accept both query values. Toast stays local. |
| Total Revenue hero, currency, change %, amount and comparison text | LegacyConsultationPayment and consultation records offer partial payment evidence. /crm/leads/analytics sums budgets. | Build a complete USD recognition ledger. A prospect's budget cannot establish a sale. Return kpis.totalRevenue and both dialogs. |
| Qualified Leads and Conversion Rate compact cards, formatted values, signed changes and captions | /crm/analytics/dashboard provides current stage counts, deltas, dynamic funnel and sources. | Normalize historical milestones, denominator and prior window. Populate all KPI fields including sparklines even though compact cards only show two metrics and no sparklines. |
| Active Opportunities and Programmes in CSV | /opportunities lists company signals matched to an ideal customer profile (OpportunityController). Legacy events and seats are partial participation evidence. | Establish open commercial deal state and confirmed paid programme enrolments. Neither count follows from discovery results alone. |
| Revenue Flow period buttons, columns, active amount, change, date and axis labels | /crm/leads/analytics has a weekly lead trend. | Supply four chronological money series and performance summary. Hover selects a bar locally. Arrow opens breakdown. |
| Lead Source Split period label, total, colored shares, counts, hover detail | CrmAutomationService groups normalized sources including website, social_media, referral, manual, bulk_import and smart_lead. | Map original acquisition evidence to Website, Referrals, Events, Partnerships, Others. Preserve finer event/partner origins before normalization. |
| Business Engines count and selectable deck, name, icon, percentage, description, active deals and USD | No matching engine aggregation. | Classify each sale and deal once. Supply B2B Market Entry, Membership, Paid Programmes in that order. Last starts selected. /campaigns is navigation. |
| Hot Leads total, first five avatars, full supplied list, initials, colors, company, intent, match %, temperature | /crm/leads, CRM is_hot and social signal scores are candidates. | Join to visible leads, normalize score and rank. Set leadId for /crm/leads?leadId=… or omit for /crm fallback. Total precedes truncation. |
| Conversion Funnel stage names, counts, colors and bars | /crm/leads/pipeline and CRM analytics use configurable labels. | Return fixed cumulative four-stage funnel. /crm/leads link requires no additional dashboard request. |
| Recent activity count, live badge, title, actor, category pill, relative age | /leads/{id}/recent-activity and /opportunities/{id}/recent-activity are record-specific. | Merge authorized organization events across four categories, deduplicate and sort newest first. Display count comes from items.length. |
| Breakdown dialog | No combined regional and engine report. | Reuse hero total and engine items. Supply regions, country text, USD, share and year-over-year change. Dialog calls activeDeals “active accounts” and hardcodes an up arrow. |
| Forecast dialog | No matching forecast route. | Supply next 90 days, assumed growth, coverage multiple and ordered quarter projections with confidence and low/high USD bounds. |

Inspect `backend/app/Services/Crm/CrmLeadService.php::leadsAnalytics` for total_leads, budget_total, week_growth_percent/direction, daily_trend, month_new_leads, month_label and highlight_day. `Http/Controllers/Api/Crm/CrmController.php::analyticsDashboard` under backend/app accepts preset=7d|30d|90d|custom, from, to, source, stage and owner_id. `CrmAutomationService::analytics` filters by creation time and uses current status and configurable won/lost labels. A later loss may erase prior qualification from that calculation. Preserve dated stage changes for reproducible comparisons. No changes to these public CRM contracts are required.

## Proposed HTTP contract

```http
GET /api/v1/dashboard/executive?range=30d&revPeriod=7D HTTP/1.1
Accept: application/json
Authorization: Bearer <token>
```

No body. Optional case-sensitive parameters default to 30d and 30D. The exact accepted values appear below. Echo both. The hook uses the sales token or document auth token and sends no organization header. Apply auth:sanctum, active, authorized dashboard roles and org.resolve. Resolve the authorized organization from the session or token. If ambiguous, require explicit selection and add the appropriate organization header to the hook. Respect staff lead visibility and financial permissions before aggregation. Never cache across organizations, users or permission scopes. Clear the query cache on identity or organization changes.

Return 200 application/json with outer type `{success:true, data:ExecutiveDashboardData}`. Do not nest under another data key. All properties below are mandatory except those marked ?. Send arrays even for one item. Omit absent optional fields. No nulls, numeric strings, NaN or infinite values. IDs are stable strings, counts are integers, color fields are CSS hex strings. These declarations are copied from `lib/api/contracts/executive-dashboard.ts`.

```ts
export type DashboardTimeRange = "7d" | "30d" | "90d" | "1y";
export type RevenueTimeframe = "7D" | "30D" | "90D" | "1Y";

export interface RevenueBarPoint {
  id: string;
  label: string;
  axisLabel?: string;
  value: number;
  formattedValue: string;
  deltaLabel: string;
  isHighlighted?: boolean;
}

export interface BusinessEngineItem {
  id: string;
  name: string;
  description: string;
  percentage: number;
  trend: "up" | "down";
  accentColor: string;
  iconBg: string;
  iconType: "b2b" | "membership" | "programmes";
  revenueContributionUsd: number;
  activeDeals: number;
}

export interface HotLeadItem {
  id: string;
  initials: string;
  company: string;
  intentLabel: string;
  matchScore: number;
  temperature: "Hot" | "Warm" | "Moderate" | "Cold";
  avatarBg: string;
  avatarText: string;
  leadId?: string;
}

export interface LeadSourceSegment {
  id: string;
  name: string;
  percentage: number;
  count: number;
  color: string;
}

export interface ConversionFunnelStage {
  id: string;
  stage: "Leads" | "Engaged" | "Qualified" | "Converted";
  count: number;
  percentage: number;
  color: string;
}

export interface RealtimeActivityItem {
  id: string;
  title: string;
  actor: string;
  relativeTime: string;
  category: "Opportunity" | "Deal" | "Lead" | "Programme";
}

export interface RegionalRevenueBreakdown {
  region: string;
  countries: string;
  revenueUsd: number;
  sharePercent: number;
  yoyGrowthPercent: number;
}

export interface RevenueForecastQuarter {
  period: string;
  projectedUsd: number;
  lowerBoundUsd: number;
  upperBoundUsd: number;
  confidencePercent: number;
}

export interface ExecutiveDashboardData {
  range: DashboardTimeRange;
  revPeriod: RevenueTimeframe;
  kpis: {
    totalRevenue: {
      valueUsd: number;
      formatted: string;
      currency: string;
      deltaPercent: number;
      deltaAmountFormatted: string;
      subtext: string;
    };
    qualifiedLeads: {
      value: number;
      formatted: string;
      deltaPercent: number;
      subtext: string;
      sparkline: number[];
    };
    conversionRate: {
      valuePercent: number;
      formatted: string;
      deltaPercent: number;
      subtext: string;
      sparkline: number[];
    };
    activeOpps: {
      value: number;
      formatted: string;
      deltaPercent: number;
      subtext: string;
      sparkline: number[];
    };
    programmes: {
      value: number;
      formatted: string;
      deltaPercent: number;
      subtext: string;
      sparkline: number[];
    };
  };
  revenuePerformance: {
    headlineValue: string;
    deltaPercent: number;
    subtext: string;
    barsByPeriod: Record<RevenueTimeframe, RevenueBarPoint[]>;
  };
  businessEngines: {
    totalCount: number;
    items: BusinessEngineItem[];
  };
  hotLeads: {
    totalCount: number;
    items: HotLeadItem[];
  };
  leadSources: {
    monthLabel: string;
    totalLeads: number;
    totalLeadsFormatted: string;
    segments: LeadSourceSegment[];
  };
  conversionFunnel: {
    stages: ConversionFunnelStage[];
  };
  realtimeActivity: {
    isLive: boolean;
    items: RealtimeActivityItem[];
  };
  breakdownModal: {
    regions: RegionalRevenueBreakdown[];
  };
  forecastModal: {
    projectedNext90DaysUsd: number;
    growthRateAssumedPercent: number;
    pipelineCoverageRatio: number;
    quarters: RevenueForecastQuarter[];
  };
}

```

## Computation rules proposed for implementation

The example generator illustrates presentation. It supplies no authoritative accounting, scoring or forecasting policy. The following defaults make the API testable pending business approval.

1. Freeze one UTC cutoff. Include today through cutoff and the preceding N−1 UTC dates for day ranges. For 1y include the current month and preceding 11 months. Compare to the preceding matching window through the same elapsed time. Use inclusive starts and exclusive ends. Global range drives cards, lists, source label, funnel, breakdown and export. revPeriod independently selects the graph and its summary. Forecast starts at cutoff.
2. Store monetary amounts in minor units with currency, recognition time, transaction ID, reversal reference, historical FX rate, country, engine and deal ID. Deduplicate by transaction. Sum recognized amounts less reversals after conversion to USD. Reconcile region and engine totals to the hero, including an Unknown region. Resolve unmapped engines before publishing. Compare regions against the equivalent period one year earlier. Format whole dollars as "$12,450", currency "USD", amount change "+$450" and subtext "vs. previous period". The hero prepends the amount if absent.
3. For each series partition the selected dates into seven consecutive buckets using boundaries floor(i × days / 7), i=0…7. Include zero buckets. The component samples only seven points from longer arrays. Supply short axisLabel, descriptive label, formattedValue, signed deltaLabel versus corresponding prior bucket and one highlighted latest bucket. The callout reads the selected bar, even though headlineValue and deltaPercent must also describe the whole series. For matching selectors the bars sum to hero valueUsd before display rounding.
4. Count distinct visible leads created in range. Count all as Leads, reached contact or later as Engaged, reached qualification or won as Qualified, won as Converted. Include skipped earlier milestones. Use history through cutoff. Each percentage divides by Leads. qualifiedLeads equals stage three. conversionRate equals 100 × Converted / Leads. Assign one original source per lead, with unknowns in Others. Segment counts sum to totalLeads. Use a short range label such as "Oct–Dec" in monthLabel.
5. Count open opportunities at cutoff and distinct confirmed programme enrolment IDs in range. activeDeals counts open deals by engine. Engine percentage is share of recognized revenue. trend compares contribution with prior period, ties use up. For each sparkline use seven chronological bucket values, with end-of-bucket balances for open opportunities. Suggested ranking uses visible hot leads with an approved 0–100 match score, descending score then latest intent then ID. Use Hot ≥80, Warm ≥60, Moderate ≥40, Cold otherwise. Return first ten and full count. Keep actor names free of a “by” prefix, relativeTime like "8 min ago", newest ten events in range. Default isLive to false for batch refresh. The hook does not subscribe to a stream.
6. Supply a dated, versioned forecast with projected daily USD and quarterly bounds from a finance-approved model. Sum the next 90 days separately from the next four full calendar quarters. Return its assumed percentage growth, open pipeline due within 90 days divided by projected sales as a multiple (2.4 means 2.4×), and model confidence in 0–100 units. Example quarter follows. Do not invent bounds from sample data.
7. Numeric percentages use 12.5 for 12.5%. Round final rates to two decimals, distribute share rounding residual to largest segment. Zero denominator yields zero. deltaPercent = 100 × (current − prior) / prior, including rate comparisons. Follow CRM convention for zero prior, 100 for growth from zero and 0 if unchanged. Send signed numbers, never a leading plus in numeric fields.

```json
{"period":"Q1 2027","projectedUsd":125000,"lowerBoundUsd":105000,"upperBoundUsd":145000,"confidencePercent":90}
```

For a measured empty period send zero KPIs, zero-filled series, four zero stages, the three configured engines and empty lists where appropriate. Missing data sources are different from zero sales. If required facts cannot be computed, return 503. Use 401 for missing authentication, 403 for denied scope and 422 for invalid selectors. Example error body for either JSON or export requests follows.

```json
{"success":false,"message":"Invalid period","errors":{"revPeriod":["Expected 7D, 30D, 90D or 1Y"]}}
```

## CSV and verification

**GET /api/v1/dashboard/executive/export?range=30d&revPeriod=7D** is the proposed server equivalent for direct downloads. Same defaults, scope, cutoff rules and validation, no body. Return 200 text/csv;charset=utf-8 and Content-Disposition attachment with filename `p23-executive-growth-report-{range}.csv`. Quote every cell, double embedded quotes and use LF. Exactly five rows after the header, in KPI declaration order. Value uses formatted and Delta uses signed deltaPercent with %. Example file follows.

```csv
"Metric","Value","Delta"
"Total Revenue","$12,450","+3.75%"
"Qualified Leads","40","+25%"
"Conversion Rate","10%","+25%"
"Active Opportunities","12","+20%"
"Programmes","5","+25%"
```

Test all 16 selector combinations, including range=7d with revPeriod=1Y. For 100 leads, 60 engaged, 40 qualified and 10 converted expect 10% conversion and a source total of 100. Test restricted staff, duplicates, empty periods, refunds, falling revenue and an expired token. Inspect the actual network response with a distinctive known amount and verify it in the hero, breakdown and CSV. Opening either modal should issue no new request.

**Frontend impact.** With correct API routing, auth and complete data the existing hook and widgets need zero edits for the successful read path. Local export can stay. Calling the server export requires changing the button. For production remove generated placeholders/error fallbacks, handle unavailable data and correct unconditional plus signs in the hero, dialog and local CSV. The graph enforces minimum bar heights and cannot accurately draw negative net buckets. Keep genuine negative values and adjust rendering if refunds make these possible.

## Complete executive response example

Sample 200 body for range=30d&revPeriod=30D. Values are illustrative. Numbered buckets keep this example compact. Use calendar labels in production. The five KPI values match the CSV above.

```json
{
  "success": true,
  "data": {
    "range": "30d",
    "revPeriod": "30D",
    "kpis": {
      "totalRevenue": {"valueUsd":12450,"formatted":"$12,450","currency":"USD","deltaPercent":3.75,"deltaAmountFormatted":"+$450","subtext":"vs. previous period"},
      "qualifiedLeads": {"value":40,"formatted":"40","deltaPercent":25,"subtext":"vs. previous period","sparkline":[5,5,5,5,6,7,7]},
      "conversionRate": {"valuePercent":10,"formatted":"10%","deltaPercent":25,"subtext":"vs. previous period","sparkline":[10,10,10,10,10,10,10]},
      "activeOpps": {"value":12,"formatted":"12","deltaPercent":20,"subtext":"vs. previous period","sparkline":[9,10,11,11,11,12,12]},
      "programmes": {"value":5,"formatted":"5","deltaPercent":25,"subtext":"vs. previous period","sparkline":[1,1,0,1,0,1,1]}
    },
    "revenuePerformance": {
      "headlineValue": "$12,450",
      "deltaPercent": 3.75,
      "subtext": "vs. previous period",
      "barsByPeriod": {
        "7D": [
          {"id":"7D-0","label":"7D bucket 1","axisLabel":"1","value":200,"formattedValue":"$200","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-1","label":"7D bucket 2","axisLabel":"2","value":300,"formattedValue":"$300","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-2","label":"7D bucket 3","axisLabel":"3","value":300,"formattedValue":"$300","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-3","label":"7D bucket 4","axisLabel":"4","value":400,"formattedValue":"$400","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-4","label":"7D bucket 5","axisLabel":"5","value":450,"formattedValue":"$450","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-5","label":"7D bucket 6","axisLabel":"6","value":500,"formattedValue":"$500","deltaLabel":"0%","isHighlighted":false},
          {"id":"7D-6","label":"7D bucket 7","axisLabel":"7","value":400,"formattedValue":"$400","deltaLabel":"0%","isHighlighted":true}
        ],
        "30D": [
          {"id":"30D-0","label":"30D bucket 1","axisLabel":"1","value":1500,"formattedValue":"$1,500","deltaLabel":"+42.86%","isHighlighted":false},
          {"id":"30D-1","label":"30D bucket 2","axisLabel":"2","value":1600,"formattedValue":"$1,600","deltaLabel":"0%","isHighlighted":false},
          {"id":"30D-2","label":"30D bucket 3","axisLabel":"3","value":1700,"formattedValue":"$1,700","deltaLabel":"0%","isHighlighted":false},
          {"id":"30D-3","label":"30D bucket 4","axisLabel":"4","value":1800,"formattedValue":"$1,800","deltaLabel":"0%","isHighlighted":false},
          {"id":"30D-4","label":"30D bucket 5","axisLabel":"5","value":1900,"formattedValue":"$1,900","deltaLabel":"0%","isHighlighted":false},
          {"id":"30D-5","label":"30D bucket 6","axisLabel":"6","value":2000,"formattedValue":"$2,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"30D-6","label":"30D bucket 7","axisLabel":"7","value":1950,"formattedValue":"$1,950","deltaLabel":"0%","isHighlighted":true}
        ],
        "90D": [
          {"id":"90D-0","label":"90D bucket 1","axisLabel":"1","value":4000,"formattedValue":"$4,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-1","label":"90D bucket 2","axisLabel":"2","value":4500,"formattedValue":"$4,500","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-2","label":"90D bucket 3","axisLabel":"3","value":5000,"formattedValue":"$5,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-3","label":"90D bucket 4","axisLabel":"4","value":5200,"formattedValue":"$5,200","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-4","label":"90D bucket 5","axisLabel":"5","value":5400,"formattedValue":"$5,400","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-5","label":"90D bucket 6","axisLabel":"6","value":5500,"formattedValue":"$5,500","deltaLabel":"0%","isHighlighted":false},
          {"id":"90D-6","label":"90D bucket 7","axisLabel":"7","value":5800,"formattedValue":"$5,800","deltaLabel":"0%","isHighlighted":true}
        ],
        "1Y": [
          {"id":"1Y-0","label":"1Y bucket 1","axisLabel":"1","value":15000,"formattedValue":"$15,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-1","label":"1Y bucket 2","axisLabel":"2","value":16500,"formattedValue":"$16,500","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-2","label":"1Y bucket 3","axisLabel":"3","value":18000,"formattedValue":"$18,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-3","label":"1Y bucket 4","axisLabel":"4","value":17500,"formattedValue":"$17,500","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-4","label":"1Y bucket 5","axisLabel":"5","value":19000,"formattedValue":"$19,000","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-5","label":"1Y bucket 6","axisLabel":"6","value":20500,"formattedValue":"$20,500","deltaLabel":"0%","isHighlighted":false},
          {"id":"1Y-6","label":"1Y bucket 7","axisLabel":"7","value":23000,"formattedValue":"$23,000","deltaLabel":"0%","isHighlighted":true}
        ]
      }
    },
    "businessEngines": {
      "totalCount": 3,
      "items": [
        {
          "id": "engine-b2b",
          "name": "B2B Market Entry",
          "description": "Grow enterprise pipeline across Africa",
          "percentage": 50,
          "trend": "up",
          "accentColor": "#6366f1",
          "iconBg": "linear-gradient(135deg, #6366f1 0%, #818cf8 100%)",
          "iconType": "b2b",
          "revenueContributionUsd": 6225,
          "activeDeals": 6
        },
        {
          "id": "engine-membership",
          "name": "Membership",
          "description": "Expand our community footprint",
          "percentage": 30,
          "trend": "up",
          "accentColor": "#c084fc",
          "iconBg": "linear-gradient(135deg, #a855f7 0%, #e879f9 100%)",
          "iconType": "membership",
          "revenueContributionUsd": 3735,
          "activeDeals": 4
        },
        {
          "id": "engine-programmes",
          "name": "Paid Programmes",
          "description": "Revenue through structured programmes",
          "percentage": 20,
          "trend": "up",
          "accentColor": "#34d399",
          "iconBg": "linear-gradient(135deg, #10b981 0%, #4ade80 100%)",
          "iconType": "programmes",
          "revenueContributionUsd": 2490,
          "activeDeals": 2
        }
      ]
    },
    "hotLeads": {
      "totalCount": 1,
      "items": [
        {
          "id": "hot-42",
          "leadId": "42",
          "initials": "EL",
          "company": "Example Ltd",
          "intentLabel": "Requested a demo",
          "matchScore": 92,
          "temperature": "Hot",
          "avatarBg": "#09232d",
          "avatarText": "#ffffff"
        }
      ]
    },
    "leadSources": {
      "monthLabel": "Nov–Dec",
      "totalLeads": 100,
      "totalLeadsFormatted": "100",
      "segments": [
        {"id":"src-web","name":"Website","percentage":35,"count":35,"color":"#a855f7"},
        {"id":"src-ref","name":"Referrals","percentage":25,"count":25,"color":"#2dd4bf"},
        {"id":"src-evt","name":"Events","percentage":20,"count":20,"color":"#a3e635"},
        {"id":"src-prt","name":"Partnerships","percentage":12,"count":12,"color":"#fbbf24"},
        {"id":"src-oth","name":"Others","percentage":8,"count":8,"color":"#f87171"}
      ]
    },
    "conversionFunnel": {
      "stages": [
        {"id":"fn-leads","stage":"Leads","count":100,"percentage":100,"color":"#a78bfa"},
        {"id":"fn-engaged","stage":"Engaged","count":60,"percentage":60,"color":"#8b5cf6"},
        {"id":"fn-qualified","stage":"Qualified","count":40,"percentage":40,"color":"#2dd4bf"},
        {"id":"fn-converted","stage":"Converted","count":10,"percentage":10,"color":"#bef264"}
      ]
    },
    "realtimeActivity": {"isLive":false,"items":[{"id":"e42","title":"Demo requested","actor":"Ada Example","relativeTime":"8 min ago","category":"Lead"}]},
    "breakdownModal": {"regions":[{"region":"West Africa","countries":"Nigeria, Ghana","revenueUsd":12450,"sharePercent":100,"yoyGrowthPercent":5}]},
    "forecastModal": {
      "projectedNext90DaysUsd": 36000,
      "growthRateAssumedPercent": 5,
      "pipelineCoverageRatio": 2.4,
      "quarters": [
        {"period":"Q1 2027","projectedUsd":36000,"lowerBoundUsd":32000,"upperBoundUsd":40000,"confidencePercent":90},
        {"period":"Q2 2027","projectedUsd":36000,"lowerBoundUsd":32000,"upperBoundUsd":40000,"confidencePercent":90},
        {"period":"Q3 2027","projectedUsd":36000,"lowerBoundUsd":32000,"upperBoundUsd":40000,"confidencePercent":90},
        {"period":"Q4 2027","projectedUsd":36000,"lowerBoundUsd":32000,"upperBoundUsd":40000,"confidencePercent":90}
      ]
    }
  }
}
```

## Summary

Send one JSON object under data for the selected date range and chart period. Include all five KPIs, four sets of revenue bars, business engines, hot leads, lead sources, four conversion steps, recent activity, regional totals and the forecast. Return both numbers for calculations and ready-to-display strings. The screen already asks for this package and can download the five KPI rows as CSV. The main work is connecting real sales, lead history, enrolments and forecast data. Check the network response because sample numbers can appear when the request fails.
