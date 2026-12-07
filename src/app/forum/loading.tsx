import { AsyncState } from '@/components/ui';

export default function Loading() {
  return (
    <AsyncState status="loading" title="Forum yükleniyor…">
      <div aria-hidden="true" className="forum-skeleton">
        <div className="campus-skeleton forum-skeleton__title" />
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="campus-skeleton forum-skeleton__row" />
        ))}
      </div>
    </AsyncState>
  );
}
