import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import {
  AdminIcon,
  AdminScreen,
  EmptyNote,
  ListRow,
  Panel,
  SectionTitle,
  StatCard,
  TopBar,
  type AdminIconName,
  type Metric,
} from '@/components/kit';
import { ConnectionBanner } from '@/components/connection-banner';
import { Tile } from '@/components/design';
import { RiderAvatar } from '@/components/rider-avatar';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { riderPoints } from '@/components/live-map/points';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  approveRiders,
  fetchApplications,
  fetchOnlineRiders,
  fetchPinResets,
  shortTime,
  startOfToday,
  useAdminRefresh,
  usePullToRefresh,
  type Application,
  type OnlineRider,
  type PinReset,
} from '@/lib/admin';
import { formatPhone } from '@/lib/format';
import { fetchMembershipSettings, fetchMemberships, needsPayment } from '@/lib/membership';
import { fetchInboxUnread } from '@/lib/office';
import { fetchRequestStats } from '@/lib/requests';
import { useI18n, type TKey } from '@/lib/i18n';
import { markStartup } from '@/lib/startup-timing';
import { supabase } from '@/lib/supabase';

/** Something that happened, taken from existing records (no invented events). */
type Activity = {
  key: string;
  at: string;
  kind: 'customerJoined' | 'applied' | 'approved' | 'rejected' | 'call' | 'reset';
  name: string;
  other?: string;
  riderId?: string;
};

const ACTIVITY: Record<Activity['kind'], { icon: AdminIconName; text: TKey }> = {
  customerJoined: { icon: 'personAdd', text: 'adm.actCustomerJoined' },
  applied: { icon: 'document', text: 'adm.actApplied' },
  approved: { icon: 'check', text: 'adm.actApproved' },
  rejected: { icon: 'cross', text: 'adm.actRejected' },
  call: { icon: 'phone', text: 'adm.actCall' },
  reset: { icon: 'key', text: 'adm.actReset' },
};

type CountResult = { count: number | null; error: unknown };

async function count(query: PromiseLike<CountResult>) {
  const { count: n, error } = await query;
  if (error) throw error;
  return n ?? 0;
}

async function fetchRecentCalls() {
  const { data, error } = await supabase.from('calls').select('id, created_at, caller_id, rider_id').order('created_at', { ascending: false }).limit(8);
  if (error) throw error;
  const calls = (data as { id: string; created_at: string; caller_id: string; rider_id: string }[]) ?? [];
  const ids = [...new Set(calls.flatMap((c) => [c.caller_id, c.rider_id]))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people, error: e } = await supabase.from('profiles').select('id, full_name').in('id', ids);
    if (e) throw e;
    for (const p of (people as { id: string; full_name: string }[]) ?? []) names.set(p.id, p.full_name);
  }
  return calls.map((c) => ({ ...c, caller: names.get(c.caller_id) ?? '—', rider: names.get(c.rider_id) ?? '—' }));
}

async function fetchNewCustomers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, created_at')
    .eq('role', 'customer')
    .order('created_at', { ascending: false })
    .limit(8);
  if (error) throw error;
  return (data as { id: string; full_name: string; created_at: string }[]) ?? [];
}

function buildActivity(
  apps: Application[],
  calls: Awaited<ReturnType<typeof fetchRecentCalls>>,
  customers: Awaited<ReturnType<typeof fetchNewCustomers>>,
  resets: PinReset[],
): Activity[] {
  const items: Activity[] = [];
  for (const a of apps) {
    const name = a.profile?.full_name ?? '—';
    items.push({ key: `applied-${a.user_id}`, at: a.created_at, kind: 'applied', name, riderId: a.user_id });
    if (a.reviewed_at && a.status !== 'pending') {
      items.push({ key: `reviewed-${a.user_id}`, at: a.reviewed_at, kind: a.status === 'approved' ? 'approved' : 'rejected', name, riderId: a.user_id });
    }
  }
  for (const c of calls) items.push({ key: `call-${c.id}`, at: c.created_at, kind: 'call', name: c.caller, other: c.rider, riderId: c.rider_id });
  for (const p of customers) items.push({ key: `customer-${p.id}`, at: p.created_at, kind: 'customerJoined', name: p.full_name });
  for (const r of resets) items.push({ key: `reset-${r.id}`, at: r.created_at, kind: 'reset', name: r.full_name ?? formatPhone(r.phone) });
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
}

