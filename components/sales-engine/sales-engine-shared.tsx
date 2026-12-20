"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { type SelectOption } from "@/components/ui/searchable-select";
import { type GenerateEntityMode } from "@/lib/sales-engine/icp-search-brief";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ContactSourceChip } from "@/lib/enriched-lead-card";
import {
  cancelReminder,
  listReminders,
  updateReminder,
  type ChatIntent,
  type ChatLead,
  type SocialSignalApi,
  type SocialSignalIcpFilter,
} from "@/lib/api/sales-engine";
import { Globe2, Lightbulb, UsersRound, X } from "lucide-react";

export type ChatMessage = {
  id: number;
  role: "assistant" | "user";
  body: string;
  intent?: ChatIntent;
  leads?: ChatLead[];
  meta?: Record<string, unknown> | null;
  /** Renders an inline ICP confirmation card instead of the normal chat bubble. */
  kind?: "confirm-icp";
  /** Resolved prospect target shown as a caption under a "generate_leads" user bubble. */
  targetCount?: number;
  /** Entity mix for generate caption (both / companies / people). */
  entityMode?: GenerateEntityMode;
  /** Search brief echoed under the user bubble when ICP brief path is used. */
  searchCaption?: string;
  /** True when the outbound send for this user prompt failed and can be retried. */
  failed?: boolean;
  feedback?: "up" | "down";
  /** Client-only until the server echoes it back; survives history refreshes (see mergeServerHistoryWithLocal). */
  localOnly?: boolean;
};

export type OutreachPreviewState = {
  activityId: number | null;
  channel: "email" | "sms" | "whatsapp";
  subject?: string | null;
  body: string;
  toEmail?: string;
  contextLabel?: string;
  alignmentNote?: string;
  /** Chat message id — used to mark the transcript draft as sent. */
  messageId?: number;
  /** Social signal id — used to show Sent badge in the detail panel. */
  signalId?: number;
};

const MAX_PROSPECT_COUNT = 150;
export const LEADS_PER_PAGE = 20;
const EXPLICIT_COUNT_PATTERN = /\b(\d{1,3})\b/;
export const USAGE_QUESTION_PATTERN =
  /how many (search|token|credit)(es)?|(search|token|credit)(es)?\s+(left|remaining)|remaining\s+(search|token)/i;

/** "new_market_entry" -> "New Market Entry". Discrete signal types are stored as snake_case keys. */
function formatSignalTypeKey(key: string): string {
  return key
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function leadLocationCaption(lead: ChatLead): string | null {
  const loc = (lead.location ?? "").trim();
  if (loc) return loc;
  if (lead.location_status === "outside_territory") return "Outside territory";
  if (lead.location_status === "unknown") return "Location not confirmed.";
  return null;
}

export function ContactSourceBadge({ chip }: { chip: ContactSourceChip | null }) {
  if (!chip) return null;
  const className =
    "inline-flex w-fit items-center rounded-full bg-[#eef6f2] px-1 py-px text-[6.5px] font-semibold text-[#087652]";
  if (chip.href) {
    return (
      <a href={chip.href} target="_blank" rel="noopener noreferrer" className={`${className} hover:underline`} title={chip.title}>
        {chip.label}
      </a>
    );
  }
  return (
    <span className={className} title={chip.title}>
      {chip.label}
    </span>
  );
}

export function formatPostedDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}


const INTENT_COLORS = [
  "#7525B7", // Purple
  "#B73D22", // Reddish brown
  "#2270AB", // Blue
  "#4B9B20", // Green
];

