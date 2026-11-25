import { supabase } from '@/lib/supabase';
import type { TKey } from '@/lib/i18n';

// Messages between a rider and "Jareeye office" (any admin). One thread per rider, text only.
// Everything goes through database functions (20261024000000_office_messages.sql).

export const MESSAGE_MAX = 1000;

/** A message as the thread shows it. `mine`: written by whoever is looking (the rider, or the office). */
export type ThreadMessage = {
  id: number;
  mine: boolean;
  body: string;
  created_at: string;
  /** Office messages, admin view only: which admin wrote it. */
  sender_name?: string | null;
  /** The other side has read it. */
  read: boolean;
};

export type InboxThread = {
  rider_id: string;
  full_name: string;
  rider_code: string | null;
  phone: string | null;
  last_body: string;
  last_at: string;
  last_from_office: boolean;
  unread: number;
};

// ---------------------------------------------------------------- rider

export async function fetchMyThread(): Promise<ThreadMessage[]> {
  const { data, error } = await supabase.rpc('my_office_messages');
  if (error) throw error;
  return ((data ?? []) as { id: number; from_office: boolean; body: string; created_at: string; read_by_office_at: string | null }[]).map((m) => ({
    id: m.id,
    mine: !m.from_office,
    body: m.body,
    created_at: m.created_at,
    read: m.from_office || !!m.read_by_office_at,
  }));
}

export async function sendToOffice(body: string) {
  const { error } = await supabase.rpc('send_office_message', { p_body: body });
  if (error) throw error;
}

export async function markMyThreadRead() {
  await supabase.rpc('mark_office_messages_read');
}

// ---------------------------------------------------------------- office (admins)

export async function fetchInbox(): Promise<InboxThread[]> {
  const { data, error } = await supabase.rpc('admin_office_inbox');
  if (error) throw error;
  return (data ?? []) as InboxThread[];
}

export async function fetchInboxUnread(): Promise<number> {
  const { data, error } = await supabase.rpc('admin_office_unread');
  if (error) throw error;
  return (data as number | null) ?? 0;
}

export async function fetchRiderThread(riderId: string): Promise<ThreadMessage[]> {
  const { data, error } = await supabase.rpc('admin_office_thread', { p_rider_id: riderId });
  if (error) throw error;
  return ((data ?? []) as { id: number; from_office: boolean; sender_name: string | null; body: string; created_at: string; read_by_rider_at: string | null }[]).map(
    (m) => ({
      id: m.id,
      mine: m.from_office,
      body: m.body,
      created_at: m.created_at,
      sender_name: m.sender_name,
      read: !m.from_office || !!m.read_by_rider_at,
    }),
  );
}

export async function sendToRider(riderId: string, body: string) {
  const { error } = await supabase.rpc('admin_send_office_message', { p_rider_id: riderId, p_body: body });
  if (error) throw error;
}

export async function markRiderThreadRead(riderId: string) {
  await supabase.rpc('admin_mark_thread_read', { p_rider_id: riderId });
}

/** A refusal from the message functions as a message key. */
export function messageError(error: unknown): TKey {
  const m = String((error as { message?: string })?.message ?? error);
  if (m.includes('too many messages')) return 'msg.errTooMany';
  if (m.includes('message is invalid')) return 'msg.errInvalid';
  if (m.includes('account disabled')) return 'dis.title';
  return 'msg.errSend';
}
