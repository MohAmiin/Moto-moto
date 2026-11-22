import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { BadgeTone } from '@/components/kit';
import type { TKey } from '@/lib/i18n';
import type { MembershipStatus, NearbyRider, Profile, RiderApplication } from '@/lib/types';
import { formatDate } from '@/lib/dates';

// Data for the admin screens. Everything here is read with the admin's own session, so row-level
// security (is_admin()) and the admin-only database functions decide what comes back.

export type Application = RiderApplication & {
  profile: { full_name: string; phone: string | null; photo_path: string | null; created_at: string; disabled_at?: string | null } | null;
};

/** A row from admin_pin_reset_requests(). */
export type PinReset = {
  id: string;
  phone: string;
  created_at: string;
  expires_at: string;
  checks_left: number;
  open_for_number: number;
  full_name: string | null;
  role: string | null;
  photo_path: string | null;
  rider_number: number | null;
};

/** What happened after a code was typed in. */
export type CodeResult = { outcome: string; checks_left: number };

export type CustomerRow = Pick<Profile, 'id' | 'full_name' | 'phone' | 'district' | 'created_at' | 'disabled_at'>;

const APPLICATION_SELECT = '*, profile:profiles!rider_applications_user_id_fkey(full_name, phone, photo_path, created_at, disabled_at)';

export async function fetchApplications() {
  const { data, error } = await supabase.from('rider_applications').select(APPLICATION_SELECT).order('created_at', { ascending: false });
  if (error) throw error;
  return (data as Application[]) ?? [];
}

export async function fetchApplication(userId: string) {
  const { data, error } = await supabase.from('rider_applications').select(APPLICATION_SELECT).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data as Application | null) ?? null;
}

/** A rider reporting online (approved, fresh location), with whether customers can find them and why not. */
export type OnlineRider = NearbyRider & { available: boolean; membership_status: MembershipStatus };

/**
 * Riders reporting online, for admins: busy riders and riders hidden for membership included, each
 * labelled (admin_online_riders). Customers only ever get the available ones (nearby_riders).
 */
export async function fetchOnlineRiders(): Promise<OnlineRider[]> {
  const { data, error } = await supabase.rpc('admin_online_riders');
  if (!error) return (data as OnlineRider[]) ?? [];
  // Before 20261010000000_rider_membership.sql is applied there is no membership: use the older function.
  if (error.code === 'PGRST202' || /admin_online_riders/.test(error.message)) {
    const old = await supabase.rpc('nearby_riders', { p_lat: null, p_lng: null, p_area: null });
    if (old.error) throw old.error;
    return ((old.data as NearbyRider[]) ?? []).map((r) => ({ ...r, available: !r.is_busy, membership_status: 'free' as const }));
  }
  throw error;
}

/** "Available to customers", "Busy", or reporting online but hidden for membership. */
export function onlineLabel(r: OnlineRider): { label: TKey; tone: BadgeTone } {
  if (r.available) return { label: 'adm.availableToCustomers', tone: 'success' };
  if (r.is_busy) return { label: 'adm.busy', tone: 'primary' };
  return { label: 'adm.hiddenMembership', tone: 'danger' };
}

export async function fetchPinResets() {
  const { data, error } = await supabase.rpc('admin_pin_reset_requests');
  if (error) throw error;
  return (data as PinReset[]) ?? [];
}

/** A rider's application counts as phone-checked for their current number. Mirrors review_rider. */
export function phoneConfirmed(a: Application) {
  return a.phone_verified_at != null && a.profile?.phone != null && a.phone_verified_number === a.profile.phone;
}

/** Midnight today on this phone, for "today" figures. */
export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/** "14:05" for today, otherwise a short date. */
export function shortTime(iso: string, locale: string) {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : formatDate(d, locale, { day: 'numeric', month: 'short' });
}

/** Lower-case digits and letters only, so "JRY-007", "jry 7" and "007" can match. */
export function searchKey(s: string | null | undefined) {
  return (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** True when the rider's number matches a search such as "7", "007", "jry7" or "JRY-007". */
export function matchesRiderNumber(n: number | null, query: string) {
  if (n == null) return false;
  const q = searchKey(query).replace(/^jry/, '');
  if (!/^\d+$/.test(q)) return false;
  return Number(q) === n;
}

/**
 * Loads while the screen is in view: on focus, every 30 seconds, and when rider applications change.
 * Stops when the admin moves to another tab. `load` must be stable (useCallback).
 */
export function useAdminRefresh(load: () => unknown, channelName: string) {
  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, 30_000);
      const channel = supabase
        .channel(channelName)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'rider_applications' }, () => load())
        .subscribe();
      return () => {
        clearInterval(timer);
        supabase.removeChannel(channel);
      };
    }, [load, channelName]),
  );
}