export default function Overview() {
  const theme = useTheme();
  const { t, locale } = useI18n();
  // undefined while loading, null when that request failed, otherwise the real figure (which may be 0).
  const [online, setOnline] = useState<OnlineRider[] | null>();
  const [apps, setApps] = useState<Application[] | null>();
  const [resets, setResets] = useState<PinReset[] | null>();
  const [customers, setCustomers] = useState<Metric>();
  const [callsToday, setCallsToday] = useState<Metric>();
  const [deliveredToday, setDeliveredToday] = useState<Metric>();
  const [activity, setActivity] = useState<Activity[] | null>();
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Riders whose membership needs renewing (expiring, expired or unpaid); null while paid membership is off.
  const [renew, setRenew] = useState<{ user_id: string; due: boolean; expired: boolean }[] | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    const [r, a, p, c, k, calls, newCustomers] = await Promise.allSettled([
      fetchOnlineRiders(),
      fetchApplications(),
      fetchPinResets(),
      count(supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer')),
      count(supabase.from('calls').select('id', { count: 'exact', head: true }).gte('created_at', startOfToday())),
      fetchRecentCalls(),
      fetchNewCustomers(),
    ]);
    // Deliveries today come from the request figures; a failure leaves the rest alone.
    fetchRequestStats(new Date(startOfToday()))
      .then((x) => setDeliveredToday(x?.delivered ?? 0))
      .catch(() => setDeliveredToday((prev) => (prev === undefined ? null : prev)));
    // Memberships are an extra: a failure here leaves the rest of the overview alone.
    Promise.all([fetchMembershipSettings(), fetchMemberships()])
      .then(([settings, all]) =>
        setRenew(settings?.required ? [...all.entries()].filter(([, m]) => m.status === 'expiring' || needsPayment(m.status)).map(([user_id, m]) => ({ user_id, due: needsPayment(m.status), expired: m.status === 'expired' })) : null),
      )
      .catch(() => {});
    // A failed refresh keeps what was already on screen; a figure that never loaded shows as failed.
    const keep = <T,>(res: PromiseSettledResult<T>, set: (fn: (prev: T | null | undefined) => T | null | undefined) => void) =>
      set((prev) => (res.status === 'fulfilled' ? res.value : prev === undefined ? null : prev));
    keep(r, setOnline);
    keep(a, setApps);
    keep(p, setResets);
    keep(c, setCustomers);
    keep(k, setCallsToday);
    if (a.status === 'fulfilled' && calls.status === 'fulfilled' && newCustomers.status === 'fulfilled' && p.status === 'fulfilled') {
      setActivity(buildActivity(a.value, calls.value, newCustomers.value, p.value));
    } else {
      setActivity((prev) => (prev === undefined ? null : prev));
    }
    setFailed([r, a, p, c, k, calls, newCustomers].some((x) => x.status === 'rejected'));
    setRefreshing(false);
    markStartup('data');
  }, []);

  // Riders waiting for an answer in the Inbox; an extra, the dashboard works without it.
  const [unreadThreads, setUnreadThreads] = useState(0);
  const loadAll = useCallback(() => {
    fetchInboxUnread().then(setUnreadThreads, () => {});
    return load();
  }, [load]);
  useAdminRefresh(loadAll, 'admin-overview');
  const pull = usePullToRefresh(loadAll);

  // Riders reporting online (available or busy).
  const onlineCount: Metric = online === undefined ? undefined : online === null ? null : online.length;
  // "Available" is what customers get; busy and membership-hidden riders are reporting online but not available.
  const available: Metric = online === undefined ? undefined : online === null ? null : online.filter((x) => x.available).length;
  const busy: Metric = online === undefined ? undefined : online === null ? null : online.filter((x) => x.is_busy).length;
  const pendingApps = apps?.filter((x) => x.status === 'pending') ?? [];
  const pending: Metric = apps === undefined ? undefined : apps === null ? null : pendingApps.length;
  const resetCount: Metric = resets === undefined ? undefined : resets === null ? null : resets.length;
  // Only approved riders need a membership.
  const approved = new Set((apps ?? []).filter((x) => x.status === 'approved').map((x) => x.user_id));
  const renewList = renew?.filter((m) => approved.has(m.user_id)) ?? null;
  const renewCount = renewList ? renewList.length : 0;
  const mapData = useMemo<LiveMapData>(() => ({ me: null, riders: riderPoints(online ?? [], t) }), [online, t]);

  const names = (list: (string | null | undefined)[]) => {
    const shown = list.filter(Boolean).slice(0, 2).join(', ');
    return list.length > 2 ? t('adm.andMore', { names: shown, n: list.length - 2 }) : shown;
  };

  return (
    <AdminScreen
      header={<TopBar title={t('adm.dashboard')} subtitle="Jareeye Moto Delivery" />}
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={theme.textSecondary} />}>
      {failed ? <ConnectionBanner message={t('admin.loadFailed')} onRetry={load} retrying={refreshing} /> : null}

      <View style={styles.grid}>
        <StatCard icon="riders" label={t('adm.statOnline')} value={onlineCount} tone="success" onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: 'online' } })} />
        <StatCard icon="delivery" label={t('adm.statDeliveredToday')} value={deliveredToday} tone="primary" onPress={() => router.push('/admin/requests')} />
        <StatCard icon="customers" label={t('adm.statCustomers')} value={customers} tone="neutral" onPress={() => router.navigate('/admin/customers')} />
        <StatCard icon="document" label={t('adm.statPending')} value={pending} tone={pending ? 'accent' : 'neutral'} onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: 'pending' } })} />
      </View>
      <View style={[styles.secondary, { borderColor: theme.hairline, backgroundColor: theme.surface }]}>
        <AdminIcon name="phone" size={16} color={theme.textSecondary} />
        <Txt variant="muted" style={styles.secondaryLabel} numberOfLines={1}>
          {t('adm.secondaryLine', { busy: busy == null ? '–' : busy, available: available == null ? '–' : available })}
        </Txt>
        <Txt variant="muted" style={styles.secondaryLabel2}>
          {t('adm.callsToday')}
        </Txt>
        <Txt style={styles.secondaryValue}>{callsToday === undefined ? '…' : callsToday === null ? t('adm.failedShort') : callsToday}</Txt>
      </View>

      <SectionTitle title={t('adm.quick')} />
      <View style={styles.tiles}>
        <Tile dark icon="check" label={t('adm.qApprove')} onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: 'pending' } })} />
        <Tile icon="riders" label={t('adm.qRiders')} onPress={() => router.navigate('/admin/riders')} />
        <Tile icon="delivery" label={t('adm.qRequests')} onPress={() => router.push('/admin/requests')} />
        <Tile icon="settings" label={t('adm.qSettings')} onPress={() => router.navigate('/admin/settings')} />
      </View>
      <View style={styles.tiles}>
        <Tile icon="message" label={unreadThreads ? t('inbox.tileCount', { n: unreadThreads }) : t('inbox.title')} onPress={() => router.push('/admin/messages')} dark={!!unreadThreads} />
        <Tile icon="megaphone" label={t('ntf.tile')} onPress={() => router.push('/admin/notify')} />
      </View>

      {pendingApps.length > 0 ? (
        <>
          <SectionTitle
            title={t('adm.waiting', { n: pendingApps.length })}
            action={{ label: t('hm.seeAllShort'), onPress: () => router.navigate({ pathname: '/admin/riders', params: { filter: 'pending' } }) }}
          />
          <Panel padded={false}>
            {pendingApps.slice(0, 3).map((a, i, list) => (
              <PendingRider key={a.user_id} app={a} last={i === list.length - 1} onDone={load} />
            ))}
          </Panel>
        </>
      ) : null}

      <SectionTitle title={t('adm.attention')} />
      <Panel padded={false}>
        {pending === undefined || resetCount === undefined ? (
          <View style={styles.padded}>
            <EmptyNote icon="clock" title={t('common.loading')} />
          </View>
        ) : resetCount === 0 && renewCount === 0 ? (
          <View style={styles.padded}>
            <EmptyNote icon="check" title={t('adm.allClear')} body={t('adm.allClearBody')} />
          </View>
        ) : (
          <>
            <ListRow
              leading={<CountDot value={resetCount} />}
              title={t('adm.pinResets')}
              subtitle={
                resetCount === null ? t('adm.failedShort') : resetCount ? names((resets ?? []).map((x) => x.full_name ?? formatPhone(x.phone))) : t('adm.noneWaiting')
              }
              onPress={() => router.push('/admin/resets')}
              last={!renewList}
            />
            {renewList ? (
              <ListRow
                leading={<CountDot value={renewCount} />}
                title={t('mem.toRenew')}
                subtitle={
                  renewCount
                    ? names(renewList.map((m) => (apps ?? []).find((x) => x.user_id === m.user_id)?.profile?.full_name))
                    : t('adm.noneWaiting')
                }
                onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: renewList.some((m) => m.expired) ? 'expired' : renewList.some((m) => m.due) ? 'unpaid' : 'week' } })}
                last
              />
            ) : null}
          </>
        )}
      </Panel>

      <SectionTitle title={t('rq.admTitle')} />
      <Panel padded={false}>
        <ListRow
          leading={<AdminIcon name="delivery" size={20} color={theme.primaryText} />}
          title={t('rq.admOpen')}
          subtitle={t('rq.admOpenSub')}
          onPress={() => router.push('/admin/requests')}
          last
        />
      </Panel>

      <SectionTitle title={t('adm.ridersOnMap')} action={{ label: t('adm.openMap'), onPress: () => router.push('/admin/map') }} />
      <Panel padded={false}>
        {online === undefined ? (
          <View style={styles.padded}>
            <EmptyNote icon="map" title={t('common.loading')} />
          </View>
        ) : online === null ? (
          <View style={styles.padded}>
            <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />
          </View>
        ) : online.length === 0 ? (
          <View style={styles.padded}>
            <EmptyNote icon="map" title={t('admin.noOnline')} body={t('adm.noOnlineBody')} />
          </View>
        ) : (
          <LiveMap data={mapData} height={190} rounded={false} />
        )}
      </Panel>

      <SectionTitle title={t('adm.recent')} />
      <Panel padded={false}>
        {activity === undefined ? (
          <View style={styles.padded}>
            <EmptyNote icon="clock" title={t('common.loading')} />
          </View>
        ) : activity === null ? (
          <View style={styles.padded}>
            <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />
          </View>
        ) : activity.length === 0 ? (
          <View style={styles.padded}>
            <EmptyNote icon="clock" title={t('adm.noActivity')} body={t('adm.noActivityBody')} />
          </View>
        ) : (
          activity.map((item, i) => (
            <ListRow
              key={item.key}
              leading={
                <View style={[styles.activityIcon, { backgroundColor: theme.surfaceMuted }]}>
                  <AdminIcon name={ACTIVITY[item.kind].icon} size={16} color={theme.textSecondary} />
                </View>
              }
              title={t(ACTIVITY[item.kind].text, { name: item.name, other: item.other ?? '' })}
              subtitle={shortTime(item.at, locale)}
              onPress={item.riderId ? () => router.push({ pathname: '/admin/rider/[id]', params: { id: item.riderId! } }) : undefined}
              last={i === activity.length - 1}
            />
          ))
        )}
      </Panel>
    </AdminScreen>
  );
}

