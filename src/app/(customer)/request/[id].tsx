import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { AdminButton, AdminIcon, AdminScreen, DetailBar, EmptyNote, FieldLabel, IconButton, Notice, Panel, SectionTitle } from '@/components/kit';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { RiderAvatar } from '@/components/rider-avatar';
import { LinkButton, Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { plainText, smsUrl, whatsappUrl } from '@/lib/notify';
import { callRider } from '@/lib/call';
import { formatPhone, minutesAway } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import {
  fetchContacts,
  type Contacts,
  cancelMotoRequest,
  clock,
  confirmArrival,
  dropoffOf,
  kmBetween,
  rateMotoRequest,
  requestCode,
  requestErrorKey,
  shortKm,
  useMotoRequest,
  useTicker,
} from '@/lib/requests';
import { ratingLabel, riderCode } from '@/lib/rider';
import { supabase } from '@/lib/supabase';
import type { MotoRequestDetail, NearbyRider } from '@/lib/types';

/** The customer's request, live: searching, no one accepted, rider on the way, delivered (rate), cancelled. */
export default function RequestScreen() {
  // `contacts=failed`: the request was sent but a contact couldn't be saved (`receiver=failed`: older builds).
  const { id, receiver, contacts } = useLocalSearchParams<{ id: string; receiver?: string; contacts?: string }>();
  const theme = useTheme();
  const { t } = useI18n();
  const { request, failed, reload } = useMotoRequest(id);

  const title =
    request?.status === 'searching'
      ? t('rq.findingTitle')
      : request?.status === 'accepted'
        ? t('rq.comingTitle')
        : request?.status === 'picked_up'
          ? t('rq.pickedTitle')
          : request?.status === 'delivered'
            ? t('rq.deliveredTitle')
            : t('rq.title');

  const live = request && (['searching', 'accepted', 'picked_up', 'delivered'] as const).find((x) => x === request.status);
  const statusText = live ? t(STATUS_TEXT[live]) : null;

  return (
    <AdminScreen header={<DetailBar title={(request && requestCode(request.number)) || t('rq.title')} />}>
      {request ? (
        <View style={styles.head}>
          {statusText ? <FieldLabel text={statusText} color={theme.primaryText} /> : null}
          <Txt style={styles.title} accessibilityRole="header">
            {title}
          </Txt>
        </View>
      ) : null}
      {live ? <Steps status={live} /> : null}
      {failed ? <Notice icon="offline" title={t('cx.offlineTitle')} body={t('rq.reconnecting')} /> : null}
      {receiver === 'failed' || contacts === 'failed' ? <Notice icon="attention" title={t('rq.contactsFailed')} /> : null}
      {request === undefined ? (
        <ActivityIndicator style={{ marginTop: Spacing.five }} />
      ) : request === null ? (
        <Panel>
          <EmptyNote icon="attention" title={t('rq.notFound')} />
          <AdminButton title={t('rq.close')} kind="outline" onPress={() => router.navigate('/')} />
        </Panel>
      ) : request.status === 'searching' ? (
        <Searching request={request} />
      ) : request.status === 'expired' ? (
        <Expired request={request} />
      ) : request.status === 'cancelled' ? (
        <Panel>
          <EmptyNote icon="cross" title={t('rq.cancelledTitle')} body={t('rq.cancelledBody')} />
          <AdminButton title={t('rq.close')} kind="outline" onPress={() => router.navigate('/')} />
        </Panel>
      ) : (
        <Job request={request} reload={reload} />
      )}
    </AdminScreen>
  );
}

/** The small status line above the title. */
const STATUS_TEXT: Record<'searching' | 'accepted' | 'picked_up' | 'delivered', TKey> = {
  searching: 'hm.sSearching',
  accepted: 'hm.sComing',
  picked_up: 'rq.sPicked',
  delivered: 'rq.sDelivered',
};

function useCancel(request: MotoRequestDetail) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<TKey | null>(null);
  async function cancel() {
    if (!confirming) return setConfirming(true);
    setBusy(true);
    try {
      await cancelMotoRequest(request.id);
    } catch (e) {
      setError(requestErrorKey(e));
    }
    setBusy(false);
    setConfirming(false);
  }
  return { cancel, busy, confirming, setConfirming, error };
}

