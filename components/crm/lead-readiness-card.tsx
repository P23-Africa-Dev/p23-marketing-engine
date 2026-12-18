import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ClipboardCheck } from "lucide-react";

/** What the website intake stores on a lead as meta.readiness_assessment (latest assessment). */
type ReadinessAssessment = {
  legacy_id?: number | null;
  total_score?: number | null;
  max_score?: number | null;
  percentage?: number | null;
  tier_id?: string | null;
  tier_name?: string | null;
  biggest_risk_category?: string | null;
  cat5_na?: boolean;
  submitted_at?: string | null;
};

/** Same colours as the website's result gauge: red, amber, blue, green. */
const TIER_CLASS: Record<string, string> = {
  tier1: "bg-rose-50 text-rose-700 border-rose-200/80",
  tier2: "bg-amber-50 text-amber-800 border-amber-200/90",
  tier3: "bg-sky-50 text-sky-700 border-sky-200/80",
  tier4: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
};

function readAssessment(meta: Record<string, unknown> | null | undefined): ReadinessAssessment | null {
  const value = meta?.readiness_assessment;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as ReadinessAssessment;
}

/**
 * The lead's African Market Entry Readiness Assessment (score, tier, biggest
 * risk). Renders nothing for leads that never took it.
 */
export function LeadReadinessCard({ meta }: { meta?: Record<string, unknown> | null }) {
  const a = readAssessment(meta);
  if (!a || (a.total_score == null && !a.tier_name)) return null;

  const score =
    a.total_score != null && a.max_score
      ? `${a.total_score}/${a.max_score}${a.percentage != null ? ` (${a.percentage}%)` : ""}`
      : null;

  return (
    <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-3.5" data-testid="lead-readiness-card">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-800">
          <ClipboardCheck size={13} /> Readiness assessment
        </span>
        {a.legacy_id ? (
          <Link
            href="/legacy/assessments"
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0f766e] hover:underline"
          >
            #{a.legacy_id} <ArrowUpRight size={11} />
          </Link>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {score && <span className="text-[15px] font-bold text-[#09232d]">{score}</span>}
        {a.tier_name && (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              TIER_CLASS[a.tier_id ?? ""] ?? "bg-slate-100 text-slate-600 border-slate-200/90"
            }`}
          >
            {a.tier_name}
          </span>
        )}
        {a.cat5_na && <span className="text-[11px] text-gray-500">Category 5 not applicable</span>}
      </div>
      {a.biggest_risk_category && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-gray-700">
          <AlertTriangle size={12} className="text-rose-600 shrink-0" />
          Biggest risk: <span className="font-semibold">{a.biggest_risk_category}</span>
        </p>
      )}
    </div>
  );
}
