import type { ReactNode } from 'react';
import { Card, PageContainer } from '@/components/ui';

export function AccountFrame({ title, children }: { title: string; children: ReactNode }) {
  return <PageContainer size="narrow" className="py-8 sm:py-14">
    <Card className="mx-auto grid max-w-lg gap-5">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {children}
    </Card>
  </PageContainer>;
}
