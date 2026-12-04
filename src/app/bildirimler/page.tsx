import type { Metadata } from 'next';
import { Notifications } from '@/features/client/notifications';

export const metadata: Metadata = {
  title: 'Bildirimler',
};

export default function NotificationsPage() {
  return <Notifications />;
}
