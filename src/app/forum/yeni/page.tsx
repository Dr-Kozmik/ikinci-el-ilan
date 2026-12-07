import type { Metadata } from 'next';
import { AsyncState } from '@/components/ui';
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
  const actor = await requireForumPageActor(`/forum/yeni${slug ? `?kategori=${encodeURIComponent(slug)}` : ''}`);
  const { items } = await listCategories(actor);
  const initial = items.find((category) => category.slug === slug)?.id;

  return (
    <>
      <Breadcrumb items={[{ href: '/forum', label: 'Forum' }, { label: 'Yeni konu' }]} />
      <h1 className="forum-title">Yeni konu aç</h1>
      <p className="forum-lead">Satış, fiyat veya iletişim bilgisi paylaşma; bunlar için İlanlar bölümünü kullan.</p>
      {items.length === 0 ? (
        <AsyncState status="empty" title="Konu açılabilecek kategori yok" description="Kategoriler eklendiğinde burada görünecek." headingLevel={2} />
      ) : (
        <NewTopicForm categories={items} initialCategoryId={initial} />
      )}
    </>
  );
}
