import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { RequestForm } from '@/app/(customer)/request/new';
import { AccountDisabled } from '@/components/account-disabled';
import { DangerZone } from '@/components/admin/danger-zone';
import { MembershipSettingsSection } from '@/components/admin/membership-settings';
import { RiderMembership } from '@/components/admin/rider-membership';
import { MembershipView } from '@/components/rider/membership-view';
import { SupportSettingsSection } from '@/components/admin/support-settings';
import { CustomerHomeView } from '@/components/customer-home';
import { ActiveJobView } from '@/components/rider/active-job';
import { AdminScreen, DetailBar } from '@/components/kit';
import { LiveMap } from '@/components/live-map';
import { riderPoints } from '@/components/live-map/points';
import { useI18n } from '@/lib/i18n';
import { MyStatsView } from '@/components/my-stats';
import { RiderHomeView, type RiderState } from '@/components/rider-home';
import type { StatsPeriod } from '@/lib/requests';
import type { MyMembership } from '@/lib/membership';
import type {
  CustomerStats,
  MembershipPayment,
  MembershipPlan,
  MotoRequestDetail,
  MyMembershipPayment,
  NearbyRider,
  RequestStatus,
  RiderStats,
} from '@/lib/types';

// Development only (guarded by __DEV__ in app/_layout.tsx): screens with made-up sample data, so the
// redesign can be checked and screenshotted without signing in as real people or creating requests.
// Nothing here reads or writes the database.
//
//   /preview?screen=home&state=none|searching|accepted|picked_up|delivered&all=1&empty=1
//   /preview?screen=rider&state=offline|available|busy
//   /preview?screen=stats&role=customer|rider&new=1
//   /preview?screen=request&step=form|dropoff&extras=1
//   /preview?screen=job&state=accepted|picked_up&receiver=1
//   /preview?screen=disabled
//   /preview?screen=danger&role=rider|customer&state=disable|emergency|delete1|delete2|disabled
//   /preview?screen=membership&state=off|free|active|expiring|expired|unpaid
//   /preview?screen=memadmin&state=settings|edit|rider

