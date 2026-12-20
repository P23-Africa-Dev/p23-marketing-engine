"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getMarketingToken } from "@/lib/api/marketing-engine";
import { useAuthStore } from "@/store/auth";
import {
  deleteNotification,
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationsRead,
  type ListNotificationsParams,
} from "@/lib/api/notifications";

export const NOTIFICATION_KEYS = {
  all: ["notifications"] as const,
  list: (params: ListNotificationsParams) => ["notifications", "list", params] as const,
  unread: ["notifications", "unread"] as const,
};

/** Only poll once the session is restored and a token exists. */
function useSignedIn(): boolean {
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const user = useAuthStore((s) => s.user);
  return hydrated && Boolean(user) && typeof window !== "undefined" && Boolean(getMarketingToken());
}

export function useNotifications(params: ListNotificationsParams = {}, enabled = true) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: NOTIFICATION_KEYS.list(params),
    queryFn: () => listNotifications(params),
    enabled: signedIn && enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useUnreadCount() {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: NOTIFICATION_KEYS.unread,
    queryFn: getUnreadCount,
    enabled: signedIn,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

function useInvalidating<TArg>(fn: (arg: TArg) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all }),
  });
}

export const useMarkRead = () => useInvalidating((ids: number[]) => markNotificationsRead(ids));
export const useMarkAllRead = () => useInvalidating<void>(() => markAllNotificationsRead());
export const useDeleteNotification = () => useInvalidating((id: number) => deleteNotification(id));
