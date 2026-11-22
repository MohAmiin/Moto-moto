import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { MembershipPlansSection } from '@/components/admin/membership-plans';
import { AdminButton, EmptyNote, Notice, Panel, SectionTitle, TextField } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n, type TKey } from '@/lib/i18n';
import { dayEat, endOfDayEat, fetchMembershipSettings, saveMembershipSettings } from '@/lib/membership';
import type { MembershipPlan, MembershipSettings } from '@/lib/types';
import { formatDate } from '@/lib/dates';

const ERRORS: Record<string, TKey> = {
  'no plan on sale': 'mem.errNoPlan',
  'invalid free period': 'mem.errFreeDate',
  'instructions too long': 'err.generic',
};

/**
 * Paid membership in admin Settings: the switch, the launch free period (a date; every rider is free until
 * the end of that day, Hargeisa time), the payment instructions riders see, and the plans below. Turning
 * the switch on asks for confirmation first and explains what will happen.
 */
export function MembershipSettingsSection({
  sample,
}: {
  /** Development preview only: show these instead of loading. */
  sample?: { settings: MembershipSettings; plans: MembershipPlan[]; editing?: string };
} = {}) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [saved, setSaved] = useState<MembershipSettings | null>();
  const [required, setRequired] = useState(false);
  const [freeDay, setFreeDay] = useState('');
  const [instructions, setInstructions] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  // When the settings were loaded, to tell a free period that has ended (read in the loader, not while rendering).
  const [loadedAt, setLoadedAt] = useState(0);

  const load = useCallback(async () => {
    try {
      const s = sample ? sample.settings : await fetchMembershipSettings();
      const now = Date.now();
      setSaved(s);
      setLoadedAt(now);
      setRequired(s?.required ?? false);
      // An ended free period shows as empty: there is nothing left to change.
      setFreeDay(s?.free_until && new Date(s.free_until).getTime() > now ? dayEat(s.free_until) : '');
      setInstructions(s?.instructions ?? '');
    } catch {
      setSaved(null);
    }
  }, [sample]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const savedRunning = saved?.free_until && new Date(saved.free_until).getTime() > loadedAt ? saved.free_until : null;
  const savedDay = savedRunning ? dayEat(savedRunning) : '';
  // Unchanged: send the saved time back as it is; a new day: the end of it in Hargeisa.
  const freeUntil = freeDay.trim() === '' ? null : freeDay.trim() === savedDay ? savedRunning : endOfDayEat(freeDay);
  const freeInvalid =
    freeDay.trim() !== '' && (freeUntil == null || (freeUntil !== savedRunning && new Date(freeUntil).getTime() <= loadedAt));
  const changed =
    !!saved && (required !== saved.required || freeDay.trim() !== savedDay || instructions.trim() !== (saved.instructions ?? ''));
  const longDate = (iso: string) => formatDate(iso, locale, { day: 'numeric', month: 'long', year: 'numeric' });

  async function save(confirmed: boolean) {
    setMessage(undefined);
    if (freeInvalid) {
      setMessage({ text: t('mem.errFreeDate'), error: true });
      return;
    }
    // Turning it on changes what riders can do: ask first.
    if (required && !saved?.required && !confirmed) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setBusy(true);
    try {
      if (!sample) await saveMembershipSettings(required, instructions, freeUntil);
      await load();
      setMessage({ text: t('mem.saved'), error: false });
    } catch (e) {
      const key = ERRORS[(e as { message?: string }).message ?? ''];
      setMessage({ text: key ? t(key) : t('err.generic'), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title={t('mem.sectionTitle')} />
      <Panel>
        {saved === undefined ? (
          <EmptyNote icon="clock" title={t('common.loading')} />
        ) : saved === null ? (
          <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />
        ) : (
          <>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={styles.title}>{t('mem.require')}</Txt>
                <Txt variant="muted" style={styles.small}>
                  {t(saved.required ? 'mem.onNow' : 'mem.offNow')}
                </Txt>
              </View>
              <Switch
                value={required}
                onValueChange={(v) => {
                  setRequired(v);
                  setConfirming(false);
                  setMessage(undefined);
                }}
                accessibilityLabel={t('mem.require')}
                trackColor={{ false: theme.hairline, true: theme.accent }}
                thumbColor="#FFFFFF"
              />
            </View>
            <TextField
              label={t('mem.freeUntil')}
              value={freeDay}
              onChangeText={setFreeDay}
              placeholder="YYYY-MM-DD"
              autoCorrect={false}
              maxLength={10}
              error={freeInvalid ? t('mem.errFreeDate') : undefined}
              help={savedRunning ? t('mem.freeUntilSet', { date: longDate(savedRunning) }) : t('mem.freeUntilHelp')}
            />
            <TextField
              label={t('mem.instructions')}
              value={instructions}
              onChangeText={setInstructions}
              multiline
              maxLength={1000}
              placeholder={t('mem.instructionsPh')}
              help={t('mem.instructionsHelp')}
            />

            {confirming ? (
              <View style={{ gap: Spacing.two }}>
                <Notice
                  icon="attention"
                  title={t('mem.confirmTitle')}
                  body={freeUntil ? t('mem.confirmOnFree', { date: longDate(freeUntil) }) : t('mem.confirmOn')}
                />
                <View style={styles.actions}>
                  <AdminButton title={t('common.cancel')} kind="outline" onPress={() => setConfirming(false)} disabled={busy} style={{ flex: 1 }} />
                  <AdminButton title={t('mem.turnOn')} kind="accent" onPress={() => save(true)} loading={busy} style={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <AdminButton title={t('mem.save')} onPress={() => save(false)} loading={busy} disabled={!changed || freeInvalid} />
            )}
            {message ? (
              <Txt color={message.error ? 'danger' : undefined} variant={message.error ? undefined : 'muted'} style={styles.small} accessibilityLiveRegion="polite">
                {message.text}
              </Txt>
            ) : null}
          </>
        )}
      </Panel>
      <MembershipPlansSection sample={sample?.plans} editing={sample?.editing} />
    </>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: Spacing.two },
});
