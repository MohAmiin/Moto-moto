import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { AdminButton, Panel } from '@/components/kit';
import { LinkButton, Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { errorKey, supabase } from '@/lib/supabase';

/** The public page on what deleting an account removes and keeps (docs/delete-account.html). */
export const DELETE_INFO_URL = 'https://mohamedamiin.com/Moto-moto/delete-account.html';

/** Removes every file in a user's folder of a storage bucket. */
async function removeFolder(bucket: string, userId: string) {
  const { data } = await supabase.storage.from(bucket).list(userId);
  if (data?.length) await supabase.storage.from(bucket).remove(data.map((f) => `${userId}/${f.name}`));
}

/**
 * "Delete my account", with a confirmation step. Removes the user's photos, then the account and
 * everything linked to it (see delete_my_account in the database), and signs out.
 */
export function DeleteAccount() {
  const { t } = useI18n();
  const { session, signOut } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string>();

  async function remove() {
    const userId = session?.user.id;
    if (!userId) return;
    setDeleting(true);
    setError(undefined);
    try {
      await removeFolder('rider-photos', userId);
      await removeFolder('rider-ids', userId);
      const { error: e } = await supabase.rpc('delete_my_account');
      if (e) throw e;
      await signOut();
    } catch (e) {
      // Refused while a "didn't arrive" request is open: an admin resolves it first.
      const flagged = String((e as { message?: string } | null)?.message ?? '').includes('flagged request is open');
      setError(flagged ? t('acct.deleteFlagged') : t(errorKey(e)));
      setDeleting(false);
    }
  }

  if (!confirming)
    return (
      <View style={{ alignItems: 'center' }}>
        <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={styles.link}>
          <Txt variant="muted" style={styles.linkText}>
            {t('acct.delete')}
          </Txt>
        </Pressable>
      </View>
    );

  return (
    <Panel>
      <Txt style={{ fontSize: 16, lineHeight: 22, fontWeight: '700' }}>{t('acct.deleteTitle')}</Txt>
      <Txt variant="muted" style={{ fontSize: 14, lineHeight: 20 }}>
        {t('acct.deleteBody')}
      </Txt>
      <LinkButton title={t('acct.deleteInfo')} onPress={() => Linking.openURL(DELETE_INFO_URL)} />
      {error ? <Txt color="danger">{error}</Txt> : null}
      <View style={{ gap: Spacing.two }}>
        <AdminButton title={t('acct.deleteConfirm')} kind="danger" onPress={remove} loading={deleting} />
        <AdminButton title={t('acct.deleteCancel')} kind="outline" onPress={() => setConfirming(false)} disabled={deleting} />
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  // Low-key but findable: small muted text, centred, with a full 44-point tap area.
  link: { alignSelf: 'center', minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.three, justifyContent: 'center' },
  linkText: { fontSize: 13, lineHeight: 18, fontWeight: '500', textAlign: 'center' },
});
