import { supabase } from '@/lib/supabase';
import type { TKey } from '@/lib/i18n';
import type { NotificationAudience, NotificationCategory, NotificationTarget } from '@/lib/notification-text';

export * from '@/lib/notification-text';

// Notifications for everyone, sent by an admin (20261025000000_notifications.sql).

export type MyNotification = {
  id: number;
  category: NotificationCategory;
  title_en: string | null;
  body_en: string | null;
  title_so: string | null;
  body_so: string | null;
  /** The screen it opens, or null. */
  url: string | null;
  sent_at: string;
  read_at: string | null;
};

export type SentNotification = {
  id: number;
  category: NotificationCategory;
  title_en: string | null;
  body_en: string | null;
  title_so: string | null;
  body_so: string | null;
  audience: NotificationAudience;
  target: NotificationTarget | null;
  sent_at: string;
  sent_by_name: string | null;
  recipients: number;
  read_count: number;
};

export type Draft = {
  category: NotificationCategory;
  title_en: string;
  body_en: string;
  title_so: string;
  body_so: string;
  audience: NotificationAudience;
  target: NotificationTarget | null;
};

export async function fetchMyNotifications(): Promise<MyNotification[]> {
  const { data, error } = await supabase.rpc('my_notifications');
  if (error) throw error;
  return (data ?? []) as MyNotification[];
}

export async function markNotificationsRead() {
  await supabase.rpc('mark_notifications_read');
}

export async function setNewsOff(off: boolean) {
  const { error } = await supabase.rpc('set_news_off', { p_off: off });
  if (error) throw error;
}

export async function fetchSentNotifications(): Promise<SentNotification[]> {
  const { data, error } = await supabase.rpc('admin_notifications');
  if (error) throw error;
  return (data ?? []) as SentNotification[];
}

/** Sends the draft, or with `countOnly` only returns how many people would get it. */
export async function sendNotification(d: Draft, countOnly: boolean): Promise<number> {
  const { data, error } = await supabase.rpc('admin_send_notification', {
    p_category: d.category,
    p_title_en: d.title_en,
    p_body_en: d.body_en,
    p_title_so: d.title_so,
    p_body_so: d.body_so,
    p_audience: d.audience,
    p_target: d.target,
    p_count_only: countOnly,
  });
  if (error) throw error;
  return (data as number | null) ?? 0;
}

export function notificationError(error: unknown): TKey {
  const m = String((error as { message?: string })?.message ?? error);
  if (m.includes('notification limit reached')) return 'ntf.errLimit';
  if (m.includes('no recipients')) return 'ntf.errNobody';
  if (m.includes('notification text is invalid')) return 'ntf.errText';
  if (m.includes('screen does not fit')) return 'ntf.errTarget';
  return 'err.generic';
}
