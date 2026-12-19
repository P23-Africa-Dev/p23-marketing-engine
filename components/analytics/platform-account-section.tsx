"use client";

import Link from "next/link";
import { AlertTriangle, ArrowDown, CheckCircle2, Globe, Info, Loader2, Lock, Plug, RefreshCw, UserRound } from "lucide-react";
import type { PlatformAccountSection as Section } from "@/lib/api/contracts/social-platform-analytics";
import type { SocialAccountState } from "@/lib/api/contracts/channel-analytics";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { useConnectSocialProvider, type SocialProviderKey } from "@/hooks/use-social-accounts";
import { useCurrentUser } from "@/hooks/use-current-user";
import { DeltaPill } from "./analytics-bits";
import { TrackedLinkBuilder } from "./tracked-link-builder";
import { ContentInsightsPanel } from "./content-insights";

const BADGE: Record<SocialAccountState, { label: string; className: string }> = {
  not_connected: { label: "Not connected", className: "bg-white/10 text-white/75" },
  connected: { label: "Connected", className: "bg-[#2ae9c9]/15 text-[#2ae9c9]" },
  no_activity: { label: "Connected · no activity", className: "bg-[#b8f78e]/15 text-[#b8f78e]" },
  reconnect: { label: "Reconnect needed", className: "bg-amber-400/15 text-amber-300" },
};

/** Id of the lower card, so the top card can point to it. */
const DETAILS_ID = "platform-account-details";

function shortDate(iso: string | null | undefined): string | null {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;
}

/** Label for the always-on website figures; sits in the action bar so it never pushes the heading off the dark band. */
export function WebsiteSectionHeader() {
  return (
    <div className="inline-flex flex-wrap items-center gap-2" data-testid="platform-website-section">
      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white">
        <Globe className="h-4 w-4 text-[#2ae9c9]" aria-hidden />
        Measured on p23africa.com
        <InfoHint metric="platform.website" label="About the website figures" />
      </span>
      <span className="rounded-full bg-[#2ae9c9]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#2ae9c9]">Always on</span>
    </div>
  );
}

function ConnectButton({ section }: { section: Section }) {
  const { user } = useCurrentUser();
  const connect = useConnectSocialProvider();
  const canConnect = user?.can_manage_social === true && section.provider !== null;
  const reconnect = section.state === "reconnect";

  if (!canConnect) {
    return (
      <p className="text-[12px] text-white/70" data-testid="account-ask-admin">
        Ask an admin to {reconnect ? "reconnect" : "connect"} {section.platformName} in Settings › Social accounts.
      </p>
    );
  }

  return (
    <button
      type="button"
      data-testid="account-connect"
      onClick={() =>
        connect.mutate(section.provider as SocialProviderKey, {
          onError: () => window.location.assign("/settings/social-accounts"),
        })
      }
      disabled={connect.isPending}
      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#2ae9c9] px-5 py-2 text-[13px] font-bold text-[#09232d] shadow-[0_6px_20px_-6px_rgba(42,233,201,0.7)] transition-colors hover:bg-[#5ff0d8] disabled:opacity-60"
    >
      {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : reconnect ? <RefreshCw className="h-4 w-4" /> : <Plug className="h-4 w-4" />}
      {reconnect ? "Reconnect" : "Connect"} {section.platformName}
    </button>
  );
}

/**
 * The account card at the top of a split platform page (under "Leads from …"),
 * the same for all six platforms. Not connected, it asks to connect, with what
 * that adds; connected, it shows the account's own figures.
 */
