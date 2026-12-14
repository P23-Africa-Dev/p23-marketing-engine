import { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";

export const metadata: Metadata = {
  title: "Website & Social Media Analytics | P23 Marketing Engine",
  description:
    "Unified Website traffic, conversion funnel, CTA telemetry, and cross-platform Social media reach, engagement, and pipeline attribution.",
};

export default function AnalyticsPage() {
  return <AnalyticsView />;
}
