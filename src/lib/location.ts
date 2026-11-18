import * as Location from 'expo-location';

import { withTimeout } from '@/lib/rider-availability';

export type Coords = { lat: number; lng: number };

// A GPS fix can take a long time indoors; after this the last known position is used instead.
const FIX_TIMEOUT_MS = 12_000;
// A last known position older than this is too stale to show customers.
const LAST_KNOWN_MAX_AGE_MS = 2 * 60_000;

// During a job the rider's phone already watches GPS (use-job-tracker). Its latest fix is reused for the
// position updates, so the phone doesn't take a second GPS reading every 15 seconds.
const WATCHED_MAX_AGE_MS = 20_000;
let watched: { coords: Coords; time: number } | null = null;

/** Called with each GPS fix while a job is being watched; null when the watch stops. */
export function setWatchedFix(coords: Coords | null) {
  watched = coords ? { coords, time: Date.now() } : null;
}

export type LocationResult =
  | { status: 'ok'; coords: Coords }
  /** Permission refused. `canAskAgain` false means only the phone's Settings can change it. */
  | { status: 'denied'; canAskAgain: boolean }
  /** Permission given but no position (location services off, or no fix in time). */
  | { status: 'unavailable' };

/**
 * The phone's last known position from the last 2 minutes, at once (no GPS wait, never asks for
 * permission). Screens show this first and replace it when a fresh fix arrives.
 */
export async function quickLocation(): Promise<Coords | null> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    return last ? toCoords(last) : null;
  } catch {
    return null;
  }
}

/** Asks for location permission if needed and returns the current position, or why there is none. */
export async function currentLocation(): Promise<LocationResult> {
  try {
    const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { status: 'denied', canAskAgain };
    const fix = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then(toCoords),
      FIX_TIMEOUT_MS,
      null,
    );
    if (fix) return { status: 'ok', coords: fix };
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    return last ? { status: 'ok', coords: toCoords(last) } : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * A recent position for a rider who is online, or null. Never waits longer than about 12 seconds:
 * if the GPS is slow it falls back to a position from the last two minutes.
 * `ask` shows the permission prompt when needed (when going online); the 30-second updates don't ask.
 */
export async function riderPosition(ask: boolean): Promise<Coords | null> {
  try {
    const { status } = ask
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    if (watched && Date.now() - watched.time < WATCHED_MAX_AGE_MS) return watched.coords;
    // Going online: a position from the last 2 minutes is good enough to start; the next update refines it.
    if (ask) {
      const recent = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
      if (recent) return toCoords(recent);
    }

    const fix = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then(toCoords),
      FIX_TIMEOUT_MS,
      null,
    );
    if (fix) return fix;

    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    return last ? toCoords(last) : null;
  } catch {
    return null;
  }
}

function toCoords(pos: Location.LocationObject): Coords {
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}
