import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AdminButton } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { loadAppearance } from '@/lib/appearance';
import { AuthProvider, useAuth } from '@/lib/auth';
import { LanguageProvider, useI18n } from '@/lib/i18n';
import { usePushNotifications } from '@/lib/push';
import { markStartup } from '@/lib/startup-timing';
import { useUpdateCheck } from '@/lib/update-check';
import { useWelcomeSeen } from '@/lib/welcome';
import { AccountDisabled } from '@/components/account-disabled';

SplashScreen.preventAutoHideAsync();
loadAppearance();

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <LanguageProvider>
        <AuthProvider>
          {/* Dark icons on the light theme, light icons on the dark theme (the theme can differ from the phone's). */}
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <RootNavigator />
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

function RootNavigator() {
  const { loading, session, profile, accountError } = useAuth();
  const { ready, isRTL, language } = useI18n();
  const [fontsLoaded, fontError] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold });
  // If the fonts fail to load the app still opens, in the system font.
  const welcomeSeen = useWelcomeSeen();
  const busy = loading || !ready || (!fontsLoaded && !fontError) || welcomeSeen === null;
  // Push notifications for whoever is signed in with a profile; taps open the right screen.
  usePushNotifications(profile?.id, language, !busy);
  // Over-the-air updates: checked a few seconds after the first screen, not at launch.
  useUpdateCheck(!busy);

  useEffect(() => {
    if (busy) return;
    SplashScreen.hideAsync();
    markStartup('screen');
  }, [busy]);

  if (busy) return null;
  // Signed in, but the account couldn't be loaded and nothing is saved on this phone yet.
  if (session && !profile && accountError) return <CantConnect />;

  const role = profile?.role;
  // Disabled by an admin (never an admin): only the "Your account is disabled" screen.
  if (profile?.disabled_at && role !== 'admin') return <AccountDisabled />;
  return (
    // Arabic lays every screen out right to left. On web the page's dir attribute does this instead.
    <View style={Platform.OS === 'web' ? { flex: 1 } : { flex: 1, direction: isRTL ? 'rtl' : 'ltr' }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={role === 'customer'}>
          <Stack.Screen name="(customer)" />
        </Stack.Protected>
        <Stack.Protected guard={role === 'rider'}>
          <Stack.Screen name="rider" />
        </Stack.Protected>
        <Stack.Protected guard={role === 'admin'}>
          <Stack.Screen name="admin" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !profile}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        {/* Welcome comes first for signed-out people, once per phone. */}
        <Stack.Protected guard={!session && welcomeSeen === false}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="verify" />
        </Stack.Protected>
        {/* Development-only screen previews with sample data (never in published builds). */}
        <Stack.Protected guard={__DEV__}>
          <Stack.Screen name="preview" />
        </Stack.Protected>
        <Stack.Screen name="+not-found" />
      </Stack>
    </View>
  );
}

/** Shown instead of the create-profile screen when the account simply couldn't be loaded. */
function CantConnect() {
  const theme = useTheme();
  const { t } = useI18n();
  const { refresh, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <View style={[styles.cant, { backgroundColor: theme.background }]}>
      <Txt style={styles.cantTitle}>{t('cx.offlineTitle')}</Txt>
      <Txt variant="muted" style={styles.cantBody}>
        {t('start.cantConnect')}
      </Txt>
      <AdminButton
        title={t('common.retry')}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await refresh();
          setBusy(false);
        }}
      />
      <AdminButton title={t('common.signOut')} kind="outline" onPress={signOut} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  cant: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  cantTitle: { fontSize: 20, lineHeight: 26, fontWeight: '500', textAlign: 'center' },
  cantBody: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
});
