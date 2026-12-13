import { ButtonLink, Card, EmptyState } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { getAdminStats } from '@/features/admin/stats';
import { countPendingImages } from '@/features/admin/images';
import { AdminHeader } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';

function Stat({ label, value, href }: { label: string; value: number; href?: string }) {
  const body = (
    <>
      <span className="adm-stat__value">{value.toLocaleString('tr-TR')}</span>
      <span className="adm-stat__label">{label}</span>
    </>
  );
  return <li className="adm-stat">{href ? <a href={href} className="adm-stat__link">{body}</a> : body}</li>;
}

export default async function AdminHome() {
  const { actor } = await requireStaff('/yonetim');
  const [view, pendingImages] = await Promise.all([getAdminStats(actor), countPendingImages(actor)]);
  const s = view.stats;
  const open = s.openReports + s.inReviewReports;
  return (
    <>
      <AdminHeader title="Yönetim özeti" description="Kampüsün gerçek veritabanı sayıları. Tahmin veya örnek veri yok." />
      <h2 className="adm-h2">Bekleyen işler</h2>
      <ul className="adm-stats">
        <Stat label="Onay bekleyen fotoğraf" value={pendingImages} href="/yonetim/fotograflar" />
        <Stat label="Açık rapor" value={s.openReports} href="/yonetim/raporlar" />
        <Stat label="İncelenen rapor" value={s.inReviewReports} href="/yonetim/raporlar" />
        {view.scope === 'admin' && <Stat label="Açık silme talebi" value={view.stats.openDeletionRequests} href="/yonetim/silme-talepleri" />}
      </ul>
      {open === 0 && (
        <Card tone="surface" className="adm-note">
          <p>Şu anda bekleyen rapor yok.</p>
        </Card>
      )}
      <h2 className="adm-h2">Kampüs</h2>
      <ul className="adm-stats">
        {view.scope === 'admin' && <Stat label="Üye" value={view.stats.members} href="/yonetim/kullanicilar" />}
        <Stat label="Yayındaki ilan" value={s.activeListings} href="/yonetim/ilanlar" />
        <Stat label="Forum konusu" value={s.forumTopics} href="/yonetim/forum" />
        <Stat label="Forum yanıtı" value={s.forumPosts} />
      </ul>
      {view.scope === 'admin' ? (
        <>
          <h2 className="adm-h2">Son 7 gün</h2>
          <ul className="adm-stats">
            <Stat label="Yeni ilan" value={view.stats.last7Days.newListings} />
            <Stat label="Mesaj" value={view.stats.last7Days.messages} />
            <Stat label="Talep" value={view.stats.last7Days.offers} />
            <Stat label="Yeni konu" value={view.stats.last7Days.forumTopics} />
            <Stat label="Yeni yanıt" value={view.stats.last7Days.forumPosts} />
          </ul>
        </>
      ) : (
        <EmptyState title="Ayrıntılı istatistikler yöneticilere açık" description="Üye sayısı ve son 7 gün etkinliği yönetici hesabıyla görünür." />
      )}
      <p className="adm-meta">Hesaplandı: {new Date(s.generatedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</p>
      <div className="adm-actions__row">
        <ButtonLink href="/yonetim/raporlar" variant="forest">Raporlara git</ButtonLink>
      </div>
    </>
  );
}
