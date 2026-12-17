import type { StatusTone } from '@/components/ui';
import type { AuditAction, AuditTargetType } from '@/lib/audit';
import type {
  ContentModerationStatusValue,
  ListingImageRevisionStateValue,
  ModerationTargetValue,
  RemoveContentTargetValue,
  SubmissionDecisionValue,
  SubmissionKindValue,
} from './moderation-contracts';

/**
 * Pure Turkish presentation helpers and labels for the admin moderation UI.
 * Safe to import from both Server and Client Components.
 */

export const MODERATION_TARGET_LABEL: Readonly<Record<ModerationTargetValue, string>> = {
  LISTING: 'İlan',
  FORUM_TOPIC: 'Forum konusu',
};

export const REMOVE_TARGET_LABEL: Readonly<Record<RemoveContentTargetValue, string>> = {
  LISTING: 'İlan',
  FORUM_TOPIC: 'Forum konusu',
  FORUM_POST: 'Forum yanıtı',
};

export const SUBMISSION_KIND_LABEL: Readonly<Record<SubmissionKindValue, string>> = {
  INITIAL: 'İlk gönderim',
  EDIT: 'Düzenleme',
};

export const SUBMISSION_KIND_TONE: Readonly<Record<SubmissionKindValue, StatusTone>> = {
  INITIAL: 'neutral',
  EDIT: 'attention',
};

export const SUBMISSION_DECISION_LABEL: Readonly<Record<SubmissionDecisionValue, string>> = {
  PENDING: 'Bekliyor',
  APPROVED: 'Onaylandı',
  REJECTED: 'Reddedildi',
  SUPERSEDED: 'Güncellendi',
  WITHDRAWN: 'Geri çekildi',
};

export const SUBMISSION_DECISION_TONE: Readonly<Record<SubmissionDecisionValue, StatusTone>> = {
  PENDING: 'attention',
  APPROVED: 'positive',
  REJECTED: 'negative',
  SUPERSEDED: 'neutral',
  WITHDRAWN: 'neutral',
};

export const CONTENT_MODERATION_STATUS_LABEL: Readonly<Record<ContentModerationStatusValue, string>> = {
  DRAFT: 'Taslak',
  PENDING: 'İnceleniyor',
  APPROVED: 'Onaylı',
  REJECTED: 'Reddedildi',
  REMOVED: 'Yayından kaldırıldı',
};

export const IMAGE_REVISION_STATE_LABEL: Readonly<Record<ListingImageRevisionStateValue, string>> = {
  LIVE: 'Yayında',
  PROPOSED: 'Yeni önerilen',
  PROPOSED_DELETE: 'Silinmek istenen',
};

export const IMAGE_REVISION_STATE_TONE: Readonly<Record<ListingImageRevisionStateValue, StatusTone>> = {
  LIVE: 'positive',
  PROPOSED: 'attention',
  PROPOSED_DELETE: 'negative',
};

export const IMAGE_MODERATION_STATUS_LABEL: Readonly<Record<'PENDING' | 'APPROVED' | 'REJECTED', string>> = {
  PENDING: 'Fotoğraf incelemede',
  APPROVED: 'Fotoğraf onaylı',
  REJECTED: 'Fotoğraf reddedildi',
};

export const IMAGE_MODERATION_STATUS_TONE: Readonly<Record<'PENDING' | 'APPROVED' | 'REJECTED', StatusTone>> = {
  PENDING: 'attention',
  APPROVED: 'positive',
  REJECTED: 'negative',
};

export const LISTING_CONDITION_LABEL: Readonly<Record<string, string>> = {
  LIKE_NEW: 'Yeni gibi',
  GOOD: 'İyi durumda',
  FAIR: 'Kullanılmış',
};

export const LISTING_PRICE_MODE_LABEL: Readonly<Record<string, string>> = {
  FREE: 'Karşılıksız',
  SWAP: 'Takas',
  FIXED: 'Sabit',
  NEGOTIABLE: 'Pazarlıklı',
};

export const LISTING_CATEGORY_LABEL: Readonly<Record<string, string>> = {
  BOOK: 'Kitaplar',
  NOTES: 'Ders notları',
  EQUIPMENT: 'Araç gereçler',
  DIGITAL: 'Dijital kaynaklar',
  OTHER: 'Diğer akademik materyaller',
};

export const LISTING_MATERIAL_TYPE_LABEL: Readonly<Record<string, string>> = {
  PHYSICAL: 'Fiziksel materyal',
  DIGITAL: 'Dijital kaynak',
};

