import type { Metadata } from 'next';
import { Chat } from '@/features/client/chat';
import { LoginRequired } from '@/components/login-required';
import { getCampusPageActor } from '@/lib/campus-page';

export const metadata: Metadata = {
  title: 'Sohbet',
};

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!(await getCampusPageActor(`/mesajlar/${encodeURIComponent(id)}`))) {
    return <LoginRequired title="Sohbeti görmek için giriş yap" path={`/mesajlar/${encodeURIComponent(id)}`} />;
  }
  return <Chat id={id} />;
}
