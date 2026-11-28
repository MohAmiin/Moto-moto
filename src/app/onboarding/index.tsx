import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BrandLogo } from '@/components/brand-logo';
import { AdminButton, AdminIcon, AdminScreen, Segmented, type AdminIconName } from '@/components/kit';
import { LinkButton, Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { LANGUAGES, useI18n } from '@/lib/i18n';

type Href = '/onboarding/customer' | '/onboarding/rider';

export default function ChooseRole() {
  const theme = useTheme();
  const { t, language, setLanguage } = useI18n();
  const { signOut } = useAuth();
  const [choice, setChoice] = useState<Href>();

  const options: { href: Href; icon: AdminIconName; title: string; body: string; rider: boolean }[] = [
    { href: '/onboarding/customer', icon: 'customers', title: t('onb.customerTitle'), body: t('onb.customerBody'), rider: false },
    { href: '/onboarding/rider', icon: 'moped', title: t('onb.riderTitle'), body: t('onb.riderBody'), rider: true },
  ];

  return (
    <AdminScreen edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BrandLogo variant="full" on="light" style={styles.logo} label="Jareeye Moto Delivery" />
      </View>
      <Segmented options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} value={language} onChange={setLanguage} />
      <View style={{ gap: 4 }}>
        <Txt variant="muted" style={styles.kicker}>
          {t('onb.welcome')}
        </Txt>
        <Txt style={styles.headline} accessibilityRole="header">
          {t('onb.how')}
        </Txt>
      </View>
      {options.map((o) => {
        const selected = choice === o.href;
        return (
          <Pressable
            key={o.href}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${o.title}. ${o.body}`}
            onPress={() => setChoice(o.href)}
            style={({ pressed }) => [
              styles.option,
              { backgroundColor: theme.surface, borderColor: selected ? theme.ink : theme.hairline, borderWidth: selected ? 2 : 1, opacity: pressed ? 0.9 : 1 },
            ]}>
            <View style={[styles.icon, { backgroundColor: o.rider ? theme.ink : theme.primarySoft }]}>
              <AdminIcon name={o.icon} size={26} color={o.rider ? theme.primary : theme.accentText} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Txt style={styles.title}>{o.title}</Txt>
              <Txt variant="muted" style={styles.body}>
                {o.body}
              </Txt>
            </View>
            <View style={[styles.check, selected ? { backgroundColor: theme.ink, borderColor: theme.ink } : { borderColor: theme.border }]}>
              {selected ? <Txt style={[styles.tick, { color: theme.onInk }]}>✓</Txt> : null}
            </View>
          </Pressable>
        );
      })}
      <View style={{ flex: 1 }} />
      <AdminButton title={t('common.continue')} disabled={!choice} onPress={() => choice && router.push(choice)} />
      <View style={{ alignItems: 'center' }}>
        <LinkButton title={t('common.signOut')} onPress={signOut} />
      </View>
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: Spacing.two, alignItems: 'flex-start' },
  logo: { height: 40 },
  kicker: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  headline: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5 },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.large, padding: Spacing.four - 4, minHeight: 108 },
  icon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 16, fontWeight: '700' },
});
