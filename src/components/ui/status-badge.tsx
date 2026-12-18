export type StatusTone = "neutral" | "positive" | "attention" | "negative";

const statuses: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: "Taslak", tone: "neutral" },
  ACTIVE: { label: "Yayında", tone: "positive" },
  RESERVED: { label: "Teslim sürecinde", tone: "attention" },
  SOLD: { label: "Tamamlandı", tone: "neutral" },
  ARCHIVED: { label: "Arşivlendi", tone: "neutral" },
  HIDDEN: { label: "Gizlendi", tone: "negative" },
  DELETED: { label: "Silindi", tone: "negative" },
  LIKE_NEW: { label: "Yeni gibi", tone: "positive" },
  GOOD: { label: "İyi durumda", tone: "neutral" },
  FAIR: { label: "Kullanılmış", tone: "neutral" },
  PENDING: { label: "Yanıt bekliyor", tone: "attention" },
  ACCEPTED: { label: "Kabul edildi", tone: "positive" },
  REJECTED: { label: "Reddedildi", tone: "negative" },
  WITHDRAWN: { label: "Geri çekildi", tone: "neutral" },
  SUPERSEDED: { label: "Güncellendi", tone: "neutral" },
  CANCELED: { label: "İptal edildi", tone: "neutral" },
};

export type StatusBadgeProps = {
  status?: string;
  label?: string;
  tone?: StatusTone;
  className?: string;
};

export function StatusBadge({ status, label, tone, className }: StatusBadgeProps) {
  const definition = status && Object.hasOwn(statuses, status) ? statuses[status] : undefined;
  const text = label ?? definition?.label ?? status;
  const color = tone ?? definition?.tone ?? "neutral";

  if (!text) return null;

  return (
    <span className={["campus-badge", `campus-badge--${color}`, className].filter(Boolean).join(" ")}>
      {text}
    </span>
  );
}
