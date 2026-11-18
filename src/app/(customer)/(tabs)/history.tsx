import { RequestHistory } from '@/components/request-history';

/** The customer's past requests (the Past tab). */
export default function CustomerHistory() {
  return <RequestHistory role="customer" inTab />;
}
