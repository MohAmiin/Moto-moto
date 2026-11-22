import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, StyleSheet, View } from 'react-native';

import { AdminButton, AdminScreen, Badge, DetailBar, InfoLine, Notice, Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatPhone } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import {
  countJobPoints,
  fetchContacts,
  type Contacts,
  createAuditLetter,
  dropoffOf,
  fetchTimeline,
  keepEvidence,
  requestCode,
  resolveDispute,
  shortKm,
  useMotoRequest,
  type TimelineEvent,
} from '@/lib/requests';
import { riderCode } from '@/lib/rider';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/dates';

const EVENT: Record<string, TKey> = {
  requested: 'au.requested',
  offered: 'au.offered',
  skipped: 'au.skipped',
  accepted: 'au.accepted',
  picked_up: 'au.pickedUp',
  delivered: 'au.delivered',
  cancelled: 'au.cancelled',
  expired: 'au.expired',
  rider_stopped: 'au.riderStopped',
  arrival_yes: 'au.arrivalYes',
  arrival_no: 'au.arrivalNo',
  rated: 'au.rated',
  rating_skipped: 'au.ratingSkipped',
  call_customer: 'au.callCustomer',
  call_receiver: 'au.callReceiver',
  receiver_added: 'au.receiverAdded',
  receiver_changed: 'au.receiverChanged',
  receiver_removed: 'au.receiverRemoved',
  call_pickup_contact: 'au.callPickupContact',
  review_flagged: 'au.reviewFlagged',
  pickup_contact_added: 'au.pickupContactAdded',
  pickup_contact_changed: 'au.pickupContactChanged',
  pickup_contact_removed: 'au.pickupContactRemoved',
  call_rider: 'au.callRider',
  distance_recorded: 'au.distance',
  dispute_resolved: 'au.resolved',
  evidence_kept: 'au.evidenceKept',
  evidence_released: 'au.evidenceReleased',
  letter_created: 'au.letter',
  customer_account_deleted: 'au.customerDeleted',
  rider_account_deleted: 'au.riderDeleted',
};
const BY: Record<TimelineEvent['actor_kind'], TKey> = {
  customer: 'au.byCustomer',
  rider: 'au.byRider',
  auto: 'au.byAuto',
  admin: 'au.byAdmin',
  system: 'au.bySystem',
};

/**
 * One request for admins: people, trip, the customer's answer, the full audit timeline, and the
 * actions: resolve a "didn't arrive" flag, keep/release the GPS evidence, create the PDF audit letter.
 */
