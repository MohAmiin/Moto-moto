import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { SendNotification } from '@/components/admin/send-notification';
import { AdminScreen, DetailBar } from '@/components/kit';
import { useI18n } from '@/lib/i18n';
import { fetchSentNotifications, type SentNotification } from '@/lib/notifications';

/** Admin "Send notification" (dashboard → Notify). */
export default function AdminNotify() {
  const { t } = useI18n();
  const [history, setHistory] = useState<SentNotification[] | null>();
  const load = useCallback(() => {
    fetchSentNotifications().then(setHistory, () => setHistory((prev) => prev ?? null));
  }, []);
  useFocusEffect(load);
  return (
    <AdminScreen edges={['top', 'bottom']} header={<DetailBar title={t('ntf.sendTitle')} />}>
      <SendNotification history={history} onSent={load} />
    </AdminScreen>
  );
}
