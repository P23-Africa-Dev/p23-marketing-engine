import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";
import "./outreach-dashboard.css";
import "./sales-workspace.css";
import "./outreach-activities.css";
import "./p23-dashboard-theme.css";
import "./p23-mobile.css";
import QueryProvider from "@/components/providers/query-provider";
import AuthInitializer from "@/components/providers/auth-initializer";
import { P23ThemeProvider } from "@/components/providers/theme-provider";
import { MockProvider } from "@/mocks/mock-provider";
import { Toaster } from "sonner";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";

// Montserrat is the app font (dashboard + mobile app). Omit `weight` to load the variable font
// (100–900) so Google Fonts serves direct .woff2 URLs instead of /l/font?kit=...&skey=... URLs
// whose `&` breaks Next.js 16 Turbopack's font import-map resolver.
const montserrat = Montserrat({
  subsets: ["latin", "latin-ext"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "P23 Marketing Engine",
  description: "Lead capture, multi-channel attribution, and intelligent lead management.",
  applicationName: "P23 Marketing Engine",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon?v=4", type: "image/png" },
      { url: "/favicon.ico?v=4", sizes: "any" },
    ],
    shortcut: "/icon?v=4",
    apple: "/apple-icon?v=4",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "P23 Marketing Engine",
  },
};

export const viewport: Viewport = {
  themeColor: "#022228",
  width: "device-width",
  initialScale: 1,
  // Lets the mobile app draw under the notch / home indicator (safe areas handled in CSS).
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${montserrat.variable} ${montserrat.className} h-full antialiased scroll-smooth`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <P23ThemeProvider>
          <MockProvider>
            <QueryProvider>
              <AuthInitializer>
                {children}
              </AuthInitializer>
            </QueryProvider>
          </MockProvider>
        </P23ThemeProvider>
        <PwaRuntime />
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
