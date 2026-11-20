import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { AdminButton, Panel, PhoneTextField, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { fetchSupportPhone, saveSupportPhone } from '@/lib/admin';
import { formatPhone, isValidNewLocalPhone, normalizeLocalPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

/** The support number on the "Your account is disabled" screen (with its WhatsApp button). */
export function SupportSettingsSection({ sample }: { sample?: string } = {}) {
  const { t } = useI18n();
  const [phone, setPhone] = useState(sample ? '65 974 0002' : '');
  const [saved, setSaved] = useState<string | null>(sample ?? null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (sample) return;
      fetchSupportPhone()
        .then((p) => {
          setSaved(p);
          setPhone(p ? (formatPhone(p) ?? '').replace(/^\+?252\s?/, '') : '');
        })
        .catch(() => {});
    }, [sample]),
  );

  const digits = normalizeLocalPhone(phone);
  const valid = isValidNewLocalPhone(digits);
  const changed = valid && `252${digits}` !== saved;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await saveSupportPhone(digits);
      setSaved(`252${digits}`);
      setMessage(t('set.supportSaved'));
    } catch {
      setMessage(t('err.generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionTitle title={t('set.supportTitle')} />
      <Panel>
        <PhoneTextField
          label={t('common.phone')}
          value={phone}
          onChangeText={setPhone}
          error={phone.trim() && !valid ? t('rq.receiverPhoneInvalid') : undefined}
          help={message ?? t('set.supportHint')}
        />
        <AdminButton title={t('rq.setSave')} onPress={save} loading={busy} disabled={!changed} />
        {!saved ? (
          <Txt variant="muted" style={{ fontSize: 12, lineHeight: 16 }}>
            {t('common.loading')}
          </Txt>
        ) : null}
      </Panel>
    </>
  );
}
