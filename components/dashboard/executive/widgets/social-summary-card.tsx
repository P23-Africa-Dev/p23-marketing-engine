"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { InfoHint } from "./info-hint";
import type { ExecutiveSocialCard } from "@/lib/api/contracts/executive-dashboard";

const STATE: Record<ExecutiveSocialCard["platforms"][number]["state"], { label: string; dot: string }> = {
  connected: { label: "Connected", dot: "bg-[#2ae9c9]" },
  no_activity: { label: "No activity", dot: "bg-[#60a5fa]" },
  reconnect: { label: "Reconnect", dot: "bg-[#fbbf24]" },
  not_connected: { label: "Not connected", dot: "bg-white/25" },
};

/** Social media at a glance: followers, views, engagement (connected accounts) and leads from social. */
export function SocialSummaryCard({ social }: { social: ExecutiveSocialCard }) {
  const stats = [
    { key: "followers", label: "Followers", value: social.followers.formatted, sub: social.followers.gainFormatted ? `${social.followers.gainFormatted} in period` : "connected accounts" },
    { key: "views", label: "Views", value: social.views.formatted, sub: "as each platform reports" },
    { key: "engagement", label: "Engagement rate", value: social.engagementRate.formatted, sub: "engagements ÷ views" },
    { key: "leads", label: "Leads from social", value: social.leads.formatted, sub: `${social.leads.pipelineFormatted} stated budget` },
  ];

  return (
    <section
      data-testid="card-social-summary"
      className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 text-white shadow-[var(--exec-dark-card-shadow)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-semibold leading-tight">
            Social media
            <InfoHint metric="social" label="About social media" />
          </h2>
          <p className="mt-0.5 text-[12px] text-white/55">
            {social.connectedPlatforms} of {social.platforms.length} platforms connected
          </p>
        </div>
        <Link
          href={social.href}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold text-white/85 hover:border-[#2ae9c9]/50"
          data-testid="social-summary-open"
        >
          Open Analytics <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.key} className="rounded-[14px] border border-white/10 bg-white/[0.05] px-3.5 py-3" data-testid={`social-stat-${s.key}`}>
            <span className="text-[11px] font-medium text-white/60">{s.label}</span>
            <strong className="mt-1 block text-[22px] font-bold leading-none tabular-nums">{s.value}</strong>
            <span className="mt-1 block truncate text-[10.5px] text-white/50">{s.sub}</span>
          </div>
        ))}
      </div>

      <ul className="mt-4 flex flex-wrap gap-2" data-testid="social-platforms">
        {social.platforms.map((p) => (
          <li
            key={p.platform}
            data-testid={`social-platform-${p.platform}`}
            data-state={p.state}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11.5px]"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${STATE[p.state].dot}`} aria-hidden />
            <span className="font-semibold">{p.platformName}</span>
            <span className="text-white/55">{p.state === "not_connected" ? STATE[p.state].label : `${p.followersFormatted} followers`}</span>
            {p.state !== "connected" && p.state !== "not_connected" && <span className="text-white/45">· {STATE[p.state].label}</span>}
          </li>
        ))}
      </ul>

      {social.note && (
        <p className="mt-3 text-[11.5px] text-white/55" data-testid="social-summary-note">
          {social.note}
        </p>
      )}
    </section>
  );
}
