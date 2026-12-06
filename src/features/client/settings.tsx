'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Ban, Check, LogOut, ShieldCheck } from 'lucide-react';
import { Button, ButtonLink, Card, Input, PageContainer } from '@/components/ui';
import { profileInput } from '@/features/profiles/contracts';
import { AccountDataCard } from './account-data';
import { ClientError, request } from './api';
import { useResource } from './resource';
import type { DepartmentOption, ProfileDTO } from './profile';

type BlockedUserDTO = {
  id: string;
  displayName: string;
};

type BlockListResponse = {
  items: BlockedUserDTO[];
};

export function SettingsWorkspace({
  initialProfile,
  departments,
}: {
  initialProfile: ProfileDTO;
  departments: DepartmentOption[];
}) {
  const router = useRouter();
  const departmentSelectId = useId();
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [departmentId, setDepartmentId] = useState(initialProfile.departmentId ?? '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const {
    data: blocksData,
    error: blocksError,
    loading: blocksLoading,
    refresh: refreshBlocks,
    setData: setBlocksData,
  } = useResource<BlockListResponse>('/api/blocks');
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [blockError, setBlockError] = useState('');
  const [blockNotice, setBlockNotice] = useState('');

  async function handleUnblock(user: BlockedUserDTO) {
    setUnblockingId(user.id);
    setBlockError('');
    setBlockNotice('');
    try {
      await request<{ blocked: boolean }>(`/api/blocks/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });
      setBlocksData((prev) =>
        prev ? { items: prev.items.filter((item) => item.id !== user.id) } : prev,
      );
      setBlockNotice(`${user.displayName} için engel kaldırıldı.`);
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/ayarlar'));
        return;
      }
      setBlockError(
        failure instanceof ClientError
          ? failure.message
          : 'Engel kaldırılamadı. Tekrar dene.',
      );
    } finally {
      setUnblockingId(null);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');

    const parsed = profileInput.safeParse({
      displayName,
      departmentId: departmentId || null,
    });
    if (!parsed.success) {
      setError('Görünen adın 2 ile 60 karakter arasında olmalı ve geçerli karakterler içermelidir.');
      return;
    }

    setSaving(true);
    try {
      const updated = await request<ProfileDTO>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      });
      setDisplayName(updated.displayName);
      setDepartmentId(updated.departmentId ?? '');
      setNotice('Hesap ayarların kaydedildi.');
      router.refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/ayarlar'));
        return;
      }
      setError(failure instanceof ClientError ? failure.message : 'Ayarlar kaydedilemedi. Tekrar dene.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setError('');
    setNotice('');
    try {
      await request('/api/auth/sign-out', {
        method: 'POST',
        body: '{}',
      });
      router.replace('/giris');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ClientError ? failure.message : 'Çıkış yapılamadı. Tekrar dene.');
      setSigningOut(false);
    }
  }

  return (
    <PageContainer size="content" className="py-7 md:py-10">
      <div className="mb-6">
        <ButtonLink href="/profil" variant="ghost">
          <ArrowLeft size={18} aria-hidden="true" />
          Profile dön
        </ButtonLink>
      </div>

      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--forest)]">
          {initialProfile.university.name} · HESAP AYARLARI
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Ayarlar</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Kampüs profilinde görünen adını, bölümünü ve oturumunu yönet.
        </p>
      </div>

      <div className="grid gap-6">
        <Card className="grid gap-5">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">Profil bilgileri</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              İlanlarında ve kampüs içi mesajlaşmada bu bilgiler görünür.
            </p>
          </div>

          <form onSubmit={handleSave} className="grid gap-4">
            <Input
              label="Görünen ad"
              name="displayName"
              required
              minLength={2}
              maxLength={60}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />

            <div className="campus-field">
              <label htmlFor={departmentSelectId} className="campus-field__label">
                Bölüm
              </label>
              <select
                id={departmentSelectId}
                name="departmentId"
                className="campus-input"
                value={departmentId}
                onChange={(event) => setDepartmentId(event.target.value)}
              >
                <option value="">Bölüm seçilmedi</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {error}
              </p>
            )}
            {notice && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-lg border border-green-200 bg-[#eaf3cc] px-4 py-3 text-sm font-semibold text-[#233512]"
              >
                <Check size={18} aria-hidden="true" />
                {notice}
              </p>
            )}

            <div>
              <Button type="submit" disabled={saving}>
                {saving ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}
              </Button>
            </div>
          </form>
        </Card>

        <Card className="grid gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <Ban size={18} aria-hidden="true" className="text-[var(--forest)]" />
              Engellenen kullanıcılar
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Engellediğin kişilerle yeni mesajlaşma ve teklif akışı durur; mevcut sohbet geçmişi korunur.
            </p>
          </div>

          {blockError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {blockError}
            </p>
          )}
          {blockNotice && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-lg border border-green-200 bg-[#eaf3cc] px-4 py-3 text-sm font-semibold text-[#233512]"
            >
              <Check size={18} aria-hidden="true" />
              {blockNotice}
            </p>
          )}

          {blocksError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span>{blocksError.message}</span>
              <Button variant="secondary" size="sm" onClick={() => void refreshBlocks()}>
                Tekrar dene
              </Button>
            </div>
          ) : blocksLoading ? (
            <p role="status" className="text-sm text-[var(--muted)]">
              Engellenen kullanıcılar yükleniyor…
            </p>
          ) : blocksData && blocksData.items.length > 0 ? (
            <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {blocksData.items.map((blockedUser) => (
                <li
                  key={blockedUser.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="font-semibold text-[var(--ink)]">{blockedUser.displayName}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={unblockingId === blockedUser.id}
                    aria-label={`${blockedUser.displayName} engelini kaldır`}
                    onClick={() => void handleUnblock(blockedUser)}
                  >
                    {unblockingId === blockedUser.id ? 'Kaldırılıyor…' : 'Engeli kaldır'}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--muted)]">Henüz engellediğin bir kullanıcı yok.</p>
          )}
        </Card>

        <Card tone="surface" className="grid gap-3">
          <h2 className="text-lg font-extrabold tracking-tight">Kampüs doğrulaması ve gizlilik</h2>
          <p className="flex items-center gap-2 text-sm font-bold text-[var(--forest)]">
            <ShieldCheck size={18} aria-hidden="true" className="shrink-0" />
            Öğrenci e-postası doğrulandı ({initialProfile.university.name})
          </p>
          <p className="text-sm text-[var(--muted)]">
            E-posta adresin hiçbir profilde veya ilanda paylaşılmaz. E-posta doğrulaması aktif öğrencilik garantisi değildir.
          </p>
          <p className="text-xs text-[var(--muted)]">
            Ödeme, teslimat ve garanti bu platformda yapılmaz; anlaşma sonrası kampüste ortak ve kalabalık bir alanda buluşun.
          </p>
        </Card>

        <AccountDataCard />

        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">Oturum</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Bu cihazdaki kampüs oturumunu güvenle kapat.
            </p>
          </div>
          <Button variant="secondary" onClick={handleSignOut} disabled={signingOut}>
            <LogOut size={18} aria-hidden="true" />
            {signingOut ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
          </Button>
        </Card>
      </div>
    </PageContainer>
  );
}
