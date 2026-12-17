'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Flag,
  HandHeart,
  Heart,
  MapPin,
  MessageCircle,
  PackageCheck,
  Repeat,
  ShieldCheck,
} from 'lucide-react';
import { Button, ButtonLink, PageContainer, StatusBadge } from '@/components/ui';
import { GuestLoginCta } from '@/components/guest-cta';
import type {
  ContentModerationStatusValue,
  GuestListingDetailDTO,
  ListingDetailDTO,
} from '@/features/listings/contracts';
import { request } from './api';
import { avatarInfo } from '@/features/profiles/identity';
import { useResource, ResourceError } from './resource';

type Detail = GuestListingDetailDTO &
  Partial<
    Pick<
      ListingDetailDTO,
      | 'isOwner'
      | 'isFavorite'
      | 'canMessage'
      | 'hasAcceptedOffer'
      | 'myRequest'
      | 'requests'
      | 'delivery'
      | 'moderationStatus'
      | 'rejectionReason'
      | 'removalReason'
      | 'submittedAt'
      | 'hasPendingEdit'
      | 'pendingEdit'
      | 'lastRejectedEditReason'
    >
  >;

function primaryListingBadge(status: string, moderationStatus?: ContentModerationStatusValue) {
  if (moderationStatus === 'REMOVED' || status === 'HIDDEN') {
    return { label: 'Yayından kaldırıldı', tone: 'negative' as const };
  }
  if (moderationStatus === 'PENDING') {
    return { label: 'İnceleniyor', tone: 'attention' as const };
  }
  if (moderationStatus === 'REJECTED') {
    return { label: 'Reddedildi', tone: 'negative' as const };
  }
  if (moderationStatus === 'DRAFT' || status === 'DRAFT') {
    return { label: 'Taslak', tone: 'neutral' as const };
  }
  return null;
}

function OwnerModerationBanner({ id, detail }: { id: string; detail: Detail }) {
  const editHref = `/ilan/${encodeURIComponent(id)}/duzenle`;

  if (detail.moderationStatus === 'PENDING') {
    return (
      <section
        aria-label="İlan inceleme durumu"
        role="status"
        className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="İnceleniyor" tone="attention" />
        </div>
        <p className="mt-2 text-sm">
          İlanın yönetici incelemesinde. Onaylandıktan sonra kampüsteki diğer öğrencilere görünecek.
        </p>
      </section>
    );
  }

  if (detail.moderationStatus === 'REJECTED') {
    return (
      <section
        aria-label="İlan ret durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Reddedildi" tone="negative" />
          <span className="font-bold">İlanın reddedildi</span>
        </div>
        {detail.rejectionReason && (
          <p className="mt-2 text-sm break-words">
            <span className="font-semibold">Gerekçe:</span> {detail.rejectionReason}
          </p>
        )}
        <div className="mt-3">
          <ButtonLink href={editHref} size="sm">
            Düzenle ve tekrar gönder
          </ButtonLink>
        </div>
      </section>
    );
  }

  if (detail.moderationStatus === 'REMOVED' || detail.status === 'HIDDEN') {
    return (
      <section
        aria-label="İlan kaldırma durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Yayından kaldırıldı" tone="negative" />
          <span className="font-bold">Bu ilan yayından kaldırıldı</span>
        </div>
        {detail.removalReason && (
          <p className="mt-2 text-sm break-words">
            <span className="font-semibold">Gerekçe:</span> {detail.removalReason}
          </p>
        )}
      </section>
    );
  }

  if (detail.moderationStatus === 'APPROVED' && detail.hasPendingEdit) {
    return (
      <section
        aria-label="Bekleyen düzenleme durumu"
        role="status"
        className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Bekleyen düzenleme var" tone="attention" />
        </div>
        <p className="mt-2 text-sm">
          Düzenlemen yönetici onayı bekliyor. Onaylanana kadar ilanın mevcut haliyle yayında kalır.
        </p>
        {detail.pendingEdit && (
          <div className="mt-3 rounded-lg border border-amber-200/80 bg-white/80 p-3 text-sm text-[var(--ink)]">
            <p className="font-semibold text-[var(--forest)]">Önerilen düzenleme özeti</p>
            <p className="mt-1 font-bold break-words">{detail.pendingEdit.title}</p>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[var(--muted)]">
              {detail.pendingEdit.description}
            </p>
          </div>
        )}
        <div className="mt-3">
          <ButtonLink href={editHref} variant="secondary" size="sm">
            Düzenlemeyi gör / güncelle
          </ButtonLink>
        </div>
      </section>
    );
  }

  if (detail.moderationStatus === 'APPROVED' && !detail.hasPendingEdit && detail.lastRejectedEditReason) {
    return (
      <section
        aria-label="Reddedilen düzenleme durumu"
        role="alert"
        className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          <StatusBadge label="Son düzenlemen reddedildi" tone="negative" />
        </div>
        <p className="mt-2 text-sm break-words">
          <span className="font-semibold">Gerekçe:</span> {detail.lastRejectedEditReason}
        </p>
        <p className="mt-1 text-sm">
          İlanın önceki haliyle yayında kalmaya devam ediyor.
        </p>
        <div className="mt-3">
          <ButtonLink href={editHref} variant="secondary" size="sm">
            Düzenle ve tekrar gönder
          </ButtonLink>
        </div>
      </section>
    );
  }

  return null;
}

