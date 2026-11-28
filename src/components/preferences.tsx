import { StyleSheet } from 'react-native';

import { Segmented, SectionTitle } from '@/components/kit';
import { Txt } from '@/components/ui';
import { setAppearance, useAppearance, type AppearanceChoice } from '@/lib/appearance';
import { LANGUAGES, useI18n } from '@/lib/i18n';

/** Language and light/dark choice (saved on the phone, default System), for every account screen. */
export function Preferences() {
  const { t, language, setLanguage } = useI18n();
  const appearance = useAppearance();
  const appearanceOptions: { id: AppearanceChoice; label: string }[] = [
    { id: 'system', label: t('adm.appearanceSystem') },
    { id: 'light', label: t('adm.appearanceLight') },
    { id: 'dark', label: t('adm.appearanceDark') },
  ];
  return (
    <>
      <SectionTitle title={t('common.language')} />
      <Segmented options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} value={language} onChange={setLanguage} />
      <SectionTitle title={t('adm.appearance')} />
      <Segmented options={appearanceOptions} value={appearance} onChange={setAppearance} />
      <Txt variant="muted" style={styles.small}>
        {t('adm.appearanceHint')}
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, lineHeight: 18 },
});
