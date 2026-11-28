import { useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { HeroCard, HeroKicker, HeroTitle, RiderCallRow, Tracker } from '@/components/design';
import { AdminButton, AdminIcon, AdminScreen, EmptyNote, FilterChips, Panel } from '@/components/kit';
import { NotificationBell } from '@/components/notifications-view';
import { RiderAvatar } from '@/components/rider-avatar';
import { LinkButton, Monogram, Txt } from '@/components/ui';
import { Colors, MaxContentWidth, Radius, Shadow, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { minutesAway } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { kmBetween, requestCode } from '@/lib/requests';
import { riderCode, shownRating } from '@/lib/rider';
import type { MotoRequestDetail, NearbyRider, RequestStatus } from '@/lib/types';

/** Riders shown before "See all". */
const FIRST = 3;
/** The ink card is dark in both looks. */
const DARK = Colors.dark;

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

type Sort = 'nearest' | 'top';

/**
 * Customer Home, map first: a full-width map with your place and account floating on top, then a white
 * sheet with "Riders near you": the nearest rider as a big ink card with an orange Call, the others as
 * simple rows. "Request a moto" and "Where do you need delivery?" open the request flow. An open request
 * shows its tracker over the map.
 */
export function CustomerHomeView(p: CustomerHomeProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { height: screen } = useWindowDimensions();
  const [all, setAll] = useState(!!p.startExpanded);
  const [sort, setSort] = useState<Sort>('nearest');
  const list = useMemo(() => {
    const riders = p.riders ?? [];
    if (sort === 'nearest') return riders;
    // Top rated: best average first; new riders (no rating yet) last, nearest first among equals.
    return [...riders].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  }, [p.riders, sort]);
  const [lead, ...rest] = list;
  const shown = all ? rest : rest.slice(0, FIRST);
  const mapHeight = Math.round(Math.min(480, Math.max(p.request ? 400 : 300, screen * (p.request ? 0.55 : 0.42))));
  const avg = p.avgAcceptSeconds == null ? null : t('hm.avgValue', { n: Math.max(1, Math.round(p.avgAcceptSeconds / 60)) });
  const onlineLine = p.riders === undefined ? null : t('hm.onlineIn', { n: list.length, area: p.place });

  return (
    <AdminScreen bleed>
      <View style={[styles.mapBox, { height: mapHeight + SHEET_OVERLAP, backgroundColor: theme.sand }]}>
        <View style={{ height: mapHeight }}>{p.renderMap(mapHeight)}</View>
        <View style={styles.floatRow} pointerEvents="box-none">
          <View style={[styles.place, Shadow.float, { backgroundColor: theme.surface }]}>
            <View style={[styles.youDot, { backgroundColor: theme.primary, borderColor: theme.surface }]} />
            <View style={{ flexShrink: 1 }}>
              <Txt style={[styles.placeLabel, { color: theme.textSecondary }]}>{t('map.yourLocation')}</Txt>
              <Txt style={styles.placeText} numberOfLines={1}>
                {p.place}
              </Txt>
            </View>
          </View>
          <View style={{ flex: 1 }} />
          <View style={[styles.floatCircle, Shadow.float, { backgroundColor: theme.surface }]}>
            <NotificationBell count={p.unreadNotifications ?? 0} onPress={p.onNotifications} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('tab.account')}
            onPress={p.onAccount}
            hitSlop={4}
            style={[styles.avatarRing, Shadow.float, { backgroundColor: theme.surface }]}>
            <Monogram name={p.name} size={40} />
          </Pressable>
        </View>
        {p.request ? (
          <View style={styles.overTop} pointerEvents="box-none">
            <RequestHero request={p.request} onOpen={() => p.onOpenRequest(p.request!.id)} onCall={p.onCall} />
          </View>
        ) : null}
      </View>

      <View style={[styles.sheet, Shadow.float, { backgroundColor: theme.surface }]}>
        <View style={styles.sheetInner}>
          <View style={[styles.grabber, { backgroundColor: theme.sand2 }]} />
          <Pressable
            accessibilityRole="button"
            onPress={p.request ? () => p.onOpenRequest(p.request!.id) : p.onWhere}
            style={({ pressed }) => [styles.search, { backgroundColor: theme.canvas, borderColor: theme.hairline, opacity: pressed ? 0.9 : 1 }]}>
            <AdminIcon name="pin" size={20} color={theme.primary} />
            <Txt variant="muted" style={styles.searchText} numberOfLines={1}>
              {t('hm.where')}
            </Txt>
          </Pressable>
          {p.request ? null : <AdminButton title={t('rq.title')} icon="moped" kind="dark" onPress={p.onRequest} />}

          {p.notices}

          <View style={{ gap: 4 }}>
            <Txt style={styles.title} accessibilityRole="header">
              {t('hm.ridersNear')}
            </Txt>
            {onlineLine ? (
              <View style={styles.onlineRow}>
                <View style={[styles.greenDot, { backgroundColor: theme.successDot }]} />
                <Txt style={[styles.onlineText, { color: theme.success }]}>{onlineLine}</Txt>
                {avg ? <Txt variant="muted" style={styles.onlineText}>{`· ${t('hm.avgLine', { time: avg })}`}</Txt> : null}
              </View>
            ) : null}
          </View>

          {list.length > 1 ? (
            <FilterChips
              options={[
                { id: 'nearest' as const, label: t('home.filterNearest') },
                { id: 'top' as const, label: t('home.filterTop') },
              ]}
              value={sort}
              onChange={setSort}
            />
          ) : null}

          {p.riders === undefined ? null : !lead ? (
            <Panel>
              <EmptyNote icon="riders" title={t('home.noRiders')} body={t('cx.noRidersBody')} />
            </Panel>
          ) : (
            <>
              <LeadRider rider={lead} sort={sort} onCall={p.onCall} onPress={() => p.onSelect(lead.id)} />
              {shown.length > 0 ? (
                <View style={[styles.rows, { borderColor: theme.hairline }]}>
                  {shown.map((r, i) => (
                    <RiderRow key={r.id} rider={r} selected={p.selectedId === r.id} last={i === shown.length - 1} onCall={p.onCall} onPress={() => p.onSelect(r.id)} />
                  ))}
                </View>
              ) : null}
              {rest.length > FIRST ? (
                <View style={{ alignItems: 'center' }}>
                  <LinkButton title={all ? t('hm.showLess') : t('hm.seeAll', { n: rest.length })} onPress={() => setAll((v) => !v)} />
                </View>
              ) : null}
            </>
          )}
          {list.length > 0 && p.hasPosition ? (
            <Txt variant="muted" style={styles.note}>
              {t('hm.etaNote')}
            </Txt>
          ) : null}

          {p.footer}
        </View>
      </View>
    </AdminScreen>
  );
}

/** How far the sheet's rounded top reaches up over the map. */
const SHEET_OVERLAP = 24;

/** The suggested rider: a big ink card with an orange avatar, three figures and an orange Call. */
function LeadRider({
  rider: r,
  sort,
  onCall,
  onPress,
}: {
  rider: NearbyRider;
  sort: Sort;
  onCall: (riderId: string, phone: string) => void;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const rating = shownRating(r.rating, r.rating_count);
  const minutes = minutesAway(r.distance_km);
  const first = r.full_name.split(' ')[0];
  const figures = [
    { value: shortDistance(r.distance_km) ?? r.area ?? '—', label: t('hm.statDistance') },
    { value: minutes != null ? t('hm.etaShort', { n: minutes }) : '—', label: t('hm.statReach') },
    { value: rating ? `★ ${rating}` : t('rating.new'), label: t('hm.statRating') },
  ];
  return (
    <View style={[styles.lead, { backgroundColor: DARK.canvas, borderColor: DARK.border }]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.leadTop}>
        <RiderAvatar name={r.full_name} photoPath={r.photo_path} size={56} highlight />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={[styles.kicker, { color: DARK.primary }]}>{sort === 'nearest' ? t('hm.nearestToYou') : t('home.filterTop')}</Txt>
          <Txt style={[styles.leadName, { color: DARK.text }]} numberOfLines={1}>
            {r.full_name}
          </Txt>
          <Txt style={[styles.leadMeta, { color: DARK.textSecondary }]} numberOfLines={1}>
            {[riderCode(r.rider_number), r.plate].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </Pressable>
      <View style={[styles.figures, { borderColor: DARK.hairline }]}>
        {figures.map((f, i) => (
          <View key={f.label} style={[styles.figure, i > 0 && { borderLeftWidth: 1, borderLeftColor: DARK.hairline }]}>
            <Txt style={[styles.figureValue, { color: DARK.text }]} numberOfLines={1}>
              {f.value}
            </Txt>
            <Txt style={[styles.figureLabel, { color: DARK.textSecondary }]} numberOfLines={1}>
              {f.label}
            </Txt>
          </View>
        ))}
      </View>
      {r.phone ? (
        <AdminButton
          title={t('home.callName', { name: first })}
          icon="phone"
          onPress={() => onCall(r.id, r.phone!)}
          style={styles.leadCall}
        />
      ) : null}
    </View>
  );
}

/** Another rider: avatar, name, "1.1 km · 4 min · ★ 4.6" and a round outline call button. */
function RiderRow({
  rider: r,
  selected,
  last,
  onCall,
  onPress,
}: {
  rider: NearbyRider;
  selected: boolean;
  last: boolean;
  onCall: (riderId: string, phone: string) => void;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const rating = shownRating(r.rating, r.rating_count);
  const minutes = minutesAway(r.distance_km);
  const meta = [shortDistance(r.distance_km) ?? r.area, minutes != null ? t('hm.etaShort', { n: minutes }) : null, rating ? `★ ${rating}` : t('rating.new')]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: theme.hairline }, selected && { backgroundColor: theme.canvas }]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.rowMain}>
        <RiderAvatar name={r.full_name} photoPath={r.photo_path} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.rowName} numberOfLines={1}>
            {r.full_name}
          </Txt>
          <Txt variant="muted" style={styles.rowMeta} numberOfLines={1}>
            {meta}
          </Txt>
        </View>
      </Pressable>
      {r.phone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.callName', { name: r.full_name })}
          onPress={() => onCall(r.id, r.phone!)}
          style={({ pressed }) => [styles.roundCall, { borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
          <AdminIcon name="phone" size={18} color={theme.text} />
        </Pressable>
      ) : null}
    </View>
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

  const code = d ? requestCode(d.number) : null;
  const call = d?.rider_id && d.rider_phone && status !== 'delivered' ? () => onCall(d.rider_id!, d.rider_phone!) : undefined;
  // The whole card opens the request; the Call button inside keeps its own press. Screen readers get the
  // card as one button with Call as an extra action (a button inside a button can't be reached on its own).
  return (
    <Pressable
      // On the web a "button" role becomes an HTML <button>, which can't contain the Call button.
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={t('hm.openRequestLabel', { code: code ?? '', status: statusText })}
      accessibilityActions={call && d?.rider_name ? [{ name: 'call', label: t('home.callName', { name: d.rider_name }) }] : undefined}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'call') call?.();
      }}
      onPress={onOpen}
      style={({ pressed }) => [pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] }]}>
    <HeroCard style={Shadow.float}>
      <HeroKicker text={t('hm.yourMoto', { status: statusText })} icon="open" />
      <HeroTitle>{code ? code : status === 'delivered' ? t('rq.openRate') : t('rq.openSearching')}</HeroTitle>
      <Tracker steps={steps} current={Math.min(STEP[status], 3)} done={status === 'delivered'} />
      {d?.rider_name ? (
        <RiderCallRow
          onOrange
          name={d.rider_name}
          photoPath={d.rider_photo_path}
          detail={[riderCode(d.rider_number), minutes != null ? t('hm.minAway', { n: minutes }) : null].filter(Boolean).join(' · ')}
          callText={t('home.call')}
          callLabel={t('home.callName', { name: d.rider_name })}
          onCall={call}
        />
      ) : null}
    </HeroCard>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mapBox: { width: '100%' },
  floatRow: { position: 'absolute', top: Spacing.three - 4, left: Spacing.three, right: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  place: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2, borderRadius: Radius.pill, paddingLeft: 12, paddingRight: 16, minHeight: 48, maxWidth: 240 },
  youDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3 },
  placeLabel: { ...Type.label, fontSize: 10, lineHeight: 13 },
  placeText: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
  floatCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarRing: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  overTop: { position: 'absolute', top: 72, left: Spacing.three, right: Spacing.three },
  sheet: { marginTop: -SHEET_OVERLAP, borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet, flexGrow: 1 },
  sheetInner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.four - 4, paddingTop: Spacing.two + 2, gap: Spacing.three },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  search: { minHeight: 52, borderRadius: Radius.input, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  searchText: { flex: 1, fontSize: 15, lineHeight: 20 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  greenDot: { width: 8, height: 8, borderRadius: 4 },
  onlineText: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  lead: { borderRadius: Radius.large, borderWidth: 1, padding: Spacing.four - 4, gap: Spacing.three },
  leadTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 2 },
  kicker: { ...Type.label },
  leadName: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  leadMeta: { fontSize: 13, lineHeight: 18 },
  figures: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: Spacing.three - 4 },
  figure: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  figureValue: { fontSize: 20, lineHeight: 26, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  figureLabel: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  leadCall: { minHeight: 58 },
  rows: { borderWidth: 1, borderRadius: Radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three - 2, minHeight: 68 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingVertical: Spacing.two + 2 },
  rowName: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  rowMeta: { fontSize: 13, lineHeight: 18 },
  roundCall: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 12, lineHeight: 16 },
});
