import type { Metadata } from 'next';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { ZodError } from 'zod';
import { EmptyState } from '@/components/ui';
import { requireForumPageActor } from '@/features/forum/access';
import { forumPostHref, type ForumSearchPageDTO } from '@/features/forum/contracts';
import { searchForum } from '@/features/forum/search';
import { Breadcrumb, ForumSearchForm, PageNav, formatDate } from '@/features/forum/ui';
import { AppError } from '@/lib/errors';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Forumda ara' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ForumSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const q = first(query.q)?.trim() ?? '';
  const category = first(query.category);
  const cursor = first(query.imlec);
  const actor = await requireForumPageActor(`/forum/ara${q ? `?q=${encodeURIComponent(q)}` : ''}`);

  let result: ForumSearchPageDTO | null = null;
  let problem: string | null = null;
  if (q) {
    try {
      result = await searchForum(actor, { q, category, cursor });
    } catch (error) {
      if (error instanceof ZodError) problem = 'Aramak için en az 2 karakter yaz.';
      else if (error instanceof AppError && [400, 404, 429].includes(error.status)) problem = error.message;
      else throw error;
    }
  }
  const params = new URLSearchParams({ q, ...(category ? { category } : {}) });
  const next = result?.nextCursor ? `/forum/ara?${params}&imlec=${encodeURIComponent(result.nextCursor)}` : null;

  return (
    <>
      <Breadcrumb items={[{ href: '/forum', label: 'Forum' }, { label: 'Arama' }]} />
      <h1 className="forum-title">Forumda ara</h1>
      <ForumSearchForm defaultValue={q} category={category} />
      {problem && (
        <p role="alert" className="forum-note forum-note--error">
          {problem}
        </p>
      )}
      {!q && !problem && <p className="forum-lead">Konu başlıklarında, konu metinlerinde ve yanıtlarda ara. Türkçe karakterler fark etmez.</p>}
      {result && result.items.length === 0 && (
        <EmptyState title="Sonuç bulunamadı" description={`“${q}” için eşleşen konu veya yanıt yok.`} icon={<Search />} />
      )}
      {result && result.items.length > 0 && (
        <>
          <p className="forum-lead" role="status">
            “{q}” için sonuçlar
          </p>
          <ul className="forum-topic-list" aria-label="Arama sonuçları">
            {result.items.map((item) => (
              <li key={`${item.kind}-${item.postId ?? item.topicId}`} className="forum-topic">
                <Link href={forumPostHref(item.topicId, item.postId ?? undefined)} className="forum-topic__link">
                  <span className="forum-topic__main">
                    <span className="forum-topic__title">{item.topicTitle}</span>
                    <span className="forum-topic__excerpt">{item.snippet}</span>
                    <span className="forum-topic__meta">
                      <span>{item.kind === 'post' ? 'Yanıt' : 'Konu'}</span>
                      <span>{item.category.name}</span>
                      <span>{item.author?.displayName}</span>
                      <span>{formatDate(item.createdAt)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <PageNav href={next} label="Daha eski sonuçlar" />
    </>
  );
}
