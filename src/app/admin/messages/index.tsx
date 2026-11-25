import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { InboxList } from '@/components/admin/inbox-list';
import { AdminScreen, DetailBar } from '@/components/kit';
import { useI18n } from '@/lib/i18n';
import { fetchInbox, type InboxThread } from '@/lib/office';

/** Admin Inbox: riders' messages to "Jareeye office", shared by all admins. */
export default function AdminInbox() {
  const { t } = useI18n();
  const [threads, setThreads] = useState<InboxThread[] | null>();

  useFocusEffect(
    useCallback(() => {
      const load = () => fetchInbox().then(setThreads, () => setThreads((prev) => prev ?? null));
      load();
      const timer = setInterval(load, 30_000);
      return () => clearInterval(timer);
    }, []),
  );

  return (
    <AdminScreen edges={['top', 'bottom']} header={<DetailBar title={t('inbox.title')} />}>
      <InboxList threads={threads} onOpen={(id) => router.push(`/admin/messages/${id}`)} />
    </AdminScreen>
  );
}
