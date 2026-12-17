import { Suspense } from "react";
import { SalesEnginePendingReviewView } from "@/components/sales-engine/sales-engine-pending-review-view";

export const metadata = {
  title: "Pending Review Leads | P23 Africa OS",
  description: "Review and qualify prospective leads discovered by P23 Africa OS before adding them to your CRM pipeline.",
};

export default function SalesEnginePendingReviewPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f8f8f8]" />}>
      <SalesEnginePendingReviewView />
    </Suspense>
  );
}
