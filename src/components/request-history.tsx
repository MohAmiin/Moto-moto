import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AdminButton, AdminScreen, Badge, DetailBar, EmptyNote, Notice, Panel, TopBar, type BadgeTone } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n, type TKey } from '@/lib/i18n';
import { fetchHistory, shortKm } from '@/lib/requests';
import { riderCode } from '@/lib/rider';
import type { HistoryRow, RequestStatus } from '@/lib/types';
import { formatDate } from '@/lib/dates';

const PAGE = 30;

const STATUS: Record<RequestStatus, { key: TKey; tone: BadgeTone }> = {
  searching: { key: 'rq.stSearching', tone: 'accent' },
  accepted: { key: 'rq.sAccepted', tone: 'primary' },
  picked_up: { key: 'rq.sPicked', tone: 'primary' },
  delivered: { key: 'rq.sDelivered', tone: 'success' },
  cancelled: { key: 'rq.stCancelled', tone: 'neutral' },
  expired: { key: 'rq.stExpired', tone: 'warning' },
};

/**
 * Past requests for a customer (who rode for them; tap opens the request) or a rider (whose job it was,
 * the distance). Newest first, 30 at a time.
 */
/** `inTab`: shown as a bottom tab (a plain title bar, no back button). */
export function RequestHistory({ role, inTab = false }: { role: 'customer' | 'rider'; inTab?: boolean }) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [rows, setRows] = useState<HistoryRow[]>();
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await fetchHistory(null, PAGE);
      setRows(page);
      setMore(page.length === PAGE);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  async function loadMore() {
    if (!rows?.length) return;
    setLoadingMore(true);
    try {
      const page = await fetchHistory(rows[rows.length - 1].created_at, PAGE);
      setRows([...rows, ...page]);
      setMore(page.length === PAGE);
    } catch {
      setFailed(true);
    }
    setLoadingMore(false);
  }

  const when = (iso: string) =>
    formatDate(iso, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <AdminScreen
      header={inTab ? <TopBar title={t('hist.title')} showProfile={false} /> : <DetailBar title={t('hist.title')} />}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }>
      {failed ? <Notice icon="offline" title={t('hist.failed')} action={{ label: t('common.retry'), onPress: load }} /> : null}
      {rows === undefined ? (
        failed ? null : <ActivityIndicator style={{ marginTop: Spacing.five }} />
      ) : rows.length === 0 ? (
        <Panel>
          <EmptyNote icon="delivery" title={t('hist.empty')} body={role === 'customer' ? t('hist.emptyCustomer') : t('hist.emptyRider')} />
        </Panel>
      ) : (
        <Panel padded={false}>
          {rows.map((r, i) => {
            const s = STATUS[r.status];
            const place = [r.pickup_label || t('rq.pickup'), r.has_dropoff ? r.dropoff_label || t('rq.dropoff') : t('hist.noDropoff')].join(' → ');
            const who = role === 'customer' ? [r.other_name, riderCode(r.rider_number)].filter(Boolean).join(' · ') : r.other_name;
            const extra = [
              when(r.created_at),
              role === 'rider' && r.distance_km != null ? `${shortKm(Number(r.distance_km))}${r.distance_source === 'estimate' ? ` ${t('hist.approx')}` : ''}` : null,
              r.stars ? `★ ${r.stars}` : null,
              r.delivered_by === 'auto' ? t('hist.auto') : r.delivered_by === 'customer' ? t('hist.byCustomer') : null,
            ]
              .filter(Boolean)
              .join(' · ');
            const content = (
              <>
                <View style={styles.head}>
                  <Txt style={styles.who} numberOfLines={1}>
                    {who || t('hist.noRider')}
                  </Txt>
                  {r.customer_disputed ? <Badge tone="warning" label={t('hist.notArrived')} /> : null}
                  <Badge tone={s.tone} label={t(s.key)} />
                </View>
                <Txt variant="muted" style={styles.small} numberOfLines={1}>
                  {place}
                </Txt>
                <Txt variant="muted" style={styles.small}>
                  {extra}
                </Txt>
              </>
            );
            const rowStyle = [styles.row, i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }];
            return role === 'customer' ? (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })}
                style={({ pressed }) => [...rowStyle, pressed && { opacity: 0.7 }]}>
                {content}
              </Pressable>
            ) : (
              <View key={r.id} style={rowStyle} accessible>
                {content}
              </View>
            );
          })}
        </Panel>
      )}
      {more ? <AdminButton title={t('hist.more')} kind="outline" onPress={loadMore} loading={loadingMore} /> : null}
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  who: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
});
