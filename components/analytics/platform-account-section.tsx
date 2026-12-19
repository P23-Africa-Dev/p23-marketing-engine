"use client";

import Link from "next/link";
import { AlertTriangle, Globe, Info, Loader2, Lock, Plug, UserRound } from "lucide-react";
import type { PlatformAccountSection as Section } from "@/lib/api/contracts/social-platform-analytics";
import type { PlatformAccountStatus, SocialAccountState } from "@/lib/api/contracts/channel-analytics";
import type { SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { useConnectSocialProvider, type SocialProviderKey } from "@/hooks/use-social-accounts";
import { useCurrentUser } from "@/hooks/use-current-user";
import { DeltaPill } from "./analytics-bits";
import { TrackedLinkBuilder } from "./tracked-link-builder";
import { ContentInsightsPanel } from "./content-insights";

const BADGE: Record<SocialAccountState, { label: string; className: string }> = {
  not_connected: { label: "Not connected", className: "bg-white/10 text-white/70" },
  connected: { label: "Connected", className: "bg-[#2ae9c9]/15 text-[#2ae9c9]" },
  no_activity: { label: "Connected · no activity", className: "bg-[#b8f78e]/15 text-[#b8f78e]" },
  reconnect: { label: "Reconnect needed", className: "bg-amber-400/15 text-amber-300" },
};

function shortDate(iso: string | null | undefined): string | null {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;
}

/** Heading of the always-on part of a split platform page. */
export function WebsiteSectionHeader({ platformName, syncedLabel }: { platformName: string; syncedLabel: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1" data-testid="platform-website-section">
      <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-white">
        <Globe className="h-4 w-4 text-[#2ae9c9]" aria-hidden />
        Measured on p23africa.com
        <InfoHint metric="platform.website" label="About the website figures" />
      </span>
      <span className="rounded-full bg-[#2ae9c9]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#2ae9c9]">Always on</span>
      <span className="text-[12px] text-white/55">
        What {platformName} sent to the website, measured by P23&apos;s own tracking · {syncedLabel.toLowerCase()}
      </span>
    </div>
  );
}

/** "From your {platform} account": the same component for all six platforms. */
export function PlatformAccountSection({ section }: { section: Section }) {
  const { user } = useCurrentUser();
  const connect = useConnectSocialProvider();
  const badge = BADGE[section.state];
  const locked = section.state === "not_connected";
  const canConnect = user?.can_manage_social === true && section.provider !== null;
  const first = section.accounts[0];
  const names = section.accounts.map((a) => a.name ?? a.handle).filter(Boolean).join(", ");

  return (
    <section
      className="rounded-[22px] border border-[#294f5d]/40 bg-[#09232d] p-5 sm:p-6 text-white shadow-[var(--exec-dark-card-shadow)]"
      data-testid="platform-account-section"
      data-state={section.state}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
          <UserRound className="h-4 w-4 text-[#b8f78e]" aria-hidden />
          {section.title}
          <InfoHint metric="platform.account" label={`About ${section.title}`} />
        </span>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`} data-testid="account-state-badge">
          {badge.label}
        </span>
      </div>
      <p className="mt-1 text-[12px] text-white/60" data-testid="account-subtitle">
        {locked
          ? section.subtitle
          : [
              names,
              first?.connectedBy ? `connected by ${first.connectedBy}${first.connectedAt ? ` on ${shortDate(first.connectedAt)}` : ""}` : null,
              first?.lastSyncedAt ? `synced ${shortDate(first.lastSyncedAt)}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || section.subtitle}
      </p>

      <div className="mt-4 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {section.cards.map((card) => (
          <div
            key={card.key}
            data-testid={`account-card-${card.key}`}
            className={`rounded-[14px] px-4 py-3 ${locked ? "border border-dashed border-white/20" : "bg-white/[0.05] border border-white/10"}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white/60">
                {locked && <Lock className="h-3 w-3" aria-hidden />}
                {card.label}
              </span>
              {!locked && <DeltaPill delta={card.deltaPct} />}
            </div>
            <strong className={`mt-1 block text-[22px] font-bold leading-none tabular-nums ${locked ? "text-white/35" : "text-white"}`}>
              {card.valueFormatted}
            </strong>
            <span className="mt-1 block text-[10.5px] text-white/50 truncate">{card.subValue}</span>
          </div>
        ))}
      </div>

      {section.note && (
        <p
          data-testid="account-note"
          className={`mt-3 flex items-start gap-2 rounded-[12px] px-3.5 py-2.5 text-[12px] leading-relaxed ${
            section.state === "reconnect" ? "bg-amber-400/10 text-amber-200" : "bg-[#b8f78e]/10 text-[#d9fbc0]"
          }`}
        >
          {section.state === "reconnect" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>
            {section.note}{" "}
            <Link href="/settings/social-accounts" className="font-semibold underline underline-offset-2">
              {section.state === "reconnect" ? "Reconnect in Settings" : "Choose accounts to track"}
            </Link>
          </span>
        </p>
      )}

      {section.taggedVisits && (
        <div className="mt-2.5 rounded-[14px] bg-white/[0.05] border border-white/10 px-4 py-3" data-testid="account-tagged-visits">
          <span className="text-[11px] font-medium text-white/60">{section.taggedVisits.label}</span>
          <strong className="mt-1 block text-[22px] font-bold leading-none tabular-nums">{section.taggedVisits.valueFormatted}</strong>
          <span className="mt-1 block text-[10.5px] text-white/50">{section.taggedVisits.subValue}</span>
        </div>
      )}

      {locked ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="rounded-[14px] bg-white/[0.05] px-4 py-3" data-testid="account-unlocks">
            <p className="text-[12px] font-semibold text-white">Connecting adds</p>
            <p className="mt-1 text-[12px] leading-relaxed text-white/60">{section.unlocks.join(" · ")}</p>
          </div>
          <div className="flex flex-col gap-1.5 lg:items-end">
            {canConnect ? (
              <button
                type="button"
                data-testid="account-connect"
                onClick={() =>
                  connect.mutate(section.provider as SocialProviderKey, {
                    onError: () => window.location.assign("/settings/social-accounts"),
                  })
                }
                disabled={connect.isPending}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2ae9c9] px-5 py-2 text-[13px] font-bold text-[#09232d] hover:bg-[#5ff0d8] disabled:opacity-60"
              >
                {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
                Connect {section.platformName}
              </button>
            ) : (
              <p className="text-[12px] text-white/60" data-testid="account-ask-admin">
                Ask an admin to connect {section.platformName} in Settings › Social accounts.
              </p>
            )}
            <span className="text-[11px] text-white/45">Read-only access · one connection for the whole workspace</span>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <h3 className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
            {section.topPosts.title}
            <InfoHint metric="platform.account.posts" label={`About ${section.topPosts.title}`} />
          </h3>
          <p className="text-[11px] text-white/55">{section.topPosts.subtitle}</p>
          {section.topPosts.items.length === 0 ? (
            <p className="mt-2 rounded-[12px] bg-white/[0.05] px-3.5 py-2.5 text-[12px] text-white/60" data-testid="account-no-posts">
              No posts published in this period{section.lastPostAt ? ` · last post ${shortDate(section.lastPostAt)}` : ""}.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-white/10" data-testid="account-top-posts">
              {section.topPosts.items.map((post) => (
                <li key={post.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold">
                      {post.url ? (
                        <a href={post.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {post.title}
                        </a>
                      ) : (
                        post.title
                      )}
                    </p>
                    <p className="truncate text-[10.5px] text-white/50">{post.meta}</p>
                    {post.attribution && (
                      <p
                        data-testid={`post-attribution-${post.id}`}
                        data-status={post.attribution.status}
                        className={`truncate text-[10.5px] font-semibold ${post.attribution.status === "tracked" ? "text-[#b8f78e]" : "text-white/40"}`}
                      >
                        {post.attribution.label}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="block text-[12px] font-bold">{post.primaryMetric}</span>
                    <span className="block text-[10.5px] font-semibold text-[#2ae9c9]">{post.secondaryMetric}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {section.insights && <ContentInsightsPanel insights={section.insights} platformName={section.platformName} />}

      {section.linkBuilder && (
        <TrackedLinkBuilder
          platformName={section.platformName}
          utmSource={section.linkBuilder.utmSource}
          perPost={section.linkBuilder.perPost}
          siteUrl={section.linkBuilder.siteUrl}
        />
      )}
    </section>
  );
}

/** Overview Social tab: each platform's account state, one click from its page. */
export function PlatformStatusStrip({
  statuses,
  onOpen,
}: {
  statuses: PlatformAccountStatus[];
  onOpen: (platform: SocialPlatformSlug) => void;
}) {
  return (
    <div
      className="rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-4 py-3 text-white shadow-[var(--exec-dark-card-shadow)]"
      data-testid="platform-status-strip"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
          <UserRound className="h-4 w-4 text-[#b8f78e]" aria-hidden />
          From your accounts
          <InfoHint metric="platform.account" label="About account figures" />
        </span>
        {statuses.map((s) => {
          const badge = BADGE[s.state];
          return (
            <button
              key={s.platform}
              type="button"
              data-testid={`platform-status-${s.platform}`}
              data-state={s.state}
              onClick={() => onOpen(s.platform as SocialPlatformSlug)}
              title={s.accounts.length ? s.accounts.join(", ") : undefined}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold hover:opacity-85 ${badge.className}`}
            >
              {s.platformName}
              <span className="font-medium opacity-80">· {badge.label.replace("Connected · ", "")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
