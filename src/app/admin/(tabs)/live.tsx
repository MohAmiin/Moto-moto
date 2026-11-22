import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AdminScreen, Badge, EmptyNote, ListRow, Panel, SectionTitle, StatCard, TopBar, type BadgeTone } from '@/components/kit';
import { ConnectionBanner } from '@/components/connection-banner';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { RiderAvatar } from '@/components/rider-avatar';
import { Monogram, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fetchLive, type LiveData, type LiveRiderStatus } from '@/lib/admin';
import { formatPhone, timeAgo } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import { riderCode } from '@/lib/rider';
import { formatDate } from '@/lib/dates';

// Refreshed every 15 seconds while this screen is open (and when the app comes back to the front).
const REFRESH_MS = 15_000;

const STATUS: Record<LiveRiderStatus, { label: TKey; tone: BadgeTone }> = {
  on_job: { label: 'live.onJob', tone: 'primary' },
  online: { label: 'live.online', tone: 'success' },
  not_reporting: { label: 'live.notReporting', tone: 'warning' },
  offline: { label: 'live.offline', tone: 'neutral' },
};

/**
 * Who is active right now: counts, riders (on a job / online / not reporting / offline, last seen, and a
 * small map of riders reporting now), and customers (last sign-in, about-when last active, open request).
 * Admins only (admin_live() refuses anyone else). Reads only what is already stored.
 */
export default function Live() {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [data, setData] = useState<LiveData>();
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Re-rendered with each load, so "x min ago" stays current; the clock is read only when data arrives.
  const [now, setNow] = useState(() => Date.now());
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      setData(await fetchLive());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setNow(Date.now());
      loading.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') load();
      }, REFRESH_MS);
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') load();
      });
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [load]),
  );

  const map = useMemo<LiveMapData>(
    () => ({
      me: null,
      riders: (data?.riders ?? [])
        .filter((r) => r.lat != null && r.lng != null)
        .map((r) => ({
          id: r.id,
          lat: r.lat!,
          lng: r.lng!,
          title: r.name,
          subtitle: [riderCode(r.rider_number), t(STATUS[r.status].label)].filter(Boolean).join(' · ').replace(/[⁦⁩]/g, ''),
        })),
    }),
    [data, t],
  );
  const onMap = map.riders.length;
  const ago = (iso: string | null) => timeAgo(iso, t, now) ?? t('live.never');
  const updated = data ? Math.max(0, Math.round((now - new Date(data.at).getTime()) / 1000)) : null;
  const c = data?.counts;
  const figure = (n: number | undefined) => (data ? (n ?? 0) : failed ? null : undefined);

  return (
    <AdminScreen
      header={<TopBar title={t('live.title')} />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={theme.textSecondary}
        />
      }>
      {failed ? <ConnectionBanner message={t('admin.loadFailed')} onRetry={load} retrying={refreshing} /> : null}

      <View style={styles.stats}>
        <StatCard icon="riders" label={t('live.ridersOnline')} value={figure(c?.riders_online)} tone="success" />
        <StatCard icon="delivery" label={t('live.ridersOnJob')} value={figure(c?.riders_on_job)} tone="primary" />
        <StatCard icon="clock" label={t('live.openRequests')} value={figure(c?.open_requests)} tone="accent" onPress={() => router.push('/admin/requests')} />
        <StatCard icon="customers" label={t('live.customersToday')} value={figure(c?.customers_active_today)} tone="neutral" />
      </View>
      {updated != null ? (
        <Txt variant="muted" style={styles.small} accessibilityLiveRegion="polite">
          {t('live.updated', { n: updated })}
        </Txt>
      ) : null}

      <SectionTitle title={t('live.riders')} action={onMap ? { label: t('live.fullMap'), onPress: () => router.push('/admin/map') } : undefined} />
      <Panel padded={false}>
        {onMap > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('live.fullMap')} onPress={() => router.push('/admin/map')}>
            <View pointerEvents="none">
              <LiveMap data={map} height={180} rounded={false} />
            </View>
          </Pressable>
        ) : data ? (
          <View style={styles.padded}>
            <Txt variant="muted" style={styles.small}>
              {t('live.noneOnMap')}
            </Txt>
          </View>
        ) : null}
        {data === undefined ? (
          <View style={styles.padded}>
            <EmptyNote icon="riders" title={failed ? t('adm.failedShort') : t('common.loading')} />
          </View>
        ) : data.riders.length === 0 ? (
          <View style={styles.padded}>
            <EmptyNote icon="riders" title={t('live.noRiders')} />
          </View>
        ) : (
          data.riders.map((r, i) => {
            const s = STATUS[r.status];
            return (
              <ListRow
                key={r.id}
                leading={<RiderAvatar name={r.name} photoPath={null} size={38} round />}
                title={r.name}
                subtitle={[riderCode(r.rider_number), t('live.lastSeen', { ago: ago(r.last_seen_at) }), r.manual_busy ? t('live.manualBusy') : null]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<Badge label={t(s.label)} tone={s.tone} />}
                onPress={() =>
                  r.job_request_id
                    ? router.push({ pathname: '/admin/request/[id]', params: { id: r.job_request_id } })
                    : router.push({ pathname: '/admin/rider/[id]', params: { id: r.id } })
                }
                last={i === data.riders.length - 1}
              />
            );
          })
        )}
      </Panel>

      <SectionTitle title={t('live.customers')} />
      <Panel padded={false}>
        {data === undefined ? null : data.customers.length === 0 ? (
          <View style={styles.padded}>
            <EmptyNote icon="customers" title={t('live.noCustomers')} />
          </View>
        ) : (
          data.customers.map((cu, i) => (
            <ListRow
              key={cu.id}
              leading={<Monogram name={cu.name} size={38} radius={19} />}
              title={cu.name}
              subtitle={[
                formatPhone(cu.phone),
                t('live.activeAbout', { ago: ago(cu.last_active_at) }),
                cu.last_sign_in_at
                  ? t('live.signedIn', { date: formatDate(cu.last_sign_in_at, locale, { day: 'numeric', month: 'short' }) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              trailing={cu.open_request_id ? <Badge label={t('live.openRequest')} tone="accent" /> : undefined}
              onPress={() =>
                cu.open_request_id
                  ? router.push({ pathname: '/admin/request/[id]', params: { id: cu.open_request_id } })
                  : router.push({ pathname: '/admin/customer/[id]', params: { id: cu.id } })
              }
              last={i === data.customers.length - 1}
            />
          ))
        )}
      </Panel>
      <Txt variant="muted" style={styles.small}>
        {t('live.activeNote')}
      </Txt>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  small: { fontSize: 13, lineHeight: 18 },
  padded: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
