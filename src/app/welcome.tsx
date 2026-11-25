import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { Txt } from '@/components/ui';
import { Colors, MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { markWelcomeSeen } from '@/lib/welcome';

// The brand moment: the same orange and near-black in light and dark mode.
const ORANGE = Colors.light.primary;
const INK = Colors.light.ink;

/**
 * Welcome, shown once per phone to signed-out people, before sign-in: the Somali headline (draft) with an
 * English line, Logo C and "Get started". Logo C never sits directly on the orange (its orange parts would
 * disappear), so it is on a white circle.
 */
export default function Welcome() {
  const { t } = useI18n();

  function start() {
    markWelcomeSeen();
    router.replace('/sign-in');
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <StatusBar style="dark" />
      <View style={styles.inner}>
        <Txt style={styles.headline} accessibilityRole="header">
          {t('wel.headline')}
        </Txt>
        <Txt style={styles.sub}>{t('wel.sub')}</Txt>

        <View style={styles.art}>
          <View style={styles.circle}>
            <BrandLogo variant="full" on="light" style={styles.logo} label="Jareeye Moto Delivery" />
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={start}
          style={({ pressed }) => [styles.button, { opacity: pressed ? 0.85 : 1 }]}>
          <Txt style={styles.buttonText}>{t('wel.start')}</Txt>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const CIRCLE = 248;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ORANGE },
  inner: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.six,
    paddingBottom: Spacing.four,
  },
  headline: { ...Type.display, fontWeight: '500', color: INK },
  sub: { ...Type.body, color: '#3A1A06', marginTop: Spacing.three - 4, maxWidth: 420 },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: CIRCLE + Spacing.four },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The logo is wide (about 3.2:1); 84% of the circle's width keeps its corners inside the circle.
  logo: { width: CIRCLE * 0.84 },
  button: { backgroundColor: INK, borderRadius: Radius.medium, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '500' },
});
