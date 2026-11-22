import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { AdminButton, AdminScreen, Badge, EmptyNote, FilterChips, ListRow, Notice, Panel, SearchField, TopBar, type BadgeTone } from '@/components/kit';
import { ConnectionBanner } from '@/components/connection-banner';
import { RiderAvatar } from '@/components/rider-avatar';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  approveRiders,
  fetchApplications,
  fetchOnlineRiders,
  matchesRiderNumber,
  onlineLabel,
  phoneConfirmed,
  searchKey,
  useAdminRefresh,
  usePullToRefresh,
  type Application,
  type BulkApproveResult,
  type OnlineRider,
} from '@/lib/admin';
import { formatPhone } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import { MEMBERSHIP_LOOK, fetchMembershipSettings, fetchMemberships, planName } from '@/lib/membership';
import { fetchRequirePhoneCheck, riderCode } from '@/lib/rider';
import type { Membership } from '@/lib/types';
import { formatDate } from '@/lib/dates';

// Membership lists only appear while paid membership is on: ending within 7 days, ended, never paid.
const FILTERS = ['all', 'pending', 'approved', 'online', 'week', 'expired', 'unpaid', 'rejected'] as const;
const MEMBERSHIP_FILTERS: readonly string[] = ['week', 'expired', 'unpaid'];
// Older links from the overview.
const LEGACY_FILTER: Record<string, string> = { expiring: 'week', renew: 'expired' };
const WEEK_MS = 7 * 86_400_000;

/** Paid time that runs out within the next 7 days (not already ended, not in the free period). */
function endsThisWeek(m: Membership | undefined, now: number) {
  if (!m?.expires_at || (m.status !== 'active' && m.status !== 'expiring')) return false;
  return new Date(m.expires_at).getTime() <= now + WEEK_MS;
}
type Filter = (typeof FILTERS)[number];

const REASON: Record<NonNullable<BulkApproveResult['reason']>, TKey> = {
  not_found: 'rap.reasonNotFound',
  not_pending: 'rap.reasonNotPending',
  phone_not_confirmed: 'rap.reasonPhone',
  failed: 'rap.reasonFailed',
};
const MAX_BULK = 50;

const STATUS: Record<Application['status'], { label: TKey; tone: BadgeTone }> = {
  pending: { label: 'admin.pending', tone: 'accent' },
  approved: { label: 'admin.approved', tone: 'success' },
  rejected: { label: 'admin.rejected', tone: 'danger' },
};

