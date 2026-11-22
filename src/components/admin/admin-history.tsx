import { InfoLine, Panel, SectionTitle } from '@/components/kit';
import type { RiderHistoryEvent } from '@/lib/admin';
import { useI18n, type TKey } from '@/lib/i18n';
import { formatDate } from '@/lib/dates';

const LABEL: Record<string, TKey> = {
  rider_approved: 'rap.approved',
  rider_rejected: 'rap.rejected',
  account_disabled: 'ah.disabled',
  account_enabled: 'ah.enabled',
  rider_emergency_disabled: 'ah.emergency',
};

/** What admins did about this account (admin_events, append-only), newest first, with the reason. */
export function AdminHistory({ events }: { events: RiderHistoryEvent[] | undefined }) {
  const { t, locale } = useI18n();
  if (!events || events.length === 0) return null;
  return (
    <>
      <SectionTitle title={t('rap.history')} />
      <Panel>
        {events.map((e, i) => {
          const details = e.details as RiderHistoryEvent['details'] & { reason?: string | null };
          return (
            <InfoLine
              key={e.id}
              label={formatDate(e.at, locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              value={[
                t(LABEL[e.event] ?? 'rap.otherEvent'),
                e.actor_kind === 'admin' ? e.admin_name : t('rap.bySystem'),
                details?.via === 'bulk' ? t('rap.viaBulk') : null,
                details?.reason ? `“${details.reason}”` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              last={i === events.length - 1}
            />
          );
        })}
      </Panel>
    </>
  );
}
