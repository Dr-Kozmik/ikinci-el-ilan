import { ChevronRight, Lock, MessageSquare, Pin, Search } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink, StatusBadge } from '@/components/ui';
import type { ForumTopicSummaryDTO } from './contracts';
import { placeholderText } from './policy';

export { formatDate } from './format';
import { formatDate, guestLoginHref } from './format';

/** The single call to action a signed-out visitor gets instead of every write control (ADR-012). */
export function GuestCta({ path, label = 'Cevap yazmak için giriş yap' }: { path: string; label?: string }) {
  return (
    <div className="forum-guest-cta">
      <ButtonLink href={guestLoginHref(path)} rel="nofollow">
        {label}
      </ButtonLink>
    </div>
  );
}

export function Breadcrumb({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Konum" className="forum-breadcrumb">
      <ol>
        {items.map((item, index) => (
          <li key={item.label + index}>
            {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
            {item.href ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Plain GET form: works without JavaScript. */
export function ForumSearchForm({ defaultValue = '', category }: { defaultValue?: string; category?: string }) {
  return (
    <form action="/forum/ara" method="get" role="search" className="forum-search" aria-label="Forumda ara">
      <label htmlFor="forum-q" className="sr-only">
        Forumda ara
      </label>
      <Search size={20} aria-hidden="true" />
      <input
        id="forum-q"
        name="q"
        type="search"
        className="campus-input"
        placeholder="Forumda ara"
        defaultValue={defaultValue}
        minLength={2}
        maxLength={80}
        required
      />
      {category && <input type="hidden" name="category" value={category} />}
      <button type="submit" className="campus-button campus-button--secondary campus-button--md">
        Ara
      </button>
    </form>
  );
}

export function TopicCard({ topic }: { topic: ForumTopicSummaryDTO }) {
  const readable = topic.state === 'VISIBLE' || topic.title !== null;
  return (
    <li className="forum-topic">
      <Link href={`/forum/konu/${topic.id}`} className="forum-topic__link">
        <span className="forum-topic__icon" aria-hidden="true">
          {topic.pinned ? <Pin size={20} /> : topic.locked ? <Lock size={20} /> : <MessageSquare size={20} />}
        </span>
        <span className="forum-topic__main">
          <span className="forum-topic__title">
            {readable ? topic.title : placeholderText(topic.state, 'topic')}
          </span>
          {readable && topic.excerpt && <span className="forum-topic__excerpt">{topic.excerpt}</span>}
          <span className="forum-topic__meta">
            <span>{topic.category.name}</span>
            {topic.author && <span>{topic.author.displayName}</span>}
            <span>{formatDate(topic.lastPostAt)}</span>
            <span>{topic.postCount} yanıt</span>
            {topic.pinned && <StatusBadge label="Sabit" tone="positive" />}
            {topic.locked && <StatusBadge label="Kilitli" tone="attention" />}
            {topic.status === 'HIDDEN' && <StatusBadge label="Gizlendi" tone="negative" />}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function TopicList({ topics, label }: { topics: ForumTopicSummaryDTO[]; label: string }) {
  return (
    <ul className="forum-topic-list" aria-label={label}>
      {topics.map((topic) => (
        <TopicCard key={topic.id} topic={topic} />
      ))}
    </ul>
  );
}

export function PageNav({ href, label }: { href: string | null; label: string }): ReactNode {
  if (!href) return null;
  return (
    <nav aria-label="Sayfalama" className="forum-pagination">
      <Link href={href} className="campus-button campus-button--secondary campus-button--md">
        {label}
      </Link>
    </nav>
  );
}
