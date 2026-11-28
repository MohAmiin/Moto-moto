import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  AdminIcon,
  AdminScreen,
  EmptyNote,
  ListRow,
  Panel,
  SectionTitle,
  Segmented,
  AdminButton,
  type AdminIconName,
  type Metric,
} from '@/components/kit';
import { ConnectionBanner } from '@/components/connection-banner';
import { Tile } from '@/components/design';
import { RiderAvatar } from '@/components/rider-avatar';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { riderPoints } from '@/components/live-map/points';
import { BrandLogo } from '@/components/brand-logo';
import { Txt } from '@/components/ui';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { telUrl } from '@/lib/call-log';
import { formatDate } from '@/lib/dates';
import { riderCode } from '@/lib/rider';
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
  const [requestsToday, setRequestsToday] = useState<Metric>();
  const [tab, setTab] = useState<'apps' | 'pin' | 'online'>('apps');
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= 1000;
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
      .then((x) => {
        setDeliveredToday(x?.delivered ?? 0);
        setRequestsToday(x?.sent ?? 0);
      })
      .catch(() => {
        setDeliveredToday((prev) => (prev === undefined ? null : prev));
        setRequestsToday((prev) => (prev === undefined ? null : prev));
      });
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
  const approvedCount: Metric = apps === undefined ? undefined : apps === null ? null : approved.size;
  const waitingForYou: Metric = typeof pending === 'number' && typeof resetCount === 'number' ? pending + resetCount : pending === null || resetCount === null ? null : undefined;
  const show = (v: Metric) => (v === undefined ? '…' : v === null ? '–' : String(v));
  const mapData = useMemo<LiveMapData>(() => ({ me: null, riders: riderPoints(online ?? [], t) }), [online, t]);

  const names = (list: (string | null | undefined)[]) => {
    const shown = list.filter(Boolean).slice(0, 2).join(', ');
    return list.length > 2 ? t('adm.andMore', { names: shown, n: list.length - 2 }) : shown;
  };

  return (
    <AdminScreen
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={theme.textSecondary} />}>
      {/* Ink header: logo, Admin pill and the four figures (one row of four on a wide screen). */}
      <View style={[styles.inkHead, { backgroundColor: INK.canvas }]}>
        {wide ? null : (
          <View style={styles.inkBar}>
            <BrandLogo variant="full" on="dark" style={styles.inkLogo} label="Jareeye Moto Delivery" />
            <View style={[styles.adminPill, { borderColor: INK.border }]}>
              <Txt style={[styles.adminPillText, { color: INK.text }]}>{t('adm.adminPill')}</Txt>
            </View>
          </View>
        )}
        <View style={[styles.inkGrid, wide && { flexWrap: 'nowrap' }]}>
          <InkTile
            value={`${show(onlineCount)} / ${show(approvedCount)}`}
            label={t('adm.onlineApproved')}
            wide={wide}
            onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: 'online' } })}
          />
          <InkTile value={show(callsToday)} label={t('adm.callsToday')} wide={wide} />
          <InkTile value={show(requestsToday)} label={t('adm.requestsToday')} wide={wide} onPress={() => router.push('/admin/requests')} />
          <InkTile value={show(waitingForYou)} label={t('adm.waitingForYou')} wide={wide} orange onPress={() => setTab(pending ? 'apps' : 'pin')} />
        </View>
      </View>
      {failed ? <ConnectionBanner message={t('admin.loadFailed')} onRetry={load} retrying={refreshing} /> : null}

      <Segmented
        options={[
          { id: 'apps' as const, label: t('adm.segApps'), count: typeof pending === 'number' ? pending : undefined },
          { id: 'pin' as const, label: t('adm.segPin'), count: typeof resetCount === 'number' ? resetCount : undefined },
          { id: 'online' as const, label: t('adm.segOnline'), count: typeof onlineCount === 'number' ? onlineCount : undefined },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'apps' ? (
        apps === undefined ? (
          <Panel>
            <EmptyNote icon="clock" title={t('common.loading')} />
          </Panel>
        ) : pendingApps.length === 0 ? (
          <Panel>
            <EmptyNote icon="check" title={t('adm.noneWaiting')} />
          </Panel>
        ) : (
          <>
            <LeadApplication app={pendingApps[0]} onDone={load} />
            {pendingApps.length > 1 ? (
              <Panel padded={false}>
                {pendingApps.slice(1, 6).map((a, i, list) => (
                  <PendingRider key={a.user_id} app={a} last={i === list.length - 1} onDone={load} />
                ))}
              </Panel>
            ) : null}
            {pendingApps.length > 6 ? (
              <AdminButton
                title={t('hm.seeAll', { n: pendingApps.length })}
                kind="outline"
                onPress={() => router.navigate({ pathname: '/admin/riders', params: { filter: 'pending' } })}
              />
            ) : null}
          </>
        )
      ) : tab === 'pin' ? (
        resets === undefined ? (
          <Panel>
            <EmptyNote icon="clock" title={t('common.loading')} />
          </Panel>
        ) : !resets || resets.length === 0 ? (
          <Panel>
            <EmptyNote icon="key" title={resets === null ? t('adm.failedShort') : t('admin.noResets')} />
          </Panel>
        ) : (
          resets.map((r) => (
            <View key={r.id} style={[styles.resetCard, { backgroundColor: theme.accentSoft }]}>
              <Txt style={[styles.resetHint, { color: theme.accentText }]}>{t('adm.resetHintShort')}</Txt>
              <Txt style={styles.resetName}>{r.full_name ?? formatPhone(r.phone)}</Txt>
              <Txt style={styles.resetPhone}>{formatPhone(r.phone)}</Txt>
              <View style={styles.resetButtons}>
                <AdminButton title={t('ct.call')} kind="outline" icon="phone" onPress={() => Linking.openURL(telUrl(r.phone))} style={{ flex: 1 }} />
                <AdminButton title={t('adm.approvePin')} kind="dark" onPress={() => router.push('/admin/resets')} style={{ flex: 1 }} />
              </View>
            </View>
          ))
        )
      ) : online === undefined ? (
        <Panel>
          <EmptyNote icon="clock" title={t('common.loading')} />
        </Panel>
      ) : !online || online.length === 0 ? (
        <Panel>
          <EmptyNote icon="riders" title={online === null ? t('adm.failedShort') : t('admin.noOnline')} body={online === null ? undefined : t('adm.noOnlineBody')} />
        </Panel>
      ) : (
        <Panel padded={false}>
          {online.map((o, i) => (
            <ListRow
              key={o.id}
              leading={<RiderAvatar name={o.full_name} photoPath={o.photo_path} size={40} />}
              title={o.full_name}
              subtitle={[riderCode(o.rider_number), o.area].filter(Boolean).join(' · ')}
              trailing={
                <Txt style={[styles.presence, { color: o.is_busy ? theme.warning : theme.success }]}>{o.is_busy ? t('rx.pillBusy') : t('adm.free')}</Txt>
              }
              onPress={() => router.push({ pathname: '/admin/rider/[id]', params: { id: o.id } })}
              last={i === online.length - 1}
            />
          ))}
        </Panel>
      )}

      <View style={[styles.secondary, { borderColor: theme.hairline, backgroundColor: theme.surface }]}>
        <AdminIcon name="delivery" size={16} color={theme.textSecondary} />
        <Txt variant="muted" style={styles.secondaryLabel} numberOfLines={1}>
          {t('adm.secondaryLine', { busy: busy == null ? '–' : busy, available: available == null ? '–' : available })}
        </Txt>
        <Txt variant="muted" style={styles.secondaryLabel2}>
          {t('adm.statDeliveredToday')}
        </Txt>
        <Txt style={styles.secondaryValue}>{show(deliveredToday)}</Txt>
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
          leading={<AdminIcon name="delivery" size={20} color={theme.text} />}
          title={t('rq.admOpen')}
          subtitle={t('rq.admOpenSub')}
          onPress={() => router.push('/admin/requests')}
        />
        <ListRow
          leading={<AdminIcon name="customers" size={20} color={theme.text} />}
          title={t('adm.statCustomers')}
          trailing={<Txt style={styles.secondaryValue}>{show(customers)}</Txt>}
          onPress={() => router.navigate('/admin/customers')}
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

/** A figure in the ink header; `orange` for the one that needs the admin. */
function InkTile({ value, label, onPress, orange = false, wide }: { value: string; label: string; onPress?: () => void; orange?: boolean; wide: boolean }) {
  const fg = orange ? INK.onPrimary : INK.text;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.inkTile,
        wide && { flexBasis: 0 },
        { backgroundColor: orange ? INK.primary : INK.surface, borderColor: orange ? INK.primary : INK.hairline, opacity: pressed ? 0.85 : 1 },
      ]}>
      <Txt style={[styles.inkValue, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt style={[styles.inkLabel, { color: orange ? INK.onPrimary : INK.textSecondary }]} numberOfLines={2}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** The first application waiting: a big card with the details and Reject / Approve rider. */
function LeadApplication({ app, onDone }: { app: Application; onDone: () => void }) {
  const theme = useTheme();
  const { t, locale } = useI18n();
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

  const boxes = [
    { label: t('common.plate'), value: app.plate || '—' },
    { label: t('common.district'), value: app.district || '—' },
    // The photo itself is on the rider's page.
    { label: t('adm.idPhoto'), value: app.id_photo_path ? t('adm.view') : '—', link: !!app.id_photo_path },
  ];
  return (
    <Panel style={styles.lead}>
      <Pressable accessibilityRole="button" onPress={open} style={styles.leadHead}>
        <RiderAvatar name={name} photoPath={app.profile?.photo_path ?? null} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.leadName} numberOfLines={1}>
            {name}
          </Txt>
          <Txt variant="muted" style={styles.leadMeta} numberOfLines={1}>
            {[formatPhone(app.profile?.phone ?? null), formatDate(app.created_at, locale, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </Pressable>
      <View style={styles.boxes}>
        {boxes.map((b) => (
          <Pressable
            key={b.label}
            disabled={!b.link}
            onPress={open}
            accessibilityRole={b.link ? 'link' : undefined}
            style={[styles.box, { backgroundColor: theme.sand }]}>
            <Txt style={[styles.boxLabel, { color: theme.textSecondary }]} numberOfLines={1}>
              {b.label}
            </Txt>
            <Txt style={[styles.boxValue, b.link && { textDecorationLine: 'underline' }]} numberOfLines={1}>
              {b.value}
            </Txt>
          </Pressable>
        ))}
      </View>
      {message ? (
        <Txt color="danger" style={{ fontSize: 13, lineHeight: 18 }}>
          {message}
        </Txt>
      ) : null}
      <View style={styles.leadButtons}>
        <AdminButton title={confirm ? t('rq.keepIt') : t('admin.reject')} kind="outline" onPress={confirm ? () => setConfirm(false) : open} style={{ flex: 1 }} />
        <AdminButton title={confirm ? t('adm.approveYes') : t('adm.approveRider')} onPress={confirm ? approve : () => setConfirm(true)} loading={busy} style={{ flex: 1.4 }} />
      </View>
    </Panel>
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
      <Txt style={[styles.countText, { color: waiting ? theme.onPrimary : theme.textSecondary }]}>{value == null ? '–' : value}</Txt>
    </View>
  );
}

/** The header block is ink in both looks. */
const INK = Colors.dark;

const styles = StyleSheet.create({
  inkHead: { marginHorizontal: -Spacing.three, marginTop: -Spacing.three, padding: Spacing.three, paddingTop: Spacing.three, gap: Spacing.three, borderBottomLeftRadius: Radius.large, borderBottomRightRadius: Radius.large },
  inkBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inkLogo: { height: 36 },
  adminPill: { borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 4 },
  adminPillText: { fontSize: 12, lineHeight: 16, fontWeight: '700', letterSpacing: 0.5 },
  inkGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  inkTile: { flexGrow: 1, flexBasis: '46%', minHeight: 96, borderRadius: Radius.tile, borderWidth: 1, padding: Spacing.three - 2, justifyContent: 'space-between', gap: 4 },
  inkValue: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  inkLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  resetCard: { borderRadius: Radius.card, padding: Spacing.three, gap: 4 },
  resetHint: { fontSize: 13, lineHeight: 18, fontWeight: '600', marginBottom: Spacing.one },
  resetName: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  resetPhone: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  resetButtons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  presence: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  lead: { padding: Spacing.four - 4, gap: Spacing.three },
  leadHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  leadName: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  leadMeta: { fontSize: 13, lineHeight: 18 },
  boxes: { flexDirection: 'row', gap: Spacing.two },
  box: { flex: 1, borderRadius: 14, padding: Spacing.two + 2, gap: 2, minHeight: 56 },
  boxLabel: { ...Type.label, fontSize: 10, lineHeight: 13 },
  boxValue: { fontSize: 14, lineHeight: 19, fontWeight: '700' },
  leadButtons: { flexDirection: 'row', gap: Spacing.two },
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
