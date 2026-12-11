import type { Metadata, Viewport } from "next";
import { Poppins, Montserrat } from "next/font/google";
import "./globals.css";
import "./outreach-dashboard.css";
import "./sales-workspace.css";
import "./outreach-activities.css";
import "./p23-dashboard-theme.css";
import QueryProvider from "@/components/providers/query-provider";
import AuthInitializer from "@/components/providers/auth-initializer";
import { P23ThemeProvider } from "@/components/providers/theme-provider";
import { MockProvider } from "@/mocks/mock-provider";
import { Toaster } from "sonner";

const poppins = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700"],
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
      { url: "/icon?v=3", type: "image/png" },
      { url: "/favicon.ico?v=3", sizes: "any" },
    ],
    shortcut: "/icon?v=3",
    apple: "/apple-icon",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "P23 Marketing Engine",
  },
};

export const viewport: Viewport = {
  themeColor: "#143028",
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
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
