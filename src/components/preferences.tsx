import { Segmented, SectionTitle } from '@/components/kit';
import { LANGUAGES, useI18n } from '@/lib/i18n';

/** The language, as a segmented control (Soomaali / English / العربية), for every account screen. */
export function Preferences() {
  const { t, language, setLanguage } = useI18n();
  return (
    <>
      <SectionTitle title={t('common.language')} />
      <Segmented options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} value={language} onChange={setLanguage} />
    </>
  );
}
