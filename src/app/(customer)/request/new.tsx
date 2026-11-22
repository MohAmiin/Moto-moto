import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdminButton, AdminIcon, FilterChips, Notice, PhoneTextField, TextField, type AdminIconName } from '@/components/kit';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { LinkButton, Txt } from '@/components/ui';
import { Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { AREA_OPTIONS, isValidNewLocalPhone, normalizeLocalPhone } from '@/lib/format';
import { useI18n, type TKey } from '@/lib/i18n';
import { currentLocation, quickLocation, type Coords } from '@/lib/location';
import { createMotoRequest, kmBetween, requestErrorKey, setRequestContact, shortKm } from '@/lib/requests';
import { inCity } from '@/lib/service-area';
import { supabase } from '@/lib/supabase';

const NOTE_MAX = 140;
const NAME_MAX = 60;

type Step = 'form' | 'pickup' | 'dropoff';

/**
 * Request a moto. The map fills the top of the screen (pinch, drag, + / − / fit / my location); the form is
 * a sheet below it. Only the pickup is needed (it starts at your location). A drop-off, a note and the
 * receiver's name and phone are optional, behind "Add drop-off or note". Points are set by moving the map
 * under a fixed centre pin, then Confirm.
 */
export default function NewRequest() {
  return <RequestForm />;
}

/** The screen itself. `sample` (development preview only): start with this pickup and skip location and the server. */
export function RequestForm({ sample }: { sample?: { pickup: Coords; step?: Step; extras?: boolean; shop?: boolean } }) {
  const theme = useTheme();
  const { t } = useI18n();
  const { profile } = useAuth();
  const { height: screen } = useWindowDimensions();
  // "Where do you need delivery?" on Home opens straight on the drop-off.
  const params = useLocalSearchParams<{ step?: string }>();
  const startStep = sample?.step ?? params.step;
  const [pickup, setPickup] = useState<Coords | null>(sample?.pickup ?? null);
  const [dropoff, setDropoff] = useState<Coords | null>(null);
  const [step, setStep] = useState<Step>(startStep === 'dropoff' ? 'dropoff' : 'form');
  const [extras, setExtras] = useState(startStep === 'dropoff' || !!sample?.extras);
  const [pickupLabel, setPickupLabel] = useState(profile?.district ?? '');
  const [dropoffLabel, setDropoffLabel] = useState('');
  const [note, setNote] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  // "Pick up from": my location (a shop sending, or me) or a shop/place on the map (a buyer collecting).
  const [pickupMode, setPickupMode] = useState<'me' | 'place'>(sample?.shop ? 'place' : 'me');
  const [pickupName, setPickupName] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  // The phone's own position, for the "My location" quick buttons.
  const [mine, setMine] = useState<Coords | null>(sample?.pickup ?? null);
  const [locating, setLocating] = useState(!sample);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<TKey | null>(null);
  const [center, setCenter] = useState<Coords | null>(null);
  const [cmd, setCmd] = useState<LiveMapData['cmd']>(null);
  const [focus, setFocus] = useState<LiveMapData['focus']>(sample ? { n: 1, lat: sample.pickup.lat, lng: sample.pickup.lng, zoom: 15 } : null);
  const isSample = !!sample;
  const [mapHeight, setMapHeight] = useState(Math.round(screen * 0.45));
  const counter = useRef(1);
  const next = () => ++counter.current;

  // A customer with an open request goes straight to it.
  useEffect(() => {
    if (isSample) return;
    let active = true;
    supabase.rpc('my_moto_request_status').then(({ data }) => {
      const row = (data as { id: string; status: string }[] | null)?.[0];
      if (active && row && row.status !== 'delivered') router.replace({ pathname: '/request/[id]', params: { id: row.id } });
    });
    return () => {
      active = false;
    };
  }, [isSample]);

  // Start the pickup at your position when it's inside the city; otherwise you place it on the map.
  // The last known position shows at once; a fresh fix replaces it unless you've moved the pin yourself.
  const pickupMoved = useRef(false);
  useEffect(() => {
    if (isSample) return;
    let active = true;
    const use = (c: Coords) => {
      setMine(c);
      setPickup((p) => (pickupMoved.current ? p : c));
      setFocus({ n: next(), lat: c.lat, lng: c.lng, zoom: 16 });
    };
    quickLocation().then((c) => {
      if (!active || !c || !inCity(c) || pickupMoved.current) return;
      use(c);
      setLocating(false);
    });
    currentLocation().then((r) => {
      if (!active) return;
      setLocating(false);
      if (r.status === 'ok' && inCity(r.coords) && !pickupMoved.current) use(r.coords);
    });
    return () => {
      active = false;
    };
  }, [isSample]);

  const picking = step !== 'form';
  const mapData = useMemo<LiveMapData>(
    () => ({
      me: null,
      riders: [],
      // The point being moved is the centre pin, not a marker.
      pickup: step === 'pickup' ? null : pickup,
      dropoff: step === 'dropoff' || !extras ? null : dropoff,
      centerPick: picking,
      // The sheet overlaps the bottom of the map (styles.sheet marginTop): keep the switch and credit above it.
      padBottom: Spacing.four + 4,
      cmd,
      focus,
    }),
    [pickup, dropoff, extras, step, picking, cmd, focus],
  );

  function startPick(which: 'pickup' | 'dropoff') {
    setError(null);
    setStep(which);
    // Start where that point is, or at the pickup for a new drop-off.
    const at = which === 'pickup' ? pickup : (dropoff ?? pickup);
    if (at) setFocus({ n: next(), lat: at.lat, lng: at.lng, zoom: 16 });
  }

  function confirmPick() {
    if (!center) return;
    if (step === 'pickup') {
      if (!inCity(center)) return setError('rq.errOutside');
      pickupMoved.current = true;
      setPickup(center);
      setPickupMode('place');
    } else {
      setDropoff(center);
      setExtras(true);
    }
    setError(null);
    setStep('form');
  }

  const receiverDigits = normalizeLocalPhone(receiverPhone);
  const receiverPhoneBad = receiverPhone.trim() !== '' && !isValidNewLocalPhone(receiverDigits);
  const pickupDigits = normalizeLocalPhone(pickupPhone);
  const pickupPhoneBad = pickupPhone.trim() !== '' && !isValidNewLocalPhone(pickupDigits);

  function choosePickup(mode: 'me' | 'place') {
    setPickupMode(mode);
    if (mode === 'place') return startPick('pickup');
    // Back to my own position.
    pickupMoved.current = false;
    setPickupName('');
    setPickupPhone('');
    if (mine) {
      setPickup(mine);
      setFocus({ n: next(), lat: mine.lat, lng: mine.lng, zoom: 16 });
    }
  }

  /** Drop-off at my own position (a buyer collecting from a shop). */
  function dropAtMine() {
    if (!mine) return;
    setDropoff(mine);
    setExtras(true);
    setError(null);
    setStep('form');
  }

  async function send() {
    if (!pickup) return setError('rq.needPickup');
    if ((extras && receiverPhoneBad) || (pickupMode === 'place' && pickupPhoneBad)) return setError('rq.receiverPhoneInvalid');
    setSending(true);
    setError(null);
    try {
      const id = await createMotoRequest({ pickup, pickupLabel, dropoff: extras ? dropoff : null, dropoffLabel, note: extras ? note : '' });
      // The request is already sent; if saving a contact fails, the request page says so and the details
      // go on the call.
      let contactsFailed = false;
      const saves: Promise<void>[] = [];
      if (pickupMode === 'place' && (pickupName.trim() || pickupDigits)) saves.push(setRequestContact(id, 'pickup', pickupName, pickupDigits));
      if (extras && (receiverName.trim() || receiverDigits)) saves.push(setRequestContact(id, 'dropoff', receiverName, receiverDigits));
      await Promise.all(saves.map((p) => p.catch(() => (contactsFailed = true))));
      router.replace({ pathname: '/request/[id]', params: contactsFailed ? { id, contacts: 'failed' } : { id } });
    } catch (e) {
      setError(requestErrorKey(e));
      setSending(false);
    }
  }

  const trip = pickup && dropoff ? shortKm(kmBetween(pickup, dropoff)) : null;
  const label = step === 'pickup' ? pickupLabel : dropoffLabel;
  const setLabel = step === 'pickup' ? setPickupLabel : setDropoffLabel;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.canvas }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {/* The map takes whatever the sheet leaves, on any phone size. */}
        <View style={styles.mapArea} onLayout={(e) => setMapHeight(Math.round(e.nativeEvent.layout.height))}>
          <LiveMap data={mapData} height={mapHeight} rounded={false} onCenter={setCenter} />

          {picking ? (
            <View pointerEvents="none" style={styles.pinWrap}>
              <View style={[styles.pin, { backgroundColor: step === 'pickup' ? theme.ink : theme.primary, borderColor: '#FFFFFF' }]} />
              <View style={[styles.pinStem, { backgroundColor: step === 'pickup' ? theme.ink : theme.primary }]} />
            </View>
          ) : null}

          <View style={styles.topRow} pointerEvents="box-none">
            <MapButton icon="backward" label={t('common.back')} onPress={() => (picking ? setStep('form') : router.back())} />
            {picking ? (
              <View style={[styles.hintChip, Shadow.card, { backgroundColor: theme.surface }]}>
                <Txt style={styles.hintText} numberOfLines={2}>
                  {t('rq.moveMap')}
                </Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.controls} pointerEvents="box-none">
            <MapButton icon="plus" label={t('rq.zoomIn')} onPress={() => setCmd({ n: next(), kind: 'in' })} />
            <MapButton icon="minus" label={t('rq.zoomOut')} onPress={() => setCmd({ n: next(), kind: 'out' })} />
            <MapButton icon="fit" label={t('rq.fitAll')} onPress={() => setCmd({ n: next(), kind: 'fit' })} />
            <MapButton
              icon="locate"
              label={t('rq.myLocation')}
              onPress={() =>
                currentLocation().then((r) => {
                  if (r.status === 'ok') setFocus({ n: next(), lat: r.coords.lat, lng: r.coords.lng, zoom: 16 });
                })
              }
            />
          </View>
        </View>

        <View style={[styles.sheet, { backgroundColor: theme.surface, maxHeight: Math.round(screen * 0.58) }]}>
          <View style={[styles.handle, { backgroundColor: theme.hairline }]} />
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'} contentContainerStyle={styles.sheetBody}>
            {picking ? (
              <>
                <Txt style={styles.title} accessibilityRole="header">
                  {t(step === 'pickup' ? 'rq.setPickup' : 'rq.setDropoff')}
                </Txt>
                <Txt variant="muted" style={styles.small}>
                  {t('rq.districtHint')}
                </Txt>
                <View style={styles.chipsWrap}>
                  <FilterChips options={AREA_OPTIONS} value={label} onChange={setLabel} />
                </View>
                <TextField
                  label={t(step === 'pickup' ? 'rq.pickupPlace' : 'rq.dropoffPlace')}
                  value={label}
                  onChangeText={setLabel}
                  placeholder={t(step === 'pickup' ? 'rq.pickupPlaceHint' : 'rq.dropoffPlaceHint')}
                  maxLength={80}
                />
                {error ? <Notice icon="attention" tone="danger" title={t(error)} /> : null}
                <AdminButton
                  title={t(step === 'pickup' ? 'rq.confirmPickup' : 'rq.confirmDropoff')}
                  icon="check"
                  onPress={confirmPick}
                  disabled={!center}
                  style={styles.big}
                />
                {step === 'dropoff' && mine ? (
                  <AdminButton title={t('rq.myLocation2')} kind="outline" icon="locate" onPress={dropAtMine} />
                ) : null}
                <LinkButton title={t('rq.keepIt')} onPress={() => setStep('form')} />
              </>
            ) : (
              <>
                <Txt style={styles.title} accessibilityRole="header">
                  {t('rq.title')}
                </Txt>
                <Txt variant="muted" style={styles.label}>
                  {t('rq.pickupFrom')}
                </Txt>
                <FilterChips
                  options={[
                    { id: 'me', label: t('rq.myLocation2') },
                    { id: 'place', label: t('rq.shopOrPlace') },
                  ]}
                  value={pickupMode}
                  onChange={choosePickup}
                />
                <StopRow
                  dot={theme.ink}
                  title={t('rq.pickup')}
                  value={
                    pickup
                      ? pickupLabel || (pickupMode === 'place' ? t('rq.pointSet') : t('rq.yourLocation'))
                      : locating
                        ? t('rq.locating')
                        : t('rq.notSet')
                  }
                  action={pickup ? t('rq.change') : t('rq.set')}
                  onPress={() => startPick('pickup')}
                />
                {pickupMode === 'place' ? (
                  <>
                    <TextField
                      label={t('rq.pickupContactName')}
                      value={pickupName}
                      onChangeText={(v) => setPickupName(v.slice(0, NAME_MAX))}
                      maxLength={NAME_MAX}
                    />
                    <PhoneTextField
                      label={t('rq.pickupContactPhone')}
                      value={pickupPhone}
                      onChangeText={setPickupPhone}
                      error={pickupPhoneBad ? t('rq.receiverPhoneInvalid') : undefined}
                      help={t('rq.pickupContactHint')}
                    />
                  </>
                ) : null}

                {extras ? (
                  <>
                    <StopRow
                      dot={theme.primary}
                      title={`${t('rq.dropAt')} · ${t('rq.dropoffOptional')}`}
                      value={dropoff ? [dropoffLabel || t('rq.pointSet'), trip ? t('rq.tripKm', { d: trip }) : null].filter(Boolean).join(' · ') : t('rq.notSet')}
                      action={dropoff ? t('rq.change') : t('rq.set')}
                      onPress={() => startPick('dropoff')}
                    />
                    <TextField
                      label={t('rq.note')}
                      value={note}
                      onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
                      placeholder={t('rq.noteHint')}
                      multiline
                      maxLength={NOTE_MAX}
                      help={t('rq.noteCount', { n: note.length, max: NOTE_MAX })}
                    />
                    <TextField
                      label={t('rq.receiverName')}
                      value={receiverName}
                      onChangeText={(v) => setReceiverName(v.slice(0, NAME_MAX))}
                      autoComplete="name"
                      maxLength={NAME_MAX}
                    />
                    <PhoneTextField
                      label={t('rq.receiverPhone')}
                      value={receiverPhone}
                      onChangeText={setReceiverPhone}
                      error={receiverPhoneBad ? t('rq.receiverPhoneInvalid') : undefined}
                      help={t('rq.receiverHint')}
                    />
                    <LinkButton
                      title={t('rq.removeExtras')}
                      onPress={() => {
                        setExtras(false);
                        setDropoff(null);
                        setDropoffLabel('');
                        setNote('');
                        setReceiverName('');
                        setReceiverPhone('');
                      }}
                    />
                  </>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setExtras(true)}
                    style={({ pressed }) => [styles.addBox, { borderColor: theme.hairline, opacity: pressed ? 0.7 : 1 }]}>
                    <AdminIcon name="plus" size={18} color={theme.textSecondary} />
                    <Txt variant="muted" style={styles.addText}>
                      {t('rq.addExtrasBox')}
                    </Txt>
                  </Pressable>
                )}

                {error ? <Notice icon="attention" tone="danger" title={t(error)} /> : null}
                <Txt variant="muted" style={styles.small}>
                  {t('rq.howItWorks')}
                </Txt>
                <AdminButton title={t('rq.title')} icon="moped" onPress={send} loading={sending} disabled={!pickup} style={styles.big} />
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MapButton({ icon, label, onPress }: { icon: AdminIconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.mapBtn, Shadow.card, { backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 }]}>
      <AdminIcon name={icon} size={20} color={theme.text} />
    </Pressable>
  );
}

function StopRow({ dot, title, value, action, onPress }: { dot: string; title: string; value: string; action: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}. ${action}`}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, { backgroundColor: theme.surfaceMuted, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="muted" style={styles.label}>
          {title}
        </Txt>
        <Txt style={styles.value} numberOfLines={1}>
          {value}
        </Txt>
      </View>
      <Txt style={[styles.action, { color: theme.primaryText }]}>{action}</Txt>
    </Pressable>
  );
}

const PIN = 26;

const styles = StyleSheet.create({
  mapArea: { flex: 1, minHeight: 200 },
  pinWrap: { position: 'absolute', left: '50%', top: '50%', marginLeft: -PIN / 2, marginTop: -(PIN + 14), alignItems: 'center' },
  pin: { width: PIN, height: PIN, borderRadius: PIN / 2, borderWidth: 4 },
  pinStem: { width: 3, height: 14, borderRadius: 2 },
  topRow: { position: 'absolute', top: Spacing.two, left: Spacing.two, right: Spacing.two, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  hintChip: { flex: 1, borderRadius: Radius.input, paddingHorizontal: Spacing.three - 4, paddingVertical: Spacing.two },
  hintText: { fontSize: 13, lineHeight: 18 },
  controls: { position: 'absolute', right: Spacing.two, bottom: Spacing.four, gap: Spacing.two },
  mapBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sheet: { borderTopLeftRadius: Radius.large, borderTopRightRadius: Radius.large, marginTop: -Spacing.four, paddingTop: Spacing.two },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center' },
  sheetBody: { padding: Spacing.three, gap: Spacing.two + 2 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '500' },
  stop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, borderRadius: Radius.input, padding: Spacing.three - 4, minHeight: 60 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  label: { fontSize: 12, lineHeight: 16 },
  value: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  action: { fontSize: 14, fontWeight: '500' },
  addBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: Radius.input, padding: Spacing.three - 4, minHeight: 52 },
  addText: { fontSize: 14, lineHeight: 19 },
  chipsWrap: { marginHorizontal: -Spacing.three, paddingLeft: Spacing.three },
  small: { fontSize: 13, lineHeight: 18 },
  big: { minHeight: 56 },
});
