import { useState, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Txt, withFont } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';

const LENGTH = 6;

/**
 * A PIN as 6 large boxes with the number keypad. One hidden input holds the digits, so typing moves to the
 * next box, backspace goes back and pasting a whole PIN fills every box. Older 4-digit PINs fill the first
 * four boxes. `onComplete` runs when the 6th digit is entered. Show/hide switches dots and digits.
 */
export function PinBoxes({
  label,
  value,
  onChangeText,
  onComplete,
  inputRef,
  error = false,
  returnKeyType = 'done',
  onSubmitEditing,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  onComplete?: (pin: string) => void;
  inputRef?: Ref<TextInput>;
  error?: boolean;
  returnKeyType?: 'done' | 'next';
  onSubmitEditing?: () => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);

  function change(v: string) {
    const digits = v.replace(/\D/g, '').slice(0, LENGTH);
    onChangeText(digits);
    if (digits.length === LENGTH && value.length !== LENGTH) onComplete?.(digits);
  }

  return (
    <View style={{ gap: 4 }}>
      <View style={styles.head}>
        <Txt variant="muted" style={styles.label}>
          {label}
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? t('pin.hide') : t('pin.show')}
          onPress={() => setShown((s) => !s)}
          hitSlop={10}>
          <Txt style={[styles.toggle, { color: theme.primaryText }]}>{shown ? t('pin.hide') : t('pin.show')}</Txt>
        </Pressable>
      </View>
      <View style={styles.boxes}>
        {Array.from({ length: LENGTH }, (_, i) => {
          const digit = value[i];
          const current = focused && (i === value.length || (i === LENGTH - 1 && value.length === LENGTH));
          return (
            <View
              key={i}
              style={[
                styles.box,
                {
                  backgroundColor: theme.surfaceMuted,
                  borderColor: error ? theme.danger : current ? theme.primary : theme.hairline,
                  borderWidth: current ? 2 : 1,
                },
              ]}>
              <Txt style={styles.digit}>{digit ? (shown ? digit : '•') : ''}</Txt>
            </View>
          );
        })}
        {/* The real input, invisible on top of the boxes: a tap anywhere on them focuses it. */}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="off"
          textContentType="password"
          secureTextEntry={!shown}
          maxLength={LENGTH}
          returnKeyType={returnKeyType}
          submitBehavior={returnKeyType === 'next' ? 'submit' : 'blurAndSubmit'}
          onSubmitEditing={onSubmitEditing}
          caretHidden
          contextMenuHidden={false}
          accessibilityLabel={label}
          accessibilityHint={t('pin.hint')}
          style={[withFont({ fontWeight: '400' }), styles.hidden]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 12, lineHeight: 16 },
  toggle: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  // Left to right in every language (the web reads `direction` from the page instead).
  boxes: { flexDirection: 'row', gap: Spacing.two, ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }) },
  box: { flex: 1, height: 56, borderRadius: Radius.input, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 24, lineHeight: 30, fontWeight: '500', writingDirection: 'ltr' },
  // Covers the boxes so a tap focuses it; transparent text and caret so only the boxes show.
  hidden: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.011, color: 'transparent', fontSize: 1 },
});
