'use client';

import { AVATAR_INFO, AVATARS, avatarInfo, type AvatarKey } from '@/features/profiles/identity';

/** Animal avatar in place of a profile photo (ADR-013). */
export function AvatarBadge({ value, photoUrl, size = 'md' }: { value?: string | null; photoUrl?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const info = avatarInfo(value);
  const box = size === 'sm' ? 'h-9 w-9 text-lg' : size === 'lg' ? 'h-16 w-16 text-4xl' : 'h-14 w-14 text-3xl';
  if (photoUrl) return (
    // Same-origin, session-authorized photo endpoint; never an arbitrary user URL.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt="Profil fotoğrafı" className={`shrink-0 rounded-2xl object-cover ${box}`} />
  );
  return (
    <span
      role="img"
      aria-label={`${info.label} avatarı`}
      className={`grid shrink-0 place-items-center rounded-2xl bg-[var(--navy-soft)] ${box}`}
    >
      {info.emoji}
    </span>
  );
}

export function AvatarPicker({ value, onChange }: { value: AvatarKey; onChange: (value: AvatarKey) => void }) {
  return (
    <fieldset className="campus-field">
      <legend className="campus-field__label">Avatarını seç</legend>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {AVATARS.map((key) => (
          <label
            key={key}
            className="flex min-h-11 cursor-pointer flex-col items-center gap-1 rounded-xl border border-[var(--border)] p-2 text-xs has-[:checked]:border-[var(--navy)] has-[:checked]:bg-[var(--support-soft)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2"
          >
            <input
              type="radio"
              name="avatar"
              value={key}
              checked={value === key}
              onChange={() => onChange(key)}
              className="sr-only"
            />
            <span aria-hidden="true" className="text-2xl">{AVATAR_INFO[key].emoji}</span>
            {AVATAR_INFO[key].label}
          </label>
        ))}
      </div>
      <p className="campus-field__hint">Fotoğraf yüklemezsen veya fotoğrafın onay bekliyorsa bu avatar görünür.</p>
    </fieldset>
  );
}
