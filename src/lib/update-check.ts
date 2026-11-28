import * as Updates from 'expo-updates';
import { useEffect } from 'react';

/** How long after the first screen the app looks for an over-the-air update. */
const DELAY_MS = 5_000;

/**
 * Looks for an update a few seconds after the first screen instead of at launch (app.json sets
 * updates.checkAutomatically to ON_ERROR_RECOVERY), so a download never competes with the first screen
 * on mobile data. A new update is downloaded in the background and used from the next time the app opens;
 * nothing reloads under the user. Does nothing in development or where updates are off (web, Expo Go).
 */
export function useUpdateCheck(ready: boolean) {
  useEffect(() => {
    if (!ready || __DEV__ || !Updates.isEnabled) return;
    const timer = setTimeout(async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (check.isAvailable) await Updates.fetchUpdateAsync();
      } catch {
        // Offline or the server didn't answer: try again next time the app opens.
      }
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready]);
}
