import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';

// Unread notifications (the bell's badge) and, for riders, unread office messages. One small store for
// the whole app: refreshed when a screen that shows it comes into view, when a push arrives
// (lib/push.ts), and after reading. No live connection.

type Unread = { notifications: number; messages: number };
const EMPTY: Unread = { notifications: 0, messages: 0 };
let state: Unread = EMPTY;
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;

function set(next: Unread) {
  if (next.notifications === state.notifications && next.messages === state.messages) return;
  state = next;
  listeners.forEach((l) => l());
}

export function refreshUnread() {
  inFlight ??= (async () => {
    try {
      const { data, error } = await supabase.rpc('my_unread');
      const row = (data as Unread[] | null)?.[0];
      if (!error && row) set({ notifications: row.notifications ?? 0, messages: row.messages ?? 0 });
    } catch {
      // Keep the last counts.
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** After reading the list or the thread: the badge goes at once, without waiting for the server. */
export function clearUnread(kind: keyof Unread) {
  set({ ...state, [kind]: 0 });
}

/** On sign-out. */
export function resetUnread() {
  set(EMPTY);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The counts, refreshed whenever the calling screen comes into view. */
export function useUnread() {
  useFocusEffect(
    useCallback(() => {
      refreshUnread();
    }, []),
  );
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