export function formatWaitingDuration(waitingMs: number): string {
  const safeMs = Math.max(0, Math.floor(waitingMs));
  const totalMinutes = Math.floor(safeMs / 60_000);
  if (totalMinutes < 1) return '1 dk’dan az';
  if (totalMinutes < 60) return `${totalMinutes} dk`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remainingMinutes > 0 ? `${totalHours} sa ${remainingMinutes} dk` : `${totalHours} sa`;
  }

  const days = Math.floor(totalHours / 24);
  const remainingHours = totalHours % 24;
  return remainingHours > 0 ? `${days} gün ${remainingHours} sa` : `${days} gün`;
}

export function formatDiffValue(field: string, value: string | null): string {
  if (value === null || value === '') return '—';
  if (field === 'condition' && value in LISTING_CONDITION_LABEL) return LISTING_CONDITION_LABEL[value];
  if (field === 'priceMode' && value in LISTING_PRICE_MODE_LABEL) return LISTING_PRICE_MODE_LABEL[value];
  if (field === 'category' && value in LISTING_CATEGORY_LABEL) return LISTING_CATEGORY_LABEL[value];
  if (field === 'materialType' && value in LISTING_MATERIAL_TYPE_LABEL) return LISTING_MATERIAL_TYPE_LABEL[value];
  return value;
}

export const AUDIT_ACTION_LABEL: Readonly<Record<AuditAction, string>> = {
  HIDE_LISTING: 'İlan gizlendi',
  RESTORE_LISTING: 'İlan geri alındı',
  BAN_USER: 'Kullanıcı yasaklandı',
  UNBAN_USER: 'Kullanıcı yasağı kaldırıldı',
  WARN_USER: 'Kullanıcı uyarıldı',
  CHANGE_ROLE: 'Rol değiştirildi',
  DISMISS_REPORT: 'Rapor reddedildi',
  RESOLVE_REPORT: 'Rapor çözüldü',
  VIEW_CONVERSATION: 'Konuşma incelendi',
  HIDE_TOPIC: 'Forum konusu gizlendi',
  LOCK_TOPIC: 'Forum konusu kilitlendi',
  UNLOCK_TOPIC: 'Forum konusu kilidi açıldı',
  PIN_TOPIC: 'Forum konusu sabitlendi',
  HIDE_POST: 'Forum yanıtı gizlendi',
  RESTORE_CONTENT: 'İçerik geri alındı',
  MANAGE_CATEGORY: 'Kategori güncellendi',
  CREATE_CATEGORY: 'Kategori oluşturuldu',
  ASSIGN_REPORT: 'Rapor atandı',
  START_REVIEW: 'Rapor incelemeye alındı',
  RESOLVE_DELETION_REQUEST: 'Silme talebi tamamlandı',
  REJECT_DELETION_REQUEST: 'Silme talebi reddedildi',
  PROMOTE_ROLE_CLI: 'Komut satırından rol atandı',
  APPROVE_IMAGE: 'Fotoğraf onaylandı',
  REJECT_IMAGE: 'Fotoğraf reddedildi',
  APPROVE_LISTING: 'İlan onaylandı',
  REJECT_LISTING: 'İlan reddedildi',
  REMOVE_LISTING: 'İlan yayından kaldırıldı',
  APPROVE_TOPIC: 'Forum konusu onaylandı',
  REJECT_TOPIC: 'Forum konusu reddedildi',
  REMOVE_TOPIC: 'Forum konusu yayından kaldırıldı',
  REMOVE_POST: 'Forum yanıtı yayından kaldırıldı',
  OWNER_DELETE_LISTING: 'İlan sahibi ilanı sildi',
};

export const AUDIT_TARGET_LABEL: Readonly<Record<AuditTargetType, string>> = {
  LISTING: 'İlan',
  CONVERSATION: 'Konuşma',
  USER: 'Kullanıcı',
  FORUM_TOPIC: 'Forum konusu',
  FORUM_POST: 'Forum yanıtı',
  FORUM_CATEGORY: 'Forum kategorisi',
  REPORT: 'Rapor',
  ACCOUNT_DELETION_REQUEST: 'Silme talebi',
  LISTING_IMAGE: 'İlan fotoğrafı',
  PROFILE_PHOTO: 'Profil fotoğrafı',
};

export function labelAuditAction(action: string): string {
  return Object.hasOwn(AUDIT_ACTION_LABEL, action) ? AUDIT_ACTION_LABEL[action as AuditAction] : action;
}

export function labelAuditTarget(targetType: string): string {
  return Object.hasOwn(AUDIT_TARGET_LABEL, targetType)
    ? AUDIT_TARGET_LABEL[targetType as AuditTargetType]
    : targetType;
}
