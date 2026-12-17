'use client';

import { BookOpen, Plus } from 'lucide-react';
import { useState } from 'react';
import { ListingCard, ListingGrid, type ListingCardDTO } from '@/components/listing-card';
import { ButtonLink, EmptyState } from '@/components/ui';
import { request } from '@/features/client/api';

export type LatestListingsProps = {
  initialListings: readonly ListingCardDTO[];
  viewerKind: 'member' | 'guest';
};

export function LatestListings({ initialListings, viewerKind }: LatestListingsProps) {
  const [favoriteOverrides, setFavoriteOverrides] = useState<Record<string, boolean>>({});
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState('');

  const listings = initialListings.map((item) => {
    if (viewerKind !== 'member') {
      return item;
    }
    const override = favoriteOverrides[item.id];
    return override === undefined ? item : { ...item, isFavorite: override };
  });

  async function handleFavoriteToggle(id: string) {
    if (viewerKind !== 'member' || pendingIds[id]) return;

    const current = listings.find((item) => item.id === id);
    const nextFavorite = !(current?.isFavorite ?? false);

    setPendingIds((prev) => ({ ...prev, [id]: true }));
    setNotice('');

    try {
      await request(`/api/favorites/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ favorite: nextFavorite }),
      });
      setFavoriteOverrides((prev) => ({ ...prev, [id]: nextFavorite }));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Favori durumu güncellenemedi.');
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }

  if (listings.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        icon={<BookOpen aria-hidden="true" />}
        title="Henüz yayında ilan yok"
        description="Akdeniz Üniversitesi Mühendislik Fakültesi topluluğunda ilk ders kitabını, ders notunu, araç gerecini veya dijital kaynağını sen paylaş."
        action={
          <ButtonLink href="/ilan/yeni" variant="primary">
            <Plus size={18} aria-hidden="true" />
            İlan paylaş
          </ButtonLink>
        }
      />
    );
  }

  return (
    <>
      {notice && (
        <p
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[var(--critical)] bg-[var(--critical-soft)] px-4 py-3 text-sm font-medium text-[var(--critical)]"
        >
          {notice}
        </p>
      )}
      <ListingGrid>
        {listings.map((listing) => (
          <ListingCard
            key={listing.id}
            listing={listing}
            onFavoriteToggle={viewerKind === 'member' ? handleFavoriteToggle : undefined}
            favoritePending={Boolean(pendingIds[listing.id])}
          />
        ))}
      </ListingGrid>
    </>
  );
}
