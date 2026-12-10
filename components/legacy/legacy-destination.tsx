"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { marketingRequest } from "@/lib/api/marketing-engine";

type LegacyLinkItem = {
  outcome: "created" | "merged" | "signal" | "skipped";
  crm_lead: { id: number; name: string; status: string } | null;
  customer: { id: number; name: string } | null;
  processed_at: string | null;
};

type LegacyResource = "contact_submissions" | "consultation_applications" | "brn_submissions";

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
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-teal-100 bg-teal-50/60 px-3.5 py-2.5 text-[12.5px]" data-testid="legacy-destination">
      <span className="font-semibold text-teal-900">In the sales system:</span>
      {data.crm_lead && (
        <Link href={`/crm/leads/${data.crm_lead.id}`} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-[#0B1215] border border-teal-100 hover:border-teal-300">
          CRM lead · {data.crm_lead.name} <ArrowUpRight size={12} />
        </Link>
      )}
      {data.customer && (
        <Link href={`/customers?customer=${data.customer.id}`} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-[#0B1215] border border-teal-100 hover:border-teal-300">
          Customer · {data.customer.name} <ArrowUpRight size={12} />
        </Link>
      )}
    </div>
  );
}
