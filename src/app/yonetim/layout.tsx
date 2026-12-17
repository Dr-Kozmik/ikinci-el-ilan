import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageContainer } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { AdminNav } from '@/features/admin/client/admin-nav';
import { getVerifiedIdentity } from '@/lib/auth';
import { db } from '@/lib/db';
import { isAdmin } from '@/lib/permissions';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Yönetim', robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Server-side gate. A layout cannot see the requested path, so an anonymous visitor is passed on to the
  // page, whose own gate redirects to /giris?next=<exact path> (every page calls requireStaff; layouts also
  // do not re-run on client navigation). Signed-in non-staff members get the 404 here, before any data.
  if (!(await getVerifiedIdentity())) return <>{children}</>;
  const { actor } = await requireStaff('/yonetim');
  const [pendingListings, pendingTopics] = await Promise.all([
    db.moderationSubmission.count({
      where: { universityId: actor.universityId, target: 'LISTING', decision: 'PENDING' },
    }),
    db.moderationSubmission.count({
      where: { universityId: actor.universityId, target: 'FORUM_TOPIC', decision: 'PENDING' },
    }),
  ]);
  return (
    <PageContainer className="adm-shell">
      <aside className="adm-aside">
        <p className="adm-aside__role">{isAdmin(actor) ? 'Yönetici' : 'Moderatör'}</p>
        <AdminNav
          isAdmin={isAdmin(actor)}
          pendingListings={pendingListings}
          pendingTopics={pendingTopics}
        />
      </aside>
      <div className="adm-content">{children}</div>
    </PageContainer>
  );
}
