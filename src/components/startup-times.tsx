import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet } from 'react-native';

import { InfoLine, Panel, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { startupHistory, type StartupRun } from '@/lib/startup-timing';

const sec = (ms: number | undefined) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`);

/**
 * "How fast the app opened" for the last launches on this phone (startup-timing.ts). Kept on the phone
 * only; read it out when asked.
 */
export function StartupTimes() {
  const { t, locale } = useI18n();
  const [runs, setRuns] = useState<StartupRun[]>([]);

  useFocusEffect(
    useCallback(() => {
      startupHistory().then(setRuns);
    }, []),
  );

  const last = runs[0];
  return (
    <>
      <SectionTitle title={t('start.title')} />
      <Panel>
        {!last ? (
          <Txt variant="muted" style={styles.small}>
            {t('start.none')}
          </Txt>
        ) : (
          <>
            <InfoLine label={t('start.screen')} value={sec(last.marks.screen)} />
            <InfoLine label={t('start.data')} value={sec(last.marks.data)} />
            <InfoLine label={t('start.session')} value={sec(last.marks.session)} />
            <InfoLine label={t('start.account')} value={sec(last.marks.account)} />
            <InfoLine label={t('start.saved')} value={last.marks.cached != null ? t('start.yes') : t('start.no')} last />
            {runs.length > 1 ? (
              <Txt variant="muted" style={styles.small}>
                {t('start.earlier', {
                  list: runs
                    .slice(1)
                    .map((r) => `${new Date(r.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} ${sec(r.marks.screen)}`)
                    .join(' · '),
                })}
              </Txt>
            ) : null}
          </>
        )}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
});
