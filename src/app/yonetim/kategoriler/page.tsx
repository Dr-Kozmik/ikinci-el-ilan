import { EmptyState, StatusBadge } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { CategoryRow, NewCategoryForm } from '@/features/admin/client/category-manager';
import { listAdminForumCategories } from '@/features/admin/forum';
import { isAdmin } from '@/lib/permissions';
import { AdminHeader } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Kategoriler | Yönetim' };

export default async function CategoriesPage() {
  const { actor } = await requireStaff('/yonetim/kategoriler');
  const { items } = await listAdminForumCategories(actor);
  return (
    <>
      <AdminHeader title="Forum kategorileri" description="Üyeler kategori ekleyebilir; burada adı ve açıklamayı düzenleyebilir, uygunsuz kategorileri arşivleyebilirsin. Arşivlenen kategoriye yeni konu açılamaz, eski konular okunabilir kalır." actions={isAdmin(actor) ? <NewCategoryForm /> : undefined} />
      {items.length === 0 ? (
        <EmptyState title="Kategori yok" description="Üyeler forumdan kategori ekleyebilir." />
      ) : (
        <table className="adm-table">
          <thead>
            <tr><th scope="col">Kategori</th><th scope="col">Adres</th><th scope="col">Sıra</th><th scope="col">Konu</th><th scope="col">Durum</th><th scope="col">İşlem</th></tr>
          </thead>
          <tbody>
            {items.map((category) => (
              <tr key={category.id}>
                <td data-label="Kategori">{category.name}<span className="adm-meta">{category.description}</span></td>
                <td data-label="Adres">{category.slug}</td>
                <td data-label="Sıra">{category.sortOrder}</td>
                <td data-label="Konu">{category.topicCount}</td>
                <td data-label="Durum"><StatusBadge label={category.archived ? 'Arşivli' : 'Aktif'} tone={category.archived ? 'neutral' : 'positive'} /></td>
                <td data-label="İşlem"><CategoryRow category={category} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
