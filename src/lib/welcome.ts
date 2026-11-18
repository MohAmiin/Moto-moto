// Whether this phone has seen the Welcome screen (shown once, to signed-out people, before sign-in).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

const KEY = 'jareeye.welcomeSeen';
let seen: boolean | null = null;
const listeners = new Set<() => void>();

// Read at startup; until then it counts as "not known yet" (the splash waits for it, it's local and fast).
AsyncStorage.getItem(KEY)
  .then((v) => set(v === '1'))
  .catch(() => set(true));

function set(value: boolean) {
  seen = value;
  for (const l of listeners) l();
}

export function markWelcomeSeen() {
  set(true);
  AsyncStorage.setItem(KEY, '1').catch(() => {});
}

/** null while loading, then whether Welcome was seen on this phone. */
export function useWelcomeSeen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => seen,
    () => seen,
  );
}
