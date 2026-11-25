import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdminIcon, EmptyNote } from '@/components/kit';
import { Txt, withFont } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';
import { MESSAGE_MAX, type ThreadMessage } from '@/lib/office';

/**
 * A rider ↔ "Jareeye office" thread: messages (newest at the bottom) and a box to write. Used by the
 * rider (Messages) and by admins (Inbox → a rider). `top` sits above the messages (e.g. WhatsApp / Call).
 */
export function MessageThread({
  header,
  top,
  messages,
  theirName,
  onSend,
  error,
  disabled = false,
  draft: initialDraft = '',
}: {
  header: ReactNode;
  top?: ReactNode;
  /** undefined while loading, null when it failed. */
  messages: ThreadMessage[] | null | undefined;
  /** Shown over the other side's messages: "Jareeye office" for the rider, the rider's name for admins. */
  theirName: string;
  onSend: (text: string) => Promise<boolean>;
  error?: string | null;
  disabled?: boolean;
  /** Development preview only. */
  draft?: string;
}) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [text, setText] = useState(initialDraft);
  const [sending, setSending] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const trimmed = text.trim();

  async function send() {
    if (!trimmed || sending) return;
    setSending(true);
    const ok = await onSend(trimmed);
    setSending(false);
    if (ok) setText('');
  }

  const when = (iso: string) => formatDate(iso, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.canvas }}>
      {header}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          {top}
          {messages === undefined ? (
            <ActivityIndicator color={theme.textSecondary} style={{ marginTop: Spacing.four }} />
          ) : messages === null ? (
            <EmptyNote icon="attention" title={t('admin.loadFailed')} />
          ) : messages.length === 0 ? (
            <EmptyNote icon="message" title={t('msg.emptyTitle')} body={t('msg.emptyBody')} />
          ) : (
            messages.map((m) => (
              <View key={m.id} style={[styles.item, m.mine ? styles.mine : styles.theirs]}>
                {!m.mine ? (
                  <Txt variant="muted" style={styles.who}>
                    {theirName}
                  </Txt>
                ) : m.sender_name ? (
                  <Txt variant="muted" style={[styles.who, { textAlign: 'right' }]}>
                    {m.sender_name}
                  </Txt>
                ) : null}
                <View
                  style={[
                    styles.bubble,
                    m.mine
                      ? { backgroundColor: theme.primarySoft, borderBottomRightRadius: 4 }
                      : { backgroundColor: theme.surface, borderColor: theme.hairline, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 4 },
                  ]}>
                  <Txt style={styles.body} selectable>
                    {m.body}
                  </Txt>
                </View>
                <Txt variant="muted" style={[styles.time, m.mine && { textAlign: 'right' }]}>
                  {m.mine ? `${when(m.created_at)} · ${m.read ? t('msg.seen') : t('msg.sent')}` : when(m.created_at)}
                </Txt>
              </View>
            ))
          )}
        </ScrollView>

        <View style={[styles.composer, { borderTopColor: theme.hairline, backgroundColor: theme.surface }]}>
          {error ? (
            <Txt color="danger" style={styles.error} accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
          <View style={styles.composeRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('msg.placeholder')}
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel={t('msg.placeholder')}
              multiline
              maxLength={MESSAGE_MAX}
              editable={!disabled}
              style={[withFont({ fontWeight: '400' }), styles.input, { color: theme.text, backgroundColor: theme.surfaceMuted, borderColor: theme.hairline }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('msg.send')}
              accessibilityState={{ disabled: !trimmed || sending || disabled, busy: sending }}
              disabled={!trimmed || sending || disabled}
              onPress={send}
              style={({ pressed }) => [styles.send, { backgroundColor: theme.primary, opacity: !trimmed || disabled ? 0.4 : pressed ? 0.8 : 1 }]}>
              {sending ? <ActivityIndicator color={theme.onPrimary} /> : <AdminIcon name="send" size={20} color={theme.onPrimary} />}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.three, gap: Spacing.two + 2, flexGrow: 1 },
  item: { maxWidth: '85%', gap: 3 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  who: { fontSize: 12, lineHeight: 16 },
  bubble: { borderRadius: Radius.card, paddingHorizontal: Spacing.three - 2, paddingVertical: Spacing.two },
  body: { fontSize: 15, lineHeight: 21 },
  time: { fontSize: 11, lineHeight: 14 },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 4 },
  composeRow: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.three, paddingTop: 11, paddingBottom: 11, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