/**
 * A rider waiting for approval: ✓ asks "Approve?" in the row, then approves (logged like any approval);
 * ✗ opens the rider's page, where rejecting is reviewed as before.
 */
function PendingRider({ app, last, onDone }: { app: Application; last: boolean; onDone: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const name = app.profile?.full_name ?? '—';
  const open = () => router.push({ pathname: '/admin/rider/[id]', params: { id: app.user_id } });

  async function approve() {
    setBusy(true);
    try {
      const [r] = await approveRiders([app.user_id]);
      if (r?.ok) onDone();
      else setMessage(t(r?.reason === 'phone_not_confirmed' ? 'rap.reasonPhone' : r?.reason === 'not_pending' ? 'rap.reasonNotPending' : 'rap.reasonFailed'));
    } catch {
      setMessage(t('rap.reasonFailed'));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <ListRow
      leading={<RiderAvatar name={name} photoPath={app.profile?.photo_path ?? null} size={40} round />}
      title={name}
      subtitle={message ?? [app.plate, app.district, t(app.reviewed_at ? 'adm.resubmitted' : 'adm.newApplication')].filter(Boolean).join(' · ')}
      onPress={open}
      last={last}
      trailing={
        confirm ? (
          <View style={styles.actions}>
            <SmallButton label={t('adm.approveYes')} color={theme.onPrimary} bg={theme.primary} onPress={approve} busy={busy} />
            <SmallButton label={t('rq.keepIt')} color={theme.text} bg={theme.surfaceMuted} onPress={() => setConfirm(false)} />
          </View>
        ) : (
          <View style={styles.actions}>
            <SquareButton icon="check" label={t('adm.approveName', { name })} color={theme.onPrimary} bg={theme.success} onPress={() => setConfirm(true)} />
            <SquareButton icon="cross" label={t('adm.reviewName', { name })} color={theme.danger} bg={theme.dangerSoft} onPress={open} />
          </View>
        )
      }
    />
  );
}

function SquareButton({ icon, label, color, bg, onPress }: { icon: AdminIconName; label: string; color: string; bg: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.square, { backgroundColor: bg, opacity: pressed ? 0.8 : 1 }]}>
      <AdminIcon name={icon} size={20} color={color} />
    </Pressable>
  );
}