function Avatar({value,size='md'}:{value?:string;size?:'sm'|'md'}){const a=avatarInfo(value);return <span role="img" aria-label={`${a.label} avatarı`} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#eaf3cc] ${size==='sm'?'h-9 w-9 text-lg':'h-12 w-12 text-2xl'}`}>{a.emoji}</span>;}
export function ListingDetail({id,viewerKind='member'}:{id:string;viewerKind?:'member'|'guest'}){
 const guest=viewerKind==='guest';
 const {data:d,error,loading,refresh}=useResource<Detail>(`/api/listings/${id}`);const router=useRouter();const [selected,setSelected]=useState(0);const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);const [report,setReport]=useState(false);const [reportDone,setReportDone]=useState('');const [swapNote,setSwapNote]=useState('');
 async function action(fn:()=>Promise<unknown>){setBusy(true);setNotice('');try{await fn();await refresh();}catch(e){setNotice(e instanceof Error?e.message:'İşlem tamamlanamadı.');}finally{setBusy(false);}}
 async function requestBook(){if(!d)return;setBusy(true);setNotice('');try{const c=await request<{id:string}>('/api/conversations',{method:'POST',body:JSON.stringify({listingId:id})});await request(`/api/conversations/${c.id}/offers`,{method:'POST',body:JSON.stringify({clientOfferId:crypto.randomUUID()})});const note=swapNote.trim();if(note)await request(`/api/conversations/${c.id}/messages`,{method:'POST',body:JSON.stringify({body:`Takas önerim: ${note}`,clientMessageId:crypto.randomUUID()})});setSwapNote('');await refresh();}catch(e){setNotice(e instanceof Error?e.message:'Talep gönderilemedi.');}finally{setBusy(false);}}
 function stateAction(next:'RESERVE'|'REOPEN'|'ARCHIVE'){return action(()=>request(`/api/listings/${id}/state`,{method:'POST',body:JSON.stringify({action:next})}));}
 async function chat(){setBusy(true);try{const c=await request<{id:string}>('/api/conversations',{method:'POST',body:JSON.stringify({listingId:id})});router.push(`/mesajlar/${c.id}`);}catch(e){setNotice(e instanceof Error?e.message:'Sohbet açılamadı.');setBusy(false);}}
  return (
    <PageContainer>
      <div className="py-7 md:py-10">
        <ButtonLink variant="ghost" href="/kesfet">
          <ArrowLeft size={18} />
          Keşfet’e dön
        </ButtonLink>
        {error ? (
          <ResourceError error={error} retry={refresh} />
        ) : loading || !d ? (
          <div role="status" className="mt-6 h-96 animate-pulse rounded-xl bg-[var(--surface)]" />
        ) : (
          <>
            {!guest && d.isOwner && (
              <OwnerModerationBanner id={id} detail={d} />
            )}
            <div className="mt-6 grid gap-8 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[var(--surface)]">
                  {(() => {
                    const currentImage = d.images[selected] ?? d.images[0];
                    const moderationBadge = primaryListingBadge(d.status, d.moderationStatus);
                    return (
                      <>
                        {currentImage ? (
                          // The browser requests private image URLs with the viewer's session.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={currentImage.imageUrl}
                            alt={d.title || 'İlan fotoğrafı'}
                            className={`h-full w-full object-cover ${
                              currentImage.revisionState === 'PROPOSED_DELETE' ? 'opacity-50' : ''
                            }`}
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center gap-4 text-[var(--muted)]">
                            <BookOpen size={64} />
                            <span>Henüz fotoğraf eklenmedi</span>
                          </div>
                        )}
                        <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                          {moderationBadge ? (
                            <StatusBadge label={moderationBadge.label} tone={moderationBadge.tone} />
                          ) : (
                            <StatusBadge status={d.status} />
                          )}
                          {!guest && d.isOwner && currentImage?.revisionState === 'PROPOSED' ? (
                            <StatusBadge label="Düzenleme fotoğrafı · onay bekliyor" tone="attention" />
                          ) : !guest && d.isOwner && currentImage?.revisionState === 'PROPOSED_DELETE' ? (
                            <StatusBadge label="Kaldırılacak · onay bekliyor" tone="negative" />
                          ) : (
                            <>
                              {currentImage?.moderationStatus === 'PENDING' && (
                                <StatusBadge label="Fotoğraf onay bekliyor" tone="attention" />
                              )}
                              {currentImage?.moderationStatus === 'REJECTED' && (
                                <StatusBadge label="Fotoğraf reddedildi" tone="negative" />
                              )}
                            </>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
                {d.images.length > 1 && (
                  <div className="mt-3 flex gap-3 overflow-auto">
                    {d.images.map((i, n) => (
                      <button
                        key={i.id}
                        onClick={() => setSelected(n)}
                        aria-label={`${n + 1}. fotoğrafı göster`}
                        aria-pressed={selected === n}
                        className={`h-20 w-24 shrink-0 overflow-hidden rounded-lg border-2 ${selected === n ? 'border-[var(--forest)]' : 'border-transparent'}`}
                      >
                        {/* The browser requests private image URLs with the viewer's session. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={i.imageUrl} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--forest)]">
                  DERS KİTAPLARI {d.courseName && `/ ${d.courseName}`}
                </p>
                <h1 className="mt-3 text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
                  {d.title || 'İsimsiz taslak'}
                </h1>
                <p className="mt-5 flex items-center gap-3 text-3xl font-extrabold">
                  {d.priceMode === 'SWAP' ? <Repeat size={30} aria-hidden="true" /> : <HandHeart size={30} aria-hidden="true" />}
                  {d.priceMode === 'SWAP' ? 'Takas' : 'Karşılıksız'}
                </p>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {d.priceMode === 'SWAP'
                    ? 'Kitap sahibi karşılığında başka bir kitap istiyor. Talip olurken neyi önerdiğini yaz.'
                    : 'Kitap ihtiyacı olan birine hediye ediliyor. Talip ol, sahibi birini seçsin.'}
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <span className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm">
                    {{ LIKE_NEW: 'Yeni gibi', GOOD: 'İyi durumda', FAIR: 'Kullanılmış' }[d.condition] ?? d.condition}
                  </span>
                  {d.departmentName && (
                    <span className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm">
                      {d.departmentName}
                    </span>
                  )}
                </div>
                <div className="my-7 border-y border-gray-200 py-5">
                  <p className="flex items-center gap-3 font-bold"><Avatar value={d.sellerAvatar} />{d.sellerName ?? 'Kampüs üyesi'}</p>
                  <p className="mt-2 text-sm text-[var(--forest)] flex items-center gap-2">
                    <ShieldCheck size={18} />
                    Öğrenci e-postası doğrulandı
                  </p>
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    E-posta doğrulaması aktif öğrencilik garantisi değildir.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {guest ? (
                    <GuestLoginCta next={`/ilan/${id}`} className="w-full">
                      Kitaba talip olmak veya mesaj göndermek için giriş yap.
                    </GuestLoginCta>
                  ) : d.isOwner ? (
                    <>
                      {['DRAFT', 'ACTIVE'].includes(d.status) &&
                        d.moderationStatus !== 'REMOVED' && (
                          <ButtonLink href={`/ilan/${encodeURIComponent(id)}/duzenle`}>
                            {d.moderationStatus === 'REJECTED'
                              ? 'Düzenle ve tekrar gönder'
                              : 'İlanı düzenle'}
                          </ButtonLink>
                        )}
                      {d.moderationStatus === 'APPROVED' && d.status === 'ACTIVE' && d.hasAcceptedOffer && (
                        <Button disabled={busy} onClick={() => stateAction('RESERVE')}>
                          Kitabı ayır
                        </Button>
                      )}
                      {d.moderationStatus === 'APPROVED' &&
                        (d.status === 'RESERVED' || (d.status === 'ACTIVE' && d.hasAcceptedOffer)) && (
                          <Button variant="secondary" disabled={busy} onClick={() => stateAction('REOPEN')}>
                            Anlaşmayı iptal et / yeniden aç
                          </Button>
                        )}
                      {d.moderationStatus === 'APPROVED' && d.status === 'ACTIVE' && !d.hasAcceptedOffer && (
                        <Button variant="ghost" disabled={busy} onClick={() => stateAction('ARCHIVE')}>
                          Arşivle
                        </Button>
                      )}
                    </>
                  ) : d.myRequest ? (
                    <div className="w-full space-y-3">
                      <p role="status" className="rounded-lg bg-[#eaf3cc] p-3 font-semibold text-[#233512]">
                        {d.myRequest.status === 'ACCEPTED'
                          ? 'Talebin kabul edildi. Kitap sana verilecek.'
                          : 'Talip oldun. Kitap sahibinin seçmesini bekliyorsun.'}
                      </p>
                      <ButtonLink href={`/mesajlar/${d.myRequest.conversationId}`} variant="secondary">
                        <MessageCircle size={19} />
                        Sohbete git
                      </ButtonLink>
                    </div>
                  ) : (
                    <div className="w-full space-y-3">
                      {d.priceMode === 'SWAP' && d.canMessage && (
                        <label className="block text-sm font-semibold">
                          Karşılığında önerdiğin kitap (isteğe bağlı)
                          <input
                            value={swapNote}
                            onChange={(e) => setSwapNote(e.target.value)}
                            maxLength={300}
                            placeholder="Örn. Fizik I, Serway, temiz"
                            className="campus-input mt-2 w-full"
                          />
                        </label>
                      )}
                      <div className="flex flex-wrap gap-3">
                        <Button disabled={busy || !d.canMessage} onClick={requestBook}>
                          <HandHeart size={19} />
                          Talip ol
                        </Button>
                        <Button variant="secondary" disabled={busy || !d.canMessage} onClick={chat}>
                          <MessageCircle size={19} />
                          Mesaj gönder
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            action(() =>
                              request(`/api/favorites/${id}`, {
                                method: 'PUT',
                                body: JSON.stringify({ favorite: !d.isFavorite }),
                              }),
                            )
                          }
                        >
                          <Heart size={19} fill={d.isFavorite ? 'currentColor' : 'none'} />
                          {d.isFavorite ? 'Kaydedildi' : 'Kaydet'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
                {!guest && d.delivery && (
                  <section aria-labelledby="delivery-title" className="mt-6 rounded-xl border border-gray-200 p-4">
                    <h2 id="delivery-title" className="flex items-center gap-2 font-bold">
                      <PackageCheck size={20} aria-hidden="true" />
                      Teslim onayı
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {d.delivery.role === 'GIVER'
                        ? `Kitabı ${d.delivery.otherName} alacak.`
                        : `Kitabı ${d.delivery.otherName} verecek.`}{' '}
                      Teslim, iki taraf da onaylayınca tamamlanır.
                    </p>
                    <ul className="mt-3 space-y-2 text-sm">
                      <li className="flex items-center gap-2">
                        <Check size={16} className={d.delivery.deliveredAt ? 'text-[var(--forest)]' : 'text-gray-300'} aria-hidden="true" />
                        Veren: {d.delivery.deliveredAt ? 'teslim ettim dedi' : 'onay bekleniyor'}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check size={16} className={d.delivery.receivedAt ? 'text-[var(--forest)]' : 'text-gray-300'} aria-hidden="true" />
                        Alan: {d.delivery.receivedAt ? 'teslim aldım dedi' : 'onay bekleniyor'}
                      </li>
                    </ul>
                    {d.status !== 'SOLD' && (d.delivery.role === 'GIVER' ? !d.delivery.deliveredAt : !d.delivery.receivedAt) && (
                      <Button
                        className="mt-3"
                        disabled={busy}
                        onClick={() =>
                          action(() =>
                            request(`/api/listings/${id}/delivery`, {
                              method: 'POST',
                              body: JSON.stringify({ action: d.delivery?.role === 'GIVER' ? 'DELIVERED' : 'RECEIVED' }),
                            }),
                          )
                        }
                      >
                        {d.delivery.role === 'GIVER' ? 'Teslim ettim' : 'Teslim aldım'}
                      </Button>
                    )}
                    {d.status === 'SOLD' && (
                      <p className="mt-3 rounded-lg bg-[#eaf3cc] p-3 font-semibold text-[#233512]">Teslim tamamlandı.</p>
                    )}
                  </section>
                )}
                {!guest && d.isOwner && (d.requests?.length ?? 0) > 0 && (
                  <section aria-labelledby="requests-title" className="mt-6">
                    <h2 id="requests-title" className="font-bold">Talip olanlar ({d.requests?.length})</h2>
                    <ul className="mt-3 space-y-2">
                      {d.requests?.map((r) => (
                        <li key={r.offerId} className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface)] p-3">
                          <Avatar value={r.requesterAvatar} size="sm" />
                          <span className="font-semibold">{r.requesterName}</span>
                          <StatusBadge status={r.status} />
                          <span className="ml-auto flex flex-wrap gap-2">
                            {r.status === 'PENDING' && d.status === 'ACTIVE' && !d.hasAcceptedOffer && (
                              <>
                                <Button size="sm" disabled={busy} onClick={() => action(() => request(`/api/offers/${r.offerId}/accept`, { method: 'POST' }))}>
                                  Bu kişiye ver
                                </Button>
                                <Button size="sm" variant="secondary" disabled={busy} onClick={() => action(() => request(`/api/offers/${r.offerId}/reject`, { method: 'POST' }))}>
                                  Reddet
                                </Button>
                              </>
                            )}
                            <ButtonLink size="sm" variant="ghost" href={`/mesajlar/${r.conversationId}`}>
                              Mesajlar
                            </ButtonLink>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {notice && (
                  <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">
                    {notice}
                  </p>
                )}
                <p className="mt-6 text-sm text-[var(--muted)] flex gap-2">
                  <MapPin size={18} className="shrink-0" />
                  Kampüste kalabalık, ortak bir alanda buluşun. Ödeme ve teslimat bu platformda yapılmaz.
                </p>
              </div>
            </div>
            <section className="mt-10 max-w-3xl">
              <h2 className="text-xl font-bold">Kitap hakkında</h2>
              <p className="mt-4 whitespace-pre-wrap leading-7 text-[var(--muted)]">
                {d.description || 'Taslağın açıklaması henüz eklenmemiş.'}
              </p>
            </section>
            {!guest && !d.isOwner && (
              <section className="mt-8">
                <Button
                  variant="ghost"
                  aria-expanded={report}
                  aria-controls="listing-report-form"
                  onClick={() => {
                    setReportDone('');
                    setReport(!report);
                  }}
                >
                  <Flag size={16} />
                  İlanı bildir
                </Button>
                {report && (
                  <form
                    id="listing-report-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void action(async () => {
                        await request('/api/reports', {
                          method: 'POST',
                          body: JSON.stringify({ listingId: id, reason: f.get('reason') }),
                        });
                        setReport(false);
                        setReportDone('Bildirimin moderasyon ekibine iletildi.');
                      });
                    }}
                    className="mt-3 max-w-xl space-y-3"
                  >
                    <label className="block font-semibold">
                      Bildirim nedeni
                      <textarea
                        autoFocus
                        required
                        minLength={10}
                        maxLength={1000}
                        name="reason"
                        className="campus-input mt-2 w-full"
                      />
                    </label>
                    <Button type="submit" disabled={busy}>
                      Bildirimi gönder
                    </Button>
                  </form>
                )}
                {reportDone && (
                  <p role="status" className="mt-3 max-w-xl rounded-lg bg-[#eaf3cc] p-3 font-semibold text-[#233512]">
                    {reportDone}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