export default function AdminRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { t, locale } = useI18n();
  const { request, reload } = useMotoRequest(id);
  const [events, setEvents] = useState<TimelineEvent[]>();
  const [points, setPoints] = useState<number | null>(null);
  const [contacts, setContacts] = useState<Contacts | null>(null);
  // Flagged for review by Jareeye (emergency disable), with the reason.
  const [flag, setFlag] = useState<{ review_flagged_at: string | null; review_reason: string | null } | null>(null);
  const [busy, setBusy] = useState<'resolve' | 'keep' | 'letter' | null>(null);
  const [message, setMessage] = useState<{ key: TKey; error: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadAudit = useCallback(async () => {
    if (!id) return;
    try {
      const [list, n, r] = await Promise.all([fetchTimeline(id), countJobPoints(id), fetchContacts(id).catch(() => null)]);
      setEvents(list);
      setPoints(n);
      setContacts(r);
      const f = await supabase.rpc('admin_request_flag', { p_request_id: id });
      if (!f.error) setFlag(((f.data as { review_flagged_at: string | null; review_reason: string | null }[] | null) ?? [])[0] ?? null);
    } catch {
      setEvents([]);
    }
  }, [id]);

  useEffect(() => {
    const first = setTimeout(loadAudit, 0);
    return () => clearTimeout(first);
  }, [loadAudit]);

  const when = (iso: string | null) =>
    iso ? formatDate(iso, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';

  async function run(kind: 'resolve' | 'keep' | 'letter', action: () => Promise<void>, ok: TKey) {
    setBusy(kind);
    setMessage(null);
    try {
      await action();
      setMessage({ key: ok, error: false });
    } catch {
      setMessage({ key: kind === 'letter' ? 'au.letterFailed' : 'rq.errFailed', error: true });
    }
    setBusy(null);
    reload();
    loadAudit();
  }

  if (request === undefined) {
    return (
      <AdminScreen header={<DetailBar title={t('au.title')} />}>
        <ActivityIndicator style={{ marginTop: Spacing.five }} />
      </AdminScreen>
    );
  }
  if (request === null) {
    return (
      <AdminScreen header={<DetailBar title={t('au.title')} />}>
        <Notice icon="attention" title={t('rq.notFound')} />
      </AdminScreen>
    );
  }

  const dropoff = dropoffOf(request);
  const jareeyeFlag = !!flag?.review_flagged_at && !request.dispute_resolved_at;
  const flagged = (!!request.customer_disputed_at || jareeyeFlag) && !request.dispute_resolved_at;
  // Kept by an admin and not released since (the latest keep/release event). Flagged requests keep theirs anyway.
  const lastKeep = (events ?? []).filter((e) => e.event === 'evidence_kept' || e.event === 'evidence_released').at(-1);
  const kept = lastKeep?.event === 'evidence_kept';

  return (
    <AdminScreen
      header={<DetailBar title={requestCode(request.number) ?? t('au.title')} />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            reload();
            await loadAudit();
            setRefreshing(false);
          }}
        />
      }>
      {jareeyeFlag ? (
        <Notice icon="attention" tone="danger" title={t('au.reviewFlagged')} body={t('au.flaggedByJareeye', { reason: flag?.review_reason ?? '' })} />
      ) : flagged ? (
        <Notice icon="attention" tone="danger" title={t('au.flaggedTitle')} body={t('au.flaggedBody')} />
      ) : null}
      {message ? <Notice icon={message.error ? 'attention' : 'check'} tone={message.error ? 'danger' : 'info'} title={t(message.key)} /> : null}

      <Panel>
        <InfoLine label={t('au.status')} value={t(`au.st.${request.status}` as TKey)} />
        <InfoLine label={t('au.created')} value={when(request.created_at)} />
        <InfoLine label={t('rq.customer')} value={[request.customer_name, request.customer_phone ? formatPhone(request.customer_phone) : null].filter(Boolean).join(' · ') || '—'} />
        <InfoLine
          label={t('au.rider')}
          value={[request.rider_name, riderCode(request.rider_number), request.rider_phone ? formatPhone(request.rider_phone) : null].filter(Boolean).join(' · ') || '—'}
        />
        {/* Who added it and when is in the timeline below (receiver added / changed). */}
        <InfoLine label={t('rq.pickupContact')} value={contacts?.pickup ? [contacts.pickup.name, formatPhone(contacts.pickup.phone)].filter(Boolean).join(' · ') : '—'} />
        <InfoLine label={t('rq.receiver')} value={contacts?.dropoff ? [contacts.dropoff.name, formatPhone(contacts.dropoff.phone)].filter(Boolean).join(' · ') : '—'} />
        <InfoLine label={t('rq.pickup')} value={request.pickup_label || t('au.unnamed')} />
        <InfoLine label={t('rq.dropoff')} value={dropoff ? request.dropoff_label || t('au.unnamed') : t('hist.noDropoff')} />
        <InfoLine
          label={t('st.distance')}
          value={request.distance_km != null ? `${shortKm(Number(request.distance_km))}${request.distance_source === 'estimate' ? ` ${t('hist.approx')}` : ''}` : '—'}
        />
        <InfoLine
          label={t('au.answer')}
          value={
            request.customer_disputed_at
              ? `${t('au.arrivalNo')} · ${when(request.customer_disputed_at)}`
              : request.customer_confirmed_at
                ? `${t('au.arrivalYes')} · ${when(request.customer_confirmed_at)}`
                : '—'
          }
        />
        <InfoLine label={t('au.points')} value={points == null ? '—' : t('au.pointsN', { n: points })} last />
      </Panel>

      {flagged ? (
        <AdminButton title={t('au.resolve')} icon="check" onPress={() => run('resolve', () => resolveDispute(request.id), 'au.resolvedDone')} loading={busy === 'resolve'} disabled={busy != null} />
      ) : null}
      <AdminButton
        title={kept ? t('au.release') : t('au.keep')}
        kind="outline"
        icon="key"
        onPress={() => run('keep', () => keepEvidence(request.id, !kept), kept ? 'au.releasedDone' : 'au.keptDone')}
        loading={busy === 'keep'}
        disabled={busy != null}
      />
      <Txt variant="muted" style={styles.small}>
        {flagged ? t('au.keepFlaggedHint') : t('au.keepHint')}
      </Txt>
      <AdminButton
        title={t('au.letterCreate')}
        kind="accent"
        icon="document"
        onPress={() =>
          run(
            'letter',
            async () => {
              const url = await createAuditLetter(request.id);
              await Linking.openURL(url);
            },
            'au.letterDone',
          )
        }
        loading={busy === 'letter'}
        disabled={busy != null}
      />

      <SectionTitle title={t('au.timeline')} />
      <Panel padded={false}>
        {events === undefined ? (
          <ActivityIndicator style={{ margin: Spacing.three }} />
        ) : (
          events.map((e, i) => {
            const d = e.details ?? {};
            const detail =
              e.event === 'offered'
                ? `${e.rider_name ?? ''} · ${d.distance_km} km`
                : e.event === 'rated'
                  ? `★ ${d.stars}`
                  : e.event === 'distance_recorded'
                    ? `${d.km} km`
                    : null;
            const age = e.rider_pos_at ? Math.max(0, Math.round((new Date(e.at).getTime() - new Date(e.rider_pos_at).getTime()) / 1000)) : null;
            return (
              <View key={e.id} style={[styles.event, i < events.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
                <View style={styles.eventHead}>
                  <Txt style={styles.eventTitle} numberOfLines={2}>
                    {[EVENT[e.event] ? t(EVENT[e.event]) : e.event, detail].filter(Boolean).join(' · ')}
                  </Txt>
                  {e.actor_kind === 'auto' ? <Badge tone="accent" label={t('au.byAuto')} /> : null}
                </View>
                <Txt variant="muted" style={styles.small}>
                  {[when(e.at), `${t(BY[e.actor_kind])}${e.actor_name ? `: ${e.actor_name}` : ''}`].join(' · ')}
                </Txt>
                {e.rider_lat != null && e.rider_lng != null ? (
                  <Txt variant="muted" style={styles.small}>
                    {t('au.riderAt', { lat: e.rider_lat.toFixed(5), lng: e.rider_lng.toFixed(5) })}
                    {age != null ? ` · ${t('au.posAge', { n: age })}` : ''}
                  </Txt>
                ) : null}
              </View>
            );
          })
        )}
      </Panel>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  event: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, gap: 2 },
  eventHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  eventTitle: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500' },
});
