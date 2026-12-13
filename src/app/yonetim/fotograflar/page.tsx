import Link from 'next/link';
import { EmptyState } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { ImageActions } from '@/features/admin/client/image-actions';
import { listPendingImages } from '@/features/admin/images';
import { AdminHeader, Pager, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fotoğraf onayı | Yönetim' };

export default async function PendingImagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor } = await requireStaff('/yonetim/fotograflar');
  const raw = await searchParams;
  const cursor = singleParam(raw.cursor);
  const page = await orNull(listPendingImages(actor, { cursor }));
  return (
    <>
      <AdminHeader
        title="Fotoğraf onayı"
        description="Yüklenen her fotoğraf onaylanana kadar yalnızca ilan sahibine görünür. Uygunsuz, kişisel bilgi içeren veya kitapla ilgisiz fotoğrafları reddet."
      />
      {!page ? (
        <EmptyState title="Sayfa geçersiz" description="Listeyi baştan aç." />
      ) : page.items.length === 0 ? (
        <EmptyState title="Bekleyen fotoğraf yok" description="Yeni yüklenen fotoğraflar burada görünür." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {page.items.map((item) => (
            <li key={item.id} className="adm-card grid gap-3">
              {/* Private photo, served only to the owner and moderators while pending. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.imageUrl} alt={`${item.listing.title} için yüklenen fotoğraf`} className="aspect-[4/3] w-full rounded-lg object-cover bg-[var(--surface)]" />
              <div>
                <Link href={`/ilan/${item.listing.id}`} className="font-bold">{item.listing.title}</Link>
                <p className="adm-meta">{item.uploader.displayName} · {formatDate(item.createdAt)}</p>
              </div>
              <ImageActions id={item.id} />
            </li>
          ))}
        </ul>
      )}
      {page && <Pager basePath="/yonetim/fotograflar" params={{}} nextCursor={page.nextCursor} />}
    </>
  );
}
