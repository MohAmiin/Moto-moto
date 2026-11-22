import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { MapLayer } from '@/components/live-map/map-html';

// The Map / Satellite choice, shared by every map in the app and remembered on the phone.
const KEY = 'jareeye.mapLayer';
let layer: MapLayer = 'streets';
const listeners = new Set<() => void>();

AsyncStorage.getItem(KEY)
  .then((saved) => {
    if (saved === 'satellite' || saved === 'streets') setMapLayer(saved, false);
  })
  .catch(() => {});

export function setMapLayer(next: MapLayer, save = true) {
  if (next === layer) return;
  layer = next;
  listeners.forEach((l) => l());
  if (save) AsyncStorage.setItem(KEY, next).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMapLayer() {
  return useSyncExternalStore(subscribe, () => layer, () => layer);
}