function SmallButton({ label, color, bg, onPress, busy = false }: { label: string; color: string; bg: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={busy} style={({ pressed }) => [styles.smallBtn, { backgroundColor: bg, opacity: pressed || busy ? 0.7 : 1 }]}>
      <Txt style={[styles.smallBtnText, { color }]}>{label}</Txt>
    </Pressable>
  );
}

/** A round count: orange when something is waiting, grey at zero. */
function CountDot({ value }: { value: Metric }) {
  const theme = useTheme();
  const waiting = typeof value === 'number' && value > 0;
  return (
    <View style={[styles.count, { backgroundColor: waiting ? theme.accent : theme.surfaceMuted }]}>
      <Txt style={[styles.countText, { color: waiting ? '#1A1206' : theme.textSecondary }]}>{value == null ? '–' : value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two + 2 },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    minHeight: 44,
    marginTop: -Spacing.one,
  },
  secondaryLabel: { flex: 1, fontSize: 13 },
  secondaryLabel2: { fontSize: 13 },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.one + 2 },
  square: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  smallBtn: { minHeight: 36, borderRadius: 10, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  smallBtnText: { fontSize: 13, fontWeight: '500' },
  secondaryValue: { fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  padded: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  count: { minWidth: 32, minHeight: 32, borderRadius: 16, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] },
  activityIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
