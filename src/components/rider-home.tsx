import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MenuRow, StatusPill, type Presence } from '@/components/design';
import { NotificationBell } from '@/components/notifications-view';
import { AdminButton, AdminIcon, AdminScreen, Panel, type AdminIconName } from '@/components/kit';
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

/** Rider Home: who you are and your status first, one big button, today's figures, then a short menu. */
export function RiderHomeView(p: RiderHomeProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const fig = (v: number | string | null | undefined) => (v === undefined ? '…' : v === null ? '–' : String(v));
  const ring = p.state === 'available' ? theme.success : p.state === 'offline' ? theme.textSecondary : theme.primary;
  const pillLabel = { offline: t('rx.pillOffline'), available: t('rx.pillOnline'), busy: t('rx.pillBusy'), job: t('rq.onJob') }[p.state];

  return (
    <AdminScreen>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('tab.account')} onPress={p.onAccount}>
          <RiderAvatar name={p.name} photoPath={p.photoPath} size={52} round />
        </Pressable>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt style={styles.code} numberOfLines={1}>
            {p.code ?? p.name}
          </Txt>
          <Txt variant="muted" style={styles.small} numberOfLines={1}>
            {[p.code ? p.name : null, p.plate].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <StatusPill presence={PRESENCE[p.state]} label={pillLabel} />
        <NotificationBell count={p.unreadNotifications ?? 0} onPress={p.onNotifications} />
      </View>

      {p.job}

      {/* The status, big: it's what riders check on the road. Green only when customers can see you. */}
      <View style={styles.center} accessibilityLiveRegion="polite">
        <View style={[styles.halo, { backgroundColor: ring, opacity: 0.12 }]} />
        <View style={[styles.circle, { borderColor: ring, backgroundColor: theme.surface }]}>
          <AdminIcon name="moped" size={56} color={ring} />
        </View>
        <Txt style={styles.title} accessibilityRole="header">
          {p.title}
        </Txt>
        <Txt variant="muted" style={styles.body}>
          {p.body}
        </Txt>
      </View>

      {p.state === 'offline' ? (
        <AdminButton
          title={t('rx.goOnline')}
          icon="power"
          onPress={p.onGoOnline}
          loading={p.pending === 'online'}
          disabled={p.pending != null || p.blocked}
          style={styles.big}
        />
      ) : p.state === 'job' ? null : (
        <View style={styles.buttons}>
          {p.state === 'available' ? (
            <AdminButton title={t('rider.goBusy')} kind="dark" onPress={p.onBusy} loading={p.pending === 'busy'} disabled={p.pending != null} style={[styles.big, { flex: 1 }]} />
          ) : (
            <AdminButton title={t('rider.goFree')} onPress={p.onFree} loading={p.pending === 'free'} disabled={p.pending != null} style={[styles.big, { flex: 1 }]} />
          )}
          <AdminButton title={t('rx.goOffline')} kind="outline" icon="power" onPress={p.onGoOffline} loading={p.pending === 'offline'} disabled={p.pending != null} style={[styles.big, { flex: 1 }]} />
        </View>
      )}
      {p.footnote ? (
        <Txt variant="muted" style={[styles.small, { textAlign: 'center' }]} accessibilityLiveRegion="polite">
          {p.footnote}
        </Txt>
      ) : null}

      {p.notices}

      <Panel style={styles.figures}>
        <Figure icon="delivery" value={fig(p.deliveries)} label={t('rx.figDeliveries')} />
        <View style={[styles.divider, { backgroundColor: theme.hairline }]} />
        <Figure icon="star" value={fig(p.rating)} label={t('rider.statRating')} />
        <View style={[styles.divider, { backgroundColor: theme.hairline }]} />
        <Figure icon="phone" value={fig(p.callsToday)} label={t('rx.figCallsToday')} />
      </Panel>

      <Panel padded={false}>
        <MenuRow icon="stats" title={t('st.title')} onPress={p.onStats} />
        <MenuRow icon="history" title={t('rx.myDeliveries')} onPress={p.onDeliveries} />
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

function Figure({ icon, value, label }: { icon: AdminIconName; value: string; label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}: ${value}`}>
      <AdminIcon name={icon} size={20} color={theme.primary} />
      <Txt style={styles.figValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="muted" style={styles.figLabel} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

const CIRCLE = 128;

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  code: { fontSize: 18, lineHeight: 24, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
  center: { alignItems: 'center', gap: Spacing.one, paddingTop: Spacing.three },
  halo: { position: 'absolute', top: Spacing.three - 16, width: CIRCLE + 32, height: CIRCLE + 32, borderRadius: (CIRCLE + 32) / 2 },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, borderWidth: 5, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.three },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '500', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 340 },
  big: { minHeight: 56, borderRadius: Radius.pill },
  buttons: { flexDirection: 'row', gap: Spacing.two },
  figures: { flexDirection: 'row', alignItems: 'stretch', paddingVertical: Spacing.three },
  figure: { flex: 1, alignItems: 'center', gap: 2 },
  figValue: { fontSize: 22, lineHeight: 28, fontWeight: '500', fontVariant: ['tabular-nums'] },
  figLabel: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
  divider: { width: StyleSheet.hairlineWidth, marginVertical: Spacing.one },
});
