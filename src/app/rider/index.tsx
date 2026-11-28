import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Notice } from '@/components/kit';
import { ActiveJob } from '@/components/rider/active-job';
import { RiderHomeView } from '@/components/rider-home';
import { RiderMembershipCard } from '@/components/rider-membership-card';
import { useAuth } from '@/lib/auth';
import { formatPhone } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import { fetchMyStats } from '@/lib/requests';
import { needsPayment, useMyMembership } from '@/lib/membership';
import { riderCode, shownRating } from '@/lib/rider';
import { useAvailability } from '@/lib/rider-availability-context';
import { BUSY_MINUTES } from '@/hooks/use-rider-availability';
import { useRiderRequests } from '@/lib/rider-requests-context';
import { ACTIVE_CITY, inCity } from '@/lib/service-area';
import { supabase } from '@/lib/supabase';
import { useUnread } from '@/lib/unread';

/** Midnight at the start of the day `daysAgo` days before today, in local time. */
function dayStart(daysAgo: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
}

type CallRow = { created_at: string };

/** Call taps today and in the last 7 days. A tap is someone pressing Call on this rider; it doesn't show whether the call connected. */
function summarize(rows: CallRow[]) {
  const weekStart = dayStart(6);
  const today = dayStart(0);
  const recent = rows.map((r) => new Date(r.created_at)).filter((d) => d >= weekStart);
  // Oldest day first: was there a call tap that day?
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = dayStart(6 - i);
    const to = dayStart(5 - i);
    return recent.some((d) => d >= from && d < to);
  });
  return { today: recent.filter((d) => d >= today).length, week: recent.length, days };
}

/** Re-renders every `ms` so countdowns stay current. The clock is read in the timer, not during render. */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

const ERRORS: Record<'noLocation' | 'saveFailed' | 'endedElsewhere', TKey> = {
  noLocation: 'rider.needLocation',
  saveFailed: 'rider.saveFailed',
  endedElsewhere: 'rider.endedElsewhere',
};

