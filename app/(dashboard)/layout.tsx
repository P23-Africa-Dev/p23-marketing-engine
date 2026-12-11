import { Suspense } from "react";
import { ReturnToTracker } from "@/components/auth/return-to-tracker";
import { Navbar } from "@/components/layout/navbar";
import { AUTH_TOKEN_COOKIE } from "@/lib/auth/session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_TOKEN_COOKIE)?.value;

  if (!token) {
    redirect("/login");
  }

  return (
    <div className="dashboard-shell min-h-screen flex flex-col">
      <Suspense fallback={null}>
        <ReturnToTracker />
      </Suspense>
      <Navbar />
      <main className="flex-1">{children}</main>
    </div>
  );
}
