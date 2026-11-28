import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MenuRow, StatusPill, type Presence } from '@/components/design';
import { NotificationBell } from '@/components/notifications-view';
import { AdminButton, AdminScreen, Panel, SectionTitle } from '@/components/kit';
import { ProgressRing } from '@/components/progress-ring';
import { RiderAvatar } from '@/components/rider-avatar';
import { Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';

export type RiderState = 'offline' | 'available' | 'busy' | 'job';

export type RiderHomeProps = {
  name: string;
  photoPath: string | null;
  /** "JRY-003". */
  code: string | null;
  /** "HG 1003". */
  plate: string | null;
  state: RiderState;
  /** The state's headline and line below, e.g. "Busy · 12 min left" / "Back at 14:20". */
  title: string;
  body: string;
  /** Which button is waiting for the server, if any. */
  pending: 'online' | 'offline' | 'busy' | 'free' | null;
  /** Membership needs paying: Go online is disabled. */
  blocked: boolean;
  /** "Saving…" or the membership line under the buttons. */
  footnote?: string | null;
  /** Deliveries this month, call taps today; null = failed, undefined = loading. */
  deliveries: number | null | undefined;
  callsToday: number | null | undefined;
  /** "4.8" or "New"; null = failed, undefined = loading. */
  rating: string | null | undefined;
  /** The rider's district, for the small tile. */
  district?: string | null;
  /** Busy: minutes left and the share of the busy time still to go (0–1). */
  minutesLeft?: number;
  busyFraction?: number;
  /** The last 7 days, oldest first: true when someone called that day; undefined while loading. */
  week?: boolean[] | null;
  /** "Free", "Active", "Expires soon"… on the Membership row. */
  membership?: { label: string; tone: 'success' | 'warning' | 'muted' } | null;
  /** The active job card, shown first. */
  job?: ReactNode;
  /** Membership card and warnings. */
  notices?: ReactNode;
  onGoOnline: () => void;
  onGoOffline: () => void;
  onBusy: () => void;
  onFree: () => void;
  onDeliveries: () => void;
  onStats: () => void;
  onAccount: () => void;
  onMembership: () => void;
  /** Unread notifications (the bell) and unread office messages (Contact Jareeye). */
  unreadNotifications?: number;
  unreadMessages?: number;
  onNotifications: () => void;
  onContact: () => void;
};

const PRESENCE: Record<RiderState, Presence> = { offline: 'offline', available: 'online', busy: 'busy', job: 'job' };

/**
 * Rider Home (dark): who you are and the Online / Busy / Offline control, the status card with the one
 * orange action, the week of calls, three small figures, then a short menu.
 */
export function RiderHomeView(p: RiderHomeProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const fig = (v: number | string | null | undefined) => (v === undefined ? '…' : v === null ? '–' : String(v));
  const pillLabel = { offline: t('rx.pillOffline'), available: t('rx.pillOnline'), busy: t('rx.pillBusy'), job: t('rq.onJob') }[p.state];
  const waiting = p.pending != null;

  // The status control: each segment runs the matching action (Busy only once online).
  const segments: { id: 'available' | 'busy' | 'offline'; label: string; disabled: boolean; onPress: () => void }[] = [
    { id: 'available', label: t('rx.pillOnline'), disabled: waiting || p.state === 'job' || (p.state === 'offline' && p.blocked), onPress: p.state === 'busy' ? p.onFree : p.onGoOnline },
    { id: 'busy', label: t('rx.pillBusy'), disabled: waiting || p.state !== 'available', onPress: p.onBusy },
    { id: 'offline', label: t('rx.pillOffline'), disabled: waiting || p.state === 'job', onPress: p.onGoOffline },
  ];
  const selected = p.state === 'job' ? 'busy' : p.state;

  const letters = t('day.letters').split(',');
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return letters[d.getDay()] ?? '';
  });

  return (
    <AdminScreen>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('tab.account')} onPress={p.onAccount}>
          <RiderAvatar name={p.name} photoPath={p.photoPath} size={52} />
        </Pressable>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt style={styles.name} numberOfLines={1}>
            {p.name}
          </Txt>
          <Txt variant="muted" style={styles.small} numberOfLines={1}>
            {[p.code, p.plate].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <NotificationBell count={p.unreadNotifications ?? 0} onPress={p.onNotifications} />
      </View>

      <View accessibilityRole="tablist" style={[styles.track, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
        {segments.map((sgm) => {
          const on = selected === sgm.id;
          const color = sgm.id === 'available' ? theme.successDot : sgm.id === 'busy' ? theme.primary : theme.textSecondary;
          return (
            <Pressable
              key={sgm.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on, disabled: sgm.disabled && !on }}
              disabled={on || sgm.disabled}
              onPress={sgm.onPress}
              style={[styles.seg, on && { backgroundColor: theme.surfaceMuted }, !on && sgm.disabled && { opacity: 0.45 }]}>
              {on ? <View style={[styles.segDot, { backgroundColor: color }]} /> : null}
              <Txt style={[styles.segText, { color: on ? theme.text : theme.textSecondary }, on && { fontWeight: '700' }]} numberOfLines={1}>
                {sgm.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>

      {p.job}

      <Panel style={styles.status}>
        <View accessibilityLiveRegion="polite" style={{ gap: Spacing.three }}>
          <View style={{ alignSelf: 'flex-start' }}>
            <StatusPill presence={PRESENCE[p.state]} label={pillLabel} />
          </View>
          {p.state === 'busy' ? (
            <View style={styles.ringBox}>
              <ProgressRing size={RING} stroke={10} progress={p.busyFraction ?? 1} color={theme.primary} track={theme.surfaceMuted}>
                <Txt style={styles.ringValue}>{p.minutesLeft ?? '–'}</Txt>
                <Txt variant="muted" style={styles.ringLabel}>
                  {t('rx.minLeftLabel')}
                </Txt>
              </ProgressRing>
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <Txt style={styles.title} accessibilityRole="header">
              {p.title}
            </Txt>
            <Txt variant="muted" style={styles.body}>
              {p.body}
            </Txt>
          </View>
        </View>
        {p.state === 'offline' ? (
          <AdminButton title={t('rx.goOnline')} icon="power" onPress={p.onGoOnline} loading={p.pending === 'online'} disabled={waiting || p.blocked} />
        ) : p.state === 'job' ? null : (
          <View style={{ gap: Spacing.two }}>
            {p.state === 'available' ? (
              <AdminButton title={t('rider.goBusy')} onPress={p.onBusy} loading={p.pending === 'busy'} disabled={waiting} />
            ) : (
              <AdminButton title={t('rider.goFree')} onPress={p.onFree} loading={p.pending === 'free'} disabled={waiting} />
            )}
            <AdminButton title={t('rx.goOffline')} kind="outline" onPress={p.onGoOffline} loading={p.pending === 'offline'} disabled={waiting} />
          </View>
        )}
        {p.footnote ? (
          <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]} accessibilityLiveRegion="polite">
            {p.footnote}
          </Txt>
        ) : null}
      </Panel>

      {p.notices}

      {p.week !== null ? (
        <View style={{ gap: Spacing.two }}>
          <SectionTitle title={t('rx.yourWeek')} />
          <View style={styles.week} accessible accessibilityLabel={t('rx.weekHint')}>
            {days.map((letter, i) => {
              const today = i === 6;
              const called = p.week?.[i] ?? false;
              const bg = today ? theme.primary : called ? theme.text : theme.surfaceMuted;
              return (
                <View key={i} style={styles.dayCol}>
                  <View style={[styles.day, { backgroundColor: p.week === undefined ? theme.surface : bg }]} />
                  <Txt style={[styles.dayLetter, { color: today ? theme.text : theme.textSecondary }, today && { fontWeight: '700' }]}>{letter}</Txt>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.tiles}>
        <SmallTile value={fig(p.callsToday)} label={t('rx.figCallsToday')} />
        <SmallTile value={fig(p.rating)} label={t('rider.statRating')} />
        <SmallTile value={p.district ?? '–'} label={t('common.district')} small />
      </View>

      <Panel padded={false}>
        <MenuRow icon="stats" title={t('st.title')} onPress={p.onStats} />
        <MenuRow icon="history" title={t('rx.myDeliveries')} value={p.deliveries == null ? null : `${p.deliveries}`} onPress={p.onDeliveries} />
        <MenuRow icon="membership" title={t('rx.membership')} badge={p.membership} onPress={p.onMembership} />
        <MenuRow
          icon="message"
          title={t('ct.title')}
          badge={p.unreadMessages ? { label: t('ct.newCount', { n: p.unreadMessages }), tone: 'warning' } : null}
          onPress={p.onContact}
        />
        <MenuRow icon="person" title={t('rx.profileDocs')} onPress={p.onAccount} last />
      </Panel>
    </AdminScreen>
  );
}

function SmallTile({ value, label, small = false }: { value: string; label: string; small?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.surface, borderColor: theme.hairline }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Txt style={[styles.tileValue, small && styles.tileValueSmall]} numberOfLines={small ? 2 : 1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="muted" style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

const RING = 168;

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingTop: Spacing.two },
  name: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  small: { fontSize: 13, lineHeight: 18 },
  track: { flexDirection: 'row', borderRadius: Radius.pill, borderWidth: 1, padding: 4, gap: 4 },
  seg: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segDot: { width: 8, height: 8, borderRadius: 4 },
  segText: { fontSize: 14, lineHeight: 18, fontWeight: '500' },
  status: { padding: Spacing.four - 4, gap: Spacing.four - 4, borderRadius: Radius.large },
  ringBox: { alignItems: 'center', paddingVertical: Spacing.two },
  ringValue: { fontSize: 52, lineHeight: 58, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  ringLabel: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 21 },
  week: { flexDirection: 'row', gap: Spacing.two },
  dayCol: { flex: 1, alignItems: 'center', gap: 6 },
  day: { width: '100%', aspectRatio: 1, borderRadius: 12 },
  dayLetter: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, borderWidth: 1, borderRadius: Radius.tile, padding: Spacing.three - 2, gap: 2, minHeight: 88, justifyContent: 'flex-end' },
  tileValue: { fontSize: 24, lineHeight: 30, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  tileValueSmall: { fontSize: 16, lineHeight: 21 },
  tileLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
});
