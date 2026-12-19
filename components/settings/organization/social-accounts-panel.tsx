"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, ExternalLink, Info, KeyRound, ListChecks, Loader2, Mail, Plug, RefreshCw, Unplug, UserPlus, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { SocialSetupModal } from "@/components/settings/organization/social-setup-modal";
import { SETUP_GUIDES } from "@/lib/social/setup-guides";
import {
  useAssignSocialSetup,
  useConnectSocialProvider,
  useSocialSetupAssignees,
  useUnassignSocialSetup,
  useDisconnectSocialAccount,
  useSocialAccounts,
  useSetSocialAccountTracked,
  useSyncSocialAccount,
  type ConnectedSocialAccount,
  type SocialProvider,
} from "@/hooks/use-social-accounts";

const PLATFORM_LABEL: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  x: "X",
  tiktok: "TikTok",
};

const STATUS: Record<string, { label: string; className: string }> = {
  connected: { label: "Connected", className: "bg-emerald-50 text-emerald-700" },
  reconnect: { label: "Reconnect needed", className: "bg-amber-50 text-amber-700" },
  error: { label: "Last sync failed", className: "bg-red-50 text-red-700" },
};

const DESCRIPTION =
  "Connect P23's own pages and channels so Analytics can show their views, engagements, followers and top posts. Read-only access.";

/** Shows the result of the platform's consent screen once, then tidies the URL. */
// Read from the address bar (not useSearchParams) so the settings page needs no Suspense boundary.
function useOAuthResult() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("social_oauth");
    if (!result) return;
    const message = url.searchParams.get("message") || (result === "success" ? "Account connected." : "The connection failed.");
    if (result === "success") toast.success(message);
    else toast.error(message);
    url.searchParams.delete("social_oauth");
    url.searchParams.delete("message");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
}

/** What one sign-in can share, in each platform's own words. */
const CHOOSE_PROMPT: Record<string, string> = {
  meta: "Which Pages (and their Instagram accounts) belong to P23?",
  linkedin: "Which organisations belong to P23?",
  google: "Which channels belong to P23?",
  x: "Is this P23's account?",
  tiktok: "Is this P23's account?",
};

function ago(iso: string | null): string {
  return iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : "not yet";
}

