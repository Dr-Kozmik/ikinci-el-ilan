import type { Metadata } from 'next';
import { Notifications } from '@/features/client/notifications';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Bildirimler',
};

export default async function NotificationsPage() {
  if (!(await getCampusPageActor('/bildirimler'))) {
    return <LoginRequired title="Bildirimlerini görmek için giriş yap" path={'/bildirimler'} />;
  }
  return <Notifications />;
}
