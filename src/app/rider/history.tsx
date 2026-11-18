import { RequestHistory } from '@/components/request-history';

/** The rider's past jobs (the Deliveries tab). */
export default function RiderHistory() {
  return <RequestHistory role="rider" inTab />;
}
