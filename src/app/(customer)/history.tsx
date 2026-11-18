import { RequestHistory } from '@/components/request-history';

/** The customer's past requests (from Account → My stats). */
export default function CustomerHistory() {
  return <RequestHistory role="customer" />;
}
