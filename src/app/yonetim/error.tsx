'use client';

import { AsyncState } from '@/components/ui';

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return <AsyncState status="error" headingLevel={1} onRetry={reset} description="Yönetim sayfası yüklenemedi. Tekrar deneyebilirsin." />;
}
