import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { AdminButton, Badge, EmptyNote, Panel, SectionTitle, TextField } from '@/components/kit';
import { LinkButton, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n, type TKey } from '@/lib/i18n';
import { fetchPlans, parseUsd, planLength, savePlan, usd } from '@/lib/membership';
import type { MembershipPlan } from '@/lib/types';

const ERRORS: Record<string, TKey> = {
  'plan needs in-app payment': 'mem.errNeedsGateway',
  'last plan on sale': 'mem.errLastPlan',
  'invalid price': 'mem.errPlanPrice',
  'plan length is invalid': 'mem.errPlanLength',
  'plan name is invalid': 'mem.errPlanName',
};

type Saver = (plan: Pick<MembershipPlan, 'id' | 'name_en' | 'name_so' | 'duration_hours' | 'price_usd' | 'active'>) => Promise<void>;

/** The plans in admin Settings, loaded from and saved to the database. */
export function MembershipPlansSection({ sample, editing }: { sample?: MembershipPlan[]; editing?: string } = {}) {
  const [plans, setPlans] = useState<MembershipPlan[] | null | undefined>(sample);
  const load = useCallback(async () => {
    if (sample) return;
    try {
      setPlans(await fetchPlans());
    } catch {
      setPlans((prev) => prev ?? null);
    }
  }, [sample]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);
  return (
    <MembershipPlansEditor
      plans={plans}
      startEditing={editing}
      onSave={async (p) => {
        if (sample) return;
        await savePlan(p);
        await load();
      }}
    />
  );
}

/**
 * Each plan with its names (English and Somali), length, price and whether it's on sale; Edit opens a
 * form. A plan that needs in-app payment (Daily) can't be put on sale yet. Every change is logged.
 */
export function MembershipPlansEditor({ plans, onSave, startEditing }: { plans: MembershipPlan[] | null | undefined; onSave: Saver; startEditing?: string }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<string | null>(startEditing ?? null);
  return (
    <>
      <SectionTitle title={t('mem.plansAdminTitle')} />
      <Panel>
        {plans === undefined ? (
          <EmptyNote icon="clock" title={t('common.loading')} />
        ) : plans === null ? (
          <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />
        ) : (
          <>
            <Txt variant="muted" style={styles.small}>
              {t('mem.plansAdminHelp')}
            </Txt>
            {plans.map((p, i) =>
              editing === p.id ? (
                <PlanForm key={p.id} plan={p} onCancel={() => setEditing(null)} onSave={onSave} onSaved={() => setEditing(null)} />
              ) : (
                <PlanRow key={p.id} plan={p} last={i === plans.length - 1} onEdit={() => setEditing(p.id)} />
              ),
            )}
          </>
        )}
      </Panel>
    </>
  );
}

function PlanRow({ plan, last, onEdit }: { plan: MembershipPlan; last: boolean; onEdit: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const badge = plan.active
    ? { label: t('mem.onSale'), tone: 'success' as const }
    : plan.needs_gateway
      ? { label: t('mem.needsGateway'), tone: 'neutral' as const }
      : { label: t('mem.offSale'), tone: 'neutral' as const };
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={styles.name}>
          {plan.name_en} · {plan.name_so}
        </Txt>
        <Txt variant="muted" style={styles.small}>
          {planLength(plan.duration_hours, t)} · {usd(plan.price_usd)}
        </Txt>
        <View style={styles.badges}>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
      </View>
      <LinkButton title={t('mem.editPlan')} onPress={onEdit} />
    </View>
  );
}

function PlanForm({ plan, onCancel, onSave, onSaved }: { plan: MembershipPlan; onCancel: () => void; onSave: Saver; onSaved: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const [nameEn, setNameEn] = useState(plan.name_en);
  const [nameSo, setNameSo] = useState(plan.name_so);
  const [days, setDays] = useState(String(plan.duration_hours / 24));
  const [price, setPrice] = useState(Number(plan.price_usd).toFixed(2));
  const [active, setActive] = useState(plan.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TKey>();

  const dayCount = /^\d{1,3}$/.test(days.trim()) ? Number(days.trim()) : NaN;
  const daysValid = dayCount >= 1 && dayCount <= 366;
  const priceValue = parseUsd(price);
  const priceValid = priceValue != null && priceValue <= 1000;
  // Daily (needs in-app payment) can't go on sale before that exists; the database checks this too.
  const locked = plan.needs_gateway && !plan.active;
  const ready = nameEn.trim() !== '' && nameSo.trim() !== '' && daysValid && priceValid;

  async function save() {
    if (!ready || priceValue == null) return;
    setBusy(true);
    setError(undefined);
    try {
      await onSave({ id: plan.id, name_en: nameEn.trim(), name_so: nameSo.trim(), duration_hours: dayCount * 24, price_usd: priceValue, active });
      onSaved();
    } catch (e) {
      setError(ERRORS[(e as { message?: string }).message ?? ''] ?? 'err.generic');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.form, { borderColor: theme.hairline }]}>
      <TextField label={t('mem.planNameEn')} value={nameEn} onChangeText={setNameEn} maxLength={30} />
      <TextField label={t('mem.planNameSo')} value={nameSo} onChangeText={setNameSo} maxLength={30} />
      <View style={styles.pair}>
        <View style={{ flex: 1 }}>
          <TextField
            label={t('mem.planDays')}
            value={days}
            onChangeText={setDays}
            keyboardType="number-pad"
            maxLength={3}
            error={days.trim() && !daysValid ? t('mem.errPlanLength') : undefined}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label={t('mem.planPrice')}
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            placeholder="0.00"
            error={price.trim() && !priceValid ? t('mem.errPlanPrice') : undefined}
          />
        </View>
      </View>
      <View style={styles.switchRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.name}>{t('mem.onSale')}</Txt>
          <Txt variant="muted" style={styles.small}>
            {t(locked ? 'mem.planNeedsGatewayHelp' : 'mem.onSaleHelp')}
          </Txt>
        </View>
        <Switch
          value={active}
          onValueChange={setActive}
          disabled={locked}
          accessibilityLabel={t('mem.onSale')}
          trackColor={{ false: theme.hairline, true: theme.accent }}
          thumbColor="#FFFFFF"
        />
      </View>
      {error ? (
        <Txt color="danger" style={styles.small} accessibilityRole="alert">
          {t(error)}
        </Txt>
      ) : null}
      <View style={styles.pair}>
        <AdminButton title={t('common.cancel')} kind="outline" onPress={onCancel} disabled={busy} style={{ flex: 1 }} />
        <AdminButton title={t('mem.save')} onPress={save} loading={busy} disabled={!ready} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  badges: { flexDirection: 'row', marginTop: 4 },
  form: { gap: Spacing.two, borderWidth: 1, borderRadius: 14, padding: Spacing.three - 4 },
  pair: { flexDirection: 'row', gap: Spacing.two },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
