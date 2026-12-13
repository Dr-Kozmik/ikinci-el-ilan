import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageContainer } from '@/components/ui';
import './forum.css';

export const metadata: Metadata = {
  title: { default: 'Forum', template: '%s | Forum | Kampüs360' },
  robots: { index: false, follow: false },
};

export default function ForumLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PageContainer>
      <div className="forum">{children}</div>
    </PageContainer>
  );
}
