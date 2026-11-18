import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HeroCard, HeroFigure, HeroKicker, MiniStat } from '@/components/design';
import { AdminButton, FilterChips, Panel } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { fetchMyStats, shortKm, type StatsPeriod } from '@/lib/requests';
import { riderCode, shownRating } from '@/lib/rider';
import type { CustomerStats, RiderStats } from '@/lib/types';

/**
 * "My stats" for customers and riders, with This month / This year / All time, and Past requests at the
 * bottom. `historyPath` is the role's history screen.
 */
export function MyStats({ historyPath }: { historyPath: '/history' | '/rider/history' }) {
  const [period, setPeriod] = useState<StatsPeriod>('month');
  const [stats, setStats] = useState<CustomerStats | RiderStats | null>();

  const load = useCallback(async () => {
    try {
      setStats(await fetchMyStats(period));
    } catch {
      setStats(null);
    }
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <MyStatsView
      stats={stats}
      period={period}
      onPeriod={(p) => {
        setStats(undefined);
        setPeriod(p);
      }}
      onHistory={() => router.push(historyPath)}
      role={historyPath === '/rider/history' ? 'rider' : 'customer'}
    />
  );
}

/** The page itself: loading (undefined), failed (null) or the figures. Also used by the dev preview. */
export function MyStatsView({
  stats,
  period,
  onPeriod,
  onHistory,
  role,
}: {
  stats: CustomerStats | RiderStats | null | undefined;
  period: StatsPeriod;
  onPeriod: (p: StatsPeriod) => void;
  onHistory: () => void;
  /** Which layout to show while loading; otherwise taken from the figures. */
  role?: 'customer' | 'rider';
}) {
  const { t } = useI18n();
  const isRider = (stats?.role ?? role) === 'rider';
  const r = stats?.role === 'rider' ? stats : null;
  const c = stats?.role === 'customer' ? stats : null;
  const wait = stats === undefined ? '…' : '–';
  const periodLabel = { month: t('st.month'), year: t('st.year'), all: t('st.all') }[period];

  return (
    <>
      <FilterChips
        options={[
          { id: 'month', label: t('st.month') },
          { id: 'year', label: t('st.year') },
          { id: 'all', label: t('st.all') },
        ]}
        value={period}
        onChange={onPeriod}
      />

      {isRider ? (
        <>
          <HeroCard>
            <HeroKicker text={periodLabel} icon="stats" />
            <View style={styles.row}>
              <HeroFigure value={r ? String(r.delivered) : wait} label={t('st.delivered')} />
              <HeroFigure value={r ? (r.distance_km > 0 ? (shortKm(r.distance_km) ?? '0 km') : '0 km') : wait} label={t('st.distance')} />
            </View>
          </HeroCard>
          <View style={styles.row}>
            <MiniStat value={r ? String(r.customers) : wait} label={t('st.customers')} />
            <MiniStat value={r ? String(r.calls) : wait} label={t('st.callsFromApp')} />
            <MiniStat
              value={r ? (shownRating(r.rating, r.rating_count) ? `★ ${shownRating(r.rating, r.rating_count)}` : t('rating.new')) : wait}
              label={t('st.rating')}
            />
          </View>
          {r ? (
            <Txt variant="muted" style={styles.small}>
              {[
                r.rating_count > 0 ? t('st.ratingCount', { n: r.rating_count }) : null,
                r.distance_estimated > 0 ? t('st.distanceApprox', { n: r.distance_estimated }) : null,
                t('st.callsNote'),
              ]
                .filter(Boolean)
                .join(' ')}
            </Txt>
          ) : null}
        </>
      ) : (
        <>
          <HeroCard>
            <HeroKicker text={periodLabel} icon="stats" />
            <View style={styles.row}>
              <HeroFigure value={c ? String(c.delivered) : wait} label={t('st.delivered')} />
              <HeroFigure value={c ? String(c.sent) : wait} label={t('st.sent')} />
            </View>
          </HeroCard>
          <View style={styles.row}>
            <MiniStat value={c ? String(c.riders) : wait} label={t('st.riders')} />
          </View>
          <Panel>
            <Txt variant="muted" style={styles.small}>
              {t('st.topRider')}
            </Txt>
            <Txt style={styles.top} numberOfLines={1}>
              {c?.top_rider_name ? [c.top_rider_name, riderCode(c.top_rider_number)].filter(Boolean).join(' · ') : c ? t('st.noneYet') : wait}
            </Txt>
            {c?.top_rider_uses ? (
              <Txt variant="muted" style={styles.small}>
                {t('st.topRiderUses', { n: c.top_rider_uses })}
              </Txt>
            ) : null}
          </Panel>
        </>
      )}

      {stats === null ? (
        <Txt variant="muted" style={styles.small} accessibilityRole="alert">
          {t('st.failed')}
        </Txt>
      ) : null}
      <AdminButton title={t('hist.title')} kind="outline" icon="history" onPress={onHistory} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  small: { fontSize: 13, lineHeight: 18 },
  top: { fontSize: 17, lineHeight: 23, fontWeight: '500' },
});
