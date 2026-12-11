"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { rememberLocation } from "@/lib/auth/return-to";
import { useAuthStore } from "@/store/auth";

/**
 * Records the page the signed-in user is on, so they come back to it after
 * logging out or losing their session (see lib/auth/return-to.ts).
 */
export function ReturnToTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const userId = useAuthStore((s) => s.user?.id);
  const query = searchParams.toString();

  useEffect(() => {
    rememberLocation(query ? `${pathname}?${query}` : pathname, userId);
  }, [pathname, query, userId]);

  return null;
}
