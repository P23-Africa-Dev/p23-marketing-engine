import type { Metadata } from "next";
import { InsightsView } from "@/components/insights/insights-view";

export const metadata: Metadata = {
  title: "Insights | P23 Marketing Engine",
  description: "What changed, speed to lead, pipeline velocity, lead-source quality, demand by country and the pages that bring customers.",
};

export default function InsightsPage() {
  return <InsightsView />;
}
