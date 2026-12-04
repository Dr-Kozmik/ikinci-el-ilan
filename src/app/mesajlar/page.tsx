import type { Metadata } from 'next';
import { ConversationList } from '@/features/client/chat';

export const metadata: Metadata = {
  title: 'Mesajlar',
};

export default function MessagesPage() {
  return <ConversationList />;
}