export default function RiderHome() {
  const { t, locale } = useI18n();
  const { profile, application } = useAuth();
  const { online, busy, busyUntil, pending, coords, locationFresh, connected, error, controller } = useAvailability();
  // A job from "Request a moto" comes first, and makes the rider busy until delivered.
  const { jobId } = useRiderRequests();
  const [calls, setCalls] = useState<CallRow[]>();
  const [rating, setRating] = useState<string | null | undefined>();
  const [statsFailed, setStatsFailed] = useState(false);
  // Deliveries this month (my_stats), for the figures row.
  const [delivered, setDelivered] = useState<number | null>();
  const now = useNow(30_000);
  const unread = useUnread();
  // While paid membership is on, an expired or unpaid rider can't go online (the database refuses it too).
  const { membership, reload: reloadMembership } = useMyMembership();
  const blocked = needsPayment(membership?.status);
  const stats = useMemo(() => (calls ? summarize(calls) : null), [calls]);
  const riderId = profile!.id;

  // Call taps on this rider (riders can read their own) for the week and today; the rating is one current
  // rating per customer, from my_rating(); deliveries this month from my_stats().
  const loadStats = useCallback(async () => {
    const since = new Date(Date.now() - 8 * 86_400_000).toISOString();
    const [taps, mine, month] = await Promise.all([
      supabase.from('calls').select('created_at').eq('rider_id', riderId).gte('created_at', since),
      supabase.rpc('my_rating'),
      fetchMyStats('month').catch(() => null),
    ]);
    setDelivered((prev) => (month?.role === 'rider' ? month.delivered : prev === undefined ? null : prev));
    if (!taps.error) setCalls((taps.data as CallRow[] | null) ?? []);
    if (!mine.error) {
      // "New" until the rider has enough ratings (lib/estimates.ts).
      const row = (mine.data as { rating: number | null; rating_count: number }[] | null)?.[0];
      setRating(shownRating(row?.rating, row?.rating_count));
    }
    setStatsFailed(!!(taps.error || mine.error));
  }, [riderId]);

  useEffect(() => {
    // Call-tap figures aren't needed to start: they load 2 s after the screen.
    const first = setTimeout(loadStats, 2_000);
    const timer = setInterval(loadStats, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [loadStats]);

  const state: 'offline' | 'available' | 'busy' | 'job' = jobId ? 'job' : busy ? 'busy' : online ? 'available' : 'offline';
  const minutesLeft = busy && busyUntil ? Math.max(1, Math.ceil((new Date(busyUntil).getTime() - now) / 60_000)) : 0;
  const busyFraction = busy && busyUntil ? Math.min(1, Math.max(0, (new Date(busyUntil).getTime() - now) / (BUSY_MINUTES * 60_000))) : 1;
  const untilTime = busyUntil ? new Date(busyUntil).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '';
  const look = {
    offline: { title: t('rider.offlineTitle'), body: t('rx.offlineBody') },
    available: { title: t('rx.available'), body: t('rx.availableBody', { phone: formatPhone(profile!.phone) }) },
    busy: { title: t('rx.busyLeft', { n: minutesLeft }), body: t('rx.busyBody', { time: untilTime }) },
    job: { title: t('rq.onJob'), body: t('rq.onJobBody') },
  }[state];
  const saving = pending === 'online' ? t('rider.goingOnline') : pending ? t('common.saving') : null;
  const code = riderCode(application?.rider_number);

  const notices = (
    <>
      <RiderMembershipCard membership={membership} />
      {error && !(blocked && error === 'saveFailed') ? <Notice icon="attention" tone="danger" title={t(ERRORS[error])} /> : null}
      {online && connected === false ? <Notice icon="offline" title={t('rider.connectionLost')} body={t('rx.connectionBody')} /> : null}
      {online && connected !== false && locationFresh === false ? <Notice icon="locationOff" title={t('rider.locationStale')} body={t('rx.locationBody')} /> : null}
      {online && coords && !inCity(coords) ? (
        <Notice icon="pin" title={t('area.outsideRider', { city: t(`city.${ACTIVE_CITY.id}` as TKey) })} />
      ) : null}
      {online ? <Notice icon="info" tone="info" title={t('rx.keepOpenTitle')} body={t('rx.keepOpenBody')} /> : null}
      {!profile!.photo_path ? (
        <Notice icon="camera" tone="info" title={t('rider.addPhotoTitle')} body={t('rider.addPhotoBody')} action={{ label: t('rider.addPhoto'), onPress: () => router.navigate('/rider/account') }} />
      ) : null}
    </>
  );

  return (
    <RiderHomeView
      name={profile!.full_name}
      photoPath={profile!.photo_path}
      code={code}
      plate={application?.plate ?? null}
      state={state}
      title={look.title}
      body={look.body}
      pending={pending}
      blocked={blocked}
      footnote={saving ?? (membership?.status === 'active' ? t('mem.activeLine', { n: membership.days_left ?? 0 }) : null)}
      deliveries={delivered}
      district={application?.district ?? profile!.district ?? null}
      minutesLeft={minutesLeft}
      busyFraction={busyFraction}
      week={stats ? stats.days : statsFailed ? null : undefined}
      callsToday={stats ? stats.today : statsFailed ? null : undefined}
      rating={rating === undefined ? (statsFailed ? null : undefined) : (rating ?? t('rating.new'))}
      membership={
        !membership
          ? null
          : membership.status === 'free'
            ? { label: t('mem.free'), tone: 'muted' }
            : membership.status === 'active'
            ? { label: t('rx.memActive'), tone: 'success' }
            : membership.status === 'expiring'
              ? { label: t('rx.memExpiring'), tone: 'warning' }
              : { label: t('rx.memDue'), tone: 'warning' }
      }
      job={jobId ? <ActiveJob /> : null}
      notices={notices}
      // Afterwards re-check the membership: if the database refused, the screen explains why.
      onGoOnline={() => controller.goOnline().then(reloadMembership)}
      onGoOffline={() => controller.goOffline()}
      onBusy={() => controller.setBusy(true)}
      onFree={() => controller.setBusy(false)}
      onDeliveries={() => router.navigate('/rider/history')}
      onStats={() => router.push('/rider/stats')}
      onAccount={() => router.navigate('/rider/account')}
      onMembership={() => router.push('/rider/membership')}
      unreadNotifications={unread.notifications}
      unreadMessages={unread.messages}
      onNotifications={() => router.push('/rider/notifications')}
      onContact={() => router.push('/rider/messages')}
    />
  );
}
