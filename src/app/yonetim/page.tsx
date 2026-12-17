import Link from 'next/link';
import { ButtonLink, Card, EmptyState } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { countPendingImages } from '@/features/admin/images';
import { getAdminStats } from '@/features/admin/stats';
import { AdminHeader } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';

function Stat({ label, value, href }: { label: string; value: number; href?: string }) {
  const body = (
    <>
      <span className="adm-stat__value">{value.toLocaleString('tr-TR')}</span>
      <span className="adm-stat__label">{label}</span>
    </>
  );
  return <li className="adm-stat">{href ? <Link href={href} className="adm-stat__link">{body}</Link> : body}</li>;
}

export default async function AdminHome() {
  const { actor } = await requireStaff('/yonetim');
  const [view, pendingImages] = await Promise.all([getAdminStats(actor), countPendingImages(actor)]);
  const s = view.stats;
  const open = s.openReports + s.inReviewReports;
  const totalPendingWork = s.pendingListings + s.pendingTopics + open;
  return (
    <>
      <AdminHeader title="Yönetim özeti" description="Kampüsün gerçek veritabanı sayıları. Tahmin veya örnek veri yok." />
      <h2 className="adm-h2">Bekleyen işler</h2>
      <ul className="adm-stats">
        <Stat label="Onay bekleyen ilan" value={s.pendingListings} href="/yonetim/onay/ilanlar" />
        <Stat label="Onay bekleyen konu" value={s.pendingTopics} href="/yonetim/onay/forum" />
        <Stat label="Onay bekleyen fotoğraf" value={pendingImages} href="/yonetim/fotograflar" />
        <Stat label="Açık rapor" value={s.openReports} href="/yonetim/raporlar" />
        <Stat label="İncelenen rapor" value={s.inReviewReports} href="/yonetim/raporlar" />
        {view.scope === 'admin' && (
          <Stat label="Açık silme talebi" value={view.stats.openDeletionRequests} href="/yonetim/silme-talepleri" />
        )}
      </ul>
      {totalPendingWork === 0 && (
        <Card tone="surface" className="adm-note">
          <p>Şu anda bekleyen onay veya açık rapor yok.</p>
        </Card>
      )}

      <h2 className="adm-h2">Son 30 gün moderasyon</h2>
      <ul className="adm-stats">
        <Stat label="Onaylanan (30 gün)" value={s.last30Days.approved} href="/yonetim/onaylanan" />
        <Stat label="Reddedilen (30 gün)" value={s.last30Days.rejected} href="/yonetim/reddedilen" />
      </ul>

      <h2 className="adm-h2">Açık şikâyetler (hedefe göre)</h2>
      <ul className="adm-stats">
        <Stat label="İlan şikâyetleri" value={s.openReportsByTarget.listing} href="/yonetim/raporlar?targetType=LISTING" />
        <Stat
          label="Forum konusu şikâyetleri"
          value={s.openReportsByTarget.forumTopic}
          href="/yonetim/raporlar?targetType=FORUM_TOPIC"
        />
        <Stat
          label="Forum yanıtı şikâyetleri"
          value={s.openReportsByTarget.forumPost}
          href="/yonetim/raporlar?targetType=FORUM_POST"
        />
        <Stat
          label="Konuşma şikâyetleri"
          value={s.openReportsByTarget.conversation}
          href="/yonetim/raporlar?targetType=CONVERSATION"
        />
        <Stat label="Kullanıcı şikâyetleri" value={s.openReportsByTarget.user} href="/yonetim/raporlar?targetType=USER" />
      </ul>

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
        <ButtonLink href="/yonetim/onay/ilanlar" variant="forest">İlan onaylarına git</ButtonLink>
        <ButtonLink href="/yonetim/onay/forum" variant="secondary">Forum onaylarına git</ButtonLink>
        <ButtonLink href="/yonetim/raporlar" variant="secondary">Raporlara git</ButtonLink>
      </div>
    </>
  );
}
