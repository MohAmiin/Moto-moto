import { StyleSheet, View } from 'react-native';

import { Badge, EmptyNote, InfoLine, Notice, Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';
import { MEMBERSHIP_LOOK, needsPayment, planLength, planName, usd, type MyMembership } from '@/lib/membership';
import type { MembershipPlan, MyMembershipPayment } from '@/lib/types';
import { formatDate } from '@/lib/dates';

/**
 * The rider's Membership screen: where they stand (free for now, free until a date, paid until a date, or
 * blocked), the plans on sale with their prices, how to pay, and their own payments. Data comes in as
 * props, so the preview can show it with sample data.
 */
export function MembershipView({
  membership,
  plans,
  payments,
}: {
  membership: MyMembership | null | undefined;
  plans: MembershipPlan[] | null | undefined;
  payments: MyMembershipPayment[] | null | undefined;
}) {
  const theme = useTheme();
  const { t, locale, language } = useI18n();
  const when = (iso: string) => formatDate(iso, locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const day = (iso: string) => formatDate(iso, locale, { day: 'numeric', month: 'short', year: 'numeric' });

  if (membership === undefined) return <EmptyNote icon="clock" title={t('common.loading')} />;
  if (membership === null) return <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />;

  const due = needsPayment(membership.status);
  const paidUntil = membership.expires_at && !due ? membership.expires_at : null;
  const lastPlan = planName(membership, language);
  // Where the rider stands, most specific first.
  const head =
    membership.status === 'free'
      ? membership.free_until
        ? { title: t('mem.freeUntilTitle', { date: day(membership.free_until) }), body: t('mem.freeUntilBody') }
        : { title: t('mem.freeNowTitle'), body: t('mem.freeNowBody') }
      : due
        ? { title: t(membership.status === 'unpaid' ? 'mem.unpaidTitle' : 'mem.expiredTitle'), body: t('mem.blockedPlans') }
        : { title: t('mem.paidUntil', { date: when(membership.expires_at!) }), body: lastPlan ? t('mem.lastPlan', { plan: lastPlan }) : null };
  const look = membership.status === 'free' ? null : MEMBERSHIP_LOOK[membership.status];

  return (
    <>
      <Panel style={due ? { borderColor: theme.danger } : undefined}>
        <View style={styles.head}>
          <Badge label={look ? t(look.label) : t('mem.free')} tone={look ? look.tone : 'neutral'} />
          {paidUntil && membership.status !== 'free' ? (
            <Txt variant="muted" style={styles.small}>
              {t('mem.daysLeft', { n: membership.days_left ?? 0 })}
            </Txt>
          ) : null}
        </View>
        <Txt style={styles.title} accessibilityRole="header">
          {head.title}
        </Txt>
        {head.body ? (
          <Txt variant="muted" style={styles.body}>
            {head.body}
          </Txt>
        ) : null}
        {/* During the free period, paid time that runs past it. */}
        {membership.status === 'free' && membership.free_until && paidUntil && new Date(paidUntil) > new Date(membership.free_until) ? (
          <InfoLine label={t('mem.paidUntilLabel')} value={when(paidUntil)} last />
        ) : null}
      </Panel>
      {membership.status === 'expiring' ? <Notice icon="clock" title={t('mem.endsSoon', { n: membership.days_left ?? 0, date: day(membership.expires_at!) })} body={t('mem.renewPlans')} /> : null}

      <SectionTitle title={t('mem.plansTitle')} />
      <Panel>
        {plans === undefined ? (
          <EmptyNote icon="clock" title={t('common.loading')} />
        ) : !plans || plans.length === 0 ? (
          <EmptyNote icon="membership" title={t('mem.noPlansYet')} />
        ) : (
          <>
            {plans.map((p, i) => (
              <View key={p.id} style={[styles.plan, i < plans.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt style={styles.planName}>{planName(p, language)}</Txt>
                  <Txt variant="muted" style={styles.small}>
                    {planLength(p.duration_hours, t)}
                  </Txt>
                </View>
                <Txt style={[styles.price, { color: theme.primaryText }]}>{usd(p.price_usd)}</Txt>
              </View>
            ))}
            <Txt variant="muted" style={styles.small}>
              {t('mem.extendNote')}
            </Txt>
          </>
        )}
      </Panel>

      <SectionTitle title={t('mem.howToPay')} />
      <Panel>
        <Txt style={styles.body}>{membership.instructions || t('mem.noInstructions')}</Txt>
        <Txt variant="muted" style={styles.small}>
          {t('mem.afterPay')}
        </Txt>
      </Panel>

      {payments && payments.length > 0 ? (
        <>
          <SectionTitle title={t('mem.myPayments')} />
          <Panel>
            {payments.map((p, i) => (
              <InfoLine
                key={p.id}
                label={[
                  day(p.confirmed_at),
                  p.kind === 'grace' ? t('mem.grace') : usd(p.amount_usd),
                  p.plan_name_en ? `${p.periods > 1 ? `${p.periods} × ` : ''}${planName(p, language)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={t('mem.untilShort', { date: day(p.period_end) })}
                last={i === payments.length - 1}
              />
            ))}
          </Panel>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '500' },
  body: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  planName: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  price: { fontSize: 20, lineHeight: 26, fontWeight: '500', writingDirection: 'ltr' },
});
