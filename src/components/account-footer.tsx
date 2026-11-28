import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DeleteAccount } from '@/components/delete-account';
import { AdminIcon } from '@/components/kit';
import { withFont } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

/**
 * The bottom of an account screen: a clear full-width "Sign out", then, after some space, the low-key
 * "Delete my account" (required in-app by the stores; red only appears in its confirmation).
 */
export function AccountFooter() {
  const theme = useTheme();
  const { t } = useI18n();
  const { signOut } = useAuth();
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        onPress={signOut}
        style={({ pressed }) => [styles.signOut, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.8 : 1 }]}>
        <AdminIcon name="signOut" size={18} color={theme.text} />
        <Text style={withFont([styles.signOutText, { color: theme.text }])}>{t('common.signOut')}</Text>
      </Pressable>
      <View style={styles.space} />
      <DeleteAccount />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: Spacing.three },
  signOut: { minHeight: 52, borderWidth: 1, borderRadius: Radius.medium, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  signOutText: { fontSize: 16, fontWeight: '600' },
  space: { height: Spacing.five },
});
