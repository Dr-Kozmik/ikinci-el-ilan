import type { Metadata } from 'next';
import { Chat } from '@/features/client/chat';
import { requireCampusPage } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Sohbet',
};

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireCampusPage(`/mesajlar/${encodeURIComponent(id)}`);
  return <Chat id={id} />;
}
