import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminButton, FilterChips, Panel, SectionTitle, StatCard } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { fetchMyStats, shortKm, type StatsPeriod } from '@/lib/requests';
import { ratingLabel, riderCode } from '@/lib/rider';
import type { CustomerStats, RiderStats } from '@/lib/types';

/**
 * "My stats" on the Account tab, for customers and riders, with This month / This year / All time,
 * and a link to Past requests. `historyPath` is the role's history screen.
 */
export function MyStats({ historyPath }: { historyPath: '/history' | '/rider/history' }) {
  const { t } = useI18n();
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

  // A figure: loading (undefined), failed (null), or the value.
  type Figures = Omit<CustomerStats, 'role'> & Omit<RiderStats, 'role'>;
  const fig = <T,>(pick: (s: Figures) => T) => (stats === undefined ? undefined : stats === null ? null : pick(stats as unknown as Figures));

  return (
    <>
      <SectionTitle title={t('st.title')} />
      <FilterChips
        options={[
          { id: 'month', label: t('st.month') },
          { id: 'year', label: t('st.year') },
          { id: 'all', label: t('st.all') },
        ]}
        value={period}
        onChange={(p) => {
          setStats(undefined);
          setPeriod(p);
        }}
      />
      {stats?.role === 'rider' ? (
        <>
          <View style={styles.grid}>
            <StatCard icon="check" label={t('st.delivered')} value={fig((s) => s.delivered)} tone="success" />
            <StatCard icon="map" label={t('st.distance')} value={fig((s) => (s.distance_km > 0 ? (shortKm(s.distance_km) ?? '0') : '0 km'))} tone="primary" />
            <StatCard icon="customers" label={t('st.customers')} value={fig((s) => s.customers)} tone="neutral" />
            <StatCard icon="phone" label={t('st.callsFromApp')} value={fig((s) => s.calls)} tone="accent" />
            <StatCard icon="star" label={t('st.rating')} value={fig((s) => (ratingLabel(s.rating) ? `★ ${ratingLabel(s.rating)}` : '–'))} tone="neutral" />
          </View>
          <Txt variant="muted" style={styles.small}>
            {[
              stats.rating_count > 0 ? t('st.ratingCount', { n: stats.rating_count }) : null,
              stats.distance_estimated > 0 ? t('st.distanceApprox', { n: stats.distance_estimated }) : null,
              t('st.callsNote'),
            ]
              .filter(Boolean)
              .join(' ')}
          </Txt>
        </>
      ) : (
        <>
          <View style={styles.grid}>
            <StatCard icon="delivery" label={t('st.sent')} value={fig((s) => s.sent)} tone="neutral" />
            <StatCard icon="check" label={t('st.delivered')} value={fig((s) => s.delivered)} tone="success" />
            <StatCard icon="riders" label={t('st.riders')} value={fig((s) => s.riders)} tone="primary" />
          </View>
          {stats?.role === 'customer' ? (
            <Panel>
              <Txt variant="muted" style={styles.small}>
                {t('st.topRider')}
              </Txt>
              <Txt style={styles.top} numberOfLines={1}>
                {stats.top_rider_name
                  ? [stats.top_rider_name, riderCode(stats.top_rider_number)].filter(Boolean).join(' · ')
                  : t('st.noneYet')}
              </Txt>
              {stats.top_rider_uses ? (
                <Txt variant="muted" style={styles.small}>
                  {t('st.topRiderUses', { n: stats.top_rider_uses })}
                </Txt>
              ) : null}
            </Panel>
          ) : null}
        </>
      )}
      {stats === null ? (
        <Txt variant="muted" style={styles.small}>
          {t('st.failed')}
        </Txt>
      ) : null}
      <AdminButton title={t('hist.title')} kind="outline" icon="clock" onPress={() => router.push(historyPath)} />
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  small: { fontSize: 13, lineHeight: 18 },
  top: { fontSize: 17, lineHeight: 23, fontWeight: '500' },
});