function AccountRow({ account }: { account: ConnectedSocialAccount }) {
  const sync = useSyncSocialAccount();
  const disconnect = useDisconnectSocialAccount();
  const setTracked = useSetSocialAccountTracked();
  const [confirming, setConfirming] = useState(false);
  const status = STATUS[account.status] ?? STATUS.error;
  const firstSync = account.status === "connected" && !account.lastSyncedAt;

  return (
    <li className="flex flex-col gap-2 py-3" data-testid={`social-account-${account.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
          {PLATFORM_LABEL[account.platform] ?? account.platform}
        </span>
        <span className="text-sm font-semibold text-gray-800">{account.name ?? account.handle ?? "Account"}</span>
        {account.handle && account.name && <span className="text-xs text-gray-500">{account.handle}</span>}
        {account.url && (
          <a href={account.url} target="_blank" rel="noreferrer" className="text-gray-400 hover:text-gray-600" aria-label="Open profile">
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>
          {firstSync ? "Fetching figures…" : status.label}
        </span>
      </div>
      <p className="text-xs text-gray-500">
        Last synced {ago(account.lastSyncedAt)}
        {account.connectedBy ? ` · connected by ${account.connectedBy}` : ""}
        {account.connectedAt ? ` on ${new Date(account.connectedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}
      </p>
      <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
        <input
          type="checkbox"
          role="switch"
          data-testid={`track-account-${account.id}`}
          checked={account.tracked}
          disabled={setTracked.isPending}
          onChange={(e) =>
            setTracked.mutate(
              { id: account.id, tracked: e.target.checked },
              { onSuccess: (r) => toast.success(r.message ?? "Saved."), onError: (err) => toast.error(err.message) },
            )
          }
          className="h-3.5 w-3.5 accent-[#0b252c]"
        />
        Counts in Analytics
        {!account.tracked && <span className="text-gray-400">· left out, still syncing</span>}
      </label>
      {account.tracked && account.activity?.quiet && account.activity.message && (
        <p className="flex items-start gap-1.5 text-xs text-sky-800" data-testid={`account-quiet-${account.id}`}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{account.activity.message}</span>
        </p>
      )}
      {account.lastError && (
        <p className="flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{account.lastError}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => sync.mutate(account.id, { onSuccess: () => toast.success("Sync queued. Figures update in a minute or two."), onError: (e) => toast.error(e.message) })}
          disabled={sync.isPending || account.status === "reconnect"}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/10 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sync.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Sync now
        </button>
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() =>
                disconnect.mutate(account.id, {
                  onSuccess: () => toast.success("Disconnected. Its figures were removed from Analytics."),
                  onError: (e) => toast.error(e.message),
                })
              }
              disabled={disconnect.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {disconnect.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Disconnect and remove its figures
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="cursor-pointer px-2 text-xs font-semibold text-gray-500">
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/10 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            <Unplug className="h-3.5 w-3.5" />
            Disconnect
          </button>
        )}
      </div>
    </li>
  );
}

function providerStatus(provider: SocialProvider, accounts: ConnectedSocialAccount[]) {
  if (accounts.some((a) => a.status === "reconnect")) return { label: "Reconnect needed", className: "bg-amber-50 text-amber-700" };
  if (accounts.length) return { label: "Connected", className: "bg-emerald-50 text-emerald-700" };
  if (provider.configured) return { label: "Ready to connect", className: "bg-sky-50 text-sky-700" };
  return { label: "Not set up", className: "bg-gray-100 text-gray-500" };
}

function ProviderRow({
  provider,
  accounts,
  onSetUp,
}: {
  provider: SocialProvider;
  accounts: ConnectedSocialAccount[];
  onSetUp: () => void;
}) {
  const connect = useConnectSocialProvider();
  const needsReconnect = accounts.some((a) => a.status === "reconnect");
  const status = providerStatus(provider, accounts);
  const guide = SETUP_GUIDES[provider.key];

  return (
    <div className="rounded-xl border border-black/5 p-4" data-testid={`social-provider-${provider.key}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-gray-800">{provider.label}</span>
          <span className="text-xs text-gray-500">
            {provider.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(" & ")}
            {provider.configured && provider.source === "server" ? " · keys in the server settings" : ""}
          </span>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`} data-testid="provider-status">
          {status.label}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSetUp}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              provider.configured ? "border border-black/10 text-gray-700 hover:bg-gray-50" : "bg-[#0b252c] text-white hover:bg-[#123842]"
            }`}
          >
            {provider.configured ? <KeyRound className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />}
            {provider.configured ? "Manage keys" : "Set up"}
          </button>
          {provider.configured && (
            <button
              type="button"
              onClick={() => connect.mutate(provider.key, { onError: (e) => toast.error(e.message) })}
              disabled={connect.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0b252c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123842] disabled:opacity-60"
            >
              {connect.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
              {needsReconnect ? "Reconnect" : accounts.length ? "Connect again" : "Connect"}
            </button>
          )}
        </div>
      </div>
      {!provider.configured && (
        <p className="mt-2 text-xs text-gray-500">
          {guide.facts.time} · {guide.facts.cost}. Set up walks you through creating the app and pasting its two keys.
        </p>
      )}
      {provider.check?.status === "warning" && provider.check.message && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{provider.check.message}</span>
        </p>
      )}
      {accounts.length > 1 && accounts.some((a) => !a.tracked) && (
        <p
          className="mt-2 flex items-start gap-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800"
          data-testid={`choose-accounts-${provider.key}`}
        >
          <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>{CHOOSE_PROMPT[provider.key] ?? "Which accounts belong to P23?"}</strong> Tick &ldquo;Counts in
            Analytics&rdquo; for each one. The others keep syncing but are left out of every figure.
          </span>
        </p>
      )}
      {accounts.length > 0 && (
        <ul className="mt-2 divide-y divide-black/5">
          {accounts.map((a) => (
            <AccountRow key={a.id} account={a} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Admins hand the setup to a team member, who is emailed a link. */
function AssignSetupCard() {
  const { data, isLoading } = useSocialSetupAssignees();
  const assign = useAssignSocialSetup();
  const unassign = useUnassignSocialSetup();
  const [userId, setUserId] = useState("");
  const [note, setNote] = useState("");

  return (
    <div className="rounded-xl border border-black/5 bg-gray-50/60 p-4" data-testid="social-setup-assign">
      <div className="flex items-center gap-1.5">
        <UserPlus className="h-4 w-4 text-gray-500" />
        <span className="text-sm font-semibold text-gray-800">Who sets this up</span>
        <InfoHint
          id="social-setup-assign"
          label="Who sets this up"
          definition={{
            what: "Admins can do the setup, or hand it to a team member.",
            how: "The member is emailed a link to this page and can then create the apps, save keys, connect, sync and disconnect. Only admins can assign or remove people.",
            note: "Remove them once the setup is done; their access ends straight away.",
          }}
        />
      </div>
      <p className="mt-1 text-xs text-gray-500">Rather not do it yourself? Ask a team member: they get an email with a link to this page and every step.</p>
      {isLoading ? (
        <Loader2 className="mt-2 h-4 w-4 animate-spin text-gray-400" />
      ) : (
        <>
          {(data?.assignees.length ?? 0) > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {data!.assignees.map((a) => (
                <li key={a.userId} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs" data-testid={`social-assignee-${a.userId}`}>
                  <span className="font-semibold text-gray-800">{a.name}</span>
                  <span className="text-gray-500">{a.email}</span>
                  <span className="text-gray-400">· asked by {a.assignedBy ?? "an admin"} {ago(a.assignedAt)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      unassign.mutate(a.userId, { onSuccess: (d) => toast.success(d.message ?? "Removed."), onError: (e) => toast.error(e.message) })
                    }
                    disabled={unassign.isPending}
                    className="ml-auto cursor-pointer font-semibold text-gray-500 hover:text-red-600"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(data?.candidates.length ?? 0) > 0 ? (
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!userId) return;
                assign.mutate(
                  { user_id: Number(userId), ...(note.trim() ? { note: note.trim() } : {}) },
                  {
                    onSuccess: (d) => {
                      toast.success(d.message ?? "Assigned and emailed.");
                      setUserId("");
                      setNote("");
                    },
                    onError: (e) => toast.error(e.message),
                  },
                );
              }}
            >
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                aria-label="Team member"
                className="rounded-lg border border-black/10 bg-white px-3 py-2 text-sm"
              >
                <option value="">Choose a team member…</option>
                {data!.candidates.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.name} ({c.email})
                  </option>
                ))}
              </select>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Optional note for the email, e.g. which accounts to connect"
                className="rounded-lg border border-black/10 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={!userId || assign.isPending}
                className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg bg-[#0b252c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123842] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {assign.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                Assign and email
              </button>
            </form>
          ) : (
            !data?.assignees.length && <p className="mt-2 text-xs text-gray-500">Invite team members in Settings → Team first.</p>
          )}
        </>
      )}
    </div>
  );
}

export function SocialAccountsPanel() {
  useOAuthResult();
  const { data, isLoading, error } = useSocialAccounts();
  const [setupKey, setSetupKey] = useState<SocialProvider["key"] | null>(null);
  const setupProvider = data?.providers.find((p) => p.key === setupKey) ?? null;

  return (
    <SettingsSectionCard
      title="Connected social accounts"
      description={DESCRIPTION}
      scope="organization"
      info={{
        what: "P23's own social accounts, connected read-only so Analytics shows their views, engagement, followers and posts.",
        how: "For each platform: Set up (create a developer app, paste its two keys), then Connect and sign in. History fetched, nightly re-fetch and posts kept are under Business rules → Traffic sources.",
      }}
    >
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : error ? (
        <p className="text-sm text-gray-600">{error.message}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {data?.assignedToMe && (
            <p className="rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-[13px] text-sky-800" data-testid="assigned-to-me">
              {data.assignedToMe.by ?? "An admin"} asked you to set up P23&apos;s social media.
              {data.assignedToMe.note ? ` Their note: “${data.assignedToMe.note}”` : ""} Start with Set up on each platform below.
            </p>
          )}
          {data?.canAssign && <AssignSetupCard />}
          {data?.providers.map((p) => (
            <ProviderRow
              key={p.key}
              provider={p}
              accounts={data.accounts.filter((a) => a.provider === p.key)}
              onSetUp={() => setSetupKey(p.key)}
            />
          ))}
          <p className="text-xs text-gray-500">
            Figures are fetched every 3 hours, and X once a day (the last 7 days, as platforms revise recent numbers;
            change this in Business rules → Social account analytics), and on first connect (the last 90 days). Platforms that only report per post (X, TikTok) are counted by the posts published in a
            period.
          </p>
        </div>
      )}
      {setupProvider && (
        <SocialSetupModal
          provider={setupProvider}
          connectedCount={data?.accounts.filter((a) => a.provider === setupProvider.key).length ?? 0}
          onClose={() => setSetupKey(null)}
        />
      )}
    </SettingsSectionCard>
  );
}
