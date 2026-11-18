import { createContext, use, useEffect, type ReactNode } from 'react';

import { useRiderAvailability } from '@/hooks/use-rider-availability';
import { useAuth } from '@/lib/auth';
import { useRiderRequests } from '@/lib/rider-requests-context';

type Availability = ReturnType<typeof useRiderAvailability>;

const AvailabilityContext = createContext<Availability | null>(null);

/**
 * One availability controller for an approved rider's tabs (inside RiderRequestsProvider), so the location updates keep
 * running whichever tab is open (they still pause when the app leaves the screen).
 */
export function RiderAvailabilityProvider({ riderId, children }: { riderId: string; children: ReactNode }) {
  const { profile, refresh } = useAuth();
  // During a job the position goes out every 15 seconds instead of 30.
  const { jobId } = useRiderRequests();
  const value = useRiderAvailability(riderId, { online: profile?.is_online ?? false, busyUntil: profile?.busy_until ?? null }, !!jobId);

  // Keep the signed-in profile in step once a change is saved, so a reopened screen starts right.
  useEffect(() => {
    refresh();
  }, [value.online, refresh]);

  return <AvailabilityContext value={value}>{children}</AvailabilityContext>;
}

export function useAvailability() {
  const value = use(AvailabilityContext);
  if (!value) throw new Error('useAvailability must be used inside RiderAvailabilityProvider');
  return value;
}