/** Waves going out, with the time left. */
function Searching({ request }: { request: MotoRequestDetail }) {
  const theme = useTheme();
  const { t } = useI18n();
  const now = useTicker(1000);
  const left = (new Date(request.expires_at).getTime() - now) / 1000;
  const { cancel, busy, confirming, setConfirming, error } = useCancel(request);

  return (
    <>
      <Panel>
        <View style={styles.rings} accessible accessibilityLabel={t('rq.asking')}>
          <View style={[styles.ring, { width: 150, height: 150, borderColor: theme.primary, opacity: 0.15 }]} />
          <View style={[styles.ring, { width: 110, height: 110, borderColor: theme.primary, opacity: request.wave >= 2 ? 0.45 : 0.2 }]} />
          <View style={[styles.ring, { width: 72, height: 72, borderColor: theme.primary, opacity: 0.6 }]} />
          <View style={[styles.core, { backgroundColor: theme.primary }]}>
            <ActivityIndicator color={theme.onPrimary} />
          </View>
        </View>
        <Txt style={styles.big} accessibilityLiveRegion="polite">
          {request.offered_count > 0 ? t('rq.asking') : t('rq.lookingWider')}
        </Txt>
        <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]}>
          {t('rq.timeLeft', { time: clock(left) })}
        </Txt>
      </Panel>

      <Panel>
        <WaveLine n={1} on text={request.wave1_count > 0 ? t('rq.wave1', { n: request.wave1_count }) : t('rq.wave1None')} done />
        <WaveLine
          n={2}
          on={request.wave >= 2}
          text={request.wave >= 2 ? t('rq.wave2', { n: request.wave2_count }) : t('rq.wave2Soon')}
          done={request.wave >= 2}
        />
        <WaveLine n={3} on={false} text={t('rq.waveEnd')} done={false} />
      </Panel>

      <Stops request={request} />
      {error ? <Notice icon="attention" tone="danger" title={t(error)} /> : null}
      {confirming ? <Notice icon="attention" title={t('rq.cancelConfirm')} action={{ label: t('rq.keepIt'), onPress: () => setConfirming(false) }} /> : null}
      <AdminButton title={confirming ? t('rq.cancelYes') : t('rq.cancel')} kind={confirming ? 'danger' : 'outline'} onPress={cancel} loading={busy} />
    </>
  );
}

function WaveLine({ n, on, text, done }: { n: number; on: boolean; text: string; done: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.wave}>
      <View style={[styles.waveNum, { backgroundColor: on ? theme.primary : theme.surfaceMuted }]}>
        <Txt style={[styles.waveNumText, { color: on ? theme.onPrimary : theme.textSecondary }]}>{n === 3 ? '–' : n}</Txt>
      </View>
      <Txt style={[styles.waveText, !on && { color: theme.textSecondary }]}>{text}</Txt>
      {done ? <Txt style={{ color: theme.success }}>✓</Txt> : null}
    </View>
  );
}

