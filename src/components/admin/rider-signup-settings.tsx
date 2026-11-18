import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { EmptyNote, Notice, Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { saveRequirePhoneCheck } from '@/lib/admin';
import { useI18n } from '@/lib/i18n';
import { fetchRequirePhoneCheck } from '@/lib/rider';
import { supabase } from '@/lib/supabase';

/**
 * "Require phone check for riders". Off: riders apply and wait for approval, and Approve works without
 * confirming the number by a call. On: the call-and-code check comes first, as before. Each change is
 * saved straight away and written to the admin log.
 */
export function RiderSignupSettingsSection() {
  const theme = useTheme();
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    // Read the table directly here: fetchRequirePhoneCheck() says "on" when it can't read, which is right
    // for riders but would hide a load failure from the admin.
    const { data, error } = await supabase.from('rider_settings').select('require_phone_check').maybeSingle<{ require_phone_check: boolean }>();
    setOn(error ? null : (data?.require_phone_check ?? false));
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  async function change(next: boolean) {
    setSaving(true);
    setFailed(false);
    try {
      await saveRequirePhoneCheck(next);
      setOn(await fetchRequirePhoneCheck());
    } catch {
      setFailed(true);
    }
    setSaving(false);
  }

  return (
    <>
      <SectionTitle title={t('rap.settingsTitle')} />
      <Panel>
        {on === undefined ? null : on === null ? (
          <EmptyNote icon="attention" title={t('adm.failedShort')} body={t('admin.loadFailed')} />
        ) : (
          <>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt style={styles.title}>{t('rap.require')}</Txt>
                <Txt variant="muted" style={styles.small}>
                  {t(on ? 'rap.requireOn' : 'rap.requireOff')}
                </Txt>
              </View>
              <Switch
                value={on}
                disabled={saving}
                onValueChange={change}
                accessibilityLabel={t('rap.require')}
                trackColor={{ false: theme.hairline, true: theme.accent }}
                thumbColor="#FFFFFF"
              />
            </View>
            {failed ? <Notice icon="attention" tone="danger" title={t('rq.setErrSave')} /> : null}
          </>
        )}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
});
