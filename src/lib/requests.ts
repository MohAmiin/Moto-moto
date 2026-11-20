import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { TKey } from '@/lib/i18n';
import { markStartup } from '@/lib/startup-timing';
import { supabase } from '@/lib/supabase';
import type {
  AdminRequestRow,
  CustomerStats,
  HistoryRow,
  JobSettingsRow,
  MotoRequestDetail,
  RequestOffer,
  RequestSettings,
  RequestStats,
  RequestStatus,
  RiderStats,
} from '@/lib/types';

/** Statuses where something is still happening. */
export const OPEN_STATUSES: readonly RequestStatus[] = ['searching', 'accepted', 'picked_up'];
export const isOpen = (s: RequestStatus | undefined | null) => !!s && OPEN_STATUSES.includes(s);

/** Straight-line distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** "350 m" or "2.4 km". */
export function shortKm(km: number | null | undefined) {
  if (km == null) return null;
  return km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1)} km`;
}

/** "1:05" for a number of seconds (never negative). */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Messages from the database, mapped to what we tell people.
const ERRORS: [string, TKey][] = [
  ['already have an open request', 'rq.errOpen'],
  ['outside the service area', 'rq.errOutside'],
  ['drop-off is invalid', 'rq.errDropoff'],
  ['note is too long', 'rq.errNote'],
  ['too many requests', 'rq.errTooMany'],
  ['already picked it up', 'rq.errPickedUp'],
  ['already closed', 'rq.errClosed'],
];
export function requestErrorKey(error: unknown): TKey {
  const message = String((error as { message?: string } | null)?.message ?? '');
  return ERRORS.find(([needle]) => message.includes(needle))?.[1] ?? 'rq.errFailed';
}

/** Re-renders every `ms` (for countdowns). */
export function useTicker(ms: number, active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms, active]);
  return now;
}

/**
 * Runs `load` now, whenever a change arrives on the realtime channel, every `pollMs` while the app is in
 * front (a fallback, and the rider's position comes from their profile), and when the app comes back.
 */
function useLive(load: () => void, channel: string | null, subscribe: ((c: ReturnType<typeof supabase.channel>) => void) | null, pollMs: number) {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!channel) return;
    const first = setTimeout(() => loadRef.current(), 0);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') loadRef.current();
    }, pollMs);
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') loadRef.current();
    });
    const ch = supabase.channel(channel);
    subscribe?.(ch);
    ch.subscribe();
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      appState.remove();
      supabase.removeChannel(ch);
    };
    // `subscribe` is defined inline by callers; the channel name carries everything it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, pollMs]);
}

/** One request, kept live. `request` is undefined while loading and null if it can't be read. */
export function useMotoRequest(id: string | null | undefined) {
  const [request, setRequest] = useState<MotoRequestDetail | null>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase.rpc('moto_request_detail', { p_request_id: id });
    if (error) {
      // "not found" is final; anything else is a connection problem and the last answer stays.
      if (String(error.message).includes('not found')) setRequest(null);
      else setFailed(true);
      return;
    }
    setFailed(false);
    setRequest(((data as MotoRequestDetail[] | null) ?? [])[0] ?? null);
  }, [id]);

  useLive(
    load,
    id ? `moto-request-${id}` : null,
    (ch) => ch.on('postgres_changes', { event: '*', schema: 'public', table: 'moto_requests', filter: `id=eq.${id}` }, () => load()),
    5_000,
  );
  return { request, failed, reload: load };
}

/** The customer's open request, or a delivered one waiting for a rating; re-checked when the screen shows. */
export function useMyMotoRequest() {
  const [id, setId] = useState<string | null>();
  const [status, setStatus] = useState<RequestStatus | null>(null);
  // One call for the id and the status (my_moto_request_status), so Home doesn't wait for two.
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_moto_request_status');
    if (error) return;
    const row = ((data as { id: string; status: RequestStatus }[] | null) ?? [])[0] ?? null;
    setId(row?.id ?? null);
    setStatus(row?.status ?? null);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(load, 15_000);
      return () => clearInterval(timer);
    }, [load]),
  );
  return { id, status, reload: load };
}

/** Requests offered to this rider, kept live. */
export function useRiderOffers(riderId: string) {
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_request_offers');
    if (!error) setOffers((data as RequestOffer[] | null) ?? []);
  }, []);
  useLive(
    load,
    `request-offers-${riderId}`,
    (ch) => ch.on('postgres_changes', { event: '*', schema: 'public', table: 'request_offers', filter: `rider_id=eq.${riderId}` }, () => load()),
    // The live connection and push bring offers at once; this is only the backup.
    10_000,
  );
  return { offers, reload: load };
}

/** The rider's current job id (accepted or picked up), kept live. */
export function useActiveJob(riderId: string) {
  const [jobId, setJobId] = useState<string | null>();
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_active_job');
    if (!error) {
      setJobId((data as string | null) ?? null);
      markStartup('data');
    }
  }, []);
  useLive(
    load,
    `active-job-${riderId}`,
    (ch) => ch.on('postgres_changes', { event: '*', schema: 'public', table: 'moto_requests', filter: `rider_id=eq.${riderId}` }, () => load()),
    20_000,
  );
  return { jobId, reload: load };
}

export async function createMotoRequest(input: {
  pickup: { lat: number; lng: number };
  pickupLabel: string;
  /** Optional: without it the customer and rider agree the destination on the call. */
  dropoff: { lat: number; lng: number } | null;
  dropoffLabel: string;
  note: string;
}) {
  const { data, error } = await supabase.rpc('create_moto_request', {
    p_pickup_lat: input.pickup.lat,
    p_pickup_lng: input.pickup.lng,
    p_pickup_label: input.pickupLabel,
    p_dropoff_lat: input.dropoff?.lat ?? null,
    p_dropoff_lng: input.dropoff?.lng ?? null,
    p_dropoff_label: input.dropoff ? input.dropoffLabel : null,
    p_note: input.note,
  });
  if (error) throw error;
  return data as string;
}

export async function cancelMotoRequest(id: string) {
  const { error } = await supabase.rpc('cancel_moto_request', { p_request_id: id });
  if (error) throw error;
}

/** 'ok', or why not: 'taken', 'closed', 'busy'. */
export async function acceptMotoRequest(id: string) {
  const { data, error } = await supabase.rpc('accept_moto_request', { p_request_id: id });
  if (error) throw error;
  return data as 'ok' | 'taken' | 'closed' | 'busy';
}

export async function skipMotoRequest(id: string) {
  const { error } = await supabase.rpc('skip_moto_request', { p_request_id: id });
  if (error) throw error;
}

/** A request's drop-off point, or null when the customer sent just a pickup. */
export function dropoffOf(r: { dropoff_lat: number | null; dropoff_lng: number | null }) {
  return r.dropoff_lat != null && r.dropoff_lng != null ? { lat: r.dropoff_lat, lng: r.dropoff_lng } : null;
}

/**
 * Moves the rider's job on. `auto`: confirmed by the app from GPS (the database checks `at` is near the
 * stop). `distanceKm`: on delivery, the distance measured since Accept. Returns 'ok' or 'already'.
 */
export async function setRequestStatus(
  id: string,
  status: 'picked_up' | 'delivered',
  extra: { auto?: boolean; at?: { lat: number; lng: number } | null; distanceKm?: number | null } = {},
) {
  const { data, error } = await supabase.rpc('advance_job', {
    p_request_id: id,
    p_status: status,
    p_auto: extra.auto ?? false,
    p_lat: extra.at?.lat ?? null,
    p_lng: extra.at?.lng ?? null,
    p_distance_km: extra.distanceKm != null ? Math.round(extra.distanceKm * 100) / 100 : null,
  });
  if (error) throw error;
  return data as 'ok' | 'already';
}

/** No drop-off: the rider stopped away from the pickup; the customer is asked "Did it arrive?". */
export async function reportJobStop(id: string) {
  const { error } = await supabase.rpc('report_job_stop', { p_request_id: id });
  if (error) throw error;
}

/** The distance for a job that was finished without the rider's tap (the customer confirmed it). */
export async function reportJobDistance(id: string, km: number) {
  const { error } = await supabase.rpc('report_job_distance', { p_request_id: id, p_km: Math.round(km * 100) / 100 });
  if (error) throw error;
}

/** The rider's GPS points for their job (about one every 15 s). Returns how many were stored. */
export async function addJobPoints(id: string, points: { t: string; lat: number; lng: number; acc: number | null }[]) {
  const { data, error } = await supabase.rpc('add_job_points', { p_request_id: id, p_points: points });
  if (error) throw error;
  return data as number;
}

/** The customer's answer to "Did it arrive?". */
export async function confirmArrival(id: string, arrived: boolean) {
  const { data, error } = await supabase.rpc('confirm_arrival', { p_request_id: id, p_arrived: arrived });
  if (error) throw error;
  return data as 'delivered' | 'confirmed' | 'disputed' | 'noted';
}

/** Logs the rider's Call tap on the customer ("Calls from the app"). Never blocks the call. */
/** Counts the rider's Call tap: on the customer (default), the receiver or the pickup contact. */
export function logCustomerCall(requestId: string, target: 'customer' | 'receiver' | 'pickup' = 'customer') {
  supabase.rpc('log_customer_call', { p_request_id: requestId, p_target: target }).then(({ error }) => {
    if (error) console.warn('log_customer_call failed', error.message);
  });
}

export async function fetchJobSettings() {
  const { data, error } = await supabase.rpc('job_settings');
  if (error) throw error;
  return ((data as JobSettingsRow[] | null) ?? [])[0] ?? null;
}

export async function fetchHistory(before?: string | null, limit = 30) {
  const { data, error } = await supabase.rpc('my_request_history', { p_limit: limit, p_before: before ?? null });
  if (error) throw error;
  return (data as HistoryRow[] | null) ?? [];
}

export type StatsPeriod = 'month' | 'year' | 'all';

/** Start of this month / this year in local time, or null for all time. */
export function periodStart(period: StatsPeriod, now = new Date()) {
  if (period === 'all') return null;
  return period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(now.getFullYear(), 0, 1);
}

export async function fetchMyStats(period: StatsPeriod) {
  const since = periodStart(period);
  const { data, error } = await supabase.rpc('my_stats', { p_since: since ? since.toISOString() : null });
  if (error) throw error;
  return data as CustomerStats | RiderStats;
}

export async function resolveDispute(id: string) {
  const { error } = await supabase.rpc('admin_resolve_dispute', { p_request_id: id });
  if (error) throw error;
}

export type TimelineEvent = {
  id: number;
  event: string;
  actor_kind: 'customer' | 'rider' | 'auto' | 'admin' | 'system';
  actor_id: string | null;
  actor_name: string | null;
  at: string;
  rider_id: string | null;
  rider_name: string | null;
  rider_lat: number | null;
  rider_lng: number | null;
  rider_pos_at: string | null;
  details: Record<string, unknown>;
};

/** A request's audit trail (admins only). */
export async function fetchTimeline(id: string) {
  const { data, error } = await supabase.rpc('admin_request_timeline', { p_request_id: id });
  if (error) throw error;
  return (data as TimelineEvent[] | null) ?? [];
}

/** How many GPS points are stored for a job (admins only). */
export async function countJobPoints(id: string) {
  const { count, error } = await supabase.from('job_points').select('id', { count: 'exact', head: true }).eq('request_id', id);
  if (error) throw error;
  return count ?? 0;
}

/** Keep (or release) a job's GPS points past the normal retention. */
export async function keepEvidence(id: string, keep: boolean) {
  const { error } = await supabase.rpc('admin_keep_evidence', { p_request_id: id, p_keep: keep });
  if (error) throw error;
}

/** Makes the PDF audit letter; returns a link that works for 10 minutes. */
export async function createAuditLetter(id: string) {
  const { data, error } = await supabase.functions.invoke<{ url: string }>('audit-letter', { body: { requestId: id } });
  if (error || !data?.url) throw error ?? new Error('no link');
  return data.url;
}

/** "REQ-000123". */
export const requestCode = (n: number | null | undefined) => (n == null ? null : `REQ-${String(n).padStart(6, '0')}`);

export async function fetchAdminJobSettings() {
  const { data, error } = await supabase
    .from('request_settings')
    .select('stop_radius_m, stop_prompt_seconds, auto_confirm_seconds, away_m, still_seconds, snooze_seconds, point_retention_days')
    .maybeSingle<JobSettingsRow>();
  if (error) throw error;
  return data;
}

export async function saveJobSettings(s: JobSettingsRow) {
  const { error } = await supabase.rpc('admin_set_job_settings', {
    p_stop_radius_m: s.stop_radius_m,
    p_stop_prompt_seconds: s.stop_prompt_seconds,
    p_auto_confirm_seconds: s.auto_confirm_seconds,
    p_away_m: s.away_m,
    p_still_seconds: s.still_seconds,
    p_snooze_seconds: s.snooze_seconds,
    p_point_retention_days: s.point_retention_days,
  });
  if (error) throw error;
}

export async function rateMotoRequest(id: string, stars: number | null) {
  const { error } = await supabase.rpc('rate_request', { p_request_id: id, p_stars: stars });
  if (error) throw error;
}

export async function fetchAdminRequests(limit = 100) {
  const { data, error } = await supabase.rpc('admin_requests', { p_limit: limit });
  if (error) throw error;
  return (data as AdminRequestRow[] | null) ?? [];
}

export async function fetchRequestStats(since: Date) {
  const { data, error } = await supabase.rpc('admin_request_stats', { p_since: since.toISOString() });
  if (error) throw error;
  return ((data as RequestStats[] | null) ?? [])[0] ?? null;
}

export async function fetchRequestSettings() {
  const { data, error } = await supabase
    .from('request_settings')
    .select('first_radius_km, second_radius_km, riders_per_wave, wave_seconds, expire_seconds')
    .maybeSingle<RequestSettings>();
  if (error) throw error;
  return data;
}

export async function saveRequestSettings(s: RequestSettings) {
  const { error } = await supabase.rpc('admin_set_request_settings', {
    p_first_radius_km: s.first_radius_km,
    p_second_radius_km: s.second_radius_km,
    p_riders_per_wave: s.riders_per_wave,
    p_wave_seconds: s.wave_seconds,
    p_expire_seconds: s.expire_seconds,
  });
  if (error) throw error;
}

/** Average seconds from sending to a rider accepting, over the last 7 days; null with fewer than 3. */
export async function fetchAvgAcceptSeconds() {
  const { data, error } = await supabase.rpc('avg_accept_seconds');
  if (error) throw error;
  return (data as number | null) ?? null;
}

/** Optional contacts on a request: at the pickup (e.g. the shop) and at the drop-off (the receiver). */
export type ContactKind = 'pickup' | 'dropoff';
export type Contact = { kind: ContactKind; name: string | null; phone: string | null; added_at: string; updated_at: string };
/** The drop-off contact. */
export type Receiver = Contact;
export type Contacts = { pickup: Contact | null; dropoff: Contact | null };

/** Sets one contact on your own open request; both empty removes it. `phone` is the local 9 digits. */
export async function setRequestContact(requestId: string, kind: ContactKind, name: string, phone: string) {
  const { error } = await supabase.rpc('set_request_contact', { p_request_id: requestId, p_kind: kind, p_name: name, p_phone: phone });
  if (error) throw error;
}

/** Both contacts, for the customer, the rider during the job, or admins (empty for anyone else). */
export async function fetchContacts(requestId: string): Promise<Contacts> {
  const { data, error } = await supabase.rpc('request_contacts', { p_request_id: requestId });
  if (error) throw error;
  const rows = (data as Contact[] | null) ?? [];
  return { pickup: rows.find((c) => c.kind === 'pickup') ?? null, dropoff: rows.find((c) => c.kind === 'dropoff') ?? null };
}
