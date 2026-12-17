'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ExternalLink,
  GraduationCap,
  Heart,
  Inbox,
  ListChecks,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  AsyncState,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Input,
  PageContainer,
  StatusBadge,
  type StatusTone,
} from '@/components/ui';
import { ListingGrid, type ListingCardDTO } from '@/components/listing-card';
import { password as passwordPolicy } from '@/features/auth/policy';
import type { ForumTopicDTO, ForumTopicSummaryDTO } from '@/features/forum/contracts';
import {
  CLASS_YEARS,
  classYearLabel,
  profileInput,
  studentStatusLabel,
  type StudentStatusValue,
} from '@/features/profiles/contracts';
import { maskDisplayName, type AvatarKey } from '@/features/profiles/identity';
import { ProfilePhotoEditor } from './profile-photo';
import { AvatarBadge, AvatarPicker } from './avatar';
import { ClientError, request, type FieldErrors } from './api';
import { useResource } from './resource';

export type ProfileDTO = {
  displayName: string;
  avatar: AvatarKey;
  photoId?: string | null;
  photoStatus?: string;
  departmentId: string | null;
  department: { name: string } | null;
  university: { name: string };
  studentStatus: StudentStatusValue | null;
  classYear: number | null;
  bio: string | null;
  createdAt: string;
  completedSharesCount: number;
};

export type DepartmentOption = {
  id: string;
  name: string;
};

export type PublicProfileDTO = {
  userId: string;
  displayName: string;
  avatar: string;
  photoUrl?: string | null;
  universityName: string;
  departmentName: string | null;
  studentStatus: StudentStatusValue | null;
  classYear: number | null;
  bio: string | null;
  createdAt: string;
  completedSharesCount: number;
  isSelf: boolean;
  isBlocked: boolean;
  activeListings: ListingCardDTO[];
};

type OwnListingsPage = {
  items: ListingCardDTO[];
  nextCursor: string | null;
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

export function ProfileOnboardingForm({
  departments,
  nextPath,
  onCreated,
  needsPassword = true,
}: {
  departments: DepartmentOption[];
  nextPath: string;
  onCreated?: (profile: ProfileDTO) => void;
  needsPassword?: boolean;
}) {
  const router = useRouter();
  const departmentSelectId = useId();
  const departmentHintId = `${departmentSelectId}-hint`;
  const departmentErrorId = `${departmentSelectId}-error`;
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('CAT');
  const [departmentId, setDepartmentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});

  function clearFieldError(field: string) {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldErrors({});

    const nextFieldErrors: FormFieldErrors = {};
    if (needsPassword && !passwordSaved) {
      if (!passwordPolicy.safeParse(password).success) {
        nextFieldErrors.password = 'Şifre en az 10 karakter olmalı.';
      }
      if (password !== repeatPassword) {
        nextFieldErrors.passwordConfirmation = 'Şifreler eşleşmiyor.';
      }
    }

    const parsed = profileInput.safeParse({
      displayName,
      avatar,
      departmentId: departmentId || null,
    });
    if (!parsed.success) {
      Object.assign(nextFieldErrors, firstFieldErrors(parsed.error.flatten().fieldErrors));
    }

    if (Object.keys(nextFieldErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextFieldErrors);
      setError(
        Object.values(nextFieldErrors)[0] ??
          'Lütfen işaretli alanları kontrol et.',
      );
      return;
    }

    setBusy(true);
    try {
      if (needsPassword && !passwordSaved) {
        try { await request('/api/auth/set-password', { method: 'POST', body: JSON.stringify({ newPassword: password }) }); }
        catch (e) { if (!(e instanceof ClientError && e.code === 'PASSWORD_EXISTS')) throw e; }
        setPasswordSaved(true); setPassword(''); setRepeatPassword('');
      }
      const created = await request<ProfileDTO>('/api/profile', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      if (onCreated) {
        onCreated(created);
        router.refresh();
      } else {
        router.replace(nextPath);
        router.refresh();
      }
    } catch (failure) {
      if (failure instanceof ClientError) {
        if (failure.status === 401) {
          router.replace('/giris?next=' + encodeURIComponent(nextPath));
          return;
        }
        if (failure.status === 409 && failure.code === 'PROFILE_EXISTS') {
          router.replace(nextPath);
          router.refresh();
          return;
        }
        const mapped = mapProfileClientError(failure);
        setFieldErrors(mapped.fields);
        setError(mapped.summary);
      } else {
        setError('Bağlantını kontrol edip tekrar dene.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-[var(--navy)]">
          <ShieldCheck size={18} aria-hidden="true" />
          Öğrenci e-postası doğrulandı
        </p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          E-posta adresin diğer üyelere hiçbir zaman gösterilmez. E-posta doğrulaması aktif öğrencilik garantisi değildir.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="grid gap-4">
        {needsPassword && !passwordSaved && <>
          <Input
            label="Şifre"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            value={password}
            error={fieldErrors.password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearFieldError('password');
            }}
            hint="En az 10 karakter. Sonraki girişlerde bu şifreyi kullanacaksın."
          />
          <Input
            label="Şifre tekrar"
            name="passwordConfirmation"
            type="password"
            autoComplete="new-password"
            required
            value={repeatPassword}
            error={fieldErrors.passwordConfirmation}
            onChange={(e) => {
              setRepeatPassword(e.target.value);
              clearFieldError('passwordConfirmation');
            }}
          />
        </>}
        <Input
          label="Adın ve soyadın"
          name="displayName"
          required
          minLength={2}
          maxLength={60}
          autoComplete="name"
          placeholder="Örn. Deniz Kaya"
          hint={`Adın kimseye açık yazılmaz ve kaydedilmez. Diğer öğrenciler seni ${maskDisplayName(displayName) || 'D**** K****'} olarak görür.`}
          value={displayName}
          error={fieldErrors.displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
            clearFieldError('displayName');
          }}
        />

        <div className="grid gap-1">
          <AvatarPicker
            value={avatar}
            onChange={(nextAvatar) => {
              setAvatar(nextAvatar);
              clearFieldError('avatar');
            }}
          />
          {fieldErrors.avatar && <div className="campus-field__error">{fieldErrors.avatar}</div>}
        </div>

        <div className="campus-field">
          <label htmlFor={departmentSelectId} className="campus-field__label">
            Bölüm (isteğe bağlı)
          </label>
          <select
            id={departmentSelectId}
            name="departmentId"
            className="campus-input"
            value={departmentId}
            aria-invalid={fieldErrors.departmentId ? true : undefined}
            aria-describedby={
              [departmentHintId, fieldErrors.departmentId ? departmentErrorId : null]
                .filter(Boolean)
                .join(' ') || undefined
            }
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
          <p id={departmentHintId} className="campus-field__hint">
            Bölümünü daha sonra profilinden veya ayarlardan değiştirebilirsin.
          </p>
          {fieldErrors.departmentId && (
            <div id={departmentErrorId} className="campus-field__error">
              {fieldErrors.departmentId}
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </p>
        )}

        <Button type="submit" disabled={busy} size="lg">
          {busy ? 'Profil oluşturuluyor…' : 'Profilimi oluştur ve devam et'}
        </Button>
      </form>
    </div>
  );
}

function topicModerationBadge(topic: ForumTopicSummaryDTO): { label: string; tone: StatusTone } {
  if (topic.moderationStatus === 'PENDING') return { label: 'İnceleniyor', tone: 'attention' };
  if (topic.moderationStatus === 'REJECTED') return { label: 'Reddedildi', tone: 'negative' };
  if (topic.moderationStatus === 'REMOVED' || topic.status === 'HIDDEN') {
    return { label: 'Yayından kaldırıldı', tone: 'negative' };
  }
  return { label: 'Yayında', tone: 'positive' };
}

function formatTopicDate(iso: string): string {
  return new Date(iso).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatMemberSince(iso: string): string {
  return new Date(iso).toLocaleDateString('tr-TR', {
    month: 'long',
    year: 'numeric',
  });
}

export function ProfileWorkspace({
  initialProfile,
  initialTopics = [],
  departments,
  userId,
  isModerator = false,
}: {
  initialProfile: ProfileDTO | null;
  initialTopics?: ForumTopicSummaryDTO[];
  departments: DepartmentOption[];
  userId: string;
  isModerator?: boolean;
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
  const [profile, setProfile] = useState<ProfileDTO | null>(initialProfile);
  const [topics, setTopics] = useState<ForumTopicSummaryDTO[]>(initialTopics);
  const [resubmittingTopicId, setResubmittingTopicId] = useState<string | null>(null);
  const [topicError, setTopicError] = useState('');
  const [topicNotice, setTopicNotice] = useState('');
  const [displayName, setDisplayName] = useState(initialProfile?.displayName ?? '');
  const [avatar, setAvatar] = useState<AvatarKey>(initialProfile?.avatar ?? 'CAT');
  const [departmentId, setDepartmentId] = useState(
    departments.some((d) => d.id === initialProfile?.departmentId)
      ? (initialProfile?.departmentId ?? '')
      : '',
  );
  const [studentStatus, setStudentStatus] = useState<StudentStatusValue | ''>(
    initialProfile?.studentStatus ?? '',
  );
  const [classYear, setClassYear] = useState(
    initialProfile?.classYear ? String(initialProfile.classYear) : '',
  );
  const [bio, setBio] = useState(initialProfile?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [notice, setNotice] = useState('');

  const listingsResource = useResource<OwnListingsPage>(profile ? '/api/me/listings?limit=4' : null);

  function clearFieldError(field: string) {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  useEffect(() => {
    if (listingsResource.error?.status === 401) {
      router.replace('/giris?next=' + encodeURIComponent('/profil'));
    }
  }, [listingsResource.error, router]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setNotice('');

    const hasLegacyDepartment = Boolean(
      profile?.departmentId && !departments.some((d) => d.id === profile.departmentId),
    );
    const parsed = profileInput.safeParse({
      displayName,
      avatar,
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
      setProfile(updated);
      setDisplayName(updated.displayName);
      setAvatar(updated.avatar);
      setDepartmentId(
        departments.some((d) => d.id === updated.departmentId) ? (updated.departmentId ?? '') : '',
      );
      setStudentStatus(updated.studentStatus ?? '');
      setClassYear(updated.classYear ? String(updated.classYear) : '');
      setBio(updated.bio ?? '');
      setNotice('Profil bilgilerin güncellendi.');
      router.refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil'));
        return;
      }
      if (failure instanceof ClientError) {
        const mapped = mapProfileClientError(failure);
        setFieldErrors(mapped.fields);
        setError(mapped.summary);
      } else {
        setError('Profil güncellenemedi. Tekrar dene.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleResubmitTopic(topicId: string) {
    setResubmittingTopicId(topicId);
    setTopicError('');
    setTopicNotice('');
    try {
      const updated = await request<ForumTopicDTO>(
        `/api/forum/topics/${encodeURIComponent(topicId)}/submit`,
        { method: 'POST' },
      );
      setTopics((prev) =>
        prev.map((item) =>
          item.id === topicId
            ? {
                ...item,
                moderationStatus: 'PENDING',
                rejectionReason: null,
                submittedAt: updated.submittedAt ?? new Date().toISOString(),
              }
            : item,
        ),
      );
      setTopicNotice('Konun yeniden incelemeye gönderildi.');
      router.refresh();
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent('/profil'));
        return;
      }
      setTopicError(
        failure instanceof ClientError ? failure.message : 'Konu yeniden gönderilemedi. Tekrar dene.',
      );
    } finally {
      setResubmittingTopicId(null);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setError('');
    try {
      await request('/api/auth/sign-out', { method: 'POST', body: '{}' });
      router.replace('/giris');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ClientError ? failure.message : 'Çıkış yapılamadı. Tekrar dene.');
      setSigningOut(false);
    }
  }

  if (!profile) {
    return (
      <PageContainer size="narrow" className="py-8 sm:py-14">
        <Card className="mx-auto grid max-w-lg gap-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">
              İLK ADIM · PROFİLİNİ TAMAMLA
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Kampüs profilini oluştur</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              İlan paylaşmak ve kampüs içi mesajlaşmak için profilini oluştur. Adın gizli kalır, bir avatar seçersin.
            </p>
          </div>
          <ProfileOnboardingForm
            departments={departments}
            nextPath="/profil"
            onCreated={(created) => {
              setProfile(created);
              setDisplayName(created.displayName);
              setAvatar(created.avatar);
              setDepartmentId(created.departmentId ?? '');
              setStudentStatus(created.studentStatus ?? '');
              setClassYear(created.classYear ? String(created.classYear) : '');
              setBio(created.bio ?? '');
            }}
          />
        </Card>
      </PageContainer>
    );
  }

  const statusText = studentStatusLabel(profile.studentStatus, profile.classYear);
  const profileMenuItemClass =
    'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--navy-soft)] hover:text-[var(--navy)]';

  return (
    <PageContainer className="py-7 md:py-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">
            {profile.university.name} · HESABIM
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Profilim</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/ilan/yeni">
            <Plus size={18} aria-hidden="true" />
            İlan paylaş
          </ButtonLink>
        </div>
      </div>

      <nav
        aria-label="Profil menüsü"
        className="mb-7 flex flex-wrap gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
      >
        <Link href="/profil/ilanlarim" className={profileMenuItemClass}>
          <ListChecks size={17} aria-hidden="true" className="text-[var(--navy)]" />
          İlanlarım
        </Link>
        <Link href="/profil/talepler" className={profileMenuItemClass}>
          <Inbox size={17} aria-hidden="true" className="text-[var(--navy)]" />
          Taleplerim
        </Link>
        <Link href="/kaydedilenler" className={profileMenuItemClass}>
          <Heart size={17} aria-hidden="true" className="text-[var(--navy)]" />
          Favorilerim
        </Link>
        <a href="#forum-paylasimlarim" className={profileMenuItemClass}>
          <MessageSquare size={17} aria-hidden="true" className="text-[var(--navy)]" />
          Forum paylaşımlarım
        </a>
        <a href="#profil-duzenle" className={profileMenuItemClass}>
          <Pencil size={17} aria-hidden="true" className="text-[var(--navy)]" />
          Profili düzenle
        </a>
        <Link href="/ayarlar" className={profileMenuItemClass}>
          <Settings size={17} aria-hidden="true" className="text-[var(--navy)]" />
          Ayarlar
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className={`${profileMenuItemClass} cursor-pointer disabled:opacity-60`}
        >
          <LogOut size={17} aria-hidden="true" className="text-[var(--navy)]" />
          {signingOut ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
        </button>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          <Card className="grid gap-5">
            <div className="flex items-start gap-4">
              <AvatarBadge value={profile.avatar} photoUrl={profile.photoId ? `/api/profiles/${userId}/photo?v=${profile.photoId}` : null} />
              <div className="min-w-0">
                <h2 className="break-words text-xl font-extrabold tracking-tight">{profile.displayName}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted)]">
                  <GraduationCap size={16} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />
                  <span className="break-words">{profile.department?.name ?? 'Bölüm belirtilmedi'}</span>
                </p>
                {statusText && (
                  <p className="mt-1.5">
                    <StatusBadge label={statusText} tone="neutral" />
                  </p>
                )}
              </div>
            </div>

            {profile.bio && (
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-[var(--ink)]">
                {profile.bio}
              </p>
            )}

            <dl className="grid gap-2 border-t border-[var(--border)] pt-4 text-sm text-[var(--muted)]">
              <div className="flex items-center gap-2">
                <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />
                <dt className="sr-only">Katılım tarihi</dt>
                <dd>Katılım: {formatMemberSince(profile.createdAt)}</dd>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} aria-hidden="true" className="shrink-0 text-[var(--navy)]" />
                <dt className="sr-only">Tamamlanan paylaşım sayısı</dt>
                <dd>{profile.completedSharesCount} tamamlanan paylaşım</dd>
              </div>
            </dl>

            <div className="rounded-xl bg-[var(--surface)] p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-[var(--navy)]">
                <ShieldCheck size={18} aria-hidden="true" className="shrink-0" />
                Öğrenci e-postası doğrulandı
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                E-posta doğrulaması aktif öğrencilik garantisi değildir.
              </p>
            </div>

            <div className="grid gap-2 border-t border-[var(--border)] pt-4">
              <ButtonLink href={`/profil/${encodeURIComponent(userId)}`} variant="secondary">
                <ExternalLink size={17} aria-hidden="true" />
                Herkese açık profilimi gör
              </ButtonLink>
              {isModerator && (
                <ButtonLink href="/yonetim" variant="navy">
                  <ShieldAlert size={17} aria-hidden="true" />
                  Yönetim paneli
                </ButtonLink>
              )}
            </div>
          </Card>

          <Card className="grid gap-4"><ProfilePhotoEditor userId={userId} avatar={profile.avatar} photoId={profile.photoId} photoStatus={profile.photoStatus} onUpdated={(photoId, photoStatus) => setProfile({ ...profile, photoId, photoStatus })} /></Card>
          <Card id="profil-duzenle" className="grid scroll-mt-24 gap-4">
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">Profil bilgilerini düzenle</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Değişikliklerin ilanlarında ve kampüs profilinde hemen görünür.
              </p>
            </div>

            <form onSubmit={handleSave} noValidate className="grid gap-4">
              <Input
                label="Adın"
                name="displayName"
                required
                minLength={2}
                maxLength={60}
                hint={`Yeni adını yazarsan da yalnızca ${maskDisplayName(displayName) || 'baş harfler'} olarak görünür; tam adın kaydedilmez.`}
                value={displayName}
                error={fieldErrors.displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  clearFieldError('displayName');
                }}
              />

              <div className="grid gap-1">
                <AvatarPicker
                  value={avatar}
                  onChange={(nextAvatar) => {
                    setAvatar(nextAvatar);
                    clearFieldError('avatar');
                  }}
                />
                {fieldErrors.avatar && <div className="campus-field__error">{fieldErrors.avatar}</div>}
              </div>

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

              <Button type="submit" disabled={saving}>
                {saving ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}
              </Button>
            </form>
          </Card>
        </div>

        <div className="grid content-start gap-8">
          <section aria-labelledby="profil-ilanlarim-baslik" className="grid content-start gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="profil-ilanlarim-baslik" className="text-2xl font-extrabold tracking-tight">
                  Son ilanlarım
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Taslak, onay bekleyen, yayında veya teslim sürecindeki ilanlarını yönet.
                </p>
              </div>
              <Link
                href="/profil/ilanlarim"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--navy)] hover:underline"
              >
                Tüm ilanları yönet
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            {listingsResource.error ? (
              <AsyncState
                status={listingsResource.error.status === 0 ? 'offline' : 'error'}
                title={
                  listingsResource.error.status === 401
                    ? 'Giriş yapman gerekiyor'
                    : 'İlanların yüklenemedi'
                }
                description={listingsResource.error.message}
                action={
                  listingsResource.error.status === 401 ? (
                    <ButtonLink href="/giris?next=%2Fprofil">Giriş yap</ButtonLink>
                  ) : (
                    <Button variant="secondary" onClick={() => void listingsResource.refresh()}>
                      Tekrar dene
                    </Button>
                  )
                }
              />
            ) : listingsResource.loading ? (
              <div role="status" className="grid grid-cols-2 gap-4">
                {[1, 2].map((item) => (
                  <div key={item} className="campus-route-skeleton__card">
                    <div className="campus-skeleton campus-route-skeleton__image" />
                    <div className="campus-skeleton campus-route-skeleton__line" />
                    <div className="campus-skeleton campus-route-skeleton__line campus-route-skeleton__line--short" />
                  </div>
                ))}
                <span className="sr-only">İlanların yükleniyor…</span>
              </div>
            ) : listingsResource.data?.items.length ? (
              <div className="grid gap-4">
                <ListingGrid listings={listingsResource.data.items} className="lg:!grid-cols-2" />
                <div className="flex flex-wrap justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-sm text-[var(--muted)]">
                    Onay durumu, teslim süreci ve arşivleme işlemleri için ilan yönetimine geçebilirsin.
                  </p>
                  <ButtonLink href="/profil/ilanlarim" variant="navy" size="sm">
                    İlan yönetimine git
                  </ButtonLink>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<BookOpen />}
                title="Henüz ilanın yok"
                description="Kitap, ders notu, araç gereç veya dijital kaynaklarını kampüsündeki arkadaşlarınla paylaşabilirsin."
                action={
                  <ButtonLink href="/ilan/yeni">
                    <Plus size={18} aria-hidden="true" />
                    İlk ilanını oluştur
                  </ButtonLink>
                }
              />
            )}
          </section>

          <section
            id="forum-paylasimlarim"
            aria-labelledby="profil-forum-baslik"
            className="grid scroll-mt-24 content-start gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="profil-forum-baslik" className="text-2xl font-extrabold tracking-tight">
                  Forum paylaşımlarım
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Açtığın forum konularının onay durumunu ve düzenleme bildirimlerini takip et.
                </p>
              </div>
              <Link
                href="/forum/yeni"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--navy)] hover:underline"
              >
                <Plus size={16} aria-hidden="true" />
                Yeni konu aç
              </Link>
            </div>

            {topicError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {topicError}
              </p>
            )}
            {topicNotice && (
              <p
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
              >
                <Check size={18} aria-hidden="true" />
                {topicNotice}
              </p>
            )}

            {topics.length === 0 ? (
              <EmptyState
                icon={<MessageSquare />}
                title="Henüz forum konun yok"
                description="Kampüs forumunda soru sorabilir, ders notları veya deneyimlerini paylaşabilirsin."
                action={
                  <ButtonLink href="/forum/yeni">
                    <Plus size={18} aria-hidden="true" />
                    Yeni konu aç
                  </ButtonLink>
                }
              />
            ) : (
              <ul className="grid gap-3">
                {topics.map((topic) => {
                  const badge = topicModerationBadge(topic);
                  const displayDate = topic.publishedAt ?? topic.submittedAt ?? topic.createdAt;
                  const isRejected = topic.moderationStatus === 'REJECTED';
                  const isRemoved = topic.moderationStatus === 'REMOVED' || topic.status === 'HIDDEN';
                  const isResubmitting = resubmittingTopicId === topic.id;
                  return (
                    <li
                      key={topic.id}
                      className="grid gap-3 rounded-xl border border-[var(--border)] bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={badge.label} tone={badge.tone} />
                        {topic.pendingEdit && (
                          <StatusBadge label="Düzenleme onay bekliyor" tone="attention" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <Link
                          href={`/forum/konu/${topic.id}`}
                          className="block break-words text-base font-extrabold text-[var(--ink)] hover:text-[var(--navy)] hover:underline"
                        >
                          {topic.title ?? 'Kaldırılmış forum konusu'}
                        </Link>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
                          <span>{topic.category.name}</span>
                          <span aria-hidden="true">·</span>
                          <time dateTime={displayDate}>{formatTopicDate(displayDate)}</time>
                        </p>
                      </div>

                      {isRejected && topic.rejectionReason && (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 break-words">
                          <strong>Red gerekçesi:</strong> {topic.rejectionReason}
                        </p>
                      )}

                      {isRemoved && topic.removalReason && (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 break-words">
                          <strong>Kaldırılma gerekçesi:</strong> {topic.removalReason}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2">
                        {isRejected ? (
                          <>
                            <ButtonLink href={`/forum/konu/${topic.id}`} variant="secondary" size="sm">
                              <Pencil size={15} aria-hidden="true" />
                              Düzenle
                            </ButtonLink>
                            <Button
                              size="sm"
                              disabled={isResubmitting}
                              onClick={() => void handleResubmitTopic(topic.id)}
                            >
                              <Send size={15} aria-hidden="true" />
                              {isResubmitting ? 'Gönderiliyor…' : 'Yeniden onaya gönder'}
                            </Button>
                          </>
                        ) : !isRemoved ? (
                          <ButtonLink href={`/forum/konu/${topic.id}`} variant="secondary" size="sm">
                            Konuya git
                            <ArrowRight size={15} aria-hidden="true" />
                          </ButtonLink>
                        ) : (
                          <ButtonLink href={`/forum/konu/${topic.id}`} variant="ghost" size="sm">
                            Detayı gör
                          </ButtonLink>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

export function PublicProfileView({ profile }: { profile: PublicProfileDTO }) {
  const router = useRouter();
  const [blocked, setBlocked] = useState(profile.isBlocked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [listings, setListings] = useState<ListingCardDTO[]>(profile.activeListings);
  const [favPendingId, setFavPendingId] = useState<string | null>(null);

  async function toggleBlock() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const nextBlocked = !blocked;
      const result = await request<{ blocked: boolean }>(
        `/api/blocks/${encodeURIComponent(profile.userId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ blocked: nextBlocked }),
        },
      );
      setBlocked(result.blocked);
      setNotice(
        result.blocked
          ? 'Kullanıcı engellendi. Yeni mesaj ve talep gönderimi kapatıldı.'
          : 'Kullanıcının engeli kaldırıldı.',
      );
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent(`/profil/${profile.userId}`));
        return;
      }
      setError(failure instanceof ClientError ? failure.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(listingId: string) {
    const current = listings.find((item) => item.id === listingId);
    if (!current || favPendingId) return;
    setFavPendingId(listingId);
    setError('');
    try {
      const nextFavorite = !current.isFavorite;
      await request(`/api/favorites/${encodeURIComponent(listingId)}`, {
        method: 'PUT',
        body: JSON.stringify({ favorite: nextFavorite }),
      });
      setListings((prev) =>
        prev.map((item) => (item.id === listingId ? { ...item, isFavorite: nextFavorite } : item)),
      );
    } catch (failure) {
      if (failure instanceof ClientError && failure.status === 401) {
        router.replace('/giris?next=' + encodeURIComponent(`/profil/${profile.userId}`));
        return;
      }
      setError(failure instanceof ClientError ? failure.message : 'Favori güncellenemedi.');
    } finally {
      setFavPendingId(null);
    }
  }

  return (
    <PageContainer className="py-7 md:py-10">
      <div className="mb-6">
        <ButtonLink href="/kesfet" variant="ghost">
          <ArrowLeft size={18} aria-hidden="true" />
          Keşfet’e dön
        </ButtonLink>
      </div>

      <Card className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 items-start gap-4">
          <AvatarBadge value={profile.avatar} photoUrl={profile.photoUrl} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-2xl font-extrabold tracking-tight md:text-3xl">
                {profile.displayName}
              </h1>
              {profile.isSelf && <StatusBadge label="Senin profilin" tone="positive" />}
              {blocked && <StatusBadge label="Engellendi" tone="negative" />}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5">
                <UserRound size={15} aria-hidden="true" className="text-[var(--navy)]" />
                {profile.universityName}
              </span>
              {profile.departmentName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap size={16} aria-hidden="true" className="text-[var(--navy)]" />
                    {profile.departmentName}
                  </span>
                </>
              )}
              {studentStatusLabel(profile.studentStatus, profile.classYear) && (
                <>
                  <span aria-hidden="true">·</span>
                  <StatusBadge
                    label={studentStatusLabel(profile.studentStatus, profile.classYear)!}
                    tone="neutral"
                  />
                </>
              )}
            </p>
            {profile.bio && (
              <p className="mt-3 max-w-prose whitespace-pre-line break-words text-sm leading-relaxed text-[var(--ink)]">
                {profile.bio}
              </p>
            )}
            <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[var(--muted)]">
              <div className="inline-flex items-center gap-1.5">
                <CalendarDays size={15} aria-hidden="true" className="text-[var(--navy)]" />
                <dt className="sr-only">Katılım tarihi</dt>
                <dd>Katılım: {formatMemberSince(profile.createdAt)}</dd>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} aria-hidden="true" className="text-[var(--navy)]" />
                <dt className="sr-only">Tamamlanan paylaşım sayısı</dt>
                <dd>{profile.completedSharesCount} tamamlanan paylaşım</dd>
              </div>
            </dl>
            <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--navy)]">
              <ShieldCheck size={18} aria-hidden="true" className="shrink-0" />
              Öğrenci e-postası doğrulandı
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              E-posta doğrulaması aktif öğrencilik garantisi değildir.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {profile.isSelf ? (
            <>
              <ButtonLink href="/profil#profil-duzenle" variant="secondary">
                Profilimi düzenle
              </ButtonLink>
              <ButtonLink href="/profil/ilanlarim">İlanlarımı yönet</ButtonLink>
            </>
          ) : (
            <Button
              variant={blocked ? 'secondary' : 'ghost'}
              onClick={toggleBlock}
              disabled={busy}
            >
              {busy ? 'İşleniyor…' : blocked ? 'Engeli kaldır' : 'Kullanıcıyı engelle'}
            </Button>
          )}
        </div>
      </Card>

      {error && (
        <p role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-[var(--support)] bg-[var(--support-soft)] px-4 py-3 text-sm font-semibold text-[var(--support-ink)]"
        >
          {notice}
        </p>
      )}

      <section aria-labelledby="yayindaki-ilanlar-baslik">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="yayindaki-ilanlar-baslik" className="text-2xl font-extrabold tracking-tight">
            Yayındaki ilanlar
          </h2>
          <p className="text-sm text-[var(--muted)]">{listings.length} yayında ilan</p>
        </div>

        {listings.length > 0 ? (
          <ListingGrid
            listings={listings}
            onFavoriteToggle={profile.isSelf ? undefined : toggleFavorite}
          />
        ) : (
          <EmptyState
            icon={<BookOpen />}
            title="Şu an yayında ilan yok"
            description={
              profile.isSelf
                ? 'Paylaştığın ilanlar onaylandıktan sonra burada görünür.'
                : 'Bu üyenin şu anda yayında olan bir ilanı bulunmuyor.'
            }
            action={
              profile.isSelf ? (
                <ButtonLink href="/ilan/yeni">
                  <Plus size={18} aria-hidden="true" />
                  İlan paylaş
                </ButtonLink>
              ) : (
                <ButtonLink href="/kesfet" variant="secondary">
                  Diğer ilanları keşfet
                </ButtonLink>
              )
            }
          />
        )}
      </section>
    </PageContainer>
  );
}
