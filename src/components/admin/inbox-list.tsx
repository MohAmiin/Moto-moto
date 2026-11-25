import { StyleSheet, View } from 'react-native';

import { EmptyNote, ListRow, Panel } from '@/components/kit';
import { Txt } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { shortTime } from '@/lib/admin';
import { useI18n } from '@/lib/i18n';
import type { InboxThread } from '@/lib/office';

/** Admin Inbox: one row per rider thread, the ones waiting for an answer first. */
export function InboxList({ threads, onOpen }: { threads: InboxThread[] | null | undefined; onOpen: (riderId: string) => void }) {
  const theme = useTheme();
  const { t, locale } = useI18n();
  if (threads === undefined)
    return (
      <Panel>
        <EmptyNote icon="clock" title={t('common.loading')} />
      </Panel>
    );
  if (threads === null)
    return (
      <Panel>
        <EmptyNote icon="attention" title={t('admin.loadFailed')} />
      </Panel>
    );
  if (threads.length === 0)
    return (
      <Panel>
        <EmptyNote icon="message" title={t('inbox.emptyTitle')} body={t('inbox.emptyBody')} />
      </Panel>
    );
  return (
    <Panel padded={false}>
      {threads.map((th, i) => (
        <ListRow
          key={th.rider_id}
          leading={
            <View style={[styles.count, { backgroundColor: th.unread ? theme.primary : theme.surfaceMuted }]}>
              <Txt style={[styles.countText, { color: th.unread ? theme.onPrimary : theme.textSecondary }]}>{th.unread ? String(th.unread) : '✓'}</Txt>
            </View>
          }
          title={[th.rider_code, th.full_name].filter(Boolean).join(' · ')}
          subtitle={`${th.last_from_office ? t('inbox.you') : ''}${th.last_body}`}
          trailing={
            <Txt variant="muted" style={styles.time}>
              {shortTime(th.last_at, locale)}
            </Txt>
          }
          onPress={() => onOpen(th.rider_id)}
          last={i === threads.length - 1}
        />
      ))}
    </Panel>
  );
}

const styles = StyleSheet.create({
  count: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 13, lineHeight: 16, fontWeight: '500' },
  time: { fontSize: 12, lineHeight: 16 },
});
