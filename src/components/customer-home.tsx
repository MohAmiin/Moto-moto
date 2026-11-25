import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { HeroCard, HeroKicker, HeroTitle, RiderCallRow, RiderCard, Tracker } from '@/components/design';
import { AdminButton, AdminIcon, AdminScreen, EmptyNote, Panel, SectionTitle } from '@/components/kit';
import { NotificationBell } from '@/components/notifications-view';
import { Monogram, Txt } from '@/components/ui';
import { Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { minutesAway } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { kmBetween, requestCode } from '@/lib/requests';
import { riderCode, shownRating } from '@/lib/rider';
import type { MotoRequestDetail, NearbyRider, RequestStatus } from '@/lib/types';

/** Riders shown before "See all". */
const FIRST = 3;
/** "4 online within 2 km": the first wave's radius. */
const NEAR_KM = 2;

/** "350 m" or "2.4 km". */
export function shortDistance(km: number | null) {
  if (km == null) return null;
  return km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1)} km`;
}

export type CustomerHomeProps = {
  name: string;
  /** "Your location" or the district. */
  place: string;
  /** The open request (or delivered, waiting for "did it arrive?"), with its details once loaded. */
  request: { id: string; status: RequestStatus; detail: MotoRequestDetail | null | undefined } | null;
  /** undefined while loading. */
  riders: NearbyRider[] | undefined;
  /** True when distances are from the customer's position (not by district). */
  hasPosition: boolean;
  /** Seconds; null when there's not enough data; undefined while loading. */
  avgAcceptSeconds: number | null | undefined;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** The map at the given height (riders and you). */
  renderMap: (height: number) => ReactNode;
  /** Warnings (connection, location) under the map. */
  notices?: ReactNode;
  /** Rate prompt and "How it works" at the bottom. */
  footer?: ReactNode;
  onAccount: () => void;
  /** The bell: unread notifications. */
  unreadNotifications?: number;
  onNotifications: () => void;
  onRequest: () => void;
  /** "Where do you need delivery?": the request screen, starting on the drop-off. */
  onWhere: () => void;
  onOpenRequest: (id: string) => void;
  onCall: (riderId: string, phone: string) => void;
  /** Development preview only: open with the full list showing. */
  startExpanded?: boolean;
};

/**
 * Customer Home, map first: the riders around you with "Where do you need delivery?", the big orange
 * "Request a moto" (the main action), then nearby riders to call (the second option). An open request
 * shows its tracker over the map.
 */
export function CustomerHomeView(p: CustomerHomeProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { height: screen } = useWindowDimensions();
  const [all, setAll] = useState(!!p.startExpanded);
  const list = p.riders ?? [];
  const near = p.hasPosition ? list.filter((r) => r.distance_km != null && r.distance_km <= NEAR_KM).length : list.length;
  const shown = all ? list : list.slice(0, FIRST);
  const first = p.name.split(' ')[0];
  // The map takes a good share of any phone (small Androids too), more with the tracker on top of it.
  const mapHeight = Math.round(Math.min(460, Math.max(p.request ? 380 : 260, screen * (p.request ? 0.52 : 0.4))));
  const avg = p.avgAcceptSeconds == null ? null : t('hm.avgValue', { n: Math.max(1, Math.round(p.avgAcceptSeconds / 60)) });

  return (
    <AdminScreen>
      <View style={styles.top}>
        <View style={styles.topRow}>
          <BrandLogo variant="mark" style={styles.mark} />
          <View style={[styles.place, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
            <AdminIcon name="pin" size={15} color={theme.primary} />
            <Txt style={styles.placeText} numberOfLines={1}>
              {p.place}
            </Txt>
          </View>
          <View style={{ flex: 1 }} />
          <NotificationBell count={p.unreadNotifications ?? 0} onPress={p.onNotifications} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('tab.account')} onPress={p.onAccount} hitSlop={8}>
            <Monogram name={p.name} size={38} radius={19} />
          </Pressable>
        </View>
        <Txt style={styles.hello} accessibilityRole="header">
          {t('hm.hello', { name: first })}
        </Txt>
        <Txt variant="muted" style={styles.helloSub}>
          {t('hm.helloSub')}
        </Txt>
      </View>

      <View style={[styles.mapBox, { height: mapHeight, backgroundColor: theme.surfaceMuted }]}>
        {p.renderMap(mapHeight)}
        {p.request ? (
          <View style={styles.overTop} pointerEvents="box-none">
            <RequestHero request={p.request} onOpen={() => p.onOpenRequest(p.request!.id)} onCall={p.onCall} />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={p.request ? () => p.onOpenRequest(p.request!.id) : p.onWhere}
          style={({ pressed }) => [styles.search, Shadow.card, { backgroundColor: theme.surface, opacity: pressed ? 0.9 : 1 }]}>
          <AdminIcon name="pin" size={20} color={theme.primary} />
          <Txt variant="muted" style={styles.searchText} numberOfLines={1}>
            {t('hm.where')}
          </Txt>
        </Pressable>
      </View>

      {p.request ? null : <AdminButton title={t('rq.title')} icon="moped" onPress={p.onRequest} style={styles.request} />}

      {p.notices}

      <SectionTitle
        title={p.riders === undefined ? t('hm.ridersNear') : t('hm.ridersNearN', { n: list.length })}
        action={list.length > FIRST ? { label: all ? t('hm.showLess') : t('hm.seeAllShort'), onPress: () => setAll((v) => !v) } : undefined}
      />
      {p.riders !== undefined && list.length > 0 ? (
        <Txt variant="muted" style={styles.small}>
          {[p.hasPosition ? t('hm.withinLine', { n: near, d: `${NEAR_KM} km` }) : null, avg ? t('hm.avgLine', { time: avg }) : null]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      ) : null}

      {p.riders !== undefined && list.length === 0 ? (
        <Panel>
          <EmptyNote icon="riders" title={t('home.noRiders')} body={t('cx.noRidersBody')} />
        </Panel>
      ) : (
        <View style={styles.list}>
          {shown.map((r) => {
            const rating = shownRating(r.rating, r.rating_count);
            const minutes = minutesAway(r.distance_km);
            return (
              <RiderCard
                key={r.id}
                name={r.full_name}
                photoPath={r.photo_path}
                code={riderCode(r.rider_number)}
                rating={rating ? `★ ${rating} (${r.rating_count})` : t('rating.new')}
                meta={[minutes != null ? t('hm.minAway', { n: minutes }) : null, shortDistance(r.distance_km) ?? r.area].filter(Boolean).join(' · ') || null}
                callText={t('home.call')}
                callLabel={t('home.callName', { name: r.full_name })}
                onCall={r.phone ? () => p.onCall(r.id, r.phone!) : undefined}
                onPress={() => p.onSelect(r.id)}
                selected={p.selectedId === r.id}
              />
            );
          })}
        </View>
      )}
      {list.length > 0 && p.hasPosition ? (
        <Txt variant="muted" style={styles.note}>
          {t('hm.etaNote')}
        </Txt>
      ) : null}

      {p.footer}
    </AdminScreen>
  );
}

const STEP: Record<RequestStatus, number> = { searching: 1, accepted: 2, picked_up: 3, delivered: 4, cancelled: 0, expired: 0 };

/** The open request over the map: number, tracker, and the rider with Call once accepted. */
function RequestHero({
  request,
  onOpen,
  onCall,
}: {
  request: NonNullable<CustomerHomeProps['request']>;
  onOpen: () => void;
  onCall: (riderId: string, phone: string) => void;
}) {
  const { t } = useI18n();
  const d = request.detail;
  const status = request.status;
  const statusText =
    status === 'searching' ? t('hm.sSearching') : status === 'accepted' ? t('hm.sComing') : status === 'picked_up' ? t('rq.sPicked') : t('rq.sDelivered');
  const steps = [t('hm.stepSent'), t('rq.sAccepted'), t('rq.sPicked'), t('rq.sDelivered')];
  const riderAt = d?.rider_lat != null && d?.rider_lng != null ? { lat: d.rider_lat, lng: d.rider_lng } : null;
  // Accepted: the time to the pickup. Picked up: to the drop-off, if there is one.
  const target =
    status === 'accepted' && d ? { lat: d.pickup_lat, lng: d.pickup_lng } : status === 'picked_up' && d?.dropoff_lat != null ? { lat: d.dropoff_lat, lng: d.dropoff_lng! } : null;
  const minutes = riderAt && target ? minutesAway(kmBetween(riderAt, target)) : null;

  return (
    <HeroCard style={Shadow.card}>
      <HeroKicker text={t('hm.yourMoto', { status: statusText })} icon="open" onPress={onOpen} label={`${t('hm.openRequest')}: ${statusText}`} />
      <HeroTitle>{d ? requestCode(d.number) : status === 'delivered' ? t('rq.openRate') : t('rq.openSearching')}</HeroTitle>
      <Tracker steps={steps} current={Math.min(STEP[status], 3)} done={status === 'delivered'} />
      {d?.rider_name ? (
        <RiderCallRow
          onOrange
          name={d.rider_name}
          photoPath={d.rider_photo_path}
          detail={[riderCode(d.rider_number), minutes != null ? t('hm.minAway', { n: minutes }) : null].filter(Boolean).join(' · ')}
          callText={t('home.call')}
          callLabel={t('home.callName', { name: d.rider_name })}
          onCall={d.rider_id && d.rider_phone && status !== 'delivered' ? () => onCall(d.rider_id!, d.rider_phone!) : undefined}
        />
      ) : null}
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  top: { gap: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.two },
  mark: { height: 28 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 12, minHeight: 36, maxWidth: 200 },
  placeText: { fontSize: 14, lineHeight: 19, fontWeight: '500' },
  hello: { fontSize: 26, lineHeight: 32, fontWeight: '500' },
  helloSub: { fontSize: 15, lineHeight: 21 },
  mapBox: { borderRadius: Radius.large, overflow: 'hidden' },
  overTop: { position: 'absolute', top: Spacing.two, left: Spacing.two, right: Spacing.two },
  search: {
    position: 'absolute',
    left: Spacing.two + 2,
    right: Spacing.two + 2,
    bottom: Spacing.two + 2,
    minHeight: 52,
    borderRadius: Radius.medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  searchText: { flex: 1, fontSize: 15, lineHeight: 20 },
  request: { minHeight: 58 },
  list: { gap: Spacing.two },
  small: { fontSize: 13, lineHeight: 18, marginTop: -Spacing.one },
  note: { fontSize: 12, lineHeight: 16 },
});
