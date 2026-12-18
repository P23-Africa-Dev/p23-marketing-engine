import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginInstallButton } from "@/components/pwa/pwa-install-banner";
import { AuthModeTabs } from "@/components/auth/auth-mode-tabs";
import LoginForm from "@/components/forms/login-form";
import { AUTH_TOKEN_COOKIE } from "@/lib/auth/session";
import { DEFAULT_APP_PATH, safeReturnPath } from "@/lib/auth/return-to";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Sign In | P23 Africa OS",
  description: "Sign in to P23 Africa OS to manage leads, customers, and growth analytics.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_TOKEN_COOKIE)?.value;

  if (token) {
    // Already signed in: go where the link asked, else the main dashboard.
    const { next } = await searchParams;
    redirect(safeReturnPath(Array.isArray(next) ? next[0] : next) ?? DEFAULT_APP_PATH);
  }

  return (
    <div className="w-full max-w-[460px] flex flex-col gap-6">
      <div className="auth-page-heading">
        <h2 className="text-[28px] sm:text-[30px] font-bold leading-tight tracking-tight text-[#09232d] mb-2">
          P23 Africa OS
        </h2>
        <p className="auth-page-description">
          Sign in to your P23 Africa workspace to manage pipeline, customers, and analytics.
        </p>
      </div>

      <LoginInstallButton />
      <AuthModeTabs />
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
