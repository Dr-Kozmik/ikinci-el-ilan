import type { Metadata } from 'next';
import { LoginRequired } from '@/components/login-required';
import { requireForumPageActor } from '@/features/forum/access';
import { NewTopicForm } from '@/features/forum/client/new-topic-form';
import { listCategories } from '@/features/forum/service';
import { Breadcrumb } from '@/features/forum/ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Yeni konu' };

export default async function NewTopicPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = (await searchParams).kategori;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  const nextPath = `/forum/yeni${slug ? `?kategori=${encodeURIComponent(slug)}` : ''}`;
  const actor = await requireForumPageActor(nextPath);
  if (!actor) return <LoginRequired title="Forumda konu açmak için giriş yap" path={nextPath} />;
  const { items } = await listCategories(actor);
  const initial = items.find((category) => category.slug === slug)?.id;

  return (
    <>
      <Breadcrumb items={[{ href: '/forum', label: 'Forum' }, { label: 'Yeni konu' }]} />
      <h1 className="forum-title">Yeni konu aç</h1>
      <p className="forum-lead">İlan paylaşmak için İlan paylaş bölümünü kullan; forumda kişisel iletişim bilgisi paylaşma.</p>
      <NewTopicForm categories={items} initialCategoryId={initial} />
    </>
  );
}
