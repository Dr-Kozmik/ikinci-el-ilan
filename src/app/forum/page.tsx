import { MessageSquare, Plus } from 'lucide-react';
import Link from 'next/link';
import { ButtonLink, Card, EmptyState } from '@/components/ui';
import { getForumPageViewer } from '@/features/forum/page-data';
import { isGuest } from '@/lib/viewer';
import { listCategories, listTopics } from '@/features/forum/service';
import { CategoryCreator } from '@/features/forum/client/category-form';
import { ForumSearchForm, GuestCta, TopicList } from '@/features/forum/ui';

export const dynamic = 'force-dynamic';

export default async function ForumHomePage() {
  const actor = await getForumPageViewer();
  const guest = isGuest(actor);
  const [categories, topics] = await Promise.all([listCategories(actor), listTopics(actor, { limit: 20 })]);
  const pinned = topics.items.filter((topic) => topic.pinned);
  const recent = topics.items.filter((topic) => !topic.pinned);

  return (
    <>
      <header className="forum-header">
        <div>
          <h1 className="forum-title">Forum</h1>
          <p className="forum-lead">
            Kampüsteki soruların, akademik dayanışmanın ve sohbetlerin yeri. Materyal paylaşmak için İlan paylaş bölümünü kullan.
          </p>
        </div>
        {guest ? (
          <GuestCta path="/forum" label="Konu açmak için giriş yap" />
        ) : (
          <ButtonLink href="/forum/yeni">
            <Plus size={20} aria-hidden="true" />
            Yeni konu
          </ButtonLink>
        )}
      </header>
      <ForumSearchForm />

      <section aria-labelledby="forum-categories">
        <div className="forum-section-head">
          <h2 id="forum-categories" className="forum-section-title">
            Kategoriler
          </h2>
          {!guest && categories.items.length > 0 && <CategoryCreator />}
        </div>
        {categories.items.length === 0 ? (
          <EmptyState
            title="Henüz kategori yok"
            description={
              guest
                ? 'Üyeler kategori ekledikçe burada görünecek.'
                : 'Forum kategorilerle çalışır ve herkes kategori ekleyebilir. İlk kategoriyi sen ekle, ardından konunu aç.'
            }
            icon={<MessageSquare />}
            action={guest ? undefined : <CategoryCreator defaultOpen />}
          />
        ) : (
          <ul className="forum-category-grid">
            {categories.items.map((category) => (
              <li key={category.id}>
                <Link href={`/forum/${category.slug}`} className="forum-category">
                  <Card tone="surface" className="forum-category__card">
                    <span className="forum-category__name">{category.name}</span>
                    <span className="forum-category__description">{category.description}</span>
                    <span className="forum-category__count">{category.topicCount ?? 0} konu</span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pinned.length > 0 && (
        <section aria-labelledby="forum-pinned">
          <h2 id="forum-pinned" className="forum-section-title">
            Sabitlenenler
          </h2>
          <TopicList topics={pinned} label="Sabitlenen konular" />
        </section>
      )}

      <section aria-labelledby="forum-recent">
        <h2 id="forum-recent" className="forum-section-title">
          Son konular
        </h2>
        {recent.length === 0 && pinned.length === 0 ? (
          <EmptyState
            title="Henüz konu yok"
            description={guest ? 'Henüz paylaşılan bir konu yok.' : 'İlk konuyu sen aç: bir soru sor ya da kampüsle ilgili bir şey paylaş.'}
            icon={<MessageSquare />}
            action={guest ? undefined : <ButtonLink href="/forum/yeni">Yeni konu aç</ButtonLink>}
          />
        ) : (
          <TopicList topics={recent} label="Son konular" />
        )}
      </section>
    </>
  );
}
