"use client";

import { BookOpen, GraduationCap, Heart } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { StatusBadge } from "./ui/status-badge";

export type ListingStatus = "DRAFT" | "ACTIVE" | "RESERVED" | "SOLD" | "ARCHIVED" | "HIDDEN";
export type ListingCondition = "LIKE_NEW" | "GOOD" | "FAIR";

export type ListingCardDTO = {
  id: string;
  title: string;
  priceKurus: number | null;
  status: ListingStatus;
  condition: ListingCondition;
  courseName?: string | null;
  departmentName?: string | null;
  imageUrl?: string | null;
  isFavorite?: boolean;
  sellerName?: string | null;
};

export type ListingCardProps = {
  listing: ListingCardDTO;
  onFavoriteToggle?: (id: string) => void;
  favoritePending?: boolean;
};

type ListingPreviewDTO = Pick<
  ListingCardDTO,
  "title" | "priceKurus" | "condition" | "courseName" | "departmentName" | "imageUrl"
>;

const wholeLira = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const fractionalLira = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
});

function formatPrice(priceKurus: number | null) {
  if (priceKurus === null) return "Fiyat belirtilmemiş";
  if (priceKurus === 0) return "Ücretsiz";

  return (priceKurus % 100 === 0 ? wholeLira : fractionalLira).format(priceKurus / 100);
}

function ListingImage({ imageUrl }: { imageUrl?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (imageUrl && failedUrl !== imageUrl) {
    // The browser requests private image URLs with the viewer's session.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailedUrl(imageUrl)} />;
  }

  return (
    <div className="campus-listing__placeholder" aria-hidden="true">
      <BookOpen />
    </div>
  );
}

function ListingCardBody({
  listing,
  children,
  title,
  status,
  sellerName,
}: {
  listing: ListingPreviewDTO;
  children?: ReactNode;
  title: ReactNode;
  status?: ListingStatus;
  sellerName?: string | null;
}) {
  return (
    <>
      <div className="campus-listing__media">
        <ListingImage imageUrl={listing.imageUrl} />
        {status && status !== "ACTIVE" && (
          <StatusBadge className="campus-listing__status" status={status} />
        )}
        {children}
      </div>
      <div className="campus-listing__content">
        <h3 className="campus-listing__title">{title}</h3>
        <p className="campus-listing__price">{formatPrice(listing.priceKurus)}</p>
        <div><StatusBadge status={listing.condition} /></div>
        {(listing.courseName || listing.departmentName) && (
          <p className="campus-listing__context">
            <GraduationCap size={16} aria-hidden="true" />
            <span>{[listing.courseName, listing.departmentName].filter(Boolean).join(" · ")}</span>
          </p>
        )}
        {sellerName && <p className="campus-listing__seller">{sellerName}</p>}
      </div>
    </>
  );
}

export function ListingCard({ listing, onFavoriteToggle, favoritePending = false }: ListingCardProps) {
  const isFavorite = listing.isFavorite ?? false;

  return (
    <article className="campus-listing campus-listing--linked">
      <ListingCardBody
        listing={listing}
        status={listing.status}
        sellerName={listing.sellerName}
        title={<Link href={`/ilan/${encodeURIComponent(listing.id)}`} className="campus-listing__link">{listing.title}</Link>}
      >
        {onFavoriteToggle && (
          <button
            type="button"
            className="campus-listing__favorite"
            onClick={() => onFavoriteToggle(listing.id)}
            aria-label={`${listing.title} — Favori`}
            aria-pressed={isFavorite}
            aria-busy={favoritePending || undefined}
            disabled={favoritePending}
          >
            <Heart size={21} aria-hidden="true" fill={isFavorite ? "currentColor" : "none"} />
          </button>
        )}
      </ListingCardBody>
    </article>
  );
}

export function ListingPreviewCard({ listing }: { listing: ListingPreviewDTO }) {
  return (
    <article className="campus-listing">
      <ListingCardBody listing={listing} title={listing.title} />
    </article>
  );
}

type ListingGridProps = { className?: string } & (
  | { children: ReactNode; listings?: never; onFavoriteToggle?: never }
  | { children?: never; listings: readonly ListingCardDTO[]; onFavoriteToggle?: ListingCardProps["onFavoriteToggle"] }
);

export function ListingGrid({ children, className, listings, onFavoriteToggle }: ListingGridProps) {
  return (
    <div className={["campus-listing-grid", className].filter(Boolean).join(" ")}>
      {listings?.map((listing) => (
        <ListingCard key={listing.id} listing={listing} onFavoriteToggle={onFavoriteToggle} />
      )) ?? children}
    </div>
  );
}