// Membership samples (module constants, so their identity is stable between renders).
const HOUR = 3_600_000;
const NOW = Date.now();
const PLANS: MembershipPlan[] = [
  { id: 'p1', code: 'daily', name_en: 'Daily', name_so: 'Maalinle', duration_hours: 24, price_usd: 0.4, active: false, needs_gateway: true, sort: 1 },
  { id: 'p2', code: 'weekly', name_en: 'Weekly', name_so: 'Toddobaadle', duration_hours: 168, price_usd: 2, active: true, needs_gateway: false, sort: 2 },
  { id: 'p3', code: 'monthly', name_en: 'Monthly', name_so: 'Bille', duration_hours: 720, price_usd: 6, active: true, needs_gateway: false, sort: 3 },
];
const PLANS_ON_SALE = PLANS.filter((p) => p.active);
const INSTRUCTIONS = 'Pay to ZAAD merchant 000000 (sample). Write your JRY number. Questions: call the Jareeye office.';
const MY_PAYMENTS: MyMembershipPayment[] = [
  { id: 'm2', kind: 'payment', amount_usd: 6, method: 'zaad', plan_name_en: 'Monthly', plan_name_so: 'Bille', periods: 1, confirmed_at: new Date(NOW - 2 * 24 * HOUR).toISOString(), period_start: new Date(NOW + 12 * 24 * HOUR).toISOString(), period_end: new Date(NOW + 42 * 24 * HOUR).toISOString() },
  { id: 'm1', kind: 'payment', amount_usd: 4, method: 'edahab', plan_name_en: 'Weekly', plan_name_so: 'Toddobaadle', periods: 2, confirmed_at: new Date(NOW - 2 * 24 * HOUR - HOUR).toISOString(), period_start: new Date(NOW - 2 * 24 * HOUR).toISOString(), period_end: new Date(NOW + 12 * 24 * HOUR).toISOString() },
];
function myMembership(state: string): MyMembership {
  const base = { price_usd: 6, instructions: INSTRUCTIONS, required: true, free_until: null, plan_name_en: 'Monthly', plan_name_so: 'Bille' };
  switch (state) {
    case 'off':
      return { ...base, status: 'free', expires_at: null, days_left: null, required: false, plan_name_en: null, plan_name_so: null };
    case 'free':
      return { ...base, status: 'free', expires_at: null, days_left: null, free_until: new Date(NOW + 40 * 24 * HOUR).toISOString(), plan_name_en: null, plan_name_so: null };
    case 'expiring':
      return { ...base, status: 'expiring', expires_at: new Date(NOW + 2 * 24 * HOUR).toISOString(), days_left: 2, plan_name_en: 'Weekly', plan_name_so: 'Toddobaadle' };
    case 'expired':
      return { ...base, status: 'expired', expires_at: new Date(NOW - 5 * HOUR).toISOString(), days_left: 0 };
    case 'unpaid':
      return { ...base, status: 'unpaid', expires_at: null, days_left: null, plan_name_en: null, plan_name_so: null };
    default:
      return { ...base, status: 'active', expires_at: new Date(NOW + 42 * 24 * HOUR).toISOString(), days_left: 42 };
  }
}
const ADMIN_SETTINGS = { required: true, price_usd: 1, instructions: INSTRUCTIONS, first_enabled_at: null, free_until: null, updated_at: new Date(NOW).toISOString() };
const ADMIN_SAMPLE = { settings: ADMIN_SETTINGS, plans: PLANS };
const ADMIN_SAMPLE_EDIT = { settings: ADMIN_SETTINGS, plans: PLANS, editing: 'p1' };
const ADMIN_HISTORY: MembershipPayment[] = [
  { id: 'h1', kind: 'payment', amount_usd: 4, method: 'zaad', reference: 'ZD123456', received_into: null, confirmed_at: new Date(NOW - 3 * 24 * HOUR).toISOString(), confirmed_by_name: 'Sample Admin', previous_expires_at: null, period_start: new Date(NOW - 3 * 24 * HOUR).toISOString(), period_end: new Date(NOW + 11 * 24 * HOUR).toISOString(), plan_name_en: 'Weekly', plan_name_so: 'Toddobaadle', periods: 2, source: 'manual' },
];
const RIDER_SAMPLE = {
  membership: { status: 'active' as const, expires_at: new Date(NOW + 11 * 24 * HOUR).toISOString(), days_left: 11, plan_name_en: 'Weekly', plan_name_so: 'Toddobaadle' },
  history: ADMIN_HISTORY,
  plans: PLANS_ON_SALE,
};

const RIDERS: NearbyRider[] = [
  sample('r1', 'Sample Rider A', 3, 0.6, 4.8, 12),
  sample('r2', 'Sample Rider B', 5, 1.1, 4.6, 7),
  sample('r3', 'Sample Rider C', 9, 1.7, 5, 1),
  sample('r4', 'Sample Rider D', 11, 2.6, null, 0),
  sample('r5', 'Sample Rider E', 12, 3.4, 4.2, 5),
];

function sample(id: string, name: string, n: number, km: number, rating: number | null, count: number): NearbyRider {
  return {
    id,
    full_name: name,
    // Not a real number; Call does nothing in the preview.
    phone: '252630000000',
    plate: `HG ${1000 + n}`,
    area: 'Jigjiga Yar',
    lat: 9.56 + km / 111,
    lng: 44.065,
    distance_km: km,
    last_seen_at: new Date().toISOString(),
    photo_path: null,
    rider_number: n,
    rating,
    rating_count: count,
    is_busy: false,
  };
}

