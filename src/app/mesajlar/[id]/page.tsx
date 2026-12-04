import type { Metadata } from 'next';
import { Chat } from '@/features/client/chat';

export const metadata: Metadata = {
  title: 'Sohbet',
};

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <Chat id={(await params).id} />;
}
