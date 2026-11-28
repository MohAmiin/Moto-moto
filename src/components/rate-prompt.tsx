import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { RiderAvatar } from '@/components/rider-avatar';
import { AdminButton, Panel } from '@/components/kit';
import { LinkButton, Txt } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/lib/i18n';
import { riderCode } from '@/lib/rider';
import { supabase } from '@/lib/supabase';
import type { CallToRate } from '@/lib/types';

/**
 * Asks the customer to rate the driver they last called, a few minutes after the call. Shows nothing
 * when there is no call to rate; skipping counts as answered so the question isn't repeated.
 */
export function RatePrompt() {
  const theme = useTheme();
  const { t } = useI18n();
  const [call, setCall] = useState<CallToRate | null>(null);
  const [thanks, setThanks] = useState(false);
  const [sending, setSending] = useState(false);
  const [stars, setStars] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      supabase.rpc('call_to_rate').then(({ data }) => {
        if (active) setCall(((data as CallToRate[] | null) ?? [])[0] ?? null);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  async function answer(stars: number | null) {
    if (!call || sending) return;
    setSending(true);
    const { error } = await supabase.rpc('rate_call', { p_call_id: call.call_id, p_stars: stars });
    setSending(false);
    if (error) return;
    setCall(null);
    if (stars) setThanks(true);
  }

  if (thanks) {
    return (
      <Panel>
        <Txt style={styles.thanks}>{t('rate.thanks')}</Txt>
      </Panel>
    );
  }
  if (!call) return null;

  const code = riderCode(call.rider_number);
  // A bottom sheet over a dimmed screen: big avatar, five large stars, "Send rating" and "Skip".
  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => answer(null)} statusBarTranslucent>
      <View style={styles.dim}>
        <View style={[styles.sheet, { backgroundColor: theme.surface }]}>
          <View style={[styles.grabber, { backgroundColor: theme.sand2 }]} />
          <View style={[styles.ring, { borderColor: theme.primarySoft }]}>
            <RiderAvatar name={call.full_name} photoPath={call.photo_path} size={84} />
          </View>
          <View style={{ gap: 4, alignItems: 'center' }}>
            <Txt style={styles.title} accessibilityRole="header">
              {t('rate.title', { name: call.full_name })}
            </Txt>
            <Txt variant="muted" style={styles.sub}>
              {code ? `${code} · ${t('rate.sub')}` : t('rate.sub')}
            </Txt>
          </View>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = n <= stars;
              return (
                <Pressable
                  key={n}
                  onPress={() => setStars(n)}
                  disabled={sending}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: n === stars }}
                  accessibilityLabel={t('rate.stars', { n })}
                  style={({ pressed }) => [styles.starHit, { opacity: pressed ? 0.6 : 1 }]}>
                  <Txt style={[styles.star, { color: on ? theme.primary : theme.starEmpty }]}>{on ? '★' : '☆'}</Txt>
                </Pressable>
              );
            })}
          </View>
          <AdminButton title={t('rate.send')} onPress={() => answer(stars)} disabled={stars === 0} loading={sending} style={{ alignSelf: 'stretch' }} />
          <LinkButton title={t('rate.skip')} onPress={() => answer(null)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(18,17,16,0.55)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    padding: Spacing.four,
    paddingTop: Spacing.two + 2,
    paddingBottom: Spacing.five + 8,
    alignItems: 'center',
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  grabber: { width: 40, height: 4, borderRadius: 2, marginBottom: Spacing.two },
  ring: { borderWidth: 6, borderRadius: 999, padding: 2 },
  thanks: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  sub: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.one },
  starHit: { minWidth: 52, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  star: { fontSize: 44, lineHeight: 52, textAlign: 'center' },
});
