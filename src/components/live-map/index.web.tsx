import { useEffect, useMemo, useRef, useState } from 'react';

import { Radius } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { setMapLayer, useMapLayer } from '@/lib/map-layer';

import { MAP_HTML, type LiveMapData } from './map-html';

export type { LiveMapData, MapPoint } from './map-html';

/** Live map on the web: the same Leaflet page in an iframe, updated with postMessage. */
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
  onSelect?: (id: string) => void;
  /** Called with the tapped spot while `data.picking` is set. */
  onPick?: (point: { lat: number; lng: number }) => void;
  /** Called with the map's centre after each move while `data.centerPick` is set. */
  onCenter?: (point: { lat: number; lng: number }) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const { t } = useI18n();
  const layer = useMapLayer();
  // Dark mode gets Mapbox's dark street style.
  const dark = useColorScheme() === 'dark';
  const full = useMemo<LiveMapData>(
    () => ({ ...data, layer, dark, layerLabels: { streets: t('map.layerStreets'), satellite: t('map.layerSatellite') } }),
    [data, layer, dark, t],
  );

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== 'string') return;
      if (e.data === 'jareeye-map-ready') setReady(true);
      else if (e.data === 'jareeye-map-layer:streets' || e.data === 'jareeye-map-layer:satellite') setMapLayer(e.data.slice('jareeye-map-layer:'.length) as 'streets' | 'satellite');
      else if (e.data.startsWith('jareeye-map-select:')) onSelect?.(e.data.slice('jareeye-map-select:'.length));
      else if (e.data.startsWith('jareeye-map-center:')) {
        const [lat, lng] = e.data.slice('jareeye-map-center:'.length).split(',').map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lng)) onCenter?.({ lat, lng });
      } else if (e.data.startsWith('jareeye-map-pick:')) {
        const [lat, lng] = e.data.slice('jareeye-map-pick:'.length).split(',').map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lng)) onPick?.({ lat, lng });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onSelect, onPick, onCenter]);

  useEffect(() => {
    if (ready) ref.current?.contentWindow?.postMessage(JSON.stringify(full), '*');
  }, [ready, full]);

  return (
    <iframe
      ref={ref}
      title="Map"
      srcDoc={MAP_HTML}
      style={{ border: 0, width: '100%', height, borderRadius: rounded ? Radius.large : 0, display: 'block' }}
    />
  );
}
