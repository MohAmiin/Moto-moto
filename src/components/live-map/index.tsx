import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Radius } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { setMapLayer, useMapLayer } from '@/lib/map-layer';

import { MAP_HTML, type LiveMapData } from './map-html';

export type { LiveMapData, MapPoint } from './map-html';

/** Live map on phones: Leaflet inside a WebView, updated by injecting the latest data. */
/** `rounded={false}` for a map that fills the screen edge to edge. */
export function LiveMap({
  data,
  height = 300,
  rounded = true,
  onSelect,
  onPick,
  onCenter,
}: {
  data: LiveMapData;
  height?: number;
  rounded?: boolean;
  /** Called with a rider's id when their pin is tapped. */
  onSelect?: (id: string) => void;
  /** Called with the tapped spot while `data.picking` is set. */
  onPick?: (point: { lat: number; lng: number }) => void;
  /** Called with the map's centre after each move while `data.centerPick` is set. */
  onCenter?: (point: { lat: number; lng: number }) => void;
}) {
  const ref = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const { t } = useI18n();
  const layer = useMapLayer();
  // Dark mode gets Mapbox's dark street style.
  const dark = useColorScheme() === 'dark';
  // The page itself never reloads: only new data (and the Map / Satellite choice) is sent in.
  const full = useMemo<LiveMapData>(
    () => ({ ...data, layer, dark, layerLabels: { streets: t('map.layerStreets'), satellite: t('map.layerSatellite') } }),
    [data, layer, dark, t],
  );

  useEffect(() => {
    if (!ready) return;
    ref.current?.injectJavaScript(`window.update(${JSON.stringify(full)}); true;`);
  }, [ready, full]);

  return (
    <View style={[styles.box, { height, borderRadius: rounded ? Radius.large : 0 }]}>
      <WebView
        ref={ref}
        source={{ html: MAP_HTML }}
        originWhitelist={['*']}
        onMessage={(e) => {
          const msg = e.nativeEvent.data;
          if (msg === 'ready') setReady(true);
          else if (msg === 'layer:streets' || msg === 'layer:satellite') setMapLayer(msg.slice('layer:'.length) as 'streets' | 'satellite');
          else if (msg.startsWith('select:')) onSelect?.(msg.slice('select:'.length));
          else if (msg.startsWith('center:')) {
            const [lat, lng] = msg.slice('center:'.length).split(',').map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) onCenter?.({ lat, lng });
          } else if (msg.startsWith('pick:')) {
            const [lat, lng] = msg.slice('pick:'.length).split(',').map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) onPick?.({ lat, lng });
          }
        }}
        // Credit links (Mapbox, OpenStreetMap, Improve this map) open in the phone's browser.
        onShouldStartLoadWithRequest={(req) => {
          if (/^https?:/.test(req.url)) {
            Linking.openURL(req.url).catch(() => {});
            return false;
          }
          return true;
        }}
        onOpenWindow={(e) => {
          if (/^https?:/.test(e.nativeEvent.targetUrl)) Linking.openURL(e.nativeEvent.targetUrl).catch(() => {});
        }}
        // Tiles are cached by the WebView for as long as Mapbox allows (12 hours).
        cacheEnabled
        cacheMode="LOAD_DEFAULT"
        scrollEnabled={false}
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  web: { flex: 1, backgroundColor: 'transparent' },
});
