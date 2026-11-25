import { Pressable, StyleSheet, View } from 'react-native';

import { AdminButton, AdminIcon, EmptyNote, Panel } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/dates';
import { useI18n, type TKey } from '@/lib/i18n';
import { pickText, type MyNotification } from '@/lib/notifications';

/** The button names the screen it opens. */
const OPENS: Record<string, TKey> = { '/request/new': 'ntf.tgtRequest', '/rider/membership': 'ntf.tgtMembership', '/rider/messages': 'ntf.tgtMessages' };

/** The bell in a Home header, with the number of unread notifications. */
export function NotificationBell({ count, onPress }: { count: number; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const label = count > 0 ? t('ntf.bellUnread', { n: count }) : t('ntf.title');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.bell, { backgroundColor: theme.surface, borderColor: theme.hairline, opacity: pressed ? 0.7 : 1 }]}>
      <AdminIcon name="bell" size={20} color={theme.text} />
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: theme.primary, borderColor: theme.canvas }]}>
          <Txt style={[styles.badgeText, { color: theme.onPrimary }]}>{count > 9 ? '9+' : String(count)}</Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The Notifications list (from the bell): newest first. Unread ones are marked until the list has been
 * open (the screen marks them read). A notification that points to a screen has a button to open it.
 */
export function NotificationsView({
  items,
  onOpen,
}: {
  /** undefined while loading, null when it failed. */
  items: MyNotification[] | null | undefined;
  onOpen: (url: string) => void;
}) {
  const theme = useTheme();
  const { t, language, locale } = useI18n();
  if (items === undefined)
    return (
      <Panel>
        <EmptyNote icon="clock" title={t('common.loading')} />
      </Panel>
    );
  if (items === null)
    return (
      <Panel>
        <EmptyNote icon="attention" title={t('admin.loadFailed')} />
      </Panel>
    );
  if (items.length === 0)
    return (
      <Panel>
        <EmptyNote icon="bell" title={t('ntf.emptyTitle')} body={t('ntf.emptyBody')} />
      </Panel>
    );
  return (
    <>
      {items.map((n) => {
        const text = pickText(n, language);
        const unread = !n.read_at;
        return (
          <Panel key={n.id} style={unread ? { borderColor: theme.primary } : undefined}>
            <View style={styles.head}>
              {unread ? <View style={[styles.dot, { backgroundColor: theme.primary }]} accessibilityLabel={t('ntf.new')} /> : null}
              <Txt variant="muted" style={styles.meta}>
                {[n.category === 'important' ? t('ntf.important') : t('ntf.news'), formatDate(n.sent_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].join(' · ')}
              </Txt>
            </View>
            <Txt style={styles.title}>{text.title}</Txt>
            <Txt style={styles.body} selectable>
              {text.body}
            </Txt>
            {n.url ? <AdminButton title={OPENS[n.url] ? t(OPENS[n.url]) : t('ntf.open')} kind="outline" icon="open" onPress={() => onOpen(n.url!)} /> : null}
          </Panel>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  bell: { width: 38, height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, lineHeight: 12, fontWeight: '500' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  meta: { fontSize: 12, lineHeight: 16 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  body: { fontSize: 14, lineHeight: 20 },
});
