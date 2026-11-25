import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { SupportButtons, useSupportPhone } from '@/components/contact-jareeye';
import { DetailBar } from '@/components/kit';
import { MessageThread } from '@/components/message-thread';
import { useI18n } from '@/lib/i18n';
import { fetchMyThread, markMyThreadRead, messageError, sendToOffice, type ThreadMessage } from '@/lib/office';
import { clearUnread } from '@/lib/unread';

/**
 * "Contact Jareeye" → Messages: the rider's thread with "Jareeye office", plus WhatsApp / Call for the
 * support number. Opened from Home, Account or a push. Not a tab: hidden in rider/_layout.tsx.
 */
export default function RiderMessages() {
  const { t } = useI18n();
  const phone = useSupportPhone();
  const [messages, setMessages] = useState<ThreadMessage[] | null>();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMessages(await fetchMyThread());
      await markMyThreadRead();
      clearUnread('messages');
    } catch {
      setMessages((prev) => prev ?? null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // While open, new answers show within half a minute (a push also arrives).
      const timer = setInterval(load, 30_000);
      return () => clearInterval(timer);
    }, [load]),
  );

  return (
    <MessageThread
      header={<DetailBar title={t('ct.office')} home="/rider" />}
      top={<SupportButtons phone={phone} message={t('ct.waMessage')} />}
      messages={messages}
      theirName={t('ct.office')}
      error={error}
      onSend={async (text) => {
        setError(null);
        try {
          await sendToOffice(text);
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
