import { MessageSquareOff } from 'lucide-react';
import { ButtonLink, EmptyState } from '@/components/ui';

export default function ForumNotFound() {
  return (
    <EmptyState
      title="Bu forum sayfası bulunamadı"
      description="Konu silinmiş, taşınmış ya da bağlantı hatalı olabilir."
      headingLevel={1}
      icon={<MessageSquareOff />}
      action={<ButtonLink href="/forum">Foruma dön</ButtonLink>}
    />
  );
}
