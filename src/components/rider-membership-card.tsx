import { router } from 'expo-router';

import { Notice } from '@/components/kit';
import { useI18n } from '@/lib/i18n';
import { needsPayment, type MyMembership } from '@/lib/membership';
import { formatDate } from '@/lib/dates';

/**
 * The rider's membership warnings on Home and Account: in the last 3 days, and after it has ended (they
 * can't go online). Each opens the Membership screen with the prices and how to pay. Renders nothing
 * otherwise (free, or plenty of time left, or not loaded).
 */
export function RiderMembershipCard({ membership }: { membership: MyMembership | null | undefined }) {
  const { t, locale } = useI18n();
  if (!membership || membership.status === 'free') return null;
  const until = membership.expires_at
    ? formatDate(membership.expires_at, locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  const open = { label: t('rx.membership'), onPress: () => router.push('/rider/membership') };

  if (membership.status === 'expiring') {
    return <Notice icon="clock" title={t('mem.endsSoon', { n: membership.days_left ?? 0, date: until })} body={t('mem.renewPlans')} action={open} />;
  }
  if (needsPayment(membership.status)) {
    return (
      <Notice
        icon="attention"
        tone="danger"
        title={t(membership.status === 'unpaid' ? 'mem.unpaidTitle' : 'mem.expiredTitle')}
        body={t('mem.blockedPlans')}
        action={open}
      />
    );
  }
  return null;
}
