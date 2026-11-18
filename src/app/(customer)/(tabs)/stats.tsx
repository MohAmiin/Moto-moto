import { AdminScreen, TopBar } from '@/components/kit';
import { MyStats } from '@/components/my-stats';
import { useI18n } from '@/lib/i18n';

/** "My stats" (the My stats tab). */
export default function CustomerStats() {
  const { t } = useI18n();
  return (
    <AdminScreen header={<TopBar title={t('st.title')} showProfile={false} />}>
      <MyStats historyPath="/history" />
    </AdminScreen>
  );
}
