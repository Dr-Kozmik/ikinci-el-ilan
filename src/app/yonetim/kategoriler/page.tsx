import { EmptyState, StatusBadge } from '@/components/ui';
import { requireStaff } from '@/features/admin/access';
import { CategoryRow, NewCategoryForm } from '@/features/admin/client/category-manager';
import { listAdminForumCategories } from '@/features/admin/forum';
import { AdminHeader, ForbiddenNotice } from '@/features/admin/ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Kategoriler | Yönetim' };

export default async function CategoriesPage() {
  const { actor, forbidden } = await requireStaff('/yonetim/kategoriler', 'ADMIN');
  if (forbidden) {
    return (
      <>
        <AdminHeader title="Forum kategorileri" />
        <ForbiddenNotice needs="Kategori yönetimi yalnızca yönetici hesaplarına açıktır." />
      </>
    );
  }
  const { items } = await listAdminForumCategories(actor);
  return (
    <>
      <AdminHeader title="Forum kategorileri" description="Ekle, sırala, arşivle. Arşivlenen kategoriye yeni konu açılamaz." actions={<NewCategoryForm />} />
      {items.length === 0 ? (
        <EmptyState title="Kategori yok" description="İlk kategoriyi yukarıdan ekle." />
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
