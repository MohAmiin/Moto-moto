import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { AdminButton, AdminIcon, PhoneTextField } from '@/components/kit';
import { PinBoxes } from '@/components/pin-boxes';
import { LinkButton, Txt } from '@/components/ui';
import { useKeyboardOpen } from '@/hooks/use-keyboard';
import { Colors, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { formatPhone, isValidLocalPhone, isValidNewLocalPhone, normalizeLocalPhone, toE164 } from '@/lib/format';
import { LANGUAGES, useI18n, type TKey } from '@/lib/i18n';
import { isValidNewPin, isValidSignInPin, pinAuth, type PinAuthError } from '@/lib/pin';
import { errorKey, supabase } from '@/lib/supabase';

type Mode = 'signIn' | 'create' | 'reset' | 'resetSent';

const PIN_ERRORS: Record<Exclude<PinAuthError, 'locked'>, TKey> = {
  wrong: 'err.badPin',
  invalid: 'signin.pinInvalid',
  too_many: 'err.tooMany',
  taken: 'err.pinTaken',
  offline: 'err.offline',
  server: 'err.generic',
};

/**
 * Phone number + PIN. Older accounts have 4-digit PINs; new accounts and resets use 6 digits. A forgotten
 * PIN becomes a request with a one-time code: the admin calls the number and the owner reads the code out.
 * SMS codes still work for numbers set up as test numbers in Supabase.
 */
export default function SignIn() {
  const theme = useTheme();
  const { t, locale, language, setLanguage } = useI18n();
  const [mode, setMode] = useState<Mode>('signIn');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState<{ code: string; expiresAt: string; phone: string }>();
  const pinRef = useRef<TextInput>(null);
  const pin2Ref = useRef<TextInput>(null);
  // While typing, the logo card steps aside so the phone, PIN and button stay above the keyboard.
  const keyboardOpen = useKeyboardOpen();
  const insets = useSafeAreaInsets();
  // The ink top stays dark in both looks; the sheet is paper in light mode and a raised card in dark mode.
  const sheetColor = useColorScheme() === 'dark' ? theme.surface : theme.canvas;
  // One button for the language: each tap moves on to the next one.
  const nextLanguage = LANGUAGES[(LANGUAGES.findIndex((l) => l.id === language) + 1) % LANGUAGES.length];
  const currentLabel = LANGUAGES.find((l) => l.id === language)?.label ?? language;

  function switchMode(next: Mode) {
    setMode(next);
    setPin('');
    setPin2('');
    setError(undefined);
  }

  /** Checks the form and returns the local phone digits, or null after showing what's wrong. */
  function validate(needsConfirm: boolean, entered: string) {
    const local = normalizeLocalPhone(phone);
    if (mode === 'create' ? !isValidNewLocalPhone(local) : !isValidLocalPhone(local)) {
      setError(t(mode === 'create' ? 'signin.phoneFull' : 'signin.invalidPhone'));
      return null;
    }
    if (mode === 'signIn' ? !isValidSignInPin(entered) : !isValidNewPin(entered)) {
      setError(t(mode === 'signIn' ? 'signin.pinInvalid' : 'signin.pinNewInvalid'));
      return null;
    }
    if (needsConfirm && entered !== pin2) {
      setError(t('signin.pinMismatch'));
      return null;
    }
    setError(undefined);
    return local;
  }

  /** `typed` is the PIN just completed in the boxes (the state may not have caught up yet). */
  async function submit(typed?: string) {
    const entered = typed ?? pin;
    const local = validate(mode !== 'signIn', entered);
    if (!local || busy) return;
    Keyboard.dismiss();
    setBusy(true);
    try {
      const phoneDigits = `252${local}`;
      const result = await pinAuth(mode === 'signIn' ? 'sign-in' : mode === 'create' ? 'sign-up' : 'reset', phoneDigits, entered);
      if (!result.ok) {
        setError(
          result.error === 'locked'
            ? t('err.locked', { minutes: Math.max(1, Math.ceil((result.retryAfterSeconds ?? 900) / 60)) })
            : t(PIN_ERRORS[result.error]),
        );
      } else if (mode === 'reset' && result.code && result.expiresAt) {
        setReset({ code: result.code, expiresAt: result.expiresAt, phone: phoneDigits });
        switchMode('resetSent');
      }
      // Signed in: the app moves on to onboarding or the home screen by itself.
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  async function useSmsCode() {
    const local = normalizeLocalPhone(phone);
    if (!isValidLocalPhone(local)) {
      setError(t('signin.invalidPhone'));
      return;
    }
    setError(undefined);
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOtp({ phone: toE164(local) });
    setBusy(false);
    if (e) {
      setError(t(errorKey(e)));
      return;
    }
    router.push({ pathname: '/verify', params: { phone: local } });
  }

  return (
    // Dark ink top with the logo and headline; a light paper sheet with the form slides up from the bottom.
    <SafeAreaView edges={['top']} style={[styles.root, { backgroundColor: INK.canvas }]}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}>
          <View style={styles.hero}>
            <View style={styles.heroBar}>
              <BrandLogo variant="full" on="dark" style={styles.logo} label="Jareeye Moto Delivery" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('common.language')}: ${currentLabel}`}
                onPress={() => setLanguage(nextLanguage.id)}
                style={({ pressed }) => [styles.langButton, { borderColor: INK.border, opacity: pressed ? 0.7 : 1 }]}>
                <AdminIcon name="language" size={16} color={INK.text} />
                <Txt style={[styles.langText, { color: INK.text }]}>{currentLabel}</Txt>
              </Pressable>
            </View>
            {mode === 'signIn' && !keyboardOpen ? (
              <View style={styles.heroText}>
                <View style={[styles.pill, { backgroundColor: INK.primary }]}>
                  <Txt style={[styles.pillText, { color: INK.onPrimary }]}>{t('signin.badge')}</Txt>
                </View>
                <Txt style={[styles.headline, { color: INK.text }]} accessibilityRole="header">
                  {t('signin.headline')}
                </Txt>
                <Txt style={[styles.sub, { color: INK.textSecondary }]}>{t('signin.sub')}</Txt>
              </View>
            ) : null}
          </View>

          <View style={[styles.sheet, { backgroundColor: sheetColor, paddingBottom: insets.bottom + Spacing.four }]}>
            <View style={styles.sheetInner}>

      {mode === 'resetSent' && reset ? (
        <View style={styles.form}>
          <Txt style={styles.title} accessibilityRole="header">
            {t('signin.resetTitle')}
          </Txt>
          <Txt variant="muted" style={styles.small}>
            {t('signin.resetCode')}
          </Txt>
          <View style={[styles.codeBox, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
            <Txt accessibilityLabel={reset.code.split('').join(' ')} selectable style={[styles.code, { color: theme.primaryText }]}>
              {`${reset.code.slice(0, 3)} ${reset.code.slice(3)}`}
            </Txt>
            <Txt variant="muted" style={styles.small}>
              {t('signin.resetExpires', {
                time: new Date(reset.expiresAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
              })}
            </Txt>
          </View>
          <Txt style={styles.body}>{t('signin.resetSent', { phone: formatPhone(reset.phone) })}</Txt>
          <LinkButton title={t('signin.back')} onPress={() => switchMode('signIn')} />
        </View>
      ) : (
        <View style={styles.form}>
          {mode === 'create' ? (
            <Txt style={styles.title} accessibilityRole="header">
              {t('signin.create')}
            </Txt>
          ) : null}
          {mode === 'reset' ? (
            <Txt style={styles.title} accessibilityRole="header">
              {t('signin.resetTitle')}
            </Txt>
          ) : null}

          <PhoneTextField
            label={t('common.phone')}
            value={phone}
            onChangeText={setPhone}
            onSubmitEditing={() => pinRef.current?.focus()}
            onFilled={() => pinRef.current?.focus()}
            help={
              mode === 'create' && isValidNewLocalPhone(normalizeLocalPhone(phone))
                ? t('signin.phoneCheck', { phone: formatPhone(normalizeLocalPhone(phone)) })
                : undefined
            }
          />
          <PinBoxes
            inputRef={pinRef}
            label={t(mode === 'reset' ? 'signin.pinNew' : 'signin.pin')}
            value={pin}
            onChangeText={setPin}
            // Signing in goes ahead on the 6th digit (4-digit PINs use the button); a new PIN moves to "confirm".
            onComplete={(p) => (mode === 'signIn' ? submit(p) : pin2Ref.current?.focus())}
            returnKeyType={mode === 'signIn' ? 'done' : 'next'}
            onSubmitEditing={() => (mode === 'signIn' ? submit() : pin2Ref.current?.focus())}
          />
          {mode !== 'signIn' ? (
            <PinBoxes inputRef={pin2Ref} label={t('signin.pinConfirm')} value={pin2} onChangeText={setPin2} onSubmitEditing={() => submit()} />
          ) : null}

          {mode === 'create' ? (
            <Txt variant="muted" style={styles.small}>
              {t('signin.createNote')}
            </Txt>
          ) : null}
          {mode === 'reset' ? (
            <Txt variant="muted" style={styles.small}>
              {t('signin.resetNote')}
            </Txt>
          ) : null}
          {error ? (
            <Txt color="danger" style={styles.small} accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}

          <AdminButton
            title={t(mode === 'signIn' ? 'signin.signIn' : mode === 'create' ? 'signin.create' : 'signin.resetSend')}
            onPress={() => submit()}
            loading={busy}
          />
          {mode !== 'signIn' ? <LinkButton title={t('signin.back')} onPress={() => switchMode('signIn')} /> : null}
        </View>
      )}

      {mode === 'signIn' ? (
        <View style={styles.links}>
          <View style={styles.linkRow}>
            <LinkButton title={t('signin.toCreate')} onPress={() => switchMode('create')} />
            <LinkButton title={t('signin.forgot')} onPress={() => switchMode('reset')} />
          </View>
          <Txt variant="muted" style={[styles.small, styles.center]}>
            {t('signin.both')}
          </Txt>
          <LinkButton title={t('signin.useSms')} onPress={useSmsCode} />
        </View>
      ) : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The ink top is dark in both looks. */
const INK = Colors.dark;


const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: { paddingHorizontal: Spacing.four - 4, paddingTop: Spacing.two, paddingBottom: Spacing.five + 8, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  heroBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  logo: { height: 40 },
  langButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.pill, borderWidth: 1 },
  langText: { fontSize: 14, fontWeight: '600' },
  heroText: { gap: Spacing.three - 4, alignItems: 'flex-start' },
  pill: { borderRadius: Radius.pill, paddingHorizontal: 14, paddingVertical: 6 },
  pillText: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  headline: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.5 },
  sub: { fontSize: 15, lineHeight: 22 },
  sheet: { flexGrow: 1, borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet, marginTop: -Spacing.four, paddingTop: Spacing.four },
  sheetInner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.four - 4, gap: Spacing.four - 4 },
  form: { gap: Spacing.three },
  links: { gap: Spacing.two, alignItems: 'center' },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignSelf: 'stretch', gap: Spacing.two },
  center: { textAlign: 'center' },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5 },
  body: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  codeBox: { borderWidth: 1, borderRadius: Radius.tile, alignItems: 'center', paddingVertical: 12, gap: 2 },
  code: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: 4, writingDirection: 'ltr', fontVariant: ['tabular-nums'] },
});
