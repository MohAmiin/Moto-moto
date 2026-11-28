import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MenuRow } from '@/components/design';
import { AdminScreen, FilterChips, Panel, SectionTitle } from '@/components/kit';
import { ContactJareeye } from '@/components/contact-jareeye';
import { DeleteAccount } from '@/components/delete-account';
import { NewsSwitch } from '@/components/news-switch';
import { Preferences } from '@/components/preferences';
import { StartupTimes } from '@/components/startup-times';
import { LinkButton, Monogram, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { AREA_OPTIONS, formatPhone, toDistrict } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { errorKey, supabase } from '@/lib/supabase';

export default function Account() {
  const { t } = useI18n();
  const { profile, refresh, signOut } = useAuth();
  const [message, setMessage] = useState<string>();

  if (!profile) return null;

  async function changeDistrict(district: string) {
    const { error } = await supabase.from('profiles').update({ district }).eq('id', profile!.id);
    if (error) setMessage(t(errorKey(error)));
    else {
      setMessage(t('acct.addressChanged'));
      await refresh();
    }
  }

  return (
    <AdminScreen>
      <Txt style={styles.title} accessibilityRole="header">
        {t('acct.title')}
      </Txt>
      <View style={styles.head}>
        <Monogram name={profile.full_name} size={60} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.name}>{profile.full_name}</Txt>
          <Txt variant="muted" style={styles.small}>
            {formatPhone(profile.phone)}
          </Txt>
        </View>
      </View>

      <Panel padded={false}>
        <MenuRow icon="history" title={t('st.title')} onPress={() => router.push('/stats')} last />
      </Panel>

      <SectionTitle title={t('acct.deliveryDistrict')} />
      <Panel>
        <FilterChips options={AREA_OPTIONS} value={toDistrict(profile.district)} onChange={changeDistrict} />
        <Txt variant="muted" style={styles.small} accessibilityLiveRegion="polite">
          {message ?? t('cx.districtHint')}
        </Txt>
      </Panel>

      <ContactJareeye />
      <NewsSwitch />
      <Preferences />
      <StartupTimes />

      <View style={styles.bottom}>
        <LinkButton title={t('common.signOut')} onPress={signOut} />
        <DeleteAccount />
      </View>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5, marginTop: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 2 },
  name: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  small: { fontSize: 13, lineHeight: 18 },
  bottom: { alignItems: 'center', gap: Spacing.one, marginTop: Spacing.two },
});
