import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AdminButton, AdminScreen, DetailBar, Notice, Panel, TextField } from '@/components/kit';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { LinkButton, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useI18n, type TKey } from '@/lib/i18n';
import { currentLocation, quickLocation, type Coords } from '@/lib/location';
import { createMotoRequest, kmBetween, requestErrorKey, shortKm } from '@/lib/requests';
import { ACTIVE_CITY, inCity } from '@/lib/service-area';
import { supabase } from '@/lib/supabase';

const NOTE_MAX = 140;

/**
 * Request a moto: the pickup (starts at your location) is all that's needed. A drop-off and a short
 * note are optional, behind "Add drop-off or note"; otherwise customer and rider agree on the call.
 */
export default function NewRequest() {
  const theme = useTheme();
  const { t } = useI18n();
  const { profile } = useAuth();
  const [pickup, setPickup] = useState<Coords | null>(null);
  const [dropoff, setDropoff] = useState<Coords | null>(null);
  const [picking, setPicking] = useState<'pickup' | 'dropoff'>('pickup');
  const [extras, setExtras] = useState(false);
  const [pickupLabel, setPickupLabel] = useState(profile?.district ?? '');
  const [dropoffLabel, setDropoffLabel] = useState('');
  const [note, setNote] = useState('');
  const [locating, setLocating] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<TKey | null>(null);

  // A customer with an open request goes straight to it.
  useEffect(() => {
    let active = true;
    supabase.rpc('my_moto_request_status').then(({ data }) => {
      const row = (data as { id: string; status: string }[] | null)?.[0];
      if (active && row && row.status !== 'delivered') router.replace({ pathname: '/request/[id]', params: { id: row.id } });
    });
    return () => {
      active = false;
    };
  }, []);

  // Start the pickup at your position when it's inside the city; otherwise you place it on the map.
  // The last known position shows at once; a fresh fix replaces it unless you've moved the pin yourself.
  const pickupMoved = useRef(false);
  useEffect(() => {
    let active = true;
    quickLocation().then((c) => {
      if (!active || !c || !inCity(c) || pickupMoved.current) return;
      setPickup((p) => p ?? c);
      setLocating(false);
    });
    currentLocation().then((r) => {
      if (!active) return;
      setLocating(false);
      if (r.status === 'ok' && inCity(r.coords) && !pickupMoved.current) setPickup(r.coords);
    });
    return () => {
      active = false;
    };
  }, []);

  const mapData = useMemo<LiveMapData>(
    () => ({ me: null, riders: [], pickup, dropoff: extras ? dropoff : null, picking, recenter: pickup && extras && dropoff ? 1 : 0 }),
    [pickup, dropoff, picking, extras],
  );

  function onPick(point: Coords) {
    setError(null);
    if (picking === 'pickup') {
      if (!inCity(point)) {
        setError('rq.errOutside');
        return;
      }
      pickupMoved.current = true;
      setPickup(point);
      if (extras && !dropoff) setPicking('dropoff');
    } else {
      setDropoff(point);
    }
  }

  async function send() {
    if (!pickup) return setError('rq.needPickup');
    setSending(true);
    setError(null);
    try {
      const id = await createMotoRequest({ pickup, pickupLabel, dropoff: extras ? dropoff : null, dropoffLabel, note: extras ? note : '' });
      router.replace({ pathname: '/request/[id]', params: { id } });
    } catch (e) {
      setError(requestErrorKey(e));
      setSending(false);
    }
  }

  const trip = pickup && dropoff ? shortKm(kmBetween(pickup, dropoff)) : null;
  const city = t(`city.${ACTIVE_CITY.id}` as TKey);

  return (
    <AdminScreen header={<DetailBar title={t('rq.title')} />}>
      <Panel padded={false}>
        <LiveMap data={mapData} height={260} rounded={false} onPick={onPick} />
      </Panel>
      <Txt variant="muted" style={styles.hint} accessibilityLiveRegion="polite">
        {locating
          ? t('rq.locating')
          : !pickup
            ? t('rq.tapPickup', { city })
            : picking === 'pickup'
              ? t('rq.movePickup')
              : t('rq.tapDropoff')}
      </Txt>

      <Panel>
        <StopRow
          kind="pickup"
          active={picking === 'pickup'}
          title={t('rq.pickup')}
          value={pickup ? t('rq.pointSet') : t('rq.notSet')}
          action={t('rq.change')}
          onPress={() => setPicking('pickup')}
        />
        <TextField label={t('rq.pickupPlace')} value={pickupLabel} onChangeText={setPickupLabel} placeholder={t('rq.pickupPlaceHint')} maxLength={80} />
        {extras ? (
          <>
            <View style={[styles.divider, { backgroundColor: theme.hairline }]} />
            <StopRow
              kind="dropoff"
              active={picking === 'dropoff'}
              title={t('rq.dropoffOptional')}
              value={dropoff ? (trip ? t('rq.tripKm', { d: trip }) : t('rq.pointSet')) : t('rq.notSet')}
              action={dropoff ? t('rq.change') : t('rq.set')}
              onPress={() => setPicking('dropoff')}
            />
            {dropoff ? (
              <TextField label={t('rq.dropoffPlace')} value={dropoffLabel} onChangeText={setDropoffLabel} placeholder={t('rq.dropoffPlaceHint')} maxLength={80} />
            ) : null}
          </>
        ) : null}
      </Panel>

      {extras ? (
        <>
          <TextField
            label={t('rq.note')}
            value={note}
            onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
            placeholder={t('rq.noteHint')}
            multiline
            maxLength={NOTE_MAX}
            help={t('rq.noteCount', { n: note.length, max: NOTE_MAX })}
          />
          <LinkButton
            title={t('rq.removeExtras')}
            onPress={() => {
              setExtras(false);
              setDropoff(null);
              setDropoffLabel('');
              setNote('');
              setPicking('pickup');
            }}
          />
        </>
      ) : (
        <LinkButton
          title={t('rq.addExtras')}
          onPress={() => {
            setExtras(true);
            setPicking('dropoff');
          }}
        />
      )}

      {error ? <Notice icon="attention" tone="danger" title={t(error)} /> : null}
      <Txt variant="muted" style={styles.small}>
        {t('rq.howItWorks')}
      </Txt>
      <AdminButton title={t('rq.send')} kind="accent" icon="delivery" onPress={send} loading={sending} disabled={!pickup} style={styles.send} />
    </AdminScreen>
  );
}

function StopRow({
  kind,
  active,
  title,
  value,
  action,
  onPress,
}: {
  kind: 'pickup' | 'dropoff';
  active: boolean;
  title: string;
  value: string;
  action: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = kind === 'pickup' ? theme.primary : theme.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${title}: ${value}. ${action}`}
      onPress={onPress}
      style={({ pressed }) => [styles.stop, active && { backgroundColor: theme.surfaceMuted }, pressed && { opacity: 0.7 }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="muted" style={styles.label}>
          {title}
        </Txt>
        <Txt style={styles.value}>{value}</Txt>
      </View>
      <Txt style={[styles.action, { color: theme.primaryText }]}>{active ? '●' : action}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, lineHeight: 18, marginTop: -Spacing.two },
  stop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, borderRadius: 10, padding: Spacing.two, marginHorizontal: -Spacing.two },
  dot: { width: 12, height: 12, borderRadius: 6 },
  label: { fontSize: 12, lineHeight: 16 },
  value: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  action: { fontSize: 13, fontWeight: '500' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.one },
  small: { fontSize: 13, lineHeight: 18 },
  send: { minHeight: 52 },
});
