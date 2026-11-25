import * as Updates from 'expo-updates';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdminButton, AdminIcon, Badge, EmptyNote, FilterChips, Notice, Panel, SectionTitle, TextField } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/dates';
import { useI18n, type TKey } from '@/lib/i18n';
import {
  AUDIENCES,
  BODY_MAX,
  DAILY_LIMIT,
  TITLE_MAX,
  hoursUntilBroadcastOk,
  notificationError,
  pickText,
  quota,
  sendNotification,
  targetsFor,
  textProblem,
  type Draft,
  type NotificationAudience,
  type NotificationTarget,
  type SentNotification,
} from '@/lib/notifications';

const AUDIENCE_KEY: Record<NotificationAudience, TKey> = {
  everyone: 'ntf.audEveryone',
  customers: 'ntf.audCustomers',
  riders: 'ntf.audRiders',
  online_riders: 'ntf.audOnline',
  riders_ending: 'ntf.audEnding',
};
const TARGET_KEY: Record<NotificationTarget, TKey> = {
  request: 'ntf.tgtRequest',
  membership: 'ntf.tgtMembership',
  messages: 'ntf.tgtMessages',
};
const PROBLEM_KEY = { empty: 'ntf.errEmpty', half: 'ntf.errHalf', long: 'ntf.errText' } as const;

const EMPTY: Draft = { category: 'important', title_en: '', body_en: '', title_so: '', body_so: '', audience: 'everyone', target: null };

/** When this running app update was published (null: built-in code, or unknown, e.g. on the web). */
function updateCreatedAt() {
  try {
    return Updates.isEmbeddedLaunch ? null : (Updates.createdAt ?? null);
  } catch {
    return null;
  }
}

/**
 * Admin "Send notification": write the title and message (English and/or Somali), pick the category,
 * audience and an optional screen, preview, confirm with the real number of recipients, send. At most 3
 * sends a day (all admins); every send is logged. `sample` is for the development preview.
 */
