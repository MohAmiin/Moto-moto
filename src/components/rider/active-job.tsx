import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { SlideToConfirm } from '@/components/design';
import { AdminIcon, Notice, Panel } from '@/components/kit';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { Monogram, Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { telUrl } from '@/lib/call-log';
import { formatPhone, minutesAway } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useJobTracker } from '@/lib/job-tracker-context';
import { type Coords } from '@/lib/location';
import { dropoffOf, fetchContacts, kmBetween, logCustomerCall, requestCode, shortKm, type Contact, type Contacts } from '@/lib/requests';
import type { MotoRequestDetail } from '@/lib/types';
import { useAvailability } from '@/lib/rider-availability-context';

/**
 * The rider's current job: the map with the way to go (dashed straight line) and an estimate, the
 * request number and step, the customer (and the receiver, if the customer added one) to call, and a
 * slide to confirm the next step (picked up, then delivered). While it is open the rider counts as busy.
 * The app also asks "Picked up? / Delivered?" from GPS (JobPrompt) and may confirm by itself; this card
 * says when it did. Without a drop-off the destination is agreed on the call.
 */
export function ActiveJob() {
  const { t } = useI18n();
  const { request, confirm, autoDone, clearAutoDone, distanceKm, watching } = useJobTracker();
  const { coords } = useAvailability();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // The contacts for the current job, kept with the request id they belong to.
  const [loaded, setLoaded] = useState<{ id: string; contacts: Contacts } | null>(null);

  const picked = request?.status === 'picked_up';
  const open = request?.status === 'accepted' || request?.status === 'picked_up';

  // The pickup contact and the receiver (if the customer added them): only shown while the job is open.
  useEffect(() => {
    if (!request?.id || !open) return;
    let active = true;
    const id = request.id;
    fetchContacts(id)
      .then((c) => {
        if (active) setLoaded({ id, contacts: c });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [request?.id, open]);
  const contacts = open && loaded && loaded.id === request?.id ? loaded.contacts : null;
  const receiver = contacts?.dropoff ?? null;
  const pickupContact = contacts?.pickup ?? null;

  if (!request) {
    return (
      <Panel>
        <ActivityIndicator />
      </Panel>
    );
  }
  if (!open) {
    // Cancelled by the customer or finished: the Home screen updates with the next refresh.
    return request.status === 'cancelled' ? <Notice icon="cross" title={t('rq.jobCancelled')} /> : null;
  }

  async function advance() {
    setSaving(true);
    setFailed(false);
    try {
      await confirm(picked ? 'delivered' : 'picked_up');
    } catch {
      setFailed(true);
    }
    setSaving(false);
  }

  function callCustomer() {
    logCustomerCall(request!.id);
    Linking.openURL(telUrl(request!.customer_phone!));
  }

  function callReceiver() {
    logCustomerCall(request!.id, 'receiver');
    Linking.openURL(telUrl(receiver!.phone!));
  }

  function callPickupContact() {
    logCustomerCall(request!.id, 'pickup');
    Linking.openURL(telUrl(pickupContact!.phone!));
  }

  return (
    <ActiveJobView
      request={request}
      coords={coords}
      receiver={receiver}
      pickupContact={pickupContact}
      watching={watching}
      distanceKm={distanceKm}
      autoPicked={autoDone === 'picked_up'}
      onClearAuto={clearAutoDone}
      saving={saving}
      failed={failed}
      onAdvance={advance}
      onCallCustomer={request.customer_phone ? callCustomer : undefined}
      onCallReceiver={receiver?.phone ? callReceiver : undefined}
      onCallPickupContact={pickupContact?.phone ? callPickupContact : undefined}
    />
  );
}

/** The job card itself (also used by the development preview with sample data). */
export function ActiveJobView({
  request,
  coords,
  receiver,
  pickupContact,
  watching,
  distanceKm,
  autoPicked,
  onClearAuto,
  saving,
  failed,
  onAdvance,
  onCallCustomer,
  onCallReceiver,
  onCallPickupContact,
}: {
  request: MotoRequestDetail;
  coords: Coords | null;
  receiver: Contact | null;
  pickupContact?: Contact | null;
  watching: boolean;
  distanceKm: number;
  autoPicked: boolean;
  onClearAuto: () => void;
  saving: boolean;
  failed: boolean;
  onAdvance: () => void;
  onCallCustomer?: () => void;
  onCallReceiver?: () => void;
  onCallPickupContact?: () => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const picked = request.status === 'picked_up';
  const dropoff = dropoffOf(request);
  const target = picked ? dropoff : { lat: request.pickup_lat, lng: request.pickup_lng };
  const mapData = useMemo<LiveMapData>(
    () => ({
      me: coords ? { ...coords, label: t('map.you') } : null,
      riders: [],
      pickup: { lat: request.pickup_lat, lng: request.pickup_lng },
      dropoff: dropoffOf(request),
      // The way to the next stop, as a dashed straight line (no road routing).
      line: coords && target ? { from: coords, to: target } : null,
      // Room for the "To pickup" box over the top of the map.
      padTop: 70,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coords?.lat, coords?.lng, request.id, request.status, t],
  );
  const km = coords && target ? kmBetween(coords, target) : null;
  const minutes = minutesAway(km);
  const place = picked && !dropoff ? t('rq.noDropoffRider') : (picked ? request.dropoff_label : request.pickup_label) || (picked ? t('rq.dropoff') : t('rq.pickup'));

  return (
    <>
      {autoPicked && picked ? (
        <Notice icon="check" tone="info" title={t('jp.autoPicked')} body={t('jp.autoPickedBody')} action={{ label: t('jp.gotIt'), onPress: onClearAuto }} />
      ) : null}

      <View style={styles.mapBox}>
        <LiveMap data={mapData} height={240} rounded={false} />
        {/* Where to next, and roughly how long: an estimate from the straight line. */}
        {target ? (
          <View style={styles.eta} accessible accessibilityLabel={`${picked ? t('rq.etaToDropoff') : t('rq.etaToPickup')}: ${minutes != null ? t('hm.minAway', { n: minutes }) : ''} ${km != null ? shortKm(km) : ''}`}>
            <Txt style={styles.etaLabel}>{picked ? t('rq.etaToDropoff') : t('rq.etaToPickup')}</Txt>
            <View style={styles.etaRow}>
              <Txt style={styles.etaValue}>{minutes != null ? t('hm.etaShort', { n: minutes }) : '–'}</Txt>
              {km != null ? <Txt style={styles.etaKm}>{shortKm(km)}</Txt> : null}
            </View>
          </View>
        ) : null}
      </View>

      <Panel>
        <View style={styles.head}>
          <Txt style={styles.title}>{requestCode(request.number)}</Txt>
          <View style={[styles.badge, { backgroundColor: theme.primarySoft }]}>
            <Txt style={[styles.badgeText, { color: theme.primaryText }]}>{picked ? t('rq.goDropoff') : t('rq.goPickup')}</Txt>
          </View>
        </View>
        <View style={styles.stopRow}>
          <View style={[styles.dot, { backgroundColor: picked ? theme.primary : theme.ink }]} />
          <Txt style={styles.stopText} numberOfLines={2}>
            {place}
          </Txt>
        </View>
        {request.note ? <Txt style={styles.note}>“{request.note}”</Txt> : null}

        {/* Before pickup the pickup contact (e.g. the shop) comes first. */}
        {pickupContact && !picked ? (
          <Person
            name={pickupContact.name || formatPhone(pickupContact.phone) || '?'}
            role={[t('rq.pickupContact'), pickupContact.name && pickupContact.phone ? formatPhone(pickupContact.phone) : null].filter(Boolean).join(' · ')}
            callLabel={t('rq.callPickupContact')}
            onCall={onCallPickupContact}
          />
        ) : null}
        <Person
          name={request.customer_name || '?'}
          role={t('rq.customer')}
          callLabel={t('rq.callTheCustomer')}
          onCall={onCallCustomer}
        />
        {receiver ? (
          <Person
            name={receiver.name || formatPhone(receiver.phone) || '?'}
            role={[t('rq.receiver'), receiver.name && receiver.phone ? formatPhone(receiver.phone) : null].filter(Boolean).join(' · ')}
            callLabel={t('rq.callReceiver')}
            onCall={onCallReceiver}
          />
        ) : null}

        <View style={styles.gps}>
          <AdminIcon name="locate" size={14} color={theme.textSecondary} />
          <Txt variant="muted" style={styles.small}>
            {[watching ? t('jp.watching') : t('jp.notWatching'), distanceKm > 0 ? t('jp.soFar', { d: shortKm(distanceKm) ?? '' }) : null]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
        </View>
      </Panel>

      {failed ? <Notice icon="attention" tone="danger" title={t('rq.errFailed')} /> : null}
      <SlideToConfirm label={picked ? t('rq.slideDelivered') : t('rq.slidePickedUp')} onConfirm={onAdvance} busy={saving} />
      <Txt variant="muted" style={styles.small}>
        {picked ? t('rq.deliveredHint') : t('rq.pickedUpHint')}
      </Txt>
    </>
  );
}

/** The customer or the receiver, with a black Call button. */
function Person({ name, role, callLabel, onCall }: { name: string; role: string; callLabel: string; onCall?: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.person, { backgroundColor: theme.surfaceMuted }]}>
      <View style={styles.personHead}>
        <Monogram name={name} size={38} radius={19} />
        <View style={{ flex: 1, gap: 1 }}>
          <Txt style={styles.name} numberOfLines={1}>
            {name}
          </Txt>
          <Txt variant="muted" style={styles.small} numberOfLines={1}>
            {role}
          </Txt>
        </View>
      </View>
      {/* Full width under the name: a big target on the road, and long names aren't cut short. */}
      {onCall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${callLabel}: ${name}`}
          onPress={onCall}
          hitSlop={6}
          style={({ pressed }) => [styles.call, { backgroundColor: theme.ink, opacity: pressed ? 0.85 : 1 }]}>
          <AdminIcon name="phone" size={15} color={theme.onInk} />
          <Txt style={[styles.callText, { color: theme.onInk }]} numberOfLines={1}>
            {callLabel}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { borderRadius: Radius.large, overflow: 'hidden' },
  eta: { position: 'absolute', top: Spacing.two, left: Spacing.two, backgroundColor: Colors.light.ink, borderRadius: Radius.input, paddingHorizontal: 12, paddingVertical: 8 },
  etaLabel: { color: '#C9C2BB', fontSize: 12, lineHeight: 16 },
  etaRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  etaValue: { color: '#FFFFFF', fontSize: 20, lineHeight: 26, fontWeight: '500' },
  etaKm: { color: Colors.light.primary, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '500' },
  badge: { borderRadius: Radius.small, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 12, height: 12, borderRadius: 6 },
  stopText: { flex: 1, fontSize: 15, lineHeight: 20 },
  note: { fontSize: 14, lineHeight: 20 },
  person: { gap: Spacing.two, borderRadius: Radius.input, padding: Spacing.two + 2 },
  personHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  call: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: Radius.small, paddingHorizontal: 12, minHeight: 46 },
  callText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  gps: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