function detail(status: RequestStatus): MotoRequestDetail {
  const now = new Date().toISOString();
  const accepted = status !== 'searching';
  return {
    id: 'q1',
    status,
    wave: 1,
    pickup_lat: 9.56,
    pickup_lng: 44.065,
    pickup_label: 'Jigjiga Yar',
    dropoff_lat: null,
    dropoff_lng: null,
    dropoff_label: null,
    note: null,
    created_at: now,
    accepted_at: accepted ? now : null,
    picked_up_at: status === 'picked_up' || status === 'delivered' ? now : null,
    delivered_at: status === 'delivered' ? now : null,
    cancelled_at: null,
    expired_at: null,
    expires_at: now,
    rated_at: null,
    offered_count: 3,
    wave1_count: 3,
    wave2_count: 0,
    rider_id: accepted ? 'r1' : null,
    rider_name: accepted ? 'Sample Rider A' : null,
    rider_phone: accepted ? '252630000000' : null,
    rider_photo_path: null,
    rider_number: accepted ? 3 : null,
    rider_plate: accepted ? 'HG 1003' : null,
    rider_rating: accepted ? 4.8 : null,
    rider_rating_count: accepted ? 12 : null,
    rider_lat: accepted ? 9.5655 : null,
    rider_lng: accepted ? 44.065 : null,
    rider_seen_at: accepted ? now : null,
    customer_name: null,
    customer_phone: null,
    can_rate: status === 'delivered',
    picked_up_by: null,
    delivered_by: null,
    arrival_asked_at: null,
    customer_confirmed_at: null,
    customer_disputed_at: null,
    dispute_resolved_at: null,
    distance_km: null,
    distance_source: null,
    number: 124,
  };
}

const noop = () => {};

const CUSTOMER_STATS: CustomerStats = {
  role: 'customer',
  sent: 9,
  delivered: 7,
  riders: 3,
  top_rider_name: 'Sample Rider A',
  top_rider_number: 3,
  top_rider_uses: 4,
} as CustomerStats;

function riderStats(isNew: boolean): RiderStats {
  return {
    role: 'rider',
    delivered: 23,
    distance_km: 61.4,
    distance_estimated: 2,
    customers: 15,
    calls: 31,
    rating: 4.7,
    rating_count: isNew ? 3 : 12,
  } as RiderStats;
}

function RiderPreview({ state }: { state: RiderState }) {
  const text = {
    offline: ['You are offline', "Customers can't see you. Go online when you're ready."],
    available: ['Available', 'Customers near you can see you and call 63 000 0000.'],
    busy: ['Busy · 12 min left', 'You show as available again at 14:20.'],
    job: ['On a job', 'Customers don\'t see you until it\'s delivered.'],
  }[state];
  return (
    <RiderHomeView
      name="Sample Rider A"
      photoPath={null}
      code="JRY-003"
      plate="HG 1003"
      state={state}
      title={text[0]}
      body={text[1]}
      pending={null}
      blocked={false}
      deliveries={12}
      callsToday={4}
      rating="4.8"
      membership={{ label: 'Active', tone: 'success' }}
      onGoOnline={noop}
      onGoOffline={noop}
      onBusy={noop}
      onFree={noop}
      onDeliveries={noop}
      onStats={noop}
      onAccount={noop}
      onMembership={noop}
    />
  );
}

function StatsPreview({ role, isNew }: { role: 'customer' | 'rider'; isNew: boolean }) {
  const [period, setPeriod] = useState<StatsPeriod>('month');
  return (
    <AdminScreen header={<DetailBar title="My stats" />} edges={['top', 'bottom']}>
      <MyStatsView stats={role === 'rider' ? riderStats(isNew) : CUSTOMER_STATS} period={period} onPeriod={setPeriod} onHistory={noop} role={role} />
    </AdminScreen>
  );
}

