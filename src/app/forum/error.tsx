'use client';

import { AsyncState } from '@/components/ui';

export default function ForumError({ retry }: { error: unknown; retry: () => void }) {
  return <AsyncState status="error" title="Forum yüklenemedi" headingLevel={1} onRetry={retry} />;
}