export default function Riders() {
  const theme = useTheme();
  const { t, language, locale } = useI18n();
  const params = useLocalSearchParams<{ filter?: string }>();
  const asFilter = (raw: string | undefined): Filter | null => {
    const f = raw ? (LEGACY_FILTER[raw] ?? raw) : raw;
    return f && (FILTERS as readonly string[]).includes(f) ? (f as Filter) : null;
  };
  const [filter, setFilter] = useState<Filter>(asFilter(params.filter) ?? 'all');
  // Overview links here with a filter, e.g. pending approvals; a new link switches to it.
  const [linked, setLinked] = useState(params.filter);
  if (params.filter !== linked) {
    setLinked(params.filter);
    const next = asFilter(params.filter);
    if (next) setFilter(next);
  }
  const [query, setQuery] = useState('');
  const [apps, setApps] = useState<Application[]>();
  const [online, setOnline] = useState<Map<string, OnlineRider>>(new Map());
  const [memberships, setMemberships] = useState<Map<string, Membership>>(new Map());
  const [required, setRequired] = useState(false);
  // When the memberships were loaded: "ends this week" is counted from then (not read while rendering).
  const [loadedAt, setLoadedAt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Bulk approval (Pending only): ticked riders, the in-page confirmation, and the last result.
  const [phoneCheck, setPhoneCheck] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [approving, setApproving] = useState(false);
  const [result, setResult] = useState<{ approved: number; failures: { name: string; code: string | null; reason: TKey }[] } | { error: true } | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [a, o, m, settings] = await Promise.all([
        fetchApplications(),
        fetchOnlineRiders(),
        // Memberships are an extra: if they can't be read, the list works as with membership off.
        fetchMemberships().catch(() => new Map<string, Membership>()),
        fetchMembershipSettings().catch(() => null),
        fetchRequirePhoneCheck().then(setPhoneCheck),
      ]);
      setApps(a);
      setOnline(new Map(o.map((r) => [r.id, r])));
      setMemberships(m);
      setLoadedAt(Date.now());
      setRequired(settings?.required ?? false);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useAdminRefresh(load, 'admin-riders');
  const pull = usePullToRefresh(load);

  const counts = useMemo(() => {
    const list = apps ?? [];
    return {
      all: list.length,
      pending: list.filter((a) => a.status === 'pending').length,
      approved: list.filter((a) => a.status === 'approved').length,
      rejected: list.filter((a) => a.status === 'rejected').length,
      online: list.filter((a) => online.has(a.user_id)).length,
      week: list.filter((a) => a.status === 'approved' && endsThisWeek(memberships.get(a.user_id), loadedAt)).length,
      expired: list.filter((a) => a.status === 'approved' && memberships.get(a.user_id)?.status === 'expired').length,
      unpaid: list.filter((a) => a.status === 'approved' && memberships.get(a.user_id)?.status === 'unpaid').length,
    } satisfies Record<Filter, number>;
  }, [apps, online, memberships, loadedAt]);
  // Membership filters only while paid membership is on.
  const filters = FILTERS.filter((f) => required || !MEMBERSHIP_FILTERS.includes(f));
  const activeFilter: Filter = filters.includes(filter) ? filter : 'all';

  const shown = useMemo(() => {
    const q = searchKey(query);
    return (apps ?? []).filter((a) => {
      const m = memberships.get(a.user_id)?.status;
      if (activeFilter === 'online' && !online.has(a.user_id)) return false;
      if (activeFilter === 'week' && !(a.status === 'approved' && endsThisWeek(memberships.get(a.user_id), loadedAt))) return false;
      if ((activeFilter === 'expired' || activeFilter === 'unpaid') && !(a.status === 'approved' && m === activeFilter)) return false;
      if (['pending', 'approved', 'rejected'].includes(activeFilter) && a.status !== activeFilter) return false;
      if (!q) return true;
      return (
        searchKey(a.profile?.full_name).includes(q) ||
        searchKey(a.profile?.phone).includes(q.replace(/^0/, '')) ||
        matchesRiderNumber(a.rider_number, query)
      );
    });
  }, [apps, activeFilter, query, online, memberships, loadedAt]);

  // Who can be ticked: pending riders, and while the phone check is on, only those with a confirmed number.
  const selectable = (a: Application) => a.status === 'pending' && (!phoneCheck || phoneConfirmed(a));
  const bulk = activeFilter === 'pending';
  const selectableShown = bulk ? shown.filter(selectable) : [];
  const chosen = (apps ?? []).filter((a) => selected.has(a.user_id) && selectable(a));
  const allTicked = selectableShown.length > 0 && selectableShown.every((a) => selected.has(a.user_id));

  function toggle(id: string) {
    setResult(null);
    setConfirming(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BULK) next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setResult(null);
    setConfirming(false);
    setSelected(allTicked ? new Set() : new Set(selectableShown.slice(0, MAX_BULK).map((a) => a.user_id)));
  }

  async function approveChosen() {
    const list = chosen;
    setApproving(true);
    try {
      const rows = await approveRiders(list.map((a) => a.user_id));
      const byId = new Map(list.map((a) => [a.user_id, a]));
      setResult({
        approved: rows.filter((r) => r.ok).length,
        failures: rows
          .filter((r) => !r.ok)
          .map((r) => ({
            name: byId.get(r.user_id)?.profile?.full_name ?? '—',
            code: riderCode(r.rider_number),
            reason: REASON[r.reason ?? 'failed'],
          })),
      });
      setSelected(new Set());
    } catch {
      setResult({ error: true });
    }
    setConfirming(false);
    setApproving(false);
    load();
  }

  const labels: Record<Filter, TKey> = {
    all: 'adm.all',
    pending: 'admin.pending',
    approved: 'admin.approved',
    rejected: 'admin.rejected',
    online: 'adm.reportingOnline',
    week: 'mem.filterWeek',
    expired: 'mem.expired',
    unpaid: 'mem.filterUnpaid',
  };

  return (
    <AdminScreen
      header={<TopBar title={t('adm.riders')} />}
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={theme.textSecondary} />}>
      <SearchField value={query} onChangeText={setQuery} placeholder={t('adm.searchRiders')} />
      <FilterChips
        options={filters.map((id) => ({ id, label: t(labels[id]), count: apps ? counts[id] : undefined }))}
        value={activeFilter}
        onChange={(f) => {
          setFilter(f);
          setSelected(new Set());
          setConfirming(false);
        }}
      />
      {failed ? <ConnectionBanner message={t('admin.loadFailed')} onRetry={load} retrying={refreshing} /> : null}

      {result ? (
        'error' in result ? (
          <Notice icon="attention" tone="danger" title={t('rap.bulkFailed')} />
        ) : (
          <Notice
            icon={result.failures.length ? 'attention' : 'check'}
            tone={result.failures.length ? 'danger' : 'info'}
            title={t('rap.approvedN', { n: result.approved })}
            body={result.failures.length ? result.failures.map((f) => `${[f.name, f.code].filter(Boolean).join(' ')}: ${t(f.reason)}`).join('\n') : undefined}
            action={{ label: t('jp.gotIt'), onPress: () => setResult(null) }}
          />
        )
      ) : null}

      {bulk && selectableShown.length > 0 ? (
        <Panel>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: allTicked }}
            onPress={toggleAll}
            style={styles.selectAll}
            hitSlop={6}>
            <Tick on={allTicked} />
            <Txt style={styles.selectAllText}>{t('rap.selectAll', { n: Math.min(selectableShown.length, MAX_BULK) })}</Txt>
          </Pressable>
          {phoneCheck ? (
            <Txt variant="muted" style={styles.small}>
              {t('rap.onlyConfirmed')}
            </Txt>
          ) : null}
          {confirming ? (
            <View style={[styles.confirm, { borderColor: theme.hairline, backgroundColor: theme.surfaceMuted }]} accessibilityLiveRegion="polite">
              <Txt style={styles.selectAllText}>{t('rap.confirmTitle', { n: chosen.length })}</Txt>
              {chosen.map((a) => (
                <Txt key={a.user_id} style={styles.small}>
                  • {a.profile?.full_name ?? '—'} · {riderCode(a.rider_number) ?? t('rap.newCode')}
                </Txt>
              ))}
              <View style={styles.confirmButtons}>
                <AdminButton title={t('acct.deleteCancel')} kind="outline" onPress={() => setConfirming(false)} disabled={approving} style={{ flex: 1 }} />
                <AdminButton title={t('admin.approve')} kind="accent" icon="check" onPress={approveChosen} loading={approving} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <AdminButton
              title={t('rap.approveSelected', { n: chosen.length })}
              kind="accent"
              icon="check"
              onPress={() => {
                setResult(null);
                setConfirming(true);
              }}
              disabled={chosen.length === 0}
            />
          )}
        </Panel>
      ) : null}

      <Panel padded={false}>
        {apps === undefined ? (
          <View style={styles.padded}>
            <EmptyNote icon="riders" title={failed ? t('adm.failedShort') : t('common.loading')} />
          </View>
        ) : shown.length === 0 ? (
          <View style={styles.padded}>
            <EmptyNote
              icon={query ? 'search' : 'riders'}
              title={query ? t('adm.noMatches') : t('admin.noApplications')}
              body={query ? t('adm.noMatchesBody') : activeFilter === 'pending' ? t('adm.noPendingBody') : undefined}
            />
          </View>
        ) : (
          shown.map((a, i) => {
            const live = online.get(a.user_id);
            // While paid membership is on, approved riders show their membership instead.
            const m = required && a.status === 'approved' ? memberships.get(a.user_id) : undefined;
            const status = m ? MEMBERSHIP_LOOK[m.status] : STATUS[a.status];
            const code = riderCode(a.rider_number);
            const name = a.profile?.full_name ?? '—';
            const canTick = bulk && selectable(a);
            const avatar = <RiderAvatar name={name} photoPath={a.profile?.photo_path} size={42} round />;
            return (
              <ListRow
                key={a.user_id}
                leading={
                  bulk ? (
                    <View style={styles.leading}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={name}
                        accessibilityState={{ checked: selected.has(a.user_id), disabled: !canTick }}
                        disabled={!canTick}
                        onPress={() => toggle(a.user_id)}
                        hitSlop={10}>
                        <Tick on={selected.has(a.user_id)} disabled={!canTick} />
                      </Pressable>
                      {avatar}
                    </View>
                  ) : (
                    avatar
                  )
                }
                title={name}
                subtitle={[
                  code,
                  formatPhone(a.profile?.phone),
                  live ? t(onlineLabel(live).label) : null,
                  // Membership lists: the last plan and when the paid time ends or ended.
                  m?.expires_at
                    ? [planName(m, language), t(m.status === 'expired' ? 'mem.endedShort' : 'mem.untilShort', { date: formatDate(m.expires_at, locale, { day: 'numeric', month: 'short' }) })]
                        .filter(Boolean)
                        .join(' ')
                    : null,
                  bulk && phoneCheck && !phoneConfirmed(a) ? t('rap.reasonPhone') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  a.profile?.disabled_at ? <Badge label={t('dz.disabledBadge')} tone="danger" /> : <Badge label={t(status.label)} tone={status.tone} />
                }
                onPress={() => router.push({ pathname: '/admin/rider/[id]', params: { id: a.user_id } })}
                last={i === shown.length - 1}
              />
            );
          })
        )}
      </Panel>
    </AdminScreen>
  );
}

/** A checkbox square. */
function Tick({ on, disabled = false }: { on: boolean; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.tick,
        { borderColor: on ? theme.primary : theme.textSecondary, backgroundColor: on ? theme.primary : 'transparent', opacity: disabled ? 0.35 : 1 },
      ]}>
      {on ? <Txt style={[styles.tickMark, { color: theme.onPrimary }]}>✓</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  leading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tick: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tickMark: { fontSize: 14, lineHeight: 16, fontWeight: '700' },
  selectAll: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  selectAllText: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
  confirm: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.three - 4, gap: 4 },
  confirmButtons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
});
