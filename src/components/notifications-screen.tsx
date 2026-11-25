import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { AdminScreen, DetailBar } from '@/components/kit';
import { NotificationsView } from '@/components/notifications-view';
import { useI18n } from '@/lib/i18n';
import { fetchMyNotifications, markNotificationsRead, type MyNotification } from '@/lib/notifications';
import { clearUnread } from '@/lib/unread';

/**
 * Notifications (the bell), for customers and riders. The list shows which ones are new, then marks
 * them all read.
 */
export function NotificationsScreen({ home }: { home: string }) {
  const { t } = useI18n();
  const [items, setItems] = useState<MyNotification[] | null>();

  useFocusEffect(
    useCallback(() => {
      fetchMyNotifications()
        .then((list) => {
          setItems(list);
          if (list.some((n) => !n.read_at)) markNotificationsRead().then(() => clearUnread('notifications'));
        })
        .catch(() => setItems((prev) => prev ?? null));
    }, []),
  );

  return (
    <AdminScreen edges={['top', 'bottom']} header={<DetailBar title={t('ntf.title')} home={home} />}>
      <NotificationsView items={items} onOpen={(url) => router.push(url as never)} />
    </AdminScreen>
  );
}
