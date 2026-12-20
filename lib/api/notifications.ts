"use client";

/**
 * In-app notifications (the bell) from the Marketing Engine API.
 * Every route acts on the signed-in user's own notifications.
 */
import { apiRequest } from "./crm-module-request";

export type NotificationCategory =
  | "lead"
  | "crm"
  | "customer"
  | "social"
  | "whatsapp"
  | "system";

export type NotificationPriority = "low" | "normal" | "high" | "critical";

export type AppNotification = {
  id: number;
  type: string;
  category: NotificationCategory | string;
  priority: NotificationPriority | string;
  title: string;
  message: string;
  /** Same-site app path, or null when the notification has nowhere to go. */
  action_url?: string | null;
  reference_type?: string | null;
  reference_id?: number | null;
  metadata?: Record<string, unknown> | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
};

export type NotificationsListData = {
  items: AppNotification[];
  pagination: {
    current_page: number;
    per_page: number;
    total: number;
    next_page_url: string | null;
    prev_page_url: string | null;
  };
};

export type UnreadCountData = { unread_count: number };

export type ListNotificationsParams = {
  is_read?: 0 | 1;
  per_page?: number;
  page?: number;
};

export async function listNotifications(params: ListNotificationsParams = {}): Promise<NotificationsListData> {
  const query = new URLSearchParams();
  Object.entries({ per_page: params.per_page ?? 20, ...params }).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  const res = await apiRequest<NotificationsListData>({ method: "GET", path: `/notifications?${query.toString()}` });
  return res.data;
}

export async function getUnreadCount(): Promise<UnreadCountData> {
  const res = await apiRequest<UnreadCountData>({ method: "GET", path: "/notifications/unread-count" });
  return res.data;
}

export async function markNotificationsRead(notificationIds: number[]): Promise<void> {
  await apiRequest({ method: "PATCH", path: "/notifications/read", body: { notification_ids: notificationIds } });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiRequest({ method: "PATCH", path: "/notifications/read-all" });
}

export async function deleteNotification(notificationId: number): Promise<void> {
  await apiRequest({ method: "DELETE", path: `/notifications/${notificationId}` });
}