export default function Preview() {
  const { screen = 'home', state = 'none', all, empty, role, new: isNew } = useLocalSearchParams<{
    screen?: string;
    state?: string;
    all?: string;
    empty?: string;
    role?: string;
    new?: string;
  }>();
  const { t } = useI18n();
  if (screen === 'rider') return <RiderPreview state={(['offline', 'available', 'busy', 'job'] as const).find((s) => s === state) ?? 'available'} />;
  if (screen === 'disabled') return <AccountDisabled />;
  if (screen === 'membership') {
    return (
      <AdminScreen header={<DetailBar title={t('mem.sectionTitle')} />} edges={['top', 'bottom']}>
        <MembershipView membership={myMembership(state)} plans={PLANS_ON_SALE} payments={state === 'active' ? MY_PAYMENTS : []} />
      </AdminScreen>
    );
  }
  if (screen === 'memadmin') {
    return (
      <AdminScreen header={<DetailBar title={state === 'rider' ? 'Sample Rider A' : t('adm.settings')} />} edges={['top', 'bottom']}>
        {state === 'rider' ? <RiderMembership userId="sample" sample={RIDER_SAMPLE} /> : <MembershipSettingsSection sample={state === 'edit' ? ADMIN_SAMPLE_EDIT : ADMIN_SAMPLE} />}
      </AdminScreen>
    );
  }
  if (screen === 'danger') {
    const step = (['disable', 'emergency', 'delete1', 'delete2'] as const).find((s) => s === state) ?? null;
    return (
      <AdminScreen header={<DetailBar title={role === 'customer' ? 'Sample Customer' : 'Sample Rider A'} />} edges={['top', 'bottom']}>
        {role === 'customer' ? null : <SupportSettingsSection sample="252659740002" />}
        <DangerZone
          userId="sample"
          role={role === 'customer' ? 'customer' : 'rider'}
          name={role === 'customer' ? 'Sample Customer' : 'Sample Rider A'}
          disabledAt={state === 'disabled' ? new Date().toISOString() : null}
          onChanged={noop}
          onDeleted={noop}
          startStep={step}
        />
      </AdminScreen>
    );
  }
  if (screen === 'request') {
    return (
      <RequestForm
        sample={{ pickup: { lat: 9.56, lng: 44.065 }, step: state === 'dropoff' ? 'dropoff' : 'form', extras: !!all || state === 'extras', shop: state === 'shop' }}
      />
    );
  }
  if (screen === 'job') {
    const job = { ...detail(state === 'picked_up' ? 'picked_up' : 'accepted'), customer_name: 'Sample Customer', customer_phone: '252630000001' };
    return (
      <AdminScreen>
        <ActiveJobView
          request={job}
          coords={{ lat: 9.5655, lng: 44.059 }}
          receiver={empty ? null : { kind: 'dropoff', name: 'Sample Receiver', phone: '252630000002', added_at: '', updated_at: '' }}
          pickupContact={empty ? null : { kind: 'pickup', name: 'Sample Shop', phone: '252630000003', added_at: '', updated_at: '' }}
          watching
          distanceKm={0.4}
          autoPicked={false}
          onClearAuto={noop}
          saving={false}
          failed={false}
          onAdvance={noop}
          onCallCustomer={noop}
          onCallReceiver={empty ? undefined : noop}
          onCallPickupContact={empty ? undefined : noop}
        />
      </AdminScreen>
    );
  }
  if (screen === 'stats') return <StatsPreview role={role === 'rider' ? 'rider' : 'customer'} isNew={!!isNew} />;
  const status = (['searching', 'accepted', 'picked_up', 'delivered'] as const).find((s) => s === state);
  const riders = empty ? [] : RIDERS;
  return (
    <CustomerHomeView
      name="Sample Customer"
      place="Hargeisa"
      request={status ? { id: 'q1', status, detail: detail(status) } : null}
      riders={riders}
      hasPosition
      avgAcceptSeconds={64}
      renderMap={(height) => <LiveMap data={{ me: { lat: 9.56, lng: 44.065, label: 'You' }, riders: riderPoints(riders, t), corner: 'topleft' }} height={height} rounded={false} />}
      selectedId={all ? 'r2' : null}
      onSelect={noop}
      startExpanded={!!all}
      onAccount={noop}
      onRequest={noop}
      onWhere={noop}
      onOpenRequest={noop}
      onCall={noop}
    />
  );
}
