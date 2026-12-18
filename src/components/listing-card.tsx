"use client";

import {
  BookOpen,
  File,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Heart,
  Image as ImageIcon,
  NotebookText,
  Package,
  Presentation,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  categoryShortLabel,
  fileKindLabel,
  type ListingCategoryValue,
  type ListingFileKindValue,
  type ListingMaterialTypeValue,
} from "@/features/listings/categories";
import { StatusBadge } from "./ui/status-badge";

export type ListingStatus = "DRAFT" | "ACTIVE" | "RESERVED" | "SOLD" | "ARCHIVED" | "HIDDEN" | "DELETED";
export type ListingCondition = "LIKE_NEW" | "GOOD" | "FAIR";
export type ListingMode = "FREE" | "SWAP";

export type ListingCardDTO = {
  id: string;
  title: string;
  category?: ListingCategoryValue;
  materialType?: ListingMaterialTypeValue;
  priceMode?: ListingMode;
  status: ListingStatus;
  condition: ListingCondition | null;
  courseName?: string | null;
  departmentName?: string | null;
  imageUrl?: string | null;
  fileKinds?: ListingFileKindValue[];
  publishedAt?: string | null;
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
  | "title"
  | "category"
  | "materialType"
  | "priceMode"
  | "condition"
  | "courseName"
  | "departmentName"
  | "imageUrl"
  | "fileKinds"
  | "publishedAt"
>;

const publishedDateFormatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeZone: "Europe/Istanbul",
});

function formatPublishedDate(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return publishedDateFormatter.format(parsed);
}

function DigitalFileIcon({ kind }: { kind?: ListingFileKindValue }) {
  switch (kind) {
    case "PDF":
    case "DOCX":
    case "TXT":
      return <FileText className="!h-10 !w-10" strokeWidth={1.5} />;
    case "XLSX":
      return <FileSpreadsheet className="!h-10 !w-10" strokeWidth={1.5} />;
    case "PPTX":
      return <Presentation className="!h-10 !w-10" strokeWidth={1.5} />;
    case "IMAGE":
      return <ImageIcon className="!h-10 !w-10" strokeWidth={1.5} />;
    default:
      return <File className="!h-10 !w-10" strokeWidth={1.5} />;
  }
}

function CategoryPlaceholderIcon({ category }: { category?: ListingCategoryValue }) {
  switch (category) {
    case "NOTES":
      return <NotebookText />;
    case "EQUIPMENT":
      return <Wrench />;
    case "OTHER":
      return <Package />;
    case "DIGITAL":
      return <FileText />;
    case "BOOK":
    default:
      return <BookOpen />;
  }
}

function ListingMedia({
  imageUrl,
  category,
  materialType,
  fileKinds,
}: {
  imageUrl?: string | null;
  category?: ListingCategoryValue;
  materialType?: ListingMaterialTypeValue;
  fileKinds?: ListingFileKindValue[];
}) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (imageUrl && failedUrl !== imageUrl) {
    // The browser requests private image URLs with the viewer's session.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailedUrl(imageUrl)} />;
  }

  if (materialType === "DIGITAL") {
    const primaryKind = fileKinds?.[0];
    return (
      <div className="campus-listing__placeholder" aria-hidden="true">
        <div className="flex flex-col items-center justify-center gap-2 px-3 text-center">
          <DigitalFileIcon kind={primaryKind} />
          <span className="rounded-md bg-white/90 px-2 py-0.5 text-xs font-bold text-[var(--navy)]">
            {primaryKind ? fileKindLabel(primaryKind) : "Dijital kaynak"}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="campus-listing__placeholder" aria-hidden="true">
      <CategoryPlaceholderIcon category={category} />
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
  const isDigital = listing.materialType === "DIGITAL";
  const publishedLabel = formatPublishedDate(listing.publishedAt);
  const uniqueFileKinds = isDigital && listing.fileKinds ? Array.from(new Set(listing.fileKinds)).slice(0, 2) : [];

  return (
    <>
      <div className="campus-listing__media">
        <ListingMedia
          imageUrl={listing.imageUrl}
          category={listing.category}
          materialType={listing.materialType}
          fileKinds={listing.fileKinds}
        />
        {status && status !== "ACTIVE" && (
          <StatusBadge className="campus-listing__status" status={status} />
        )}
        {children}
      </div>
      <div className="campus-listing__content">
        {(listing.category || isDigital) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {listing.category && (
              <span className="text-[0.6875rem] font-bold uppercase tracking-wide text-[var(--navy)]">
                {categoryShortLabel(listing.category)}
              </span>
            )}
            {isDigital && <StatusBadge label="Dijital" tone="neutral" />}
            {uniqueFileKinds.map((kind) => (
              <StatusBadge key={kind} label={kind === "IMAGE" ? "Görsel" : kind} tone="neutral" />
            ))}
          </div>
        )}
        <h3 className="campus-listing__title">{title}</h3>
        {!isDigital && listing.condition && (
          <div>
            <StatusBadge status={listing.condition} />
          </div>
        )}
        {(listing.courseName || listing.departmentName) && (
          <p className="campus-listing__context">
            <GraduationCap size={16} aria-hidden="true" />
            <span>{[listing.courseName, listing.departmentName].filter(Boolean).join(" · ")}</span>
          </p>
        )}
        {publishedLabel && (
          <p className="text-xs text-[var(--muted)]">{publishedLabel}</p>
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
        title={
          <Link href={`/ilan/${encodeURIComponent(listing.id)}`} className="campus-listing__link">
            {listing.title}
          </Link>
        }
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
