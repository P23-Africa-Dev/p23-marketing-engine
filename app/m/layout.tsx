import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ReturnToTracker } from "@/components/auth/return-to-tracker";
import { MobileShell } from "@/components/mobile/mobile-shell";
import { AUTH_TOKEN_COOKIE } from "@/lib/auth/session";

/**
 * Phone PWA. Served via proxy.ts rewrites (e.g. /dashboard → /m/dashboard on
 * phones), so the address bar keeps the normal URLs.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function MobileLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  if (!cookieStore.get(AUTH_TOKEN_COOKIE)?.value) {
    redirect("/login");
  }

  return (
    <MobileShell>
      <Suspense fallback={null}>
        <ReturnToTracker />
      </Suspense>
      {children}
    </MobileShell>
  );
}
