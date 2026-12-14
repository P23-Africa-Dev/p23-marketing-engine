import type { Metadata } from "next";
import { InstallView } from "@/components/pwa/install-view";

export const metadata: Metadata = {
  title: "Get the app — P23 Marketing Engine",
  description: "Install P23 Marketing Engine on your phone.",
};

export default function InstallPage() {
  return <InstallView />;
}
