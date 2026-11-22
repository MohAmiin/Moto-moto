import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminButton, Notice, Panel, PhoneTextField, SectionTitle, TextField } from '@/components/kit';
import { LinkButton, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { accountControlError, deleteAccount, emergencyDisableRider, setAccountDisabled } from '@/lib/admin';
import { useI18n, type TKey } from '@/lib/i18n';
import { formatDate } from '@/lib/dates';

type Step = null | 'disable' | 'enable' | 'emergency' | 'delete1' | 'delete2';

/**
 * Danger zone on an admin's rider or customer page. Disable comes first (a reason is required; refused
 * during an open job or request). Riders also have Emergency disable (reason + their phone number typed):
 * it cancels the open job, flags it for review and keeps the evidence. Delete is last and takes two steps
 * (a warning, then the phone number typed). Everything is checked and logged by the database.
 */
export function DangerZone({
  userId,
  role,
  name,
  disabledAt,
  onChanged,
  onDeleted,
  startStep = null,
}: {
  userId: string;
  role: 'rider' | 'customer';
  name: string;
  disabledAt: string | null | undefined;
  onChanged: () => void;
  onDeleted: () => void;
  /** Development preview only: open a step. */
  startStep?: Step;
}) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [step, setStep] = useState<Step>(startStep);
  const [reason, setReason] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: TKey; error: boolean } | null>(null);
  const disabled = !!disabledAt;

  function open(next: Step) {
    setStep(next);
    setReason('');
    setPhone('');
    setMessage(null);
  }

  async function run(action: () => Promise<unknown>, done: TKey, after: () => void) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setStep(null);
      setMessage({ key: done, error: false });
      after();
    } catch (e) {
      setMessage({ key: accountControlError(e), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title={t('dz.title')} />
      <Panel style={{ borderColor: theme.danger }}>
        <Txt variant="muted" style={styles.small}>
          {disabled
            ? t('dz.disabledSince', { time: formatDate(disabledAt!, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })
            : t('dz.active')}
        </Txt>
        {message ? <Notice icon={message.error ? 'attention' : 'check'} tone={message.error ? 'danger' : 'info'} title={t(message.key)} /> : null}

        {/* 1. Disable / Enable: first and preferred. */}
        {step === 'disable' || step === 'enable' ? (
          <View style={styles.form}>
            <TextField
              label={step === 'disable' ? t('dz.reason') : t('dz.reasonOptional')}
              value={reason}
              onChangeText={setReason}
              maxLength={300}
              help={t('dz.reasonHint')}
            />
            <View style={styles.row}>
              <AdminButton title={t('rq.keepIt')} kind="outline" onPress={() => open(null)} disabled={busy} style={{ flex: 1 }} />
              <AdminButton
                title={step === 'disable' ? t('dz.confirmDisable') : t('dz.confirmEnable')}
                kind={step === 'disable' ? 'dark' : 'primary'}
                loading={busy}
                disabled={step === 'disable' && reason.trim().length < 3}
                onPress={() => run(() => setAccountDisabled(userId, step === 'disable', reason), step === 'disable' ? 'dz.doneDisabled' : 'dz.doneEnabled', onChanged)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : step === null ? (
          <AdminButton
            title={disabled ? t('dz.enable', { name }) : t('dz.disable', { name })}
            kind={disabled ? 'primary' : 'dark'}
            icon="power"
            onPress={() => open(disabled ? 'enable' : 'disable')}
          />
        ) : null}

        {/* 2. Emergency disable: riders only, separate and clearly marked. */}
        {role === 'rider' && !disabled ? (
          step === 'emergency' ? (
            <View style={[styles.form, styles.emergency, { borderColor: theme.danger }]}>
              <Txt style={[styles.warnTitle, { color: theme.danger }]}>{t('dz.emergencyTitle')}</Txt>
              <Txt variant="muted" style={styles.small}>
                {t('dz.emergencyBody')}
              </Txt>
              <TextField label={t('dz.reason')} value={reason} onChangeText={setReason} maxLength={300} />
              <PhoneTextField label={t('dz.typePhone')} value={phone} onChangeText={setPhone} />
              <View style={styles.row}>
                <AdminButton title={t('rq.keepIt')} kind="outline" onPress={() => open(null)} disabled={busy} style={{ flex: 1 }} />
                <AdminButton
                  title={t('dz.confirmEmergency')}
                  kind="danger"
                  loading={busy}
                  disabled={reason.trim().length < 3 || phone.replace(/\D/g, '').length < 7}
                  onPress={() => run(() => emergencyDisableRider(userId, reason, phone), 'dz.doneEmergency', onChanged)}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          ) : step === null ? (
            <AdminButton title={t('dz.emergency')} kind="danger" icon="attention" onPress={() => open('emergency')} />
          ) : null
        ) : null}

        {/* 3. Delete: last, secondary, two steps. */}
        {step === 'delete1' ? (
          <View style={[styles.form, styles.emergency, { borderColor: theme.danger }]}>
            <Txt style={[styles.warnTitle, { color: theme.danger }]}>{t('dz.deleteTitle', { name })}</Txt>
            <Txt variant="muted" style={styles.small}>
              {t('dz.deleteBody')}
            </Txt>
            <View style={styles.row}>
              <AdminButton title={t('rq.keepIt')} kind="outline" onPress={() => open(null)} style={{ flex: 1 }} />
              <AdminButton title={t('dz.deleteContinue')} kind="danger" onPress={() => setStep('delete2')} style={{ flex: 1 }} />
            </View>
          </View>
        ) : step === 'delete2' ? (
          <View style={[styles.form, styles.emergency, { borderColor: theme.danger }]}>
            <PhoneTextField label={t('dz.typePhone')} value={phone} onChangeText={setPhone} />
            <View style={styles.row}>
              <AdminButton title={t('rq.keepIt')} kind="outline" onPress={() => open(null)} disabled={busy} style={{ flex: 1 }} />
              <AdminButton
                title={t('dz.deleteForever')}
                kind="danger"
                loading={busy}
                disabled={phone.replace(/\D/g, '').length < 7}
                onPress={() => run(() => deleteAccount(userId, phone), 'dz.doneDeleted', onDeleted)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : step === null ? (
          <LinkButton title={t('dz.delete', { name })} onPress={() => open('delete1')} />
        ) : null}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  form: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  emergency: { borderWidth: 1, borderRadius: 14, padding: Spacing.three - 4 },
  warnTitle: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
});
