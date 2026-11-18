import { AdminScreen, DetailBar } from '@/components/kit';
import { MyStats } from '@/components/my-stats';
import { useI18n } from '@/lib/i18n';

/** "My stats" as its own page (Home → My stats tile, or Account). Not a tab: hidden in rider/_layout.tsx. */
export default function RiderStats() {
  const { t } = useI18n();
  return (
    <AdminScreen header={<DetailBar title={t('st.title')} />}>
      <MyStats historyPath="/rider/history" />
    </AdminScreen>
  );
}
