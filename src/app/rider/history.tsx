import { RequestHistory } from '@/components/request-history';

/** The rider's past jobs (from Account → My stats). Not a tab: hidden in rider/_layout.tsx. */
export default function RiderHistory() {
  return <RequestHistory role="rider" />;
}