export function SendNotification({
  history,
  onSent,
  sample,
}: {
  /** Recent sends (undefined while loading, null when it failed). */
  history: SentNotification[] | null | undefined;
  onSent: () => void;
  sample?: { draft?: Partial<Draft>; count?: number; updateHoursAgo?: number };
}) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, ...sample?.draft });
  // null: editing; a number: the confirm step with that many recipients.
  const [count, setCount] = useState<number | null>(sample?.count ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [now] = useState(() => Date.now());

  const created = sample?.updateHoursAgo != null ? new Date(now - sample.updateHoursAgo * 3_600_000) : updateCreatedAt();
  const waitHours = hoursUntilBroadcastOk(created, now);
  const q = quota((history ?? []).map((h) => h.sent_at), now);
  const targets = targetsFor(draft.audience);
  const problem = textProblem(draft);
  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      // A screen that doesn't fit the new audience is dropped.
      if (next.target && !targetsFor(next.audience).includes(next.target)) next.target = null;
      return next;
    });
    setCount(null);
    setError(undefined);
    setDone(undefined);
  };

  async function preview() {
    if (problem) {
      setError(t(PROBLEM_KEY[problem]));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      setCount(sample ? (sample.count ?? 214) : await sendNotification(draft, true));
    } catch (e) {
      setError(t(notificationError(e)));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError(undefined);
    try {
      const n = sample ? count ?? 0 : await sendNotification(draft, false);
      setDraft(EMPTY);
      setCount(null);
      setDone(t('ntf.sentTo', { n }));
      onSent();
    } catch (e) {
      setError(t(notificationError(e)));
    } finally {
      setBusy(false);
    }
  }

  const when = (iso: string) => formatDate(iso, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      {waitHours != null ? (
        <Notice icon="clock" title={t('ntf.waitTitle', { n: waitHours })} body={t('ntf.waitBody')} />
      ) : (
        <Notice icon="info" tone="info" title={t('ntf.ruleTitle')} body={t('ntf.ruleBody')} />
      )}
      {history !== undefined && history !== null ? (
        <Txt variant="muted" style={styles.small}>
          {q.left > 0 ? t('ntf.quota', { used: q.used, max: DAILY_LIMIT }) : t('ntf.quotaFull', { time: q.nextAt ? when(q.nextAt.toISOString()) : '' })}
        </Txt>
      ) : null}
      {done ? <Notice icon="check" tone="info" title={done} /> : null}

      {count === null ? (
        <>
          <SectionTitle title={t('ntf.write')} />
          <Panel>
            <Txt variant="muted" style={styles.label}>
              {t('ntf.category')}
            </Txt>
            <FilterChips
              options={[
                { id: 'important', label: t('ntf.important') },
                { id: 'news', label: t('ntf.news') },
              ]}
              value={draft.category}
              onChange={(category) => edit({ category })}
            />
            <Txt variant="muted" style={styles.small}>
              {t(draft.category === 'important' ? 'ntf.importantHelp' : 'ntf.newsAdminHelp')}
            </Txt>
            <Txt variant="muted" style={styles.label}>
              {t('ntf.audience')}
            </Txt>
            <FilterChips options={AUDIENCES.map((a) => ({ id: a, label: t(AUDIENCE_KEY[a]) }))} value={draft.audience} onChange={(audience) => edit({ audience })} />
            {targets.length ? (
              <>
                <Txt variant="muted" style={styles.label}>
                  {t('ntf.target')}
                </Txt>
                <FilterChips
                  options={[{ id: 'none', label: t('ntf.tgtNone') }, ...targets.map((x) => ({ id: x, label: t(TARGET_KEY[x]) }))]}
                  value={draft.target ?? 'none'}
                  onChange={(x) => edit({ target: x === 'none' ? null : (x as NotificationTarget) })}
                />
              </>
            ) : null}
          </Panel>
          <Panel>
            <Txt style={styles.lang}>English</Txt>
            <TextField label={t('ntf.titleField')} value={draft.title_en} onChangeText={(title_en) => edit({ title_en })} maxLength={TITLE_MAX} />
            <TextField label={t('ntf.bodyField')} value={draft.body_en} onChangeText={(body_en) => edit({ body_en })} maxLength={BODY_MAX} multiline />
          </Panel>
          <Panel>
            <Txt style={styles.lang}>Soomaali</Txt>
            <TextField label={t('ntf.titleField')} value={draft.title_so} onChangeText={(title_so) => edit({ title_so })} maxLength={TITLE_MAX} />
            <TextField label={t('ntf.bodyField')} value={draft.body_so} onChangeText={(body_so) => edit({ body_so })} maxLength={BODY_MAX} multiline />
            <Txt variant="muted" style={styles.small}>
              {t('ntf.oneLanguage')}
            </Txt>
          </Panel>
          {error ? (
            <Txt color="danger" style={styles.small} accessibilityRole="alert">
              {error}
            </Txt>
          ) : null}
          <AdminButton title={t('ntf.preview')} icon="forward" onPress={preview} loading={busy} disabled={q.left === 0 && history != null} />
        </>
      ) : (
        <>
          <SectionTitle title={t('ntf.previewTitle')} />
          {(['en', 'so'] as const).map((lang) => {
            const text = pickText(draft, lang);
            return (
              <View key={lang} style={{ gap: 4 }}>
                <Txt variant="muted" style={styles.small}>
                  {t(lang === 'en' ? 'ntf.previewEn' : 'ntf.previewSo')}
                </Txt>
                <View style={[styles.push, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
                  <View style={[styles.pushIcon, { backgroundColor: theme.primary }]}>
                    <AdminIcon name="bell" size={16} color={theme.onPrimary} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt variant="muted" style={styles.pushApp}>
                      Jareeye
                    </Txt>
                    <Txt style={styles.pushTitle}>{text.title}</Txt>
                    <Txt style={styles.pushBody}>{text.body}</Txt>
                  </View>
                </View>
              </View>
            );
          })}
          <Panel>
            <View style={styles.badges}>
              <Badge label={t(draft.category === 'important' ? 'ntf.important' : 'ntf.news')} tone={draft.category === 'important' ? 'accent' : 'neutral'} />
              <Badge label={t(AUDIENCE_KEY[draft.audience])} tone="neutral" />
              {draft.target ? <Badge label={t('ntf.opens', { screen: t(TARGET_KEY[draft.target]) })} tone="neutral" /> : null}
            </View>
            <Txt style={styles.confirm} accessibilityRole="header">
              {t('ntf.confirm', { n: count })}
            </Txt>
            <Txt variant="muted" style={styles.small}>
              {t(draft.category === 'news' ? 'ntf.confirmNews' : 'ntf.confirmImportant')}
            </Txt>
            {error ? (
              <Txt color="danger" style={styles.small} accessibilityRole="alert">
                {error}
              </Txt>
            ) : null}
            <View style={styles.row}>
              <AdminButton title={t('ntf.back')} kind="outline" onPress={() => setCount(null)} disabled={busy} style={{ flex: 1 }} />
              <AdminButton title={t('ntf.send', { n: count })} icon="send" onPress={send} loading={busy} disabled={count === 0} style={{ flex: 1 }} />
            </View>
          </Panel>
        </>
      )}

      <SectionTitle title={t('ntf.history')} />
      {history === undefined ? (
        <Panel>
          <EmptyNote icon="clock" title={t('common.loading')} />
        </Panel>
      ) : history === null ? (
        <Panel>
          <EmptyNote icon="attention" title={t('admin.loadFailed')} />
        </Panel>
      ) : history.length === 0 ? (
        <Panel>
          <EmptyNote icon="bell" title={t('ntf.historyEmpty')} />
        </Panel>
      ) : (
        <Panel padded={false}>
          {history.map((h, i) => (
            <View key={h.id} style={[styles.hist, i < history.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
              <Txt style={styles.histTitle} numberOfLines={1}>
                {pickText(h, locale.startsWith('so') ? 'so' : 'en').title}
              </Txt>
              <Txt variant="muted" style={styles.small}>
                {[
                  when(h.sent_at),
                  t(AUDIENCE_KEY[h.audience]),
                  t(h.category === 'important' ? 'ntf.important' : 'ntf.news'),
                  t('ntf.histCount', { n: h.recipients, read: h.read_count }),
                  h.sent_by_name,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            </View>
          ))}
        </Panel>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 13, lineHeight: 18, marginTop: Spacing.one },
  lang: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  push: { flexDirection: 'row', gap: Spacing.two + 2, borderRadius: Radius.card, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three - 2 },
  pushIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  pushApp: { fontSize: 12, lineHeight: 15 },
  pushTitle: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  pushBody: { fontSize: 14, lineHeight: 19 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one + 2 },
  confirm: { fontSize: 18, lineHeight: 24, fontWeight: '500' },
  row: { flexDirection: 'row', gap: Spacing.two },
  hist: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2, gap: 2 },
  histTitle: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
});