export function PlatformAccountCard({ section }: { section: Section }) {
  const badge = BADGE[section.state];
  const locked = section.state === "not_connected";
  const first = section.accounts[0];
  const names = section.accounts.map((a) => a.name ?? a.handle).filter(Boolean).join(", ");
  // Literal class names so Tailwind keeps them. Locked, the tiles share the row with "Connecting adds".
  const cols = locked
    ? section.cards.length >= 5 ? "sm:grid-cols-3" : "sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4"
    : ({ 4: "sm:grid-cols-4", 5: "sm:grid-cols-3 lg:grid-cols-5", 6: "sm:grid-cols-3 lg:grid-cols-6" } as Record<number, string>)[section.cards.length] ?? "sm:grid-cols-4";

  const card = (
    <section
      id="platform-account-card"
      className="scroll-mt-24 rounded-[20px] bg-[#09232d] p-5 sm:p-6 text-white"
      data-testid="platform-account-section"
      data-state={section.state}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold">
            <UserRound className="h-4 w-4 text-[#b8f78e]" aria-hidden />
            {section.title}
            <InfoHint metric="platform.account" label={`About ${section.title}`} />
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`} data-testid="account-state-badge">
            {badge.label}
          </span>
        </div>
        {!locked && (
          <a href={`#${DETAILS_ID}`} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#2ae9c9] hover:underline" data-testid="account-details-link">
            Posts &amp; insights <ArrowDown className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}
      </div>
      <p className="mt-1 text-[12px] text-white/65" data-testid="account-subtitle">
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

      <div className={`mt-4 ${locked ? "grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start" : ""}`}>
      <div className={`grid grid-cols-2 ${cols} gap-2.5`}>
        {section.cards.map((c) => (
          <div
            key={c.key}
            data-testid={`account-card-${c.key}`}
            className={`min-w-0 rounded-[12px] px-3 py-2.5 ${locked ? "border border-dashed border-white/20 bg-white/[0.02]" : "border border-white/10 bg-white/[0.06]"}`}
          >
            <span className="flex min-w-0 items-start gap-1 text-[10.5px] font-medium leading-tight text-white/60">
              {locked && <Lock className="h-3 w-3 shrink-0" aria-hidden />}
              {c.label}
            </span>
            <strong className={`mt-1 block truncate text-[19px] font-bold leading-none tabular-nums ${locked ? "text-white/30" : "text-white"}`}>
              {c.valueFormatted}
            </strong>
            <div className="mt-1 flex min-w-0 items-center gap-1.5">
              {!locked && c.deltaPct !== null && <DeltaPill delta={c.deltaPct} />}
              <span className="truncate text-[10px] text-white/50">{c.subValue}</span>
            </div>
          </div>
        ))}
      </div>

      {locked && (
        <div className="flex flex-col gap-3 rounded-[16px] border border-white/10 bg-white/[0.04] p-4">
          <div data-testid="account-unlocks">
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#b8f78e]">Connecting adds</p>
            <ul className="mt-1.5 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {section.unlocks.map((u) => (
                <li key={u} className="flex items-start gap-1.5 text-[12px] leading-snug text-white/80">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2ae9c9]" aria-hidden />
                  {u}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/10 pt-3">
            <ConnectButton section={section} />
            <span className="text-[10.5px] text-white/50">Read-only · one connection for the whole workspace</span>
          </div>
        </div>
      )}
      </div>

      {section.note && (
        <div
          data-testid="account-note"
          className={`mt-3 flex flex-col gap-2.5 rounded-[12px] px-3.5 py-2.5 text-[12px] leading-relaxed sm:flex-row sm:items-center sm:justify-between ${
            section.state === "reconnect" ? "bg-amber-400/10 text-amber-100" : "bg-[#b8f78e]/10 text-[#e3fcd0]"
          }`}
        >
          <p className="flex items-start gap-2">
            {section.state === "reconnect" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
            <span>
              {section.note}{" "}
              {section.state !== "reconnect" && (
                <Link href="/settings/social-accounts" className="font-semibold underline underline-offset-2">
                  Choose accounts to track
                </Link>
              )}
            </span>
          </p>
          {section.state === "reconnect" && (
            <div className="shrink-0">
              <ConnectButton section={section} />
              <Link href="/settings/social-accounts" className="ml-3 text-[11px] font-semibold text-amber-200 underline underline-offset-2">
                Reconnect in Settings
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );

  // Gradient frame, as on the hero card: strong while there is something to do (connect or reconnect).
  const needsAction = locked || section.state === "reconnect";
  return (
    <div
      className={`rounded-[20px] p-[2px] shadow-[var(--exec-dark-card-shadow)] ${
        needsAction ? "bg-gradient-to-br from-[#2ae9c9] via-[#7cf0b9] to-[#b8f78e]" : "bg-[#294f5d]/40"
      }`}
      data-testid="platform-account-frame"
      data-emphasis={needsAction ? "action" : "quiet"}
    >
      {card}
    </div>
  );
}

/**
 * The lower card of a split platform page: posts, what works, and the tracked
 * link tool, styled like the page's other white cards.
 */
export function PlatformAccountDetails({ section }: { section: Section }) {
  const locked = section.state === "not_connected";

  return (
    <section
      id={DETAILS_ID}
      className="scroll-mt-24 rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 sm:p-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
      data-testid="platform-account-details"
    >
      <h2 className="inline-flex items-center gap-1.5 text-[17px] font-bold">
        {`${section.platformName} posts & links`}
        <InfoHint metric="platform.account.posts" label={`About ${section.topPosts.title}`} />
      </h2>
      <p className="text-[12px] text-[#09232d]/60">
        {locked
          ? `Your ${section.platformName} posts, with the visits and leads each one brought, appear here once the account is connected. The tracked link tool works already.`
          : section.topPosts.subtitle}
      </p>

      <div className="mt-4 flex flex-col gap-4">
        {!locked && (
          <div>
            <p className="text-[13px] font-bold">{section.topPosts.title}</p>
            {section.topPosts.items.length === 0 ? (
              <p className="mt-2 rounded-[12px] bg-[#f4fbfa] px-3.5 py-2.5 text-[12px] text-[#09232d]/65" data-testid="account-no-posts">
                No posts published in this period{section.lastPostAt ? ` · last post ${shortDate(section.lastPostAt)}` : ""}.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[#09232d]/[0.07]" data-testid="account-top-posts">
                {section.topPosts.items.map((post) => (
                  <li key={post.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold">
                        {post.url ? (
                          <a href={post.url} target="_blank" rel="noreferrer" className="hover:underline">
                            {post.title}
                          </a>
                        ) : (
                          post.title
                        )}
                      </p>
                      <p className="truncate text-[11px] text-[#09232d]/50">{post.meta}</p>
                      {post.attribution && (
                        <p
                          data-testid={`post-attribution-${post.id}`}
                          data-status={post.attribution.status}
                          className={`truncate text-[11px] font-semibold ${post.attribution.status === "tracked" ? "text-[#0f9f8a]" : "text-[#09232d]/45"}`}
                        >
                          {post.attribution.label}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <span className="block text-[12.5px] font-bold">{post.primaryMetric}</span>
                      <span className="block text-[11px] font-semibold text-[#0f9f8a]">{post.secondaryMetric}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {section.taggedVisits && (
          <div className="rounded-[16px] border border-[#09232d]/[0.08] bg-[#f4fbfa] px-4 py-3" data-testid="account-tagged-visits">
            <span className="text-[11px] font-semibold text-[#09232d]/60">{section.taggedVisits.label}</span>
            <strong className="mt-1 block text-[22px] font-bold leading-none tabular-nums">{section.taggedVisits.valueFormatted}</strong>
            <span className="mt-1 block text-[11px] text-[#09232d]/55">{section.taggedVisits.subValue}</span>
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
      </div>
    </section>
  );
}
