import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { AdminScreen, DetailBar } from '@/components/kit';
import { MembershipView } from '@/components/rider/membership-view';
import { useI18n } from '@/lib/i18n';
import { fetchMyPayments, fetchPlans, useMyMembership } from '@/lib/membership';
import type { MembershipPlan, MyMembershipPayment } from '@/lib/types';

/**
 * "Membership" (Home → Membership, Account, or a reminder push): status, plan prices, how to pay, and the
 * rider's payments. Not a tab: hidden in rider/_layout.tsx.
 */
export default function RiderMembershipScreen() {
  const { t } = useI18n();
  const { membership } = useMyMembership();
  const [plans, setPlans] = useState<MembershipPlan[] | null>();
  const [payments, setPayments] = useState<MyMembershipPayment[] | null>();

  useFocusEffect(
    useCallback(() => {
      fetchPlans()
        .then(setPlans)
        .catch(() => setPlans((prev) => prev ?? null));
      fetchMyPayments()
        .then(setPayments)
        .catch(() => setPayments((prev) => prev ?? null));
    }, []),
  );

  return (
    <AdminScreen header={<DetailBar title={t('mem.sectionTitle')} home="/rider" />}>
      <MembershipView membership={membership} plans={plans} payments={payments} />
    </AdminScreen>
  );
}
