"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { CheckCircle2, Copy, ExternalLink, Loader2, Radar, Search, Settings2, UserPlus, X } from "lucide-react";
import {
  useDismissSignal,
  useSocialListeningBootstrap,
  useSocialListeningSignals,
  useSyncSignalToCrm,
  type SocialSignalsFilters,
} from "@/hooks/use-sales-engine-social-listening";
import { useActiveIcpProfile } from "@/hooks/use-sales-engine-icp";
import type { SocialSignalApi } from "@/lib/api/sales-engine";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { EmptyState, SkeletonList } from "@/components/mobile/states";
import { openOnWeb } from "@/components/mobile/screens/open-on-web";

const PER_PAGE = 20;

function ago(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatDistanceToNow(date, { addSuffix: true });
}

function isSaved(signal: SocialSignalApi): boolean {
  return Boolean(signal.native_crm_saved || signal.lead_id || signal.f23_lead_id);
}

function SignalCard({ signal, onOpen }: { signal: SocialSignalApi; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="p23-m-list-card flex w-full flex-col gap-2.5 p-3.5 text-left active:scale-[0.99]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-white">{signal.company || signal.persona || "Unknown"}</p>
          <p className="truncate text-[11px] text-white/55">
            {[signal.persona && signal.company ? signal.persona : null, signal.platform || signal.source, ago(signal.posted_at)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className="shrink-0 rounded-[20px] bg-[#44AFCD]/20 px-2.5 py-1 text-[11px] font-semibold text-[#44AFCD]">{signal.score}</span>
      </div>
      <p className="line-clamp-3 text-[12px] leading-snug text-white/70">{signal.summary || signal.signal}</p>
      <div className="flex flex-wrap items-center gap-2">
        {signal.intent ? (
          <span className="rounded-[20px] bg-white/[0.08] px-2.5 py-1 text-[10px] font-semibold text-white/60">{signal.intent}</span>
        ) : null}
        {signal.buyingStage ? (
          <span className="rounded-[20px] bg-white/[0.08] px-2.5 py-1 text-[10px] font-semibold text-white/60">{signal.buyingStage}</span>
        ) : null}
        {isSaved(signal) ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold text-[#44AFCD]">
            <CheckCircle2 size={12} /> In CRM
          </span>
        ) : null}
      </div>
    </button>
  );
}

export function MobileSignals() {
  const { data: activeIcp, isLoading: icpLoading } = useActiveIcpProfile();
  const { isScanning, latestRun } = useSocialListeningBootstrap();
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<SocialSignalsFilters>({
    page: 1,
    per_page: PER_PAGE,
    search: "",
    source: "all",
    signal_type: "all",
    buying_stage: "all",
  });
  const [items, setItems] = useState<SocialSignalApi[]>([]);
  const [selected, setSelected] = useState<SocialSignalApi | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setItems([]);
      setFilters((f) => (f.search === searchInput.trim() ? f : { ...f, search: searchInput.trim(), page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, refetch } = useSocialListeningSignals(filters, {
    refetchInterval: isScanning ? 6000 : false,
  });

  useEffect(() => {
    if (!data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- append the page that just arrived
    setItems((prev) => {
      if (data.meta.current_page <= 1) return data.items;
      const seen = new Set(prev.map((s) => s.id));
      return [...prev, ...data.items.filter((s) => !seen.has(s.id))];
    });
  }, [data]);

  const syncToCrm = useSyncSignalToCrm();
  const dismiss = useDismissSignal();

  function save(signal: SocialSignalApi) {
    syncToCrm.mutate(
      { id: signal.id },
      {
        onSuccess: () => {
          toast.success("Saved to CRM");
          setSelected(null);
        },
        onError: () => toast.error("Couldn't save to CRM"),
      },
    );
  }

  function remove(signal: SocialSignalApi) {
    dismiss.mutate(signal.id, {
      onSuccess: () => {
        setItems((prev) => prev.filter((s) => s.id !== signal.id));
        setSelected(null);
        toast.success("Signal dismissed");
      },
      onError: () => toast.error("Couldn't dismiss the signal"),
    });
  }

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Message copied");
    } catch {
      toast.error("Couldn't copy");
    }
  }

  const hasMore = data ? data.meta.current_page < data.meta.last_page : false;
  const noIcp = !icpLoading && !activeIcp;

  return (
    <>
      <MobileHeader
        title="Signals"
        subtitle={isScanning ? "Scanning now…" : activeIcp?.name ? `ICP: ${activeIcp.name}` : "Social listening"}
      />

      <div className="flex flex-col gap-4 px-5">
        {noIcp ? (
          <EmptyState
            icon={Settings2}
            title="Set up your ideal customer"
            body="Signals are matched to an ICP profile. Create one in the full app to start listening."
            action={
              <button type="button" onClick={() => openOnWeb("/social-listening")} className="p23-btn-teal w-full">
                Open ICP setup
              </button>
            }
          />
        ) : (
          <>
            <div className="flex h-12 items-center rounded-[28px] border border-transparent bg-white/[0.08] px-3.5 focus-within:border-[#44AFCD]/40">
              <Search size={18} className="mr-2 shrink-0 text-white/60" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search Signals"
                aria-label="Search signals"
                className="min-w-0 flex-1 border-none bg-transparent p-0 text-sm text-white placeholder-white/40 focus:outline-none"
              />
            </div>

            {isScanning ? (
              <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs text-white/70">
                <div className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#44AFCD] border-t-transparent" />
                Scanning for new buying signals. New ones appear here automatically.
              </div>
            ) : null}

            {isError && items.length === 0 ? (
              <EmptyState
                icon={Radar}
                title="Couldn't load signals"
                body="Check your connection and try again."
                action={
                  <button type="button" onClick={() => void refetch()} className="rounded-full bg-white/[0.08] px-6 py-2 text-xs font-semibold text-[#44AFCD]">
                    Retry
                  </button>
                }
              />
            ) : (isLoading || icpLoading) && items.length === 0 ? (
              <SkeletonList />
            ) : items.length === 0 ? (
              <EmptyState
                icon={Radar}
                title={filters.search ? "No matching signals" : latestRun?.status === "failed" ? "Scan couldn't complete" : "No signals yet"}
                body={
                  filters.search
                    ? "Try a different search."
                    : "We'll surface people and companies showing buying intent as scans complete."
                }
              />
            ) : (
              <ul className="flex flex-col gap-3">
                {items.map((signal) => (
                  <li key={signal.id}>
                    <SignalCard signal={signal} onOpen={() => setSelected(signal)} />
                  </li>
                ))}
              </ul>
            )}

            {hasMore && items.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                disabled={isFetching}
                className="p23-btn-ghost w-full"
              >
                {isFetching ? <Loader2 size={16} className="animate-spin" /> : null}
                Load more
              </button>
            ) : null}
          </>
        )}
      </div>

      <BottomSheet
        open={selected != null}
        onClose={() => setSelected(null)}
        title={selected?.company || selected?.persona || "Signal"}
        footer={
          selected ? (
            <div className="flex gap-3">
              <button type="button" onClick={() => remove(selected)} disabled={dismiss.isPending} className="p23-btn-ghost flex-1">
                <X size={16} /> Dismiss
              </button>
              {isSaved(selected) ? (
                <span className="p23-btn-ghost flex-1 text-[#44AFCD]">
                  <CheckCircle2 size={16} /> In CRM
                </span>
              ) : (
                <button type="button" onClick={() => save(selected)} disabled={syncToCrm.isPending} className="p23-btn-primary flex-1">
                  {syncToCrm.isPending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                  Save to CRM
                </button>
              )}
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-xs text-white/50">
              {[selected.persona, selected.location, selected.platform || selected.source, ago(selected.posted_at)].filter(Boolean).join(" · ")}
            </p>
            <p className="leading-relaxed text-white/90">{selected.description || selected.summary || selected.signal}</p>
            {selected.problem ? (
              <div>
                <p className="p23-m-field-label mb-1">Problem</p>
                <p className="leading-relaxed">{selected.problem}</p>
              </div>
            ) : null}
            {selected.reasons?.length ? (
              <div>
                <p className="p23-m-field-label mb-1">Why it matters</p>
                <ul className="list-disc space-y-1 pl-5 text-white/85">
                  {selected.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {selected.suggestedMessage ? (
              <div className="rounded-xl border border-white/5 bg-white/5 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="p23-m-field-label">Suggested message</p>
                  <button type="button" onClick={() => void copyMessage(selected.suggestedMessage)} className="flex items-center gap-1 text-xs font-semibold text-white/70">
                    <Copy size={13} /> Copy
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/90">{selected.suggestedMessage}</p>
              </div>
            ) : null}
            {selected.post_url ? (
              <a href={selected.post_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#44AFCD]">
                View original post <ExternalLink size={14} />
              </a>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>
    </>
  );
}
