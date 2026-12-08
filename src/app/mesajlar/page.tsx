import type { Metadata } from 'next';
import { ConversationList } from '@/features/client/chat';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Mesajlar',
};

export default async function MessagesPage() {
  if (!(await getCampusPageActor('/mesajlar'))) {
    return <LoginRequired title="Mesajlarını görmek için giriş yap" path={'/mesajlar'} />;
  }
  return <ConversationList />;
}
