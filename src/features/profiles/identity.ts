/**
 * Kampüs360 identity rules (ADR-013): members never see each other's real names or photos.
 * Shared by server and client code, so no server-only imports here.
 */

export const AVATARS = ['CAT', 'DOG', 'PENGUIN', 'FOX', 'OWL', 'RABBIT', 'BEAR', 'PANDA'] as const;
export type AvatarKey = (typeof AVATARS)[number];

export const AVATAR_INFO: Record<AvatarKey, { emoji: string; label: string }> = {
  CAT: { emoji: '🐱', label: 'Kedi' },
  DOG: { emoji: '🐶', label: 'Köpek' },
  PENGUIN: { emoji: '🐧', label: 'Penguen' },
  FOX: { emoji: '🦊', label: 'Tilki' },
  OWL: { emoji: '🦉', label: 'Baykuş' },
  RABBIT: { emoji: '🐰', label: 'Tavşan' },
  BEAR: { emoji: '🐻', label: 'Ayı' },
  PANDA: { emoji: '🐼', label: 'Panda' },
};

export function avatarInfo(key: string | null | undefined) {
  return AVATAR_INFO[(AVATARS as readonly string[]).includes(key ?? '') ? (key as AvatarKey) : 'CAT'];
}

const MASK = '****';

/**
 * "Mehmet Oruç" -> "M**** O****". Every word keeps only its first letter (Turkish upper case) and a fixed
 * four-star tail, so the length of the real name is not revealed either. Already masked input is stable.
 */
export function maskDisplayName(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => Array.from(word)[0].toLocaleUpperCase('tr-TR') + MASK)
    .join(' ');
}
