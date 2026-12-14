"use client";

import { useSyncExternalStore } from "react";
import { useAuthStore, type AuthUser } from "@/store/auth";

const subscribe = () => () => {};

/**
 * Signed-in user from the persisted auth store, but only after hydration.
 * The store reads localStorage synchronously in the browser, so using it on the
 * first render produces server/client text mismatches (React error #418).
 */
export function useStoredUser(): AuthUser | null {
  const user = useAuthStore((s) => s.user);
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  return isClient ? user : null;
}
