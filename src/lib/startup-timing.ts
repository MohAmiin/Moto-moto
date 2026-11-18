// How long the app takes to open, measured on this phone and kept on this phone (Account → About).
// Nothing is sent anywhere. Times are milliseconds since the JavaScript started (`performance.now()`);
// on phones that clock starts with the app process, so it includes the native start.
//
// Marks (each recorded once per launch):
//   session   – the saved sign-in was read (and refreshed, if it had expired)
//   cached    – the first screen was drawn from the account saved on this phone
//   account   – profile and rider application loaded from the server
//   screen    – the splash screen was hidden (first screen visible)
//   data      – the first screen's own data arrived (riders near you, the rider's job/offers, admin figures)
import AsyncStorage from '@react-native-async-storage/async-storage';

export type StartupMark = 'session' | 'cached' | 'account' | 'screen' | 'data';
export type StartupRun = { at: string; marks: Partial<Record<StartupMark, number>> };

const KEY = 'jareeye.startup';
const KEEP = 5;
const now = () => Math.round(globalThis.performance?.now?.() ?? 0);
const run: StartupRun = { at: new Date().toISOString(), marks: {} };
let saved = false;

export function markStartup(name: StartupMark) {
  if (run.marks[name] != null) return;
  run.marks[name] = now();
  // Saved once the first data is in, or 20 s after start, whichever is first.
  if (name === 'data') save();
}

setTimeout(save, 20_000);

async function save() {
  if (saved) return;
  saved = true;
  try {
    const old = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as StartupRun[];
    await AsyncStorage.setItem(KEY, JSON.stringify([run, ...old].slice(0, KEEP)));
  } catch {
    // Storage unavailable: nothing to keep.
  }
}

/** The last few launches, newest first (this launch included once saved). */
export async function startupHistory(): Promise<StartupRun[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as StartupRun[];
  } catch {
    return [];
  }
}