/** Nobody accepted in time: the nearby riders to call, and try again. */
function Expired({ request }: { request: MotoRequestDetail }) {
  const theme = useTheme();
  const { t } = useI18n();
  const [riders, setRiders] = useState<NearbyRider[]>();
  useEffect(() => {
    let active = true;
    supabase.rpc('nearby_riders', { p_lat: request.pickup_lat, p_lng: request.pickup_lng, p_area: null }).then(({ data }) => {
      if (active) setRiders(((data as NearbyRider[] | null) ?? []).slice(0, 8));
    });
    return () => {
      active = false;
    };
  }, [request.pickup_lat, request.pickup_lng]);

  return (
    <>
      <Notice icon="clock" title={t('rq.noneTitle')} body={t('rq.noneBody')} />
      <SectionTitle title={t('rq.callInstead')} />
      <Panel padded={false}>
        {riders === undefined ? (
          <ActivityIndicator style={{ margin: Spacing.three }} />
        ) : riders.length === 0 ? (
          <View style={{ padding: Spacing.three }}>
            <EmptyNote icon="riders" title={t('home.noRiders')} body={t('cx.noRidersBody')} />
          </View>
        ) : (
          riders.map((r, i) => (
            <View key={r.id} style={[styles.riderRow, i < riders.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
              <RiderAvatar name={r.full_name} photoPath={r.photo_path} size={42} round />
              <View style={{ flex: 1, gap: 1 }}>
                <Txt style={styles.name} numberOfLines={1}>
                  {r.full_name}
                </Txt>
                <Txt variant="muted" style={styles.small} numberOfLines={1}>
                  {[riderCode(r.rider_number), ratingLabel(r.rating) ? `★ ${ratingLabel(r.rating)}` : t('rating.new'), shortKm(r.distance_km)].filter(Boolean).join(' · ')}
                </Txt>
              </View>
              {r.phone ? (
                <IconButton icon="phone" label={t('home.callName', { name: r.full_name })} onPress={() => callRider(r.id, r.phone!)} color={theme.accentText} style={{ borderColor: theme.accent }} />
              ) : null}
            </View>
          ))
        )}
      </Panel>
      <AdminButton title={t('rq.tryAgain')} kind="accent" icon="delivery" onPress={() => router.replace('/request/new')} />
      <AdminButton title={t('rq.close')} kind="outline" onPress={() => router.navigate('/')} />
    </>
  );
}

/** Accepted, picked up or delivered: the rider, their position, the steps; rating after delivery. */
function Job({ request, reload }: { request: MotoRequestDetail; reload: () => void }) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const { cancel, busy, confirming, setConfirming, error } = useCancel(request);
  const riderAt = request.rider_lat != null && request.rider_lng != null ? { lat: request.rider_lat, lng: request.rider_lng } : null;
  const dropoff = dropoffOf(request);
  // Without a drop-off there's no ETA after pickup: the destination was agreed on the call.
  const target = request.status === 'accepted' ? { lat: request.pickup_lat, lng: request.pickup_lng } : dropoff;
  const minutes = riderAt && target && request.status !== 'delivered' ? minutesAway(kmBetween(riderAt, target)) : null;
  // After delivery: "Did it arrive?" first (within 3 days, once), then the rating.
  const askArrival =
    request.status === 'delivered' && !request.customer_confirmed_at && !request.customer_disputed_at && request.can_rate;
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : null);

  const mapData = useMemo<LiveMapData>(
    () => ({
      me: null,
      riders: riderAt ? [{ id: 'rider', lat: riderAt.lat, lng: riderAt.lng, title: request.rider_name ?? '', subtitle: riderCode(request.rider_number)?.replace(/[⁦⁩]/g, '') }] : [],
      pickup: { lat: request.pickup_lat, lng: request.pickup_lng },
      dropoff,
      selected: 'rider',
    }),
    // Re-centre only when the rider's position or the job step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [riderAt?.lat, riderAt?.lng, request.status],
  );
  const rating = ratingLabel(request.rider_rating);

  return (
    <>
      {request.status !== 'delivered' ? (
        <Panel padded={false}>
          <LiveMap data={mapData} height={220} rounded={false} />
        </Panel>
      ) : null}

      <Panel style={styles.riderCard}>
        <View style={styles.riderHead}>
          <RiderAvatar name={request.rider_name ?? '?'} photoPath={request.rider_photo_path} size={56} highlight />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={styles.riderName} numberOfLines={1}>
              {request.rider_name}
            </Txt>
            <Txt variant="muted" style={styles.small} numberOfLines={1}>
              {[riderCode(request.rider_number), request.rider_plate].filter(Boolean).join(' · ')}
            </Txt>
            <Txt variant="muted" style={styles.small}>
              {rating ? `★ ${rating} (${request.rider_rating_count})` : t('rating.new')}
              {minutes != null ? ` · ${t('cx.eta', { n: minutes })}` : ''}
            </Txt>
          </View>
          {request.rider_phone && request.status !== 'delivered' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.callName', { name: request.rider_name ?? '' })}
              onPress={() => callRider(request.rider_id!, request.rider_phone!)}
              style={({ pressed }) => [styles.callRound, { backgroundColor: theme.primary, opacity: pressed ? 0.85 : 1 }]}>
              <AdminIcon name="phone" size={22} color={theme.onPrimary} />
            </Pressable>
          ) : null}
        </View>
        {riderAt == null && request.status !== 'delivered' ? (
          <Txt variant="muted" style={styles.small}>
            {t('rq.noRiderPosition')}
          </Txt>
        ) : null}
      </Panel>

      <Panel>
        <Txt variant="muted" style={styles.small}>
          {[
            request.accepted_at && `${t('rq.sAccepted')} ${time(request.accepted_at)}`,
            request.picked_up_at && `${t('rq.sPicked')} ${time(request.picked_up_at)}`,
            request.delivered_at && `${t('rq.sDelivered')} ${time(request.delivered_at)}`,
            request.picked_up_by === 'auto' || request.delivered_by === 'auto' ? t('rq.autoMarked') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      </Panel>

      <Stops request={request} />

      {request.status === 'picked_up' && !dropoff ? <ArrivedNoDropoff request={request} reload={reload} /> : null}
      {askArrival ? <DidItArrive request={request} reload={reload} /> : null}
      {request.status === 'delivered' && !askArrival ? (
        <>
          {request.customer_disputed_at ? <Notice icon="attention" title={t('rq.disputedTitle')} body={t('rq.disputedBody')} /> : null}
          <RateDelivery request={request} />
        </>
      ) : null}

      {request.status === 'accepted' ? (
        <>
          {error ? <Notice icon="attention" tone="danger" title={t(error)} /> : null}
          {confirming ? (
            <Notice icon="attention" title={t('rq.cancelConfirmRider')} action={{ label: t('rq.keepIt'), onPress: () => setConfirming(false) }} />
          ) : null}
          <AdminButton title={confirming ? t('rq.cancelYes') : t('rq.cancel')} kind={confirming ? 'danger' : 'outline'} onPress={cancel} loading={busy} />
        </>
      ) : request.status === 'picked_up' && dropoff ? (
        <Txt variant="muted" style={styles.small}>
          {t('rq.pickedHint')}
        </Txt>
      ) : null}
    </>
  );
}

/** Sent → Accepted → Picked up → Delivered, as four bars: orange up to the current step. */
function Steps({ status }: { status: 'searching' | 'accepted' | 'picked_up' | 'delivered' }) {
  const theme = useTheme();
  const { t } = useI18n();
  const reached = { searching: 1, accepted: 2, picked_up: 3, delivered: 4 }[status];
  const labels: TKey[] = ['hm.stepSent', 'rq.sAccepted', 'rq.sPicked', 'rq.sDelivered'];
  return (
    <View style={styles.steps} accessible accessibilityLabel={labels.slice(0, reached).map((k) => t(k)).join(', ')}>
      {labels.map((k, i) => (
        <View key={k} style={styles.step}>
          <View style={[styles.stepBar, { backgroundColor: i < reached ? theme.primary : theme.sand }]} />
          <Txt style={[styles.stepText, { color: i < reached ? theme.text : theme.textSecondary }, i === reached - 1 && { fontWeight: '700' }]} numberOfLines={1}>
            {t(k)}
          </Txt>
        </View>
      ))}
    </View>
  );
}

function Stops({ request }: { request: MotoRequestDetail }) {
  const theme = useTheme();
  const { t } = useI18n();
  const dropoff = dropoffOf(request);
  const trip = dropoff ? shortKm(kmBetween({ lat: request.pickup_lat, lng: request.pickup_lng }, dropoff)) : null;
  return (
    <Panel>
      <View style={styles.stopRow}>
        <View style={styles.rail}>
          <View style={[styles.dot, { backgroundColor: theme.primary }]} />
          <View style={[styles.railLine, { backgroundColor: theme.sand2 }]} />
        </View>
        <View style={styles.stopBody}>
          <FieldLabel text={t('rq.pickup')} />
          <Txt style={styles.stopText} numberOfLines={2}>
            {request.pickup_label || t('rq.pickup')}
          </Txt>
        </View>
      </View>
      <View style={styles.stopRow}>
        <View style={styles.rail}>
          <View style={[styles.square, { backgroundColor: theme.text }]} />
        </View>
        <View style={styles.stopBody}>
          <FieldLabel text={trip ? `${t('rq.dropoff')} · ${trip}` : t('rq.dropoff')} />
          <Txt style={[styles.stopText, !dropoff && { color: theme.textSecondary, fontWeight: '400' }]} numberOfLines={2}>
            {dropoff ? request.dropoff_label || t('rq.dropoff') : t('rq.noDropoffCustomer')}
          </Txt>
        </View>
      </View>
      {request.note ? (
        <Txt variant="muted" style={styles.small}>
          “{request.note}”
        </Txt>
      ) : null}
      <ContactsBlock request={request} />
    </Panel>
  );
}

/**
 * The contacts the customer added (pickup contact, receiver). Once a rider has accepted, "Notify receiver"
 * opens WhatsApp (or the SMS app) with a ready-written message: who is sending, and the rider's name,
 * number and phone. Free: it's the customer's own WhatsApp/SMS, nothing is sent by Jareeye.
 */
function ContactsBlock({ request }: { request: MotoRequestDetail }) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [loaded, setLoaded] = useState<{ id: string; contacts: Contacts } | null>(null);
  useEffect(() => {
    let active = true;
    const id = request.id;
    fetchContacts(id)
      .then((c) => {
        if (active) setLoaded({ id, contacts: c });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [request.id]);
  const c = loaded?.id === request.id ? loaded.contacts : null;
  if (!c || (!c.pickup && !c.dropoff)) return null;
  const line = (x: Contacts['pickup']) => [x?.name, formatPhone(x?.phone)].filter(Boolean).join(' · ');
  const receiverPhone = c.dropoff?.phone ?? null;
  const canNotify = !!receiverPhone && !!request.rider_name && (request.status === 'accepted' || request.status === 'picked_up');
  const message = canNotify
    ? t('rq.notifyText', {
        name: c.dropoff?.name ? ` ${c.dropoff.name}` : '',
        sender: profile?.full_name ?? 'Jareeye',
        rider: request.rider_name ?? '',
        code: plainText(riderCode(request.rider_number) ?? ''),
        phone: request.rider_phone ? `+${request.rider_phone.replace(/\D/g, '')}` : '',
      })
    : '';
  return (
    <>
      {c.pickup ? (
        <Txt variant="muted" style={styles.small}>
          {`${t('rq.pickupContact')}: ${line(c.pickup)}`}
        </Txt>
      ) : null}
      {c.dropoff ? (
        <Txt variant="muted" style={styles.small}>
          {`${t('rq.receiver')}: ${line(c.dropoff)}`}
        </Txt>
      ) : null}
      {canNotify ? (
        <>
          <AdminButton title={t('rq.notifyReceiver')} kind="dark" icon="phone" onPress={() => Linking.openURL(whatsappUrl(receiverPhone!, message))} />
          <LinkButton title={t('rq.notifySms')} onPress={() => Linking.openURL(smsUrl(receiverPhone!, message, Platform.OS))} />
        </>
      ) : null}
    </>
  );
}


/** No drop-off, picked up: the customer says when it arrived (the rider's app asks them when the rider stops). */
function ArrivedNoDropoff({ request, reload }: { request: MotoRequestDetail; reload: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notYet, setNotYet] = useState<string | null>(null);
  // "Not yet" hides the question until the rider's app asks again (it asks once per stop).
  if (notYet && notYet === request.arrival_asked_at) {
    return (
      <Txt variant="muted" style={styles.small}>
        {t('rq.arrivedLater')}
      </Txt>
    );
  }

  async function yes() {
    setBusy(true);
    setFailed(false);
    try {
      await confirmArrival(request.id, true);
      reload();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <Panel>
      <Txt style={styles.big}>{t('rq.arrivedQ')}</Txt>
      <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]}>
        {request.arrival_asked_at ? t('rq.arrivedStopped') : t('rq.arrivedWhen')}
      </Txt>
      {failed ? <Notice icon="attention" tone="danger" title={t('rq.errFailed')} /> : null}
      <AdminButton title={t('rq.arrivedYes')} kind="accent" icon="check" onPress={yes} loading={busy} />
      {request.arrival_asked_at ? <LinkButton title={t('rq.arrivedNotYet')} onPress={() => setNotYet(request.arrival_asked_at)} /> : null}
    </Panel>
  );
}

/** Delivered: "Did it arrive?" Yes / No. No flags the request for the Jareeye team. */
function DidItArrive({ request, reload }: { request: MotoRequestDetail; reload: () => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [failed, setFailed] = useState(false);

  async function answer(arrived: boolean) {
    setBusy(arrived ? 'yes' : 'no');
    setFailed(false);
    try {
      await confirmArrival(request.id, arrived);
      reload();
    } catch {
      setFailed(true);
    }
    setBusy(null);
  }

  return (
    <Panel>
      <Txt style={styles.big}>{t('rq.arrivedQ')}</Txt>
      <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]}>
        {request.delivered_by === 'auto' ? t('rq.arrivedAutoBody') : t('rq.arrivedBody')}
      </Txt>
      {failed ? <Notice icon="attention" tone="danger" title={t('rq.errFailed')} /> : null}
      <View style={styles.answerRow}>
        <AdminButton title={t('rq.answerNo')} kind="danger" onPress={() => answer(false)} loading={busy === 'no'} disabled={busy != null} style={{ flex: 1 }} />
        <AdminButton title={t('rq.answerYes')} kind="accent" icon="check" onPress={() => answer(true)} loading={busy === 'yes'} disabled={busy != null} style={{ flex: 1.4 }} />
      </View>
    </Panel>
  );
}

function RateDelivery({ request }: { request: MotoRequestDetail }) {
  const theme = useTheme();
  const { t } = useI18n();
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<'rated' | 'skipped' | null>(request.rated_at ? 'skipped' : null);

  async function answer(stars: number | null) {
    setSending(true);
    try {
      await rateMotoRequest(request.id, stars);
      setDone(stars ? 'rated' : 'skipped');
    } catch {
      // The request may have been rated from another phone; either way the question is answered.
      setDone('skipped');
    }
    setSending(false);
  }

  if (done || !request.can_rate) {
    return (
      <>
        {done === 'rated' ? <Notice icon="check" tone="info" title={t('rate.thanks')} /> : null}
        <AdminButton title={t('rq.done')} onPress={() => router.navigate('/')} />
      </>
    );
  }
  return (
    <Panel>
      <Txt style={styles.big}>{t('rate.title', { name: request.rider_name ?? '' })}</Txt>
      <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]}>
        {t('rate.sub')}
      </Txt>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => answer(n)}
            disabled={sending}
            accessibilityRole="button"
            accessibilityLabel={t('rate.stars', { n })}
            hitSlop={6}
            style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
            <Txt style={[styles.star, { color: theme.primary }]}>★</Txt>
          </Pressable>
        ))}
      </View>
      <LinkButton title={t('rate.skip')} onPress={() => answer(null)} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  head: { gap: 4, marginTop: Spacing.one },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  rings: { height: 160, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderRadius: 999, borderWidth: 2 },
  core: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  small: { fontSize: 13, lineHeight: 18 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 28 },
  waveNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  waveNumText: { fontSize: 12, fontWeight: '700' },
  waveText: { flex: 1, fontSize: 14, lineHeight: 19 },
  riderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  riderCard: { padding: Spacing.four - 4, borderRadius: Radius.large },
  riderHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  riderName: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  callRound: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, gap: 6 },
  stepBar: { height: 6, borderRadius: 3 },
  stepText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  stopRow: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.three - 4 },
  rail: { width: 14, alignItems: 'center', paddingTop: 4 },
  railLine: { width: 2, flex: 1, marginTop: 4, borderRadius: 1 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  square: { width: 12, height: 12, borderRadius: 2, marginTop: 1 },
  stopBody: { flex: 1, gap: 2, paddingBottom: Spacing.two },
  stopText: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.three },
  answerRow: { flexDirection: 'row', gap: Spacing.two },
  star: { fontSize: 40, lineHeight: 48, minWidth: 48, textAlign: 'center' },
});
