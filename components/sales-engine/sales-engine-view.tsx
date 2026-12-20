"use client";

import { SafeSection } from "@/components/ui/safe-boundary";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IcpBuilderModal } from "./icp-builder-modal";
import { IcpSetupPromptModal } from "./icp-setup-prompt-modal";
import { OutreachSettingsModal } from "./outreach-settings-modal";
import { useActiveIcpProfile, useIcpProfiles } from "@/hooks/use-sales-engine-icp";
import { useQuery } from "@tanstack/react-query";
import { useSalesEngineMetrics } from "@/hooks/use-sales-engine-metrics";
import { fetchMetricsTrend } from "@/lib/api/sales-engine";
import {
  IcpBuilderIcon,
  MetricCard,
  PipelineGaugeIcon,
  SalesEngineTab,
  TrendChart,
  formatChange,
} from "./sales-engine-shared";
import { SocialListeningTab } from "./social-listening-tab";
import { ChatWorkspace } from "./chat-workspace";
import { OutreachPanel } from "./outreach-panel";

export function SalesEngineView({ activeTab = "smart-lead" }: { activeTab?: SalesEngineTab }) {
  const [chatExpanded, setChatExpanded] = useState(false);
  const searchParams = useSearchParams();
  const [isIcpModalOpen, setIsIcpModalOpen] = useState(searchParams.get("settings") === "icp");
  const [tightenProfileId, setTightenProfileId] = useState<string | null>(null);
  const [isOutreachSettingsOpen, setIsOutreachSettingsOpen] = useState(searchParams.get("settings") === "outreach");
  const [icpSetupDismissed, setIcpSetupDismissed] = useState(false);
  const { data: activeProfile } = useActiveIcpProfile();
  const {
    data: icpProfiles = [],
    isLoading: isIcpProfilesLoading,
    isAuthLoading: isIcpAuthLoading,
  } = useIcpProfiles();
  const { data: metrics } = useSalesEngineMetrics();
  const { data: trend } = useQuery({ queryKey: ["sales-engine", "metrics-trend"], queryFn: () => fetchMetricsTrend() });

  const leadsInCrm = metrics?.leads_in_crm ?? 0;
  const leadsPendingReview = metrics?.leads_pending_review ?? 0;
  const formatMetric = (value: number) => value.toLocaleString();

  const showIcpSetupPrompt =
    activeTab === "smart-lead" &&
    !chatExpanded &&
    !isIcpModalOpen &&
    !icpSetupDismissed &&
    !isIcpProfilesLoading &&
    !isIcpAuthLoading &&
    icpProfiles.length === 0;

  const handleOpenIcpBuilder = (opts?: { tightenProfileId?: string }) => {
    setTightenProfileId(opts?.tightenProfileId ?? null);
    setIsIcpModalOpen(true);
  };

  const handleCloseIcpBuilder = () => {
    setIsIcpModalOpen(false);
    setTightenProfileId(null);
  };

  return (
    <div className="se-workspace min-h-[calc(100vh-80px)] overflow-x-hidden bg-[#f8f8f8] px-6 py-8 text-[#09232d] max-sm:px-4">
      <div className="mx-auto flex w-full max-w-[1340px] flex-col gap-7">
        {activeTab === "social-listening" && !chatExpanded ? (
          <SafeSection name="social-listening" label="social listening">
          <SocialListeningTab
            onOpenIcpBuilder={handleOpenIcpBuilder}
            onOpenOutreachSettings={() => setIsOutreachSettingsOpen(true)}
          />
          </SafeSection>
        ) : (
          <>
        {!chatExpanded && (
          <div className="flex flex-col gap-5">
            <div className="se-smart-actions flex flex-col gap-3 pt-2 col-span-full">
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  href="/crm?source=sales_engine"
                  className="se-control flex h-11 items-center gap-2.5 rounded-[14px] border border-[#d1d1d1] bg-white px-4 text-sm font-medium text-[#222222] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-[#bfbfbf] hover:bg-[#f8f8f8]"
                >
                  <PipelineGaugeIcon className="h-5 w-5 text-[#8a8a8a]" />
                  View CRM Pipeline
                </Link>
                <button
                  type="button"
                  onClick={() => handleOpenIcpBuilder()}
                  className="se-primary flex h-11 items-center gap-2.5 rounded-[14px] bg-[#09232d] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#0c2e3b] cursor-pointer"
                >
                  <IcpBuilderIcon className="h-5 w-5" />
                  ICP Builder
                </button>
              </div>
              {activeProfile && (
                <div className="flex items-center gap-1.5 px-1 text-[11px] text-gray-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-medium text-gray-400">Active ICP:</span>
                  <span className="font-semibold text-white truncate max-w-[240px]">
                    {activeProfile.name}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-[269px_269px_minmax(0,1fr)] items-start gap-[25px] max-xl:grid-cols-2 max-lg:grid-cols-1">
              <MetricCard
                title="Lead Metrics"
                value={formatMetric(leadsInCrm)}
                percent={formatChange(metrics?.leads_in_crm_change_percent)}
                active
                unit="Leads"
                href="/crm?source=sales_engine"
                actionLabel="View in CRM &rarr;"
              />
              <MetricCard
                title="Pending Review"
                value={formatMetric(leadsPendingReview)}
                percent={formatChange(metrics?.leads_pending_review_change_percent)}
                unit="Drafts"
                href={activeProfile?.id ? `/sales-engine/pending-review?icp_id=${activeProfile.id}` : "/sales-engine/pending-review"}
                actionLabel="Review leads &rarr;"
              />
              <SafeSection name="trend" label="the trend" compact><TrendChart changePercent={trend?.change_percent} direction={trend?.direction} points={trend?.points} /></SafeSection>
            </div>
          </div>
        )}

        <div
          className={
            chatExpanded
              ? "grid grid-cols-1 gap-[25px]"
              : "grid grid-cols-[minmax(0,949px)_368px] gap-[25px] max-xl:grid-cols-1"
          }
        >
          <SafeSection name="chat" label="your chat">
          <ChatWorkspace
            expanded={chatExpanded}
            onToggleExpanded={() => setChatExpanded((current) => !current)}
            onOpenIcpBuilder={handleOpenIcpBuilder}
            onOpenOutreachSettings={() => setIsOutreachSettingsOpen(true)}
          />
          </SafeSection>
          {!chatExpanded && (
            <SafeSection name="outreach" label="outreach"><OutreachPanel onOpenSettings={() => setIsOutreachSettingsOpen(true)} /></SafeSection>
          )}
        </div>
          </>
        )}
      </div>

      <IcpSetupPromptModal
        isOpen={showIcpSetupPrompt}
        onClose={() => setIcpSetupDismissed(true)}
        onCreateIcp={() => handleOpenIcpBuilder()}
      />
      <IcpBuilderModal
        isOpen={isIcpModalOpen}
        onClose={handleCloseIcpBuilder}
        tightenProfileId={tightenProfileId}
        onTightenHandled={() => setTightenProfileId(null)}
      />
      <OutreachSettingsModal
        open={isOutreachSettingsOpen}
        onClose={() => setIsOutreachSettingsOpen(false)}
      />
    </div>
  );
}