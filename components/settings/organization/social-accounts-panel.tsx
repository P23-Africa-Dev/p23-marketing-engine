"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, ExternalLink, Loader2, Plug, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { SettingsSectionCard } from "@/components/settings/settings-section-card";
import {
  useConnectSocialProvider,
  useDisconnectSocialAccount,
  useSocialAccounts,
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

function ago(iso: string | null): string {
  return iso ? formatDistanceToNow(new Date(iso), { addSuffix: true }) : "not yet";
}

function AccountRow({ account }: { account: ConnectedSocialAccount }) {
  const sync = useSyncSocialAccount();
  const disconnect = useDisconnectSocialAccount();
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
      </p>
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

function ProviderRow({ provider, accounts }: { provider: SocialProvider; accounts: ConnectedSocialAccount[] }) {
  const connect = useConnectSocialProvider();
  const needsReconnect = accounts.some((a) => a.status === "reconnect");

  return (
    <div className="rounded-xl border border-black/5 p-4" data-testid={`social-provider-${provider.key}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-gray-800">{provider.label}</span>
          <span className="text-xs text-gray-500">{provider.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(" & ")}</span>
        </div>
        {provider.configured ? (
          <button
            type="button"
            onClick={() => connect.mutate(provider.key, { onError: (e) => toast.error(e.message) })}
            disabled={connect.isPending}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0b252c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123842] disabled:opacity-60"
          >
            {connect.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
            {needsReconnect ? "Reconnect" : accounts.length ? "Connect again" : "Connect"}
          </button>
        ) : (
          <span className="ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500">
            Not set up on the server
          </span>
        )}
      </div>
      {!provider.configured && (
        <p className="mt-2 text-xs text-gray-500">
          Needs the app keys in the server settings (see the setup guide). Callback URL to register:{" "}
          <code className="break-all rounded bg-gray-50 px-1 py-0.5 text-[11px] text-gray-700">{provider.callbackUrl}</code>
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

export function SocialAccountsPanel() {
  useOAuthResult();
  const { data, isLoading, error } = useSocialAccounts();

  return (
    <SettingsSectionCard
      title="Connected social accounts"
      description={DESCRIPTION}
      scope="organization"
      info={{ what: "P23's own social accounts, connected read-only so Analytics shows their views, engagement, followers and posts.", how: "History fetched, nightly re-fetch and posts kept are under Business rules → Traffic sources. Setup steps: docs/social-accounts-setup.md." }}
    >
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : error ? (
        <p className="text-sm text-gray-600">{error.message}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {data?.providers.map((p) => (
            <ProviderRow key={p.key} provider={p} accounts={data.accounts.filter((a) => a.provider === p.key)} />
          ))}
          <p className="text-xs text-gray-500">
            Figures are fetched once a day (the last 7 days, as platforms revise recent numbers) and on first connect
            (the last 90 days). Platforms that only report per post (X, TikTok) are counted by the posts published in a
            period.
          </p>
        </div>
      )}
    </SettingsSectionCard>
  );
}
