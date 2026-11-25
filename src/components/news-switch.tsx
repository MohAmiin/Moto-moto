import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { setNewsOff } from '@/lib/notifications';

/** "News & offers" in Account (customers and riders): on by default; Important notifications always arrive. */
export function NewsSwitch({ sample }: { sample?: boolean }) {
  const theme = useTheme();
  const { t } = useI18n();
  const { profile, refresh } = useAuth();
  const [on, setOn] = useState(sample ?? !profile?.news_off);
  const [failed, setFailed] = useState(false);

  async function change(v: boolean) {
    setOn(v);
    setFailed(false);
    if (sample) return;
    try {
      await setNewsOff(!v);
      await refresh();
    } catch {
      setOn(!v);
      setFailed(true);
    }
  }

  return (
    <>
      <SectionTitle title={t('ntf.title')} />
      <Panel>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={styles.title}>{t('ntf.newsSwitch')}</Txt>
            <Txt variant="muted" style={styles.small}>
              {t('ntf.newsHelp')}
            </Txt>
          </View>
          <Switch
            value={on}
            onValueChange={change}
            accessibilityLabel={t('ntf.newsSwitch')}
            trackColor={{ false: theme.hairline, true: theme.accent }}
            thumbColor="#FFFFFF"
          />
        </View>
        {failed ? (
          <Txt color="danger" style={styles.small} accessibilityRole="alert">
            {t('err.generic')}
          </Txt>
        ) : null}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  title: { fontSize: 15, lineHeight: 21, fontWeight: '500' },
  small: { fontSize: 13, lineHeight: 18 },
});
