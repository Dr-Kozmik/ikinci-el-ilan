import type { Metadata } from 'next';
import { Notifications } from '@/features/client/notifications';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Bildirimler',
};

export default async function NotificationsPage() {
  await requireCampusPage('/bildirimler');
  return <Notifications />;
}
