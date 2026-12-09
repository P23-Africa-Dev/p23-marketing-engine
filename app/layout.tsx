import type { Metadata, Viewport } from "next";
import { Poppins, Montserrat } from "next/font/google";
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

const poppins = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-montserrat",
});

export const metadata: Metadata = {
  title: "P23 Marketing Engine",
  description: "Lead capture, multi-channel attribution, and intelligent lead management.",
  applicationName: "P23 Marketing Engine",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/brand/p23-africa-mark-v2.png", type: "image/png" },
      { url: "/favicon.ico?v=2", sizes: "any" },
    ],
    shortcut: "/brand/p23-africa-mark-v2.png",
    apple: "/icons/apple-touch-icon.png",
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
      className={`${poppins.variable} ${montserrat.variable} ${poppins.className} h-full antialiased scroll-smooth`}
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
