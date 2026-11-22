import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminButton, Badge, EmptyNote, FilterChips, InfoLine, Notice, Panel, SectionTitle, TextField } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n, type TKey } from '@/lib/i18n';
import {
  METHOD_LABEL,
  MEMBERSHIP_LOOK,
  PAYMENT_METHODS,
  confirmMembershipPayment,
  needsAccount,
  needsReference,
  fetchMembershipHistory,
  fetchMemberships,
  fetchPlans,
  newRequestId,
  parseUsd,
  planLength,
  planName,
  usd,
  type PaymentMethod,
} from '@/lib/membership';
import type { Membership, MembershipPayment, MembershipPlan } from '@/lib/types';
import { formatDate } from '@/lib/dates';

const PERIODS = [1, 2, 3, 4] as const;

const ERRORS: Record<string, TKey> = {
  'possible duplicate': 'mem.errDuplicate',
  'invalid amount': 'mem.errAmount',
  'reference too long': 'mem.errReference',
  'reference already used': 'mem.errRefUsed',
  'reference required': 'mem.errRefRequired',
  'receiving account required': 'mem.errAccountRequired',
  'receiving account too long': 'mem.errReference',
  'not a rider': 'err.generic',
  'plan not on sale': 'mem.errPlanOff',
  'plan not found': 'mem.errPlanOff',
};

/**
 * A rider's membership on their admin screen: status, the form for a payment received outside the app
 * (plan, how many of it, amount, method, reference), and the history. Shown (with history) also while the
 * switch is off.
 */
