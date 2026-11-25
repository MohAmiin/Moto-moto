import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { MenuRow } from '@/components/design';
import { AdminButton, Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { telUrl } from '@/lib/call-log';
import { formatPhone } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { whatsappUrl } from '@/lib/notify';
import { supabase } from '@/lib/supabase';

/** Jareeye's support number until the admin setting has loaded (as on the disabled screen). */
export const DEFAULT_SUPPORT = '252659740002';

/** The support number from admin Settings. */
export function useSupportPhone(initial?: string) {
  const [phone, setPhone] = useState(initial ?? DEFAULT_SUPPORT);
  useEffect(() => {
    if (initial) return;
    supabase.rpc('support_phone').then(({ data }) => {
      if (typeof data === 'string' && data) setPhone(data);
    });
  }, [initial]);
  return phone;
}

/** WhatsApp and Call buttons for the support number, side by side. */
export function SupportButtons({ phone, message }: { phone: string; message: string }) {
  const { t } = useI18n();
  return (
    <View style={styles.row}>
      <AdminButton title={t('ct.whatsapp')} kind="outline" icon="whatsapp" onPress={() => Linking.openURL(whatsappUrl(phone, message))} style={{ flex: 1 }} />
      <AdminButton title={t('ct.call')} kind="outline" icon="phone" onPress={() => Linking.openURL(telUrl(phone))} style={{ flex: 1 }} />
    </View>
  );
}

/**
 * "Contact Jareeye" in Account: WhatsApp or call the support number. Riders also get "Message the office"
 * (the in-app thread), with its unread count.
 */
export function ContactJareeye({ onMessages, unread = 0, phone: given }: { onMessages?: () => void; unread?: number; phone?: string }) {
  const { t } = useI18n();
  const phone = useSupportPhone(given);
  return (
    <>
      <SectionTitle title={t('ct.title')} />
      {onMessages ? (
        <Panel padded={false}>
          <MenuRow
            icon="message"
            title={t('ct.messageOffice')}
            badge={unread > 0 ? { label: t('ct.newCount', { n: unread }), tone: 'warning' } : null}
            onPress={onMessages}
            last
          />
        </Panel>
      ) : null}
      <Panel>
        <Txt variant="muted" style={styles.small}>
          {t('ct.supportLine', { phone: formatPhone(phone) })}
        </Txt>
        <SupportButtons phone={phone} message={t('ct.waMessage')} />
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  small: { fontSize: 13, lineHeight: 18 },
});
