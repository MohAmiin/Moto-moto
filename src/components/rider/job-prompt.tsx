import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SlideToConfirm } from '@/components/design';
import { AdminButton, Notice } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';
import { useJobTracker } from '@/lib/job-tracker-context';
import { clock } from '@/lib/requests';

/**
 * "Picked up?" / "Delivered?" over any tab, when the rider's GPS says they have been at the stop for
 * a while. One big Yes; "Not yet" hides it for a few minutes. Shows the auto-confirm countdown where
 * the app will confirm by itself (pickup, and a drop-off that was set; never without a drop-off).
 */
export function JobPrompt() {
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { decision, confirm, dismiss, request } = useJobTracker();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const step = decision.prompt;
  if (!step || !request) return null;

  async function yes() {
    setBusy(true);
    setFailed(false);
    try {
      await confirm(step!);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  const picked = step === 'picked_up';
  return (
    <Modal transparent animationType="slide" visible statusBarTranslucent onRequestClose={dismiss}>
      <View style={styles.dim}>
        <View style={[styles.sheet, { backgroundColor: theme.surface, paddingBottom: insets.bottom + Spacing.three }]} accessibilityViewIsModal>
          <Txt style={styles.title} accessibilityRole="header" accessibilityLiveRegion="assertive">
            {picked ? t('jp.pickedQ') : t('jp.deliveredQ')}
          </Txt>
          <Txt variant="muted" style={styles.body}>
            {picked ? t('jp.pickedBody') : decision.noDropoffStop ? t('jp.stoppedBody') : t('jp.dropoffBody')}
          </Txt>
          {decision.autoInSeconds != null ? (
            <Txt variant="muted" style={styles.small} accessibilityLiveRegion="polite">
              {t('jp.autoIn', { time: clock(decision.autoInSeconds) })}
            </Txt>
          ) : decision.noDropoffStop ? (
            <Txt variant="muted" style={styles.small}>
              {t('jp.customerAsked')}
            </Txt>
          ) : null}
          {failed ? <Notice icon="attention" tone="danger" title={t('rq.errFailed')} /> : null}
          {/* A slide, so a pocket tap can't confirm; screen readers get a single action. */}
          <SlideToConfirm label={picked ? t('jp.yesPicked') : t('jp.yesDelivered')} onConfirm={yes} busy={busy} />
          <AdminButton title={t('jp.notYet')} kind="outline" onPress={dismiss} disabled={busy} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.three, gap: Spacing.three - 4 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  small: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
