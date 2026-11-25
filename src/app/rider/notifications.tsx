import { NotificationsScreen } from '@/components/notifications-screen';

/** The bell on rider Home. Not a tab: hidden in rider/_layout.tsx. */
export default function RiderNotifications() {
  return <NotificationsScreen home="/rider" />;
}