export function RiderMembership({
  userId,
  sample,
}: {
  userId: string;
  /** Development preview only: show this instead of loading. */
  sample?: { membership: Membership; history: MembershipPayment[]; plans: MembershipPlan[] };
}) {
  const theme = useTheme();
  const { t, locale, language } = useI18n();
  const [membership, setMembership] = useState<Membership | null | undefined>(sample?.membership);
  const [plans, setPlans] = useState<MembershipPlan[]>(sample?.plans ?? []);
  const [planId, setPlanId] = useState<string | undefined>(sample?.plans[0]?.id);
  const [periods, setPeriods] = useState(1);
  const [history, setHistory] = useState<MembershipPayment[] | undefined>(sample?.history);
  const [amount, setAmount] = useState(sample?.plans[0] ? Number(sample.plans[0].price_usd).toFixed(2) : '');
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('zaad');
  const [receivedInto, setReceivedInto] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  // When the data was loaded, for the preview below (read in the loader, not while rendering).
  const [loadedAt, setLoadedAt] = useState(() => (sample ? Date.now() : 0));
  // One id per payment being confirmed: kept for retries after a failure, replaced after success.
  const requestId = useRef(newRequestId());
  // The plan chosen in the form, for the loader (which runs again after each confirmation).
  const chosenPlan = useRef<string | undefined>(undefined);

  const load = useCallback(async () => {
    if (sample) return;
    try {
      const [all, rows, allPlans] = await Promise.all([fetchMemberships(), fetchMembershipHistory(userId), fetchPlans()]);
      const onSale = allPlans.filter((p) => p.active);
      setMembership(all.get(userId) ?? null);
      setHistory(rows);
      setPlans(onSale);
      // Keep the chosen plan if it's still on sale; otherwise the first, with its price as the amount.
      if (!onSale.some((p) => p.id === chosenPlan.current)) {
        chosenPlan.current = onSale[0]?.id;
        setPlanId(onSale[0]?.id);
        setPeriods(1);
        setAmount(onSale[0] ? Number(onSale[0].price_usd).toFixed(2) : '');
      }
      setLoadedAt(Date.now());
    } catch {
      setMembership((prev) => (prev === undefined ? null : prev));
      setHistory((prev) => prev ?? []);
    }
  }, [userId, sample]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const date = (iso: string | null | undefined) => (iso ? formatDate(iso, locale, { day: 'numeric', month: 'short', year: 'numeric' }) : null);
  const amountValue = parseUsd(amount);
  const plan = plans.find((p) => p.id === planId);
  const ready =
    !!plan &&
    amountValue != null &&
    (!needsReference(method) || reference.trim() !== '') &&
    (!needsAccount(method) || receivedInto.trim() !== '');

  // Choosing a plan or a number of periods sets the amount to its price (the admin can still change it).
  function choose(nextPlan: MembershipPlan | undefined, nextPeriods: number) {
    chosenPlan.current = nextPlan?.id;
    setPlanId(nextPlan?.id);
    setPeriods(nextPeriods);
    if (nextPlan) setAmount((Number(nextPlan.price_usd) * nextPeriods).toFixed(2));
    setMessage(undefined);
  }

  async function confirm() {
    if (!ready || !plan || amountValue == null || busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const r = await confirmMembershipPayment(
        userId,
        { planId: plan.id, periods, amountUsd: amountValue, method, reference, receivedInto },
        requestId.current,
      );
      requestId.current = newRequestId();
      setAmount((Number(plan.price_usd) * periods).toFixed(2));
      setReference('');
      setReceivedInto('');
      setMessage({ text: t(r.duplicate ? 'mem.alreadyRecorded' : 'mem.recorded', { date: date(r.period_end) ?? '' }), error: false });
      await load();
    } catch (e) {
      const key = ERRORS[(e as { message?: string }).message ?? ''];
      // A failure that may not have reached the server keeps the same id, so trying again can't renew twice.
      setMessage({ text: key ? t(key) : t('mem.errRetry'), error: true });
    } finally {
      setBusy(false);
    }
  }

  // What a confirmation would do now, as a preview (the database decides with its own clock).
  const current = membership?.expires_at ? new Date(membership.expires_at) : null;
  const start = current && current.getTime() > loadedAt ? current : null;
  const previewEnd = new Date((start ? start.getTime() : loadedAt) + (plan ? plan.duration_hours * periods : 0) * 3_600_000);
  const added = plan ? `${periods} × ${planName(plan, language)} (${planLength(plan.duration_hours, t)})` : '';
  const look = membership ? MEMBERSHIP_LOOK[membership.status] : null;

  return (
    <>
      <SectionTitle title={t('mem.sectionTitle')} />
      <Panel>
        {membership === undefined ? (
          <EmptyNote icon="clock" title={t('common.loading')} />
        ) : (
          <>
            <View style={styles.head}>
              {look ? <Badge label={t(look.label)} tone={look.tone} /> : null}
              {membership?.expires_at ? (
                <Txt variant="muted" style={styles.small}>
                  {membership.status === 'expired'
                    ? t('mem.expiredOn', { date: date(membership.expires_at) ?? '' })
                    : t('mem.until', { date: date(membership.expires_at) ?? '', n: membership.days_left ?? 0 })}
                </Txt>
              ) : null}
            </View>

            <Notice icon="info" tone="info" title={t('mem.verifyFirst')} body={t('mem.verifyFirstBody')} />
            {plans.length === 0 ? (
              <Notice icon="attention" tone="danger" title={t('mem.noPlanOnSale')} />
            ) : (
              <>
                <Txt variant="muted" style={styles.label}>
                  {t('mem.plan')}
                </Txt>
                <FilterChips
                  options={plans.map((p) => ({ id: p.id, label: `${planName(p, language)} ${usd(p.price_usd)}` }))}
                  value={planId ?? ''}
                  onChange={(id) => choose(plans.find((p) => p.id === id), periods)}
                />
                <Txt variant="muted" style={styles.label}>
                  {t('mem.howMany')}
                </Txt>
                <FilterChips
                  options={PERIODS.map((n) => ({ id: String(n), label: `${n} ×` }))}
                  value={String(periods)}
                  onChange={(n) => choose(plan, Number(n))}
                />
              </>
            )}
            <Txt variant="muted" style={styles.label}>
              {t('mem.method')}
            </Txt>
            <FilterChips
              options={PAYMENT_METHODS.map((m) => ({ id: m, label: t(METHOD_LABEL[m]) }))}
              value={method}
              onChange={(m) => {
                setMethod(m);
                setMessage(undefined);
              }}
            />
            <TextField
              label={t('mem.amount')}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="0.00"
              help={plan && amountValue != null && amountValue !== Number(plan.price_usd) * periods ? t('mem.amountDiffers', { price: usd(Number(plan.price_usd) * periods) }) : undefined}
            />
            {needsReference(method) ? (
              <TextField
                label={t('mem.referenceRequired')}
                value={reference}
                onChangeText={setReference}
                maxLength={120}
                placeholder={t('mem.referencePh')}
                autoCapitalize="characters"
                autoCorrect={false}
                help={t('mem.referenceHelp')}
              />
            ) : (
              <TextField label={t('mem.reference')} value={reference} onChangeText={setReference} maxLength={120} placeholder={t('mem.cashRefPh')} autoCorrect={false} />
            )}
            {method !== 'cash' ? (
              <TextField
                label={t(needsAccount(method) ? 'mem.receivedIntoRequired' : 'mem.receivedInto')}
                value={receivedInto}
                onChangeText={setReceivedInto}
                maxLength={60}
                placeholder={t('mem.receivedIntoPh')}
                autoCorrect={false}
              />
            ) : null}
            <Txt variant="muted" style={styles.small}>
              {plan ? t(start ? 'mem.previewRenewPlan' : 'mem.previewNewPlan', { added, date: date(previewEnd.toISOString()) ?? '' }) : null}
            </Txt>
            <AdminButton title={t('mem.confirmPayment')} kind="accent" icon="check" onPress={confirm} loading={busy} disabled={!ready} />
            {message ? (
              <Txt color={message.error ? 'danger' : undefined} style={[styles.small, !message.error && { color: theme.success }]} accessibilityLiveRegion="polite">
                {message.text}
              </Txt>
            ) : null}
          </>
        )}
      </Panel>

      {history && history.length > 0 ? (
        <>
          <SectionTitle title={t('mem.history')} />
          <Panel>
            {history.map((h, i) => (
              <InfoLine
                key={h.id}
                label={[
                  date(h.confirmed_at),
                  h.kind === 'grace' ? t('mem.grace') : usd(h.amount_usd),
                  h.plan_name_en ? `${(h.periods ?? 1) > 1 ? `${h.periods} × ` : ''}${planName(h, language)}` : null,
                  h.method && h.method in METHOD_LABEL ? t(METHOD_LABEL[h.method as PaymentMethod]) : null,
                  h.reference,
                  h.received_into,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={t('mem.historyLine', { from: date(h.period_start) ?? '', to: date(h.period_end) ?? '', name: h.confirmed_by_name ?? '—' })}
                last={i === history.length - 1}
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
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, lineHeight: 16, marginBottom: -4 },
});
