import type { Metadata } from 'next';
import { ConversationList } from '@/features/client/chat';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Mesajlar',
};

export default async function MessagesPage() {
  await requireCampusPage('/mesajlar');
  return <ConversationList />;
}
