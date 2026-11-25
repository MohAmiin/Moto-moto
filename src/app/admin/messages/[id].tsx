import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { DetailBar, IconButton } from '@/components/kit';
import { MessageThread } from '@/components/message-thread';
import { fetchApplication } from '@/lib/admin';
import { useI18n } from '@/lib/i18n';
import { fetchRiderThread, markRiderThreadRead, messageError, sendToRider, type ThreadMessage } from '@/lib/office';
import { riderCode } from '@/lib/rider';

/** One rider's thread with "Jareeye office". Admins answer as the office; each office message shows which admin wrote it. */
export default function AdminThread() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [messages, setMessages] = useState<ThreadMessage[] | null>();
  const [title, setTitle] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setMessages(await fetchRiderThread(id));
      await markRiderThreadRead(id);
    } catch {
      setMessages((prev) => prev ?? null);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      fetchApplication(id)
        .then((a) => setTitle([riderCode(a?.rider_number), a?.profile?.full_name].filter(Boolean).join(' · ') || undefined))
        .catch(() => {});
      const timer = setInterval(load, 30_000);
      return () => clearInterval(timer);
    }, [load, id]),
  );

  return (
    <MessageThread
      header={
        <DetailBar
          title={title ?? t('adm.rider')}
          home="/admin/messages"
          trailing={<IconButton icon="person" label={t('adm.rider')} onPress={() => router.push(`/admin/rider/${id}`)} />}
        />
      }
      messages={messages}
      theirName={title ?? t('adm.rider')}
      error={error}
      onSend={async (text) => {
        setError(null);
        try {
          await sendToRider(id, text);
          await load();
          return true;
        } catch (e) {
          setError(t(messageError(e)));
          return false;
        }
      }}
    />
  );
}
