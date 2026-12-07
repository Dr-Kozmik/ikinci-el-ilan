import type { Metadata } from 'next';
import { MessageSquare, Plus } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ButtonLink, EmptyState, StatusBadge } from '@/components/ui';
import { requireForumPageActor } from '@/features/forum/access';
import { loadCategory } from '@/features/forum/page-data';
import { listTopics } from '@/features/forum/service';
import { Breadcrumb, ForumSearchForm, PageNav, TopicList } from '@/features/forum/ui';
import { AppError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ kategori: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await loadCategory((await params).kategori);
  return { title: category?.name ?? 'Kategori' };
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ForumCategoryPage({ params, searchParams }: Props) {
  const { kategori } = await params;
  const query = await searchParams;
  const actor = await requireForumPageActor(`/forum/${kategori}`);
  const category = await loadCategory(kategori);
  if (!category) notFound();
  const sort = first(query.sirala) === 'yeni' ? 'new' : 'activity';
  const cursor = first(query.imlec);

  let page;
  try {
    page = await listTopics(actor, { category: category.slug, sort, cursor });
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVALID_CURSOR') redirect(`/forum/${category.slug}`);
    throw error;
  }
  const base = `/forum/${category.slug}`;
  const sortParam = sort === 'new' ? 'sirala=yeni&' : '';
  const next = page.nextCursor ? `${base}?${sortParam}imlec=${encodeURIComponent(page.nextCursor)}` : null;

  return (
    <>
      <Breadcrumb items={[{ href: '/forum', label: 'Forum' }, { label: category.name }]} />
      <header className="forum-header">
        <div>
          <h1 className="forum-title">
            {category.name} {category.archived && <StatusBadge label="Arşivlendi" tone="neutral" />}
          </h1>
          {category.description && <p className="forum-lead">{category.description}</p>}
        </div>
        {!category.archived && (
          <ButtonLink href={`/forum/yeni?kategori=${category.slug}`}>
            <Plus size={20} aria-hidden="true" />
            Yeni konu
          </ButtonLink>
        )}
      </header>
      <ForumSearchForm category={category.slug} />
      <nav aria-label="Sıralama" className="forum-tabs">
        <Link href={base} aria-current={sort === 'activity' ? 'page' : undefined} className={sort === 'activity' ? 'is-active' : undefined}>
          Son etkinlik
        </Link>
        <Link href={`${base}?sirala=yeni`} aria-current={sort === 'new' ? 'page' : undefined} className={sort === 'new' ? 'is-active' : undefined}>
          Yeni konular
        </Link>
      </nav>
      {page.items.length === 0 ? (
        <EmptyState
          title="Bu kategoride henüz konu yok"
          description="İlk konuyu açarak sohbeti başlat."
          icon={<MessageSquare />}
          action={category.archived ? undefined : <ButtonLink href={`/forum/yeni?kategori=${category.slug}`}>Yeni konu aç</ButtonLink>}
        />
      ) : (
        <TopicList topics={page.items} label={`${category.name} konuları`} />
      )}
      <PageNav href={next} label="Daha eski konular" />
    </>
  );
}
