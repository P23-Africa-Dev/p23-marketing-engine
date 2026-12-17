"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { resolveAvatarSrc } from "@/lib/avatar";
import type { CrmLeadsAnalytics } from "@/lib/api/crm";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";

export function TeamLeadsCard({ analytics }: { analytics?: CrmLeadsAnalytics }) {
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const router = useRouter();
  const params = new URLSearchParams(useSearchParams().toString());
  params.delete("page");
  params.delete("leadId");
  const creatorName = analytics?.top_creator?.name;
  const creatorUploads = analytics?.top_creator?.total;
  const creatorAvatarUrl = analytics?.top_creator?.avatar_url;
  const teamTotal = analytics?.team_total ?? 0;
  if (analytics?.top_creator) params.set("creator", String(analytics.top_creator.id));
  const viewLeadsUrl = "/crm/leads?" + params;

  return (
    <div className="se-stat-card bg-white rounded-[20px] p-6 shadow-[0px_4px_4px_0px_#0000004D,0px_8px_12px_6px_#00000026] border border-gray-100 flex items-center gap-5 min-w-0 sm:min-w-70">
      {/* Avatar with gradient ring */}
      <div className="relative shrink-0">
        <div
          className="w-20 h-20 rounded-full p-0.75"
          style={{
            background: "linear-gradient(135deg, #2ae9c9 0%, #c974f4 100%)",
          }}
        >
          <div className="grid place-items-center w-full h-full rounded-full overflow-hidden bg-[#14343e] text-2xl font-semibold">
            {creatorAvatarUrl && failedAvatar !== creatorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolveAvatarSrc(creatorAvatarUrl)}
                alt="Contributor"
                className="w-full h-full object-cover"
                onError={() => setFailedAvatar(creatorAvatarUrl)}
              />
            ) : (
              creatorName
                ?.split(" ")
                .slice(0, 2)
                .map((word) => word[0])
                .join("") || "—"
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[36px] font-bold text-[#0B1215] leading-none">
            {teamTotal.toLocaleString()}
          </span>
          <span className="text-[#9CA3AF] text-[13px] font-medium">Leads</span>
        </div>
        <p className="flex items-center gap-1.5 text-[#6B7280] text-[12px]">
          Added by your team
          <InfoHint id="crm.team" label="About leads added by your team" definition={analytics?.definitions?.["crm.team"]} />
        </p>
        {creatorName ? (
          <p className="text-[#6B7280] text-[11px]">
            Top: <span className="font-bold text-[#0B1215]">{creatorName}</span>
            {typeof creatorUploads === "number" ? ` (${creatorUploads.toLocaleString()})` : ""}
          </p>
        ) : null}
        <button
          onClick={() => router.push(viewLeadsUrl)}
          title={creatorName ? `View leads added by ${creatorName}` : "View leads added by your team"}
          className="se-stat-link flex items-center gap-1 text-[12px] font-semibold text-[#0B1215] mt-1 hover:opacity-70 transition-opacity"
        >
          {creatorName ? `View ${creatorName.split(" ")[0]}'s Leads` : "View Leads"}
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
