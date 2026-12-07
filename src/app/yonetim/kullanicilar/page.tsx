import Link from 'next/link';
import { EmptyState, StatusBadge } from '@/components/ui';
import { orNull, requireStaff, singleParam } from '@/features/admin/access';
import { UserActions } from '@/features/admin/client/user-actions';
import { listAdminUsers } from '@/features/admin/users';
import { AdminHeader, FilterChips, Pager, SearchForm, formatDate } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Kullanıcılar | Yönetim' };

const ROLE_LABEL = { USER: 'Üye', MODERATOR: 'Moderatör', ADMIN: 'Yönetici' } as const;

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { actor } = await requireStaff('/yonetim/kullanicilar');
  const raw = await searchParams;
  const query = { q: singleParam(raw.q), role: singleParam(raw.role), banned: singleParam(raw.banned), cursor: singleParam(raw.cursor) };
  const page = await orNull(listAdminUsers(actor, query as Parameters<typeof listAdminUsers>[1]));
  return (
    <>
      <AdminHeader
        title="Kullanıcılar"
        description="Moderatörler en fazla 7 günlük yasak verir; süresiz yasak ve rol değişikliği yöneticiye aittir."
      />
      <SearchForm basePath="/yonetim/kullanicilar" q={query.q} placeholder="Ad veya e-posta" hidden={{ role: query.role, banned: query.banned }} />
      <FilterChips
        label="Yasak durumu"
        basePath="/yonetim/kullanicilar"
        param="banned"
        current={query.banned ?? ''}
        keep={{ q: query.q, role: query.role }}
        options={[{ value: '', label: 'Tümü' }, { value: 'true', label: 'Yasaklı' }, { value: 'false', label: 'Yasaksız' }]}
      />
      <FilterChips
        label="Rol"
        basePath="/yonetim/kullanicilar"
        param="role"
        current={query.role ?? ''}
        keep={{ q: query.q, banned: query.banned }}
        options={[{ value: '', label: 'Tüm roller' }, ...Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))]}
      />
      {!page ? (
        <EmptyState title="Filtre geçersiz" description="Filtreleri sıfırlayıp tekrar dene." />
      ) : page.items.length === 0 ? (
        <EmptyState title="Kullanıcı bulunamadı" description="Aramayı veya filtreleri değiştir." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">Kullanıcı</th><th scope="col">Rol</th><th scope="col">Durum</th><th scope="col">Özet</th><th scope="col">Kayıt</th><th scope="col">İşlem</th></tr>
          </thead>
          <tbody>
            {page.items.map((user) => (
              <tr key={user.id}>
                <td data-label="Kullanıcı">
                  <Link href={`/profil/${user.id}`}>{user.displayName}</Link>
                  <span className="adm-meta adm-break">{user.email}</span>
                </td>
                <td data-label="Rol">{ROLE_LABEL[user.role]}</td>
                <td data-label="Durum">
                  {user.banned ? (
                    <>
                      <StatusBadge label={user.bannedUntil ? `Yasaklı · ${formatDate(user.bannedUntil)}` : 'Süresiz yasaklı'} tone="negative" />
                      {user.bannedReason && <span className="adm-meta">{user.bannedReason}</span>}
                    </>
                  ) : (
                    <StatusBadge label="Aktif" tone="positive" />
                  )}
                </td>
                <td data-label="Özet">
                  {user.counts.listings} ilan · {user.counts.forumTopics} konu · {user.counts.forumPosts} yanıt
                  {user.counts.activeReportsAgainst > 0 && <span className="adm-meta"> · {user.counts.activeReportsAgainst} aktif rapor</span>}
                </td>
                <td data-label="Kayıt">{formatDate(user.createdAt)}</td>
                <td data-label="İşlem"><UserActions user={user} me={{ id: actor.userId, role: actor.role }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page && <Pager basePath="/yonetim/kullanicilar" params={{ q: query.q, role: query.role, banned: query.banned }} nextCursor={page.nextCursor} />}
    </>
  );
}