export function getIntentColor(intentLabel: string): string {
  let hash = 0;
  for (let i = 0; i < intentLabel.length; i++) {
    hash = intentLabel.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % INTENT_COLORS.length;
  return INTENT_COLORS[index];
}

export function primarySignalTypeLabel(signal: SocialSignalApi): string {
  if (signal.discreteSignalType) return formatSignalTypeKey(signal.discreteSignalType);
  return signal.intent || signal.signalType || "Signal";
}

export function matchedIcpFieldLabels(filter?: SocialSignalIcpFilter | null): string[] {
  if (!filter?.reasons) return [];
  const labels: Record<string, string> = {
    industry: "industry",
    territory: "territory",
    companySize: "company size",
    revenue: "revenue",
  };
  return Object.entries(filter.reasons)
    .filter(([, passed]) => passed)
    .map(([field]) => labels[field] ?? field);
}

/** Resolves the outgoing generate_leads prompt. Only preserves an explicit user count — never injects a default. */
export function resolveGenerateLeadsPrompt(prompt: string): { body: string; targetCount: number | null; apiBody: string } {
  const hasParseableCount =
    /\b(?:give me|find|get|show|list|need|want)\s+\d{1,3}\b/i.test(prompt) ||
    /\b\d{1,3}\s+(?:people|persons|leads|prospects|contacts|names|executives|companies|accounts|men|women)\b/i.test(
      prompt
    ) ||
    /\btop\s+\d{1,3}\b/i.test(prompt);

  const match = hasParseableCount ? prompt.match(EXPLICIT_COUNT_PATTERN) : null;
  const targetCount = match
    ? Math.min(MAX_PROSPECT_COUNT, Math.max(1, Number(match[1])))
    : null;

  // When the user did not ask for a count, send the prompt as-is and let the backend default apply.
  const apiBody = prompt.trim();

  return {
    body: prompt,
    targetCount,
    apiBody,
  };
}

export type ActionIntent = Exclude<ChatIntent, "freeform">;
export type SalesEngineTab = "smart-lead" | "social-listening";

export type SocialSignal = SocialSignalApi;

export type SocialStatCard = {
  title: string;
  value: string;
  percent: string;
  unit: string;
  active?: boolean;
};

export const INTENT_PLACEHOLDERS: Record<ChatIntent, string> = {
  freeform: "Ask or search anything",
  quick_research: "Research market trends, competitors, or industry signals…",
  generate_leads: "Find people or companies that match your ICP…",
  generate_more_leads: "Find more prospects like the ones above…",
  create_outreach: "Draft a follow up email or WhatsApp message for…",
};

export const INTENT_MODE_CONFIG: Record<
  ActionIntent,
  { label: string; tint: string; chipTint: string; icon: ReactNode }
> = {
  quick_research: {
    label: "Quick Research",
    tint: "bg-[#e6a5ee]",
    chipTint: "bg-[#c860d2] text-[#09232d]",
    icon: <Globe2 size={12} className="shrink-0" />,
  },
  generate_leads: {
    label: "Generate New Prospects",
    tint: "bg-[#e4faff]",
    chipTint: "bg-[#c8f0ff] text-[#09232d]",
    icon: <UsersRound size={12} className="shrink-0" />,
  },
  generate_more_leads: {
    label: "Generate More Prospects",
    tint: "bg-[#e4faff]",
    chipTint: "bg-[#c8f0ff] text-[#09232d]",
    icon: <UsersRound size={12} className="shrink-0" />,
  },
  create_outreach: {
    label: "Create Outreach",
    tint: "bg-[#f2ffe9]",
    chipTint: "bg-[#dfffc8] text-[#09232d]",
    icon: <Lightbulb size={12} className="shrink-0" />,
  },
};

const weekDays = ["Mon", "Tues", "Weds", "Thurs", "Fri", "Sat"];
export const SOURCE_SETTING_OPTIONS = [
  { key: "linkedin_public", label: "LinkedIn" },
  { key: "x_mentions", label: "X (Twitter)" },
  { key: "reddit", label: "Reddit" },
  { key: "meta_pages", label: "Facebook & Instagram pages" },
  { key: "meta_graph_pages", label: "Specific Facebook pages you choose" },
] as const;

export const INTENT_SETTING_OPTIONS = [
  { key: "recommendation", label: "Recommendations" },
  { key: "switching", label: "Switching" },
  { key: "pricing", label: "Pricing questions" },
  { key: "hiring_expansion", label: "Hiring or expansion" },
  { key: "investment_opportunity", label: "Investment opportunities" },
  { key: "funding_event", label: "Funding events" },
  { key: "market_signal", label: "Market signals" },
  { key: "partnership_opportunity", label: "Partnership opportunities" },
  { key: "competitive_move", label: "Competitive moves" },
  { key: "regulatory_change", label: "Regulatory changes" },
] as const;

export const sourceFilterOptions: SelectOption[] = [
  { value: "all", label: "All Sources" },
  { value: "LinkedIn Post", label: "LinkedIn Post" },
  { value: "X/Twitter Post", label: "X/Twitter Post" },
  { value: "Reddit Post", label: "Reddit Post" },
  { value: "Meta Page Post", label: "Meta Page Post" },
  { value: "YouTube", label: "YouTube" },
];

export const legacySignalTypeFilterOptions: SelectOption[] = [
  { value: "all", label: "All Signal Type" },
  { value: "Recommendation", label: "Recommendation" },
  { value: "Switching", label: "Switching" },
  { value: "Pain Point", label: "Pain Point" },
  { value: "Price", label: "Price" },
  { value: "Hiring / Expansion", label: "Hiring / Expansion" },
  { value: "Investment Opportunity", label: "Investment Opportunity" },
  { value: "Funding Event", label: "Funding Event" },
  { value: "Market Signal", label: "Market Signal" },
  { value: "Partnership Opportunity", label: "Partnership Opportunity" },
  { value: "Competitive Move", label: "Competitive Move" },
  { value: "Regulatory Change", label: "Regulatory Change" },
];

export const intentFilterOptions: SelectOption[] = [
  { value: "all", label: "All Intent" },
  { value: "Awareness", label: "Awareness" },
  { value: "Consideration", label: "Consideration" },
  { value: "Vendor Evaluation", label: "Vendor Evaluation" },
  { value: "Decision", label: "Decision" },
];

export const initialMessages: ChatMessage[] = [
  {
    id: 1,
    role: "assistant",
    body:
      "Welcome to P23 Africa OS.\n\nI'm your AI powered assistant built to help you discover high quality prospects, craft personalized outreach messages, and develop smart follow up strategies that improve response rates.\n\nWhether you're looking to identify companies in a specific industry, refine your targeting, write compelling sales emails, or understand why certain prospects aren't responding, I'm here to guide you through the process step by step.\n\nYou can ask me to generate new prospects, analyze your outreach performance, suggest improvements, or create follow up messages based on engagement activity. The more details you provide about your target audience, location, or offer, the more precise and effective my recommendations will be.\n\nLet's start building smarter outreach.\n\nWhat would you like to work on today?",
  },
];

export function MetricCard({
  title,
  value,
  percent,
  active = false,
  unit = "Leads",
  isScanning = false,
  href,
  onClick,
  actionLabel,
}: {
  title: string;
  value: string;
  percent: string;
  active?: boolean;
  unit?: string;
  isScanning?: boolean;
  href?: string;
  onClick?: () => void;
  actionLabel?: string;
}) {
  const isInteractive = Boolean(href || onClick);

  const cardContent = (
    <section
      className={`se-stat-card relative h-[126px] overflow-hidden rounded-[15px] border border-[rgba(179,179,179,0.2)] px-5 py-3 shadow-[0_1px_3px_1px_rgba(0,0,0,0.15),0_1px_2px_rgba(0,0,0,0.3)] transition-all ${
        active ? "bg-[#0b242e] text-white" : "bg-white text-[#0b242e]"
      } ${isScanning ? "ring-1 ring-[#16b37d]/30" : ""} ${
        isInteractive
          ? "cursor-pointer hover:scale-[1.015] hover:shadow-md active:scale-[0.99]"
          : ""
      }`}
    >
      <div className="flex items-start justify-between">
        <p className={`text-[14px] font-normal leading-[19px] ${active ? "text-white" : "text-[#293e46]"}`}>
          {title}
        </p>
        {isInteractive && (
          <span
            className={`text-[10px] font-medium flex items-center gap-0.5 transition-colors ${
              active ? "text-white/70 group-hover:text-white" : "text-[#09232d]/70 group-hover:text-[#09232d]"
            }`}
          >
            {actionLabel ?? (href?.includes("crm") ? "View in CRM →" : "View →")}
          </span>
        )}
      </div>

      <div className="absolute left-5 top-[48px]">
        <div className="flex items-end gap-1">
          <p className="text-[32px] font-semibold leading-[43px]">{value}</p>
          <p className={`pb-2 text-[9px] font-semibold ${active ? "text-white" : "text-[#0b242e]"}`}>
            {unit}
          </p>
        </div>
        <p className={`mt-[-4px] text-[8px] leading-[16px] ${active ? "text-[#c8c8c8]" : "text-[#34373c]"}`}>
          {isScanning ? "Scan in progress…" : metricChangeCopy(percent).caption}
        </p>
      </div>
      <div className="absolute right-[17px] top-[19px] grid size-[108px] place-items-center">
        <div
          className={`absolute size-[84px] rounded-full border-[7px] ${
            active ? "border-[#2ae9c9]" : "border-[#c974f4]"
          } border-l-transparent rotate-[-24deg] ${isScanning ? "sales-gauge-spin" : ""}`}
        />
        <div className={`absolute size-[49px] rounded-full ${active ? "bg-[#14343e]" : "bg-[#f9f9f9]"}`} />
        <p className={`relative text-[8px] font-semibold ${active ? "text-[#c8c8c8]" : "text-[#34373c]"}`}>
          {isScanning ? "…" : metricChangeCopy(percent).badge}
        </p>
      </div>
    </section>
  );

  if (href) {
    return (
      <Link href={href} className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#09232d]">
        {cardContent}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#09232d]"
      >
        {cardContent}
      </button>
    );
  }

  return cardContent;
}


export function scoreBand(score: number) {
  if (score >= 80) return "High";
  if (score >= 60) return "Medium";
  return "Low";
}

export function formatChange(value?: number | null) {
  if (value == null || Number.isNaN(value)) return "—";
  return String(value);
}

function metricChangeCopy(percent: string) {
  if (percent === "—") return { caption: "—", badge: "—" };
  const value = Number(percent);
  if (Number.isNaN(value)) return { caption: percent, badge: percent };
  if (value > 0) return { caption: `+${value}% increase this week`, badge: `+${value}%` };
  if (value < 0) return { caption: `${value}% decrease this week`, badge: `${value}%` };
  return { caption: "0% this week", badge: "0%" };
}

function buildTrendLine(points?: Array<{ value: number }>) {
  const fallback = "M0 54 C8 42 18 42 27 53 C37 64 45 38 56 51 C69 64 79 34 92 47 C105 58 118 42 130 45 C145 49 154 23 167 34 C181 47 192 20 207 31 C221 42 226 68 239 76 C254 93 270 68 284 76 C297 84 309 67 323 73 C337 79 348 54 362 68 C379 84 394 77 410 83 C421 87 427 81 430 84";
  if (!points || points.length < 2) return fallback;
  const max = Math.max(...points.map((point) => point.value), 1);
  return points
    .map((point, index) => {
      const x = (index / (points.length - 1)) * 430;
      const y = 94 - (point.value / max) * 70;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function ReminderList() {
  const queryClient = useQueryClient();
  const reminders = useQuery({ queryKey: ["sales-engine", "reminders"], queryFn: () => listReminders("upcoming") });
  const items = reminders.data ?? [];
  if (!reminders.isLoading && items.length === 0) return null;
  return (
    <div className="shrink-0 rounded-[16px] border border-[#e6e6e6] bg-white px-3 py-2 text-[11px] text-[#09232d]">
      <p className="font-semibold">Reminders</p>
      {reminders.isLoading ? <p className="text-[#616263]">Loading reminders…</p> : items.map((item) => (
        <div key={item.id} className="mt-2 flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{item.signal?.profile || item.signal?.company || "Signal"} · {new Date(item.remind_at).toLocaleString()}</span>
          <input
            type="datetime-local"
            aria-label="Reschedule reminder"
            defaultValue={new Date(new Date(item.remind_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
            onBlur={(event) => {
              if (!event.target.value) return;
              void updateReminder(item.id, { remind_at: new Date(event.target.value).toISOString() }).then(() => {
                void queryClient.invalidateQueries({ queryKey: ["sales-engine", "reminders"] });
              });
            }}
          />
          <button type="button" className="underline" onClick={() => { void cancelReminder(item.id).then(() => { void queryClient.invalidateQueries({ queryKey: ["sales-engine", "reminders"] }); }); }}>Cancel</button>
        </div>
      ))}
    </div>
  );
}

export function TrendChart({ changePercent, direction, points }: { changePercent?: number | null; direction?: string; points?: Array<{ value: number; day?: string }> } = {}) {
  const trendLine = buildTrendLine(points);
  const labels = points?.length ? points.map((point, index) => point.day || String(index + 1)) : weekDays;
  const peakIndex = points?.length
    ? points.reduce((best, point, index, all) => (point.value > all[best].value ? index : best), 0)
    : 4;
  return (
    <section className="se-chart relative flex h-[126px] min-w-[420px] flex-1 flex-col overflow-hidden rounded-[20px] !px-5 !pt-3.5 !pb-2.5 max-lg:min-w-0">
      <div className="grid text-[12px] font-medium leading-none text-[#f8f8f8]" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}>
        {labels.map((day, index) => (
          <span key={`${day}-${index}`} className="text-center">
            {day}
          </span>
        ))}
      </div>
      <div className="relative mt-2 flex-1 w-full min-h-0">
        <div className="absolute inset-0 grid pointer-events-none" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }} aria-hidden="true">
          {labels.map((day, index) => (
            <div key={`${day}-${index}`} className="relative h-full">
              <span
                className={`absolute left-1/2 top-0 bottom-1.5 -translate-x-1/2 border-l border-dashed ${
                  index === peakIndex ? "border-[#c974f4]" : "border-[#6b9bb0]"
                }`}
              />
            </div>
          ))}
        </div>
        <svg
          viewBox="0 0 430 112"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-hidden"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sales-trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#2ae9c9" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#2ae9c9" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={trendLine}
            fill="none"
            stroke="#2ae9c9"
            strokeLinecap="round"
            strokeWidth="2"
          />
          <path
            d={`${trendLine} L430 112 L0 112 Z`}
            fill="url(#sales-trend-fill)"
          />
          <path d="M318 83 H382" stroke="#2ae9c9" strokeDasharray="6 6" strokeLinecap="round" />
        </svg>
        <div className="absolute right-2 top-1 flex h-5 items-center gap-1 rounded-[12px] border border-[#e4e4e9] bg-white px-2.5 shadow-[0_12px_17px_rgba(11,36,46,0.15)] whitespace-nowrap pointer-events-none">
          <span className="text-[11px] font-medium text-[#022228]">{changePercent == null ? "—" : `${changePercent > 0 ? "+" : ""}${changePercent}%`}</span>
          <span className="text-[10px] text-[#09232d]/70">{direction === "down" ? "Decrease this week" : direction === "up" ? "Increase this week" : "No change this week"}</span>
        </div>
      </div>
    </section>
  );
}

export function IntentModeChip({
  intent,
  onClear,
  compact = false,
}: {
  intent: ActionIntent | string;
  onClear?: () => void;
  compact?: boolean;
}) {
  const mode = INTENT_MODE_CONFIG[intent as ActionIntent];
  if (!mode) return null;

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full font-semibold ${mode.chipTint} ${
        compact ? "px-2 py-0.5 text-[8px]" : "px-2.5 py-1 text-[9px]"
      }`}
    >
      {mode.icon}
      <span className="truncate">{mode.label}</span>
      {onClear && (
        <button
          type="button"
          aria-label={`Clear ${mode.label} mode`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onClear();
          }}
          className="ml-0.5 grid size-4 shrink-0 place-items-center rounded-full transition hover:bg-black/10"
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

export function PromptButton({
  icon,
  label,
  tint,
  active = false,
  onSelect,
  disabled = false,
}: {
  icon: ReactNode;
  label: string;
  tint: string;
  active?: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onSelect();
      }}
      disabled={disabled}
      aria-pressed={active}
      className={`flex h-[32px] items-center gap-2 rounded-[18px] border px-4 text-[9px] font-medium text-[#09232d] shadow-[0_1px_2px_rgba(0,0,0,0.18)] disabled:cursor-not-allowed disabled:opacity-50 ${tint} ${
        active ? "border-[#09232d] ring-2 ring-[#09232d]/20" : "border-black/10"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

export function PipelineGaugeIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M7 16a5.5 5.5 0 1 1 10 0" />
      <path d="M12 12.5l-2.5-2.5" />
      <circle cx="12" cy="12.5" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IcpBuilderIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M13.5 3.5H7.5A4 4 0 0 0 3.5 7.5v9A4 4 0 0 0 7.5 20.5h9a4 4 0 0 0 4-4v-6" />
      <circle cx="10.5" cy="10" r="2.5" />
      <path d="M6.5 17.5c0-2.2 1.8-4 4-4s4 1.8 4 4" />
      <path
        d="M18.5 2.5c0 1.6 1.4 2.8 3 2.8-1.6 0-3 1.2-3 2.8 0-1.6-1.4-2.8-3-2.8 1.6 0 3-1.2 3-2.8z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

export function CompanyBuildingIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 21h18" />
      <path d="M5 21V7a4 4 0 0 1 4-4h5v18" />
      <path d="M8 8h3" />
      <path d="M8 12h3" />
      <path d="M8 16h3" />
      <path d="M14 9h5a1 1 0 0 1 1 1v11" />
      <path d="M17 14v4" />
    </svg>
  );
}