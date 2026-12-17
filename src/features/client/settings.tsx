'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Ban, Check, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { Button, ButtonLink, Card, Input, PageContainer } from '@/components/ui';
import { password as passwordPolicy } from '@/features/auth/policy';
import {
  CLASS_YEARS,
  classYearLabel,
  profileInput,
  type StudentStatusValue,
} from '@/features/profiles/contracts';
import { AccountDataCard } from './account-data';
import { ClientError, request, type FieldErrors } from './api';
import { useResource } from './resource';
import type { DepartmentOption, ProfileDTO } from './profile';

type BlockedUserDTO = {
  id: string;
  displayName: string;
};

type BlockListResponse = {
  items: BlockedUserDTO[];
};

type FormFieldErrors = Record<string, string | undefined>;

function firstFieldErrors(raw?: FieldErrors): FormFieldErrors {
  if (!raw) return {};
  const next: FormFieldErrors = {};
  for (const [key, messages] of Object.entries(raw)) {
    const first = messages?.find((message) => typeof message === 'string' && message.trim().length > 0);
    if (first) next[key] = first;
  }
  return next;
}

function mapProfileClientError(failure: ClientError): { summary: string; fields: FormFieldErrors } {
  const fields = firstFieldErrors(failure.fieldErrors);
  if (Object.keys(fields).length > 0) {
    return { summary: Object.values(fields)[0] ?? failure.message, fields };
  }
  if (failure.code === 'INVALID_DEPARTMENT') {
    return { summary: failure.message, fields: { departmentId: failure.message } };
  }
  if (failure.code === 'INVALID_CLASS_YEAR') {
    return { summary: failure.message, fields: { classYear: failure.message } };
  }
  return { summary: failure.message, fields: {} };
}

export function SettingsWorkspace({
  initialProfile,
  departments,
  hasPassword: initialHasPassword,
}: {
  initialProfile: ProfileDTO;
  departments: DepartmentOption[];
  hasPassword: boolean;
}) {
  const router = useRouter();
  const departmentSelectId = useId();
  const departmentErrorId = `${departmentSelectId}-error`;
  const studentStatusSelectId = useId();
  const studentStatusErrorId = `${studentStatusSelectId}-error`;
  const classYearSelectId = useId();
  const classYearErrorId = `${classYearSelectId}-error`;
  const bioTextareaId = useId();
  const bioErrorId = `${bioTextareaId}-error`;
  const revokeOtherSessionsId = useId();

  const [savedDepartmentId, setSavedDepartmentId] = useState(initialProfile.departmentId);
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [departmentId, setDepartmentId] = useState(
    departments.some((d) => d.id === initialProfile.departmentId)
      ? (initialProfile.departmentId ?? '')
      : '',
  );
  const [studentStatus, setStudentStatus] = useState<StudentStatusValue | ''>(
    initialProfile.studentStatus ?? '',
  );
  const [classYear, setClassYear] = useState(
    initialProfile.classYear ? String(initialProfile.classYear) : '',
  );
  const [bio, setBio] = useState(initialProfile.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [notice, setNotice] = useState('');

  function clearFieldError(field: string) {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  const [hasPassword, setHasPassword] = useState(initialHasPassword);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordNotice, setPasswordNotice] = useState('');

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
    setFieldErrors({});
    setNotice('');

    const hasLegacyDepartment = Boolean(
      savedDepartmentId && !departments.some((d) => d.id === savedDepartmentId),
    );
    const parsed = profileInput.safeParse({
      displayName,
      ...(hasLegacyDepartment && !departmentId ? {} : { departmentId: departmentId || null }),
      studentStatus: studentStatus || null,
      classYear: studentStatus === 'STUDENT' && classYear ? Number(classYear) : null,
      bio: bio.trim() ? bio : null,
    });
    if (!parsed.success) {
      const nextFields = firstFieldErrors(parsed.error.flatten().fieldErrors);
      setFieldErrors(nextFields);
      setError(
        Object.values(nextFields)[0] ??
          parsed.error.issues[0]?.message ??
          'Lütfen işaretli alanları kontrol et.',
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await request<ProfileDTO>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      });
      setSavedDepartmentId(updated.departmentId);
      setDisplayName(updated.displayName);
      setDepartmentId(
        departments.some((d) => d.id === updated.departmentId) ? (updated.departmentId ?? '') : '',
      );
      setStudentStatus(updated.studentStatus ?? '');
      setClassYear(updated.classYear ? String(updated.classYear) : '');
      setBio(updated.bio ?? '');
      setNotice('Hesap ayarların kaydedildi.');
      router.refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/ayarlar'));
        return;
      }
      if (failure instanceof ClientError) {
        const mapped = mapProfileClientError(failure);
        setFieldErrors(mapped.fields);
        setError(mapped.summary);
      } else {
        setError('Ayarlar kaydedilemedi. Tekrar dene.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError('');
    setPasswordNotice('');

    if (!passwordPolicy.safeParse(newPassword).success) {
      setPasswordError('Yeni şifren en az 10 karakter olmalı.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Yeni şifreler eşleşmiyor.');
      return;
    }

    if (hasPassword) {
      if (!currentPassword) {
        setPasswordError('Mevcut şifreni gir.');
        return;
      }
      if (currentPassword === newPassword) {
        setPasswordError('Yeni şifren mevcut şifrenden farklı olmalı.');
        return;
      }
    }

    setPasswordSaving(true);
    try {
      if (hasPassword) {
        await request<{ success: boolean }>('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword,
            newPassword,
            revokeOtherSessions,
          }),
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordNotice(
          revokeOtherSessions
            ? 'Şifren güncellendi ve diğer cihazlardaki oturumların kapatıldı.'
            : 'Şifren güncellendi.',
        );
      } else {
        await request<{ success: boolean }>('/api/auth/set-password', {
          method: 'POST',
          body: JSON.stringify({ newPassword }),
        });
        setHasPassword(true);
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordNotice('Şifren oluşturuldu. Artık e-posta ve şifrenle giriş yapabilirsin.');
      }
      router.refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/ayarlar'));
        return;
      }
      setPasswordError(
        failure instanceof ClientError ? failure.message : 'Şifre güncellenemedi. Tekrar dene.',
      );
    } finally {
      setPasswordSaving(false);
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
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">
          {initialProfile.university.name} · HESAP AYARLARI
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Ayarlar</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Kampüs profilinde görünen bilgilerini, şifreni, gizliliğini ve oturumunu yönet.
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

          <form onSubmit={handleSave} noValidate className="grid gap-4">
            <Input
              label="Görünen ad"
              name="displayName"
              required
              minLength={2}
              maxLength={60}
              value={displayName}
              error={fieldErrors.displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                clearFieldError('displayName');
              }}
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
                aria-invalid={fieldErrors.departmentId ? true : undefined}
                aria-describedby={fieldErrors.departmentId ? departmentErrorId : undefined}
                onChange={(event) => {
                  setDepartmentId(event.target.value);
                  clearFieldError('departmentId');
                }}
              >
                <option value="">Bölümünü seç</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
              {fieldErrors.departmentId && (
                <div id={departmentErrorId} className="campus-field__error">
                  {fieldErrors.departmentId}
                </div>
              )}
            </div>

            <div className="campus-field">
              <label htmlFor={studentStatusSelectId} className="campus-field__label">
                Öğrenci / Mezun durumu
              </label>
              <select
                id={studentStatusSelectId}
                name="studentStatus"
                className="campus-input"
                value={studentStatus}
                aria-invalid={fieldErrors.studentStatus ? true : undefined}
                aria-describedby={fieldErrors.studentStatus ? studentStatusErrorId : undefined}
                onChange={(event) => {
                  const next = event.target.value as StudentStatusValue | '';
                  setStudentStatus(next);
                  clearFieldError('studentStatus');
                  if (next !== 'STUDENT') {
                    setClassYear('');
                    clearFieldError('classYear');
                  }
                }}
              >
                <option value="">Belirtilmedi</option>
                <option value="STUDENT">Öğrenci</option>
                <option value="GRADUATE">Mezun</option>
              </select>
              {fieldErrors.studentStatus && (
                <div id={studentStatusErrorId} className="campus-field__error">
                  {fieldErrors.studentStatus}
                </div>
              )}
            </div>

            {studentStatus === 'STUDENT' && (
              <div className="campus-field">
                <label htmlFor={classYearSelectId} className="campus-field__label">
                  Sınıf
                </label>
                <select
                  id={classYearSelectId}
                  name="classYear"
                  className="campus-input"
                  value={classYear}
                  aria-invalid={fieldErrors.classYear ? true : undefined}
                  aria-describedby={fieldErrors.classYear ? classYearErrorId : undefined}
                  onChange={(event) => {
                    setClassYear(event.target.value);
                    clearFieldError('classYear');
                  }}
                >
                  <option value="">Seçilmedi</option>
                  {CLASS_YEARS.map((year) => (
                    <option key={year} value={String(year)}>
                      {classYearLabel(year)}
                    </option>
                  ))}
                </select>
                {fieldErrors.classYear && (
                  <div id={classYearErrorId} className="campus-field__error">
                    {fieldErrors.classYear}
                  </div>
                )}
              </div>
            )}

            <div className="campus-field">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={bioTextareaId} className="campus-field__label">
                  Kısa biyografi (isteğe bağlı)
                </label>
                <span className="text-xs font-medium text-[var(--muted)]" aria-live="polite">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                id={bioTextareaId}
                name="bio"
                className="campus-input"
                rows={3}
                maxLength={280}
                placeholder="İlgi alanlarını, projelerini veya paylaşmak istediğin akademik alanları kısaca yazabilirsin."
                value={bio}
                aria-invalid={fieldErrors.bio ? true : undefined}
                aria-describedby={fieldErrors.bio ? bioErrorId : undefined}
                onChange={(event) => {
                  setBio(event.target.value);
                  clearFieldError('bio');
                }}
              />
              {fieldErrors.bio && (
                <div id={bioErrorId} className="campus-field__error">
                  {fieldErrors.bio}
                </div>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {error}
              </p>
            )}
            {notice && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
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

        <Card className="grid gap-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <KeyRound size={18} aria-hidden="true" className="text-[var(--navy)]" />
              Şifre ve güvenlik
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {hasPassword
                ? 'Giriş şifreni güncelle. İstersen diğer cihazlardaki açık oturumları da tek seferde kapatabilirsin.'
                : 'Henüz şifre oluşturmadın. En az 10 karakterlik bir giriş şifresi belirleyebilirsin.'}
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="grid gap-4">
            {hasPassword && (
              <Input
                label="Mevcut şifre"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            )}

            <Input
              label="Yeni şifre"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              maxLength={128}
              hint="En az 10 karakter olmalı."
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />

            <Input
              label="Yeni şifre tekrar"
              name="confirmNewPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              maxLength={128}
              value={confirmNewPassword}
              onChange={(event) => setConfirmNewPassword(event.target.value)}
            />

            {hasPassword && (
              <label
                htmlFor={revokeOtherSessionsId}
                className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-[var(--ink)]"
              >
                <input
                  id={revokeOtherSessionsId}
                  type="checkbox"
                  checked={revokeOtherSessions}
                  onChange={(event) => setRevokeOtherSessions(event.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[var(--navy)]"
                />
                <span>Diğer cihazlardaki oturumları kapat</span>
              </label>
            )}

            {passwordError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {passwordError}
              </p>
            )}
            {passwordNotice && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
              >
                <Check size={18} aria-hidden="true" />
                {passwordNotice}
              </p>
            )}

            <div>
              <Button type="submit" disabled={passwordSaving}>
                {passwordSaving
                  ? 'Kaydediliyor…'
                  : hasPassword
                    ? 'Şifreyi güncelle'
                    : 'Şifre oluştur'}
              </Button>
            </div>
          </form>
        </Card>

        <Card className="grid gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <Ban size={18} aria-hidden="true" className="text-[var(--navy)]" />
              Engellenen kullanıcılar
            </h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Engellediğin kişilerle yeni mesajlaşma ve talepler durur; mevcut sohbet geçmişi korunur.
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
              className="flex items-center gap-2 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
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
          <p className="flex items-center gap-2 text-sm font-bold text-[var(--navy)]">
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
