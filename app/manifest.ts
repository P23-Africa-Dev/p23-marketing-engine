import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "P23 Marketing Engine",
    short_name: "P23 Marketing",
    description:
      "Lead capture, multi-channel attribution, and intelligent lead management.",
    id: "/",
    // Installed app opens straight into the app (phones get the mobile screens via proxy.ts).
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#022228",
    theme_color: "#022228",
    icons: [
      { src: "/icons/icon-96.png", sizes: "96x96", type: "image/png", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Leads",
        short_name: "Leads",
        description: "Open CRM leads",
        url: "/crm/leads?source=pwa-shortcut",
        icons: [{ src: "/icons/icon-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Signals",
        short_name: "Signals",
        description: "Open social listening signals",
        url: "/social-listening?source=pwa-shortcut",
        icons: [{ src: "/icons/icon-96.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Smart Leads",
        short_name: "Smart Leads",
        description: "Review generated leads",
        url: "/smart-leads?source=pwa-shortcut",
        icons: [{ src: "/icons/icon-96.png", sizes: "96x96", type: "image/png" }],
      },
    ],
    categories: ["business", "productivity"],
    prefer_related_applications: false,
  };
}
