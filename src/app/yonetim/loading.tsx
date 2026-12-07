import { AsyncState } from '@/components/ui';

export default function Loading() {
  return (
    <AsyncState status="loading" title="Yönetim paneli yükleniyor…">
      <div aria-hidden="true" className="adm-skeleton">
        <div className="campus-skeleton adm-skeleton__title" />
        <div className="campus-skeleton adm-skeleton__row" />
        <div className="campus-skeleton adm-skeleton__row" />
        <div className="campus-skeleton adm-skeleton__row" />
      </div>
    </AsyncState>
  );
}
