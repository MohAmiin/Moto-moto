import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { CustomerHomeView } from '@/components/customer-home';
import { AdminButton, IconButton, Notice, Panel } from '@/components/kit';
import { LiveMap, type LiveMapData } from '@/components/live-map';
import { riderPoints } from '@/components/live-map/points';
import { RatePrompt } from '@/components/rate-prompt';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { callRider } from '@/lib/call';
import { useI18n, type TKey } from '@/lib/i18n';
import { currentLocation, quickLocation, type Coords, type LocationResult } from '@/lib/location';
import { fetchAvgAcceptSeconds, kmBetween, useMotoRequest, useMyMotoRequest } from '@/lib/requests';
import { ACTIVE_CITY, inCity } from '@/lib/service-area';
import { markStartup } from '@/lib/startup-timing';
import { supabase } from '@/lib/supabase';
import type { NearbyRider } from '@/lib/types';
import { useUnread } from '@/lib/unread';

// Refresh your position and the motos around you while the screen is open.
const REFRESH_MS = 15_000;
// "How it works" shows until the customer taps "Got it".
const HOW_SEEN_KEY = 'jareeye.howSeen';

/** Customer Home: loads the data and hands it to CustomerHomeView (components/customer-home.tsx). */
export default function FindRider() {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const { profile } = useAuth();
  const unread = useUnread();
  // undefined until the first answer from the server.
  const [riders, setRiders] = useState<NearbyRider[]>();
  // When the latest refresh failed: riders from the last good refresh stay listed, with a warning.
  const [loadFailed, setLoadFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [location, setLocation] = useState<LocationResult>();
  const [locating, setLocating] = useState(false);
  const [recenter, setRecenter] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [howSeen, setHowSeen] = useState(true);
  const [avgAccept, setAvgAccept] = useState<number | null>();
  const coordsRef = useRef<Coords | null>(null);
  const area = profile?.district ?? null;
  // An open request (or a delivered one to rate) is shown at the top.
  const myRequest = useMyMotoRequest();
  const { request: detail } = useMotoRequest(myRequest.id);

  const load = useCallback(async () => {
    // Outside the city your position isn't useful for distances, so motos are sorted by district.
    const c = inCity(coordsRef.current) ? coordsRef.current : null;
    try {
      const { data, error } = await supabase.rpc('nearby_riders', { p_lat: c?.lat ?? null, p_lng: c?.lng ?? null, p_area: area });
      if (error) {
        setLoadFailed(true);
        return;
      }
      setRiders((data as NearbyRider[]) ?? []);
      setLoadFailed(false);
      markStartup('data');
      setUpdatedAt(Date.now());
    } catch {
      setLoadFailed(true);
    }
  }, [area]);

  // Riders load at once with the position we already have (or by district); a fresh GPS fix is looked
  // for in the background and the list reloads only if it moved you noticeably. Nothing waits for GPS.
  const locate = useCallback(async () => {
    load();
    setLocating(true);
    const before = coordsRef.current;
    const result = await currentLocation();
    // Keep the last good position if this attempt failed, so the map doesn't jump around.
    if (result.status === 'ok' || !coordsRef.current) {
      coordsRef.current = result.status === 'ok' ? result.coords : null;
      setLocation(result);
    }
    setLocating(false);
    const after = coordsRef.current;
    if (after && (!before || kmBetween(before, after) > 0.1)) load();
  }, [load]);

  // When the screen opens: the last known position (instant), then live updates while it stays open.
  useFocusEffect(
    useCallback(() => {
      quickLocation()
        .then((c) => {
          if (c && !coordsRef.current) {
            coordsRef.current = c;
            setLocation({ status: 'ok', coords: c });
          }
        })
        .finally(locate);
      const timer = setInterval(locate, REFRESH_MS);
      return () => clearInterval(timer);
    }, [locate]),
  );

  // The 7-day average accept time changes slowly: once per visit.
  useFocusEffect(
    useCallback(() => {
      fetchAvgAcceptSeconds()
        .then(setAvgAccept)
        .catch(() => setAvgAccept((v) => (v === undefined ? null : v)));
    }, []),
  );

  useEffect(() => {
    AsyncStorage.getItem(HOW_SEEN_KEY)
      .then((v) => setHowSeen(v === '1'))
      .catch(() => setHowSeen(false));
  }, []);

  function dismissHow() {
    setHowSeen(true);
    AsyncStorage.setItem(HOW_SEEN_KEY, '1').catch(() => {});
  }

  const coords = location?.status === 'ok' ? location.coords : null;
  const inside = inCity(coords);
  const cityName = t(`city.${ACTIVE_CITY.id}` as TKey);
  const list = useMemo(() => riders ?? [], [riders]);

  const mapData = useMemo<LiveMapData>(
    () => ({ me: coords && inside ? { ...coords, label: t('map.you') } : null, riders: riderPoints(list, t), recenter, selected: selectedId, corner: 'bottomleft' }),
    [coords, inside, list, recenter, selectedId, t],
  );

  if (!profile) return null;

  const notices = (
    <>
      {loadFailed ? (
        <Notice
          icon="offline"
          title={t('cx.offlineTitle')}
          body={
            updatedAt
              ? t('cx.offlineBody', { time: new Date(updatedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })
              : t('home.loadFailedEmpty')
          }
          action={{ label: t('common.retry'), onPress: locate, busy: locating }}
        />
      ) : null}
      {location?.status === 'denied' ? (
        <Notice
          icon="locationOff"
          title={t('cx.locDeniedTitle')}
          body={t('cx.locDeniedBody')}
          action={
            location.canAskAgain
              ? { label: t('cx.allow'), onPress: locate, busy: locating }
              : { label: t('cx.openSettings'), onPress: () => Linking.openSettings() }
          }
        />
      ) : location?.status === 'unavailable' ? (
        <Notice icon="locationOff" title={t('cx.locOffTitle')} body={t('cx.locOffBody')} action={{ label: t('common.retry'), onPress: locate, busy: locating }} />
      ) : coords && !inside ? (
        <Notice icon="pin" tone="info" title={t('cx.outsideTitle', { city: cityName })} body={t('cx.outsideBody')} />
      ) : null}
    </>
  );

  // The recenter button sits top-right; the tracker card (with a request) and the search box cover the
  // bottom, so the Map / Satellite switch and the map credit go top-left.
  const renderMap = (height: number) => (
    <View>
      <LiveMap data={mapData} height={height} rounded={false} onSelect={setSelectedId} />
      {myRequest.id ? null : (
        <IconButton icon="locate" label={t('map.showAll')} onPress={() => setRecenter((n) => n + 1)} color={theme.primaryText} style={styles.recenter} />
      )}
    </View>
  );

  const footer = (
    <>
      <RatePrompt />
      {howSeen ? null : (
        <Panel>
          <Txt style={styles.howTitle}>{t('home.howTitle')}</Txt>
          {(['home.how1', 'home.how2', 'home.how3'] as const).map((key, i) => (
            <View key={key} style={styles.howRow}>
              <View style={[styles.howNum, { backgroundColor: theme.primarySoft }]}>
                <Txt style={[styles.howNumText, { color: theme.primaryText }]}>{i + 1}</Txt>
              </View>
              <Txt variant="muted" style={styles.howText}>
                {t(key)}
              </Txt>
            </View>
          ))}
          <AdminButton title={t('home.gotIt')} kind="outline" onPress={dismissHow} />
        </Panel>
      )}
    </>
  );

  return (
    <CustomerHomeView
      name={profile.full_name}
      place={area ?? cityName}
      request={myRequest.id && myRequest.status ? { id: myRequest.id, status: myRequest.status, detail } : null}
      riders={riders}
      hasPosition={!!(coords && inside)}
      avgAcceptSeconds={avgAccept}
      selectedId={selectedId}
      onSelect={setSelectedId}
      notices={notices}
      renderMap={renderMap}
      footer={footer}
      onAccount={() => router.navigate('/account')}
      unreadNotifications={unread.notifications}
      onNotifications={() => router.push('/notifications')}
      onRequest={() => router.push('/request/new')}
      onWhere={() => router.push({ pathname: '/request/new', params: { step: 'dropoff' } })}
      onOpenRequest={(id) => router.push({ pathname: '/request/[id]', params: { id } })}
      onCall={callRider}
    />
  );
}

const styles = StyleSheet.create({
  recenter: { position: 'absolute', right: Spacing.three, bottom: Spacing.three - 4 },
  howTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  howRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + 2 },
  howNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  howNumText: { fontSize: 12, fontWeight: '700' },
  howText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
