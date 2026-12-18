"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { marketingRequest } from "@/lib/api/marketing-engine";

type LegacyLinkItem = {
  outcome: "created" | "merged" | "signal" | "skipped";
  crm_lead: { id: number; name: string; status: string } | null;
  customer: { id: number; name: string } | null;
  processed_at: string | null;
};

type LegacyResource = "contact_submissions" | "quiz_submissions" | "consultation_applications" | "brn_submissions";

/**
 * Where a website record went in the sales system (CRM lead and/or customer),
 * from the legacy intake's legacy_links. Renders nothing until processed.
 */
export function LegacyDestination({ resource, legacyId }: { resource: LegacyResource; legacyId: number }) {
  const { data } = useQuery({
    queryKey: ["legacy-links", resource, legacyId],
    queryFn: async () => {
      const res = await marketingRequest<{ data: { items: Record<string, LegacyLinkItem> } }>({
        path: "/customers/legacy-links",
        query: { resource, ids: String(legacyId) },
      });
      return res.data.items[String(legacyId)] ?? null;
    },
    staleTime: 60_000,
  });

  if (!data || data.outcome === "skipped" || (!data.crm_lead && !data.customer)) return null;

  return (
    <div
      className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#2ae9c9]/45 px-4 py-3 text-[12px]"
      style={{ background: "linear-gradient(135deg, #ecfdf9 0%, #d4faf0 100%)" }}
      data-testid="legacy-destination"
    >
      <span className="inline-flex items-center gap-1.5 font-bold text-[#043630]">
        <Sparkles size={13} className="text-[#0d9488]" />
        In the sales system:
      </span>
      {data.crm_lead && (
        <Link
          href={`/crm/leads/${data.crm_lead.id}`}
          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 font-semibold text-[#09232d] border border-[#09232d]/12 shadow-xs hover:border-[#0d9488] transition-colors"
        >
          CRM lead · {data.crm_lead.name} <ArrowUpRight size={12} className="text-[#0d9488]" />
        </Link>
      )}
      {data.customer && (
        <Link
          href={`/customers?customer=${data.customer.id}`}
          className="inline-flex items-center gap-1 rounded-full bg-[#09232d] px-3 py-1 font-semibold text-white shadow-xs hover:bg-[#103846] transition-colors"
        >
          Customer · {data.customer.name} <ArrowUpRight size={12} className="text-[#2ae9c9]" />
        </Link>
      )}
    </div>
  );
}
