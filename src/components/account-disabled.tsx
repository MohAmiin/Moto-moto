import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { AdminButton } from '@/components/kit';
import { Txt } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { telUrl } from '@/lib/call-log';
import { formatPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { whatsappUrl } from '@/lib/notify';
import { supabase } from '@/lib/supabase';

/** Jareeye's WhatsApp Business number, used until the admin setting has loaded. */
const DEFAULT_SUPPORT = '252659740002';

/**
 * "Your account is disabled": shown instead of everything else to a customer or rider an admin has
 * disabled. They stay signed in and can contact Jareeye (WhatsApp or call the support number from admin
 * Settings) or sign out. The reason isn't shown here; the database refuses everything else anyway.
 */
export function AccountDisabled() {
  const theme = useTheme();
  const { t } = useI18n();
  const { refresh, signOut } = useAuth();
  const [phone, setPhone] = useState(DEFAULT_SUPPORT);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    supabase.rpc('support_phone').then(({ data }) => {
      if (typeof data === 'string' && data) setPhone(data);
    });
  }, []);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.canvas }}>
      <View style={styles.inner}>
        <BrandLogo variant="full" style={styles.logo} label="Jareeye Moto Delivery" />
        <Txt style={styles.title} accessibilityRole="header">
          {t('dis.title')}
        </Txt>
        <Txt variant="muted" style={styles.body}>
          {t('dis.body')}
        </Txt>
        <Txt style={styles.phone}>{formatPhone(phone)}</Txt>
        <AdminButton
          title={t('dis.whatsapp')}
          icon="phone"
          onPress={() => Linking.openURL(whatsappUrl(phone, t('dis.message')))}
          style={styles.big}
        />
        <AdminButton title={t('dis.call')} kind="outline" icon="phone" onPress={() => Linking.openURL(telUrl(phone))} />
        <AdminButton
          title={t('dis.checkAgain')}
          kind="outline"
          loading={checking}
          onPress={async () => {
            setChecking(true);
            await refresh();
            setChecking(false);
          }}
        />
        <AdminButton title={t('common.signOut')} kind="danger" icon="signOut" onPress={signOut} disabled={checking} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  logo: { width: '80%', maxWidth: 300, alignSelf: 'center' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '500', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  phone: { fontSize: 18, lineHeight: 24, fontWeight: '500', textAlign: 'center', writingDirection: 'ltr' },
  big: { minHeight: 56 },
});