/** Pull-to-refresh state that only shows the spinner for a pull, not for background refreshes. */
export function usePullToRefresh(load: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);
  return { refreshing, onRefresh };
}

export async function saveRequirePhoneCheck(on: boolean) {
  const { error } = await supabase.rpc('admin_set_rider_settings', { p_require_phone_check: on });
  if (error) throw error;
}

export type BulkApproveResult = {
  user_id: string;
  ok: boolean;
  /** Why not: not_found, not_pending, phone_not_confirmed, failed. */
  reason: 'not_found' | 'not_pending' | 'phone_not_confirmed' | 'failed' | null;
  rider_number: number | null;
};

/** Approves several pending riders, each on its own (logged one by one). At most 50. */
export async function approveRiders(userIds: string[]) {
  const { data, error } = await supabase.rpc('admin_approve_riders', { p_user_ids: userIds });
  if (error) throw error;
  return (data as BulkApproveResult[] | null) ?? [];
}

export type RiderHistoryEvent = {
  id: number;
  event: 'rider_approved' | 'rider_rejected' | 'setting_changed' | string;
  actor_kind: 'admin' | 'system';
  admin_name: string | null;
  at: string;
  details: { via?: string; phone_check_required?: boolean; rider_number?: number | null };
};

/** What admins did about one rider, newest first (admins only). */
export async function fetchRiderHistory(userId: string) {
  const { data, error } = await supabase.rpc('admin_rider_history', { p_user_id: userId });
  if (error) throw error;
  return (data as RiderHistoryEvent[] | null) ?? [];
}

export type LiveRiderStatus = 'on_job' | 'online' | 'not_reporting' | 'offline';
export type LiveData = {
  at: string;
  counts: { riders_online: number; riders_on_job: number; open_requests: number; customers_active_today: number };
  riders: {
    id: string;
    name: string;
    rider_number: number | null;
    status: LiveRiderStatus;
    last_seen_at: string | null;
    job_request_id: string | null;
    manual_busy: boolean;
    /** Only while the rider's app is reporting (positions are not kept after going offline). */
    lat: number | null;
    lng: number | null;
  }[];
  /** The 100 most recently active customers. "Last active" is approximate (about an hour). */
  customers: { id: string; name: string; phone: string | null; last_sign_in_at: string | null; last_active_at: string | null; open_request_id: string | null }[];
};

/** Everything the admin Live screen shows, in one admin-only call. */
export async function fetchLive() {
  const { data, error } = await supabase.rpc('admin_live');
  if (error) throw error;
  return data as LiveData;
}

// ---------------------------------------------------------------------------------------------------
// Account controls (20261022000000_account_controls.sql)
// ---------------------------------------------------------------------------------------------------

/** Disable (reason required) or enable a rider or customer. Refused during an open job or request. */
export async function setAccountDisabled(userId: string, disabled: boolean, reason: string) {
  const { error } = await supabase.rpc('admin_set_account_disabled', { p_user_id: userId, p_disabled: disabled, p_reason: reason });
  if (error) throw error;
}

/** Disables a rider even mid-job: cancels the job (flagged, evidence kept) and tells the customer. */
export async function emergencyDisableRider(userId: string, reason: string, phone: string) {
  const { data, error } = await supabase.rpc('admin_emergency_disable_rider', { p_user_id: userId, p_reason: reason, p_phone: phone });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** Deletes a rider's or customer's account, as "Delete my account" does. `phone` is typed to confirm. */
export async function deleteAccount(userId: string, phone: string) {
  const { error } = await supabase.rpc('admin_delete_account', { p_user_id: userId, p_phone: phone });
  if (error) throw error;
}

export async function fetchSupportPhone() {
  const { data, error } = await supabase.rpc('support_phone');
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function saveSupportPhone(phone: string) {
  const { error } = await supabase.rpc('admin_set_support_phone', { p_phone: phone });
  if (error) throw error;
}

/** Turns a refusal from the account-control functions into a message key. */
export function accountControlError(error: unknown): TKey {
  const m = String((error as { message?: string })?.message ?? error);
  if (m.includes('open job')) return 'dz.errOpenJob';
  if (m.includes('open request')) return 'dz.errOpenRequest';
  if (m.includes('flagged request')) return 'dz.errFlagged';
  if (m.includes('phone number does not match')) return 'dz.errPhone';
  if (m.includes('reason is required')) return 'dz.errReason';
  if (m.includes('admin account') || m.includes('your own account')) return 'dz.errNotAllowed';
  return 'err.generic';
}
