import { Suspense } from "react";
import { CrmAnalyticsView } from "@/components/crm/analytics/crm-analytics-view";

export default function CrmAnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="se-workspace min-h-screen p-8">
          <div className="max-w-350 mx-auto h-96 rounded-[24px] bg-white/10 animate-pulse" />
        </div>
      }
    >
      <CrmAnalyticsView />
    </Suspense>
  );
}
