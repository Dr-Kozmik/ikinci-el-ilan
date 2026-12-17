# Spec — Zorunlu yönetici onayı (ilan + forum konusu)

Kararlar (proje sahibi, 2026-12-17): (1) Onaylı içerik düzenlenince yayındaki sürüm kalır, düzenleme admin onayına gider, onayda güncellenir, kullanıcıya bildirilir. (2) Logo/marka değişikliği bu işte YOK; mevcut logo dosyaları kalır.

Kaynak: proje sahibinin "Ek geliştirme komutu — Yönetici onay ve moderasyon sistemi" (2026-12-17) ve Kampüs360 geliştirme dokümanı §6–8, §12, §14, §18. Çelişkide bu spec geçerlidir. ADR: `docs/decisions/017-mandatory-moderation.md`.

## 0. Genel kurallar
- Onay kuralı sunucudadır: servis katmanı, API, Prisma sorguları, ham SQL arama, görsel/dosya route'ları, sitemap, profil sorguları. Frontend yalnızca yansıtır.
- Normal kullanıcı (`USER`) istek gövdesine `moderationStatus`, `status`, `publishedAt`, `approved` vb. ekleyerek hiçbir şeyi değiştiremez: Zod şemaları `.strict()` ya da bu alanları kabul etmez.
- Karar yetkisi: `MODERATOR` ve `ADMIN` (mevcut `src/features/admin/access.ts` izinleri). Proje sahibi kararı (2026-12-17): MODERATOR/ADMIN kendi içeriğini de onaylayabilir/reddedebilir; audit kaydında işlem sahibi olarak görünür.
- Türkçe UI, İngilizce identifier. Mevcut çalışan özellikler korunur. Yıkıcı migration yok.

## 1. Veri modeli (additive migration `20261217000200_mandatory_moderation`)
```prisma
enum ContentModerationStatus { DRAFT PENDING APPROVED REJECTED REMOVED }
enum ModerationTarget { LISTING FORUM_TOPIC }
enum SubmissionDecision { PENDING APPROVED REJECTED SUPERSEDED WITHDRAWN }
```
`Listing` ekle: `moderationStatus ContentModerationStatus @default(DRAFT)`, `publishedAt DateTime?` (yalnız onayda sunucu yazar; ilk onayda set edilir, yeniden onayda güncellenir), `submittedAt DateTime?`, `rejectionReason String?`, `removalReason String?`, `moderatedAt DateTime?`, `moderatedById String?` (User relation, onDelete SetNull). Index: `@@index([universityId, moderationStatus, status, publishedAt, id])`.

`ForumTopic` ekle: aynı alanlar (`moderationStatus @default(PENDING)`, `publishedAt`, `submittedAt`, `rejectionReason`, `removalReason`, `moderatedAt`, `moderatedById`). Index `[universityId, moderationStatus, categoryId, lastPostAt, id]`.

Yeni model `ModerationSubmission`: `id, universityId, target ModerationTarget, listingId String?, topicId String?, authorId, revision Int, snapshot Json (başlık, açıklama/body, kategori, ders, durum, görsel id listesi — admin diff için), decision SubmissionDecision @default(PENDING), reason String? (kullanıcıya gösterilen), internalNote String?, submittedAt @default(now()), decidedAt?, decidedById?`. Kısmi unique index (ham SQL migration): hedef başına tek `PENDING` gönderim. Index `[universityId, target, decision, submittedAt]`.

`ModerationActionType` ekle: `APPROVE_LISTING, REJECT_LISTING, REMOVE_LISTING, APPROVE_TOPIC, REJECT_TOPIC, REMOVE_TOPIC, REMOVE_POST`. `NotificationType` ekle: `MODERATION`.

Mevcut veri taşıma (migration SQL içinde):
- `Listing`: `DRAFT` → `DRAFT`; diğer tüm durumlar → `PENDING` + her biri için bir `ModerationSubmission(PENDING)`. Sebep: doküman "proje sahibi karar vermeden önceden onaylı sayma" diyor. Rapor bunu proje sahibine karar olarak sunar; `scripts/grandfather-approve-listings.ts --dry-run` (varsayılan dry-run, `--apply` ile) mevcut ACTIVE/RESERVED/SOLD ilanları toplu onaylama aracını sağlar ama ÇALIŞTIRILMAZ.
- `ForumTopic`: mevcut `OPEN/LOCKED` → `APPROVED` (publishedAt = createdAt), `HIDDEN/DELETED` → `REMOVED`. (Forum zaten herkese açıktı; karar raporlanır.)

## 2. Görünürlük kuralı (tek yerde)
`src/features/listings/access.ts` ve `src/features/forum/access.ts` içinde ortak "public" where üretici:
- İlan herkese açık ⇔ `moderationStatus = APPROVED` VE `status IN (ACTIVE, RESERVED, SOLD)` (SOLD yalnız detayda "Tamamlandı" olarak; listelemede yalnız ACTIVE, RESERVED). Sahibi kendi ilanını her durumda görür; MODERATOR/ADMIN admin ekranlarında görür.
- Forum konusu herkese açık ⇔ `moderationStatus = APPROVED` VE `status IN (OPEN, LOCKED)`. Yazar kendi konusunu görür (detayda durum bandı ile, yanıt yazılamaz). Onaysız konuya yanıt, takip, şikâyet → 404.
- Bu kural şu noktalarda zorunlu: `/`, `/kesfet`, `src/features/search/service.ts` ham SQL (`AND l."moderationStatus" = 'APPROVED'`), `getListing` (sahip/staff değilse 404 — 403 değil, varlık sızdırma yok), `guest-read.ts`, `/profil/[id]` herkese açık ilan/konu listeleri, favoriler (onaysız/kaldırılmış ilan için yalnız `{id, unavailable:true}`), konuşma başlatma ve talip olma (`Offer`) — onaylı+ACTIVE olmayan ilana 409, forum listesi/arama/kategori sayaçları (`postCount` vb. değil, konu listesi), `/api/forum/search`, `src/app/sitemap.ts`, `/api/images/[id]` ve ilan görsel okuma (onaysız ilanın görseli yalnız sahip + staff), bildirim derin linkleri.
- "Son ilanlar" ve Keşfet varsayılan sıralama: `publishedAt DESC, id DESC`.

## 3. İlan akışı (`src/features/listings/service.ts`)
- `createListing`: `moderationStatus=DRAFT`. Değişmez.
- `publishListing` → anlamı "onaya gönder": izinli kaynak durumları `DRAFT` ve `REJECTED` (ve aşağıdaki yeniden onay). Satır kilidi (`lockListing`) + transaction: `moderationStatus=PENDING`, `submittedAt=now()`, `rejectionReason=null`, önceki PENDING submission varsa `SUPERSEDED`, yeni `ModerationSubmission(revision=önceki+1, snapshot)`. Zaten PENDING ise idempotent 200 (çift gönderim yeni kayıt yaratmaz). `status` ACTIVE'e çekilir ama public değildir (moderasyon kapalı tutar). Bildirim: sahibe "İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak." + staff'a (MODERATOR/ADMIN aynı kampüs) `MODERATION` bildirimi "Onay bekleyen yeni ilan".
- Route adı korunur (`/api/listings/[id]/publish`), yeni alias `/api/listings/[id]/submit` eklenir (aynı handler).
- `updateListing` — **PROJE SAHİBİ KARARI (2026-12-17): yayındaki sürüm kalır, düzenleme onaya gider.** Önemli alanlar = başlık, açıklama, kategori, ders, durum (condition), görsel ekleme/silme/sıralama.
  - DRAFT/REJECTED ilan: alanlar doğrudan güncellenir (REJECTED kalır; kullanıcı ayrıca "Onaya gönder" der).
  - PENDING (ilk gönderim) ilan: alanlar doğrudan güncellenir, açık submission SUPERSEDED, yeni submission açılır.
  - APPROVED ilanda önemli değişiklik: **canlı `Listing` satırı DEĞİŞMEZ ve yayında kalır.** Değişiklik `ModerationSubmission.snapshot` içine "önerilen revizyon" olarak yazılır (`kind = EDIT`); ilan `pendingRevision Boolean` (veya submission varlığı) ile işaretlenir. Görsel değişiklikleri için yeni görseller `ListingImage.pendingRevisionId`/`revisionState (LIVE|PROPOSED|PROPOSED_DELETE)` gibi bir alanla canlıdan ayrı tutulur; önerilen görsel herkese açık okunamaz (yalnız sahip + staff). Önemsiz alan değişikliği (ör. teslim notu) doğrudan uygulanır.
  - Bekleyen düzenleme varken yeni düzenleme: açık EDIT submission güncellenir/SUPERSEDED + yeni submission (her zaman tek bekleyen düzenleme).
  - Admin EDIT submission'ı onaylarsa: snapshot alanları ve görsel değişiklikleri transaction içinde canlı ilana uygulanır, `publishedAt` DEĞİŞMEZ (sıralama manipülasyonu olmasın), `moderatedAt/ById` güncellenir, sahibe "Düzenlemen onaylandı, ilanın güncellendi." bildirimi.
  - Admin reddederse: canlı sürüm aynen kalır, önerilen görseller silinir (storage dahil), sahibe "Düzenlemen reddedildi: <gerekçe>" bildirimi; sahip düzenleyip tekrar gönderebilir.
  - Sahibe gönderimde bildirim: "Düzenlemen yönetici onayı bekliyor. Onaylanana kadar ilanın mevcut haliyle yayında kalır."
  - Sahibin kendi ilan detay/düzenleme ekranı: "Bekleyen düzenleme — yönetici onayı bekliyor" bandı ve önerilen sürümü görür; herkes canlı sürümü görür.
  - Admin inceleme ekranı EDIT için canlı ↔ önerilen farkını (alan bazında) gösterir.
- `ModerationSubmission` alanına `kind SubmissionKind (INITIAL | EDIT)` ekle; enum `SubmissionKind`.
- Düzenlenebilir durumlar: `status IN (DRAFT, ACTIVE)` ve `moderationStatus != REMOVED`.
- `changeListingState`, teslim, talep: yalnız `APPROVED` ilanda. REMOVED/PENDING/REJECTED ilana yeni talep/konuşma 409; mevcut konuşmalar taraflarca okunabilir kalır.
- `listOwnListings`: `moderationStatus` + `rejectionReason` + `removalReason` + `submittedAt` + `publishedAt` DTO'ya; filtre parametresi `tab=drafts|pending|rejected|live|in_delivery|done|removed` ve her sekme için sayaç.

## 4. Forum akışı (`src/features/forum/service.ts`)
- `createTopic`: `moderationStatus=PENDING`, submission + bildirimler (yazara "Konun incelemeye alındı", staff'a). Yanıt (`createPost`) ön onaysız, ama hedef konu APPROVED değilse 404.
- `updateTopic`: başlık veya body "önemli ölçüde" değişirse (normalize edilmiş metinde başlık değişti VEYA body karakter farkı > %20 VEYA ≥ 80 karakter, `src/features/moderation/significance.ts` saf fonksiyon + unit test) APPROVED konu **yayında mevcut haliyle kalır**; değişiklik EDIT submission olarak onaya gider, onayda uygulanır (`editedAt` set), retde canlı hali kalır. Bildirimler ilanla aynı mantık. Önemsiz değişiklik doğrudan uygulanır. REJECTED konu düzenlenince sahibi `POST /api/forum/topics/[id]/submit` ile yeniden gönderir.
- Konu ekleri: şu an forumda dosya/görsel eki yok; admin inceleme ekranı başlık + body + kategori gösterir. Ek desteği eklenirse aynı kural uygulanır (rapora yaz).
- Forum yanıtları mevcut şikâyet (`Report`) sistemine tabidir; admin yanıtı kaldırabilir (`REMOVE_POST`, mevcut HIDE_POST ile tutarlı).

## 5. Admin (servis `src/features/admin/moderation-queue.ts`, route'lar `src/app/api/admin/moderation/...`)
- `GET /api/admin/moderation/queue?target=LISTING|FORUM_TOPIC&decision=PENDING|APPROVED|REJECTED&q=&categoryId=&departmentId=&sort=oldest|newest&cursor=` — bekleme süresi (submittedAt) ile.
- `GET /api/admin/moderation/submissions/[id]` — snapshot, hedefin güncel hali, önceki submission'lar ve karar geçmişi, paylaşan hesabın doğrulama durumu, görseller (staff yetkili görsel URL'leri).
- `POST /api/admin/moderation/submissions/[id]/approve` body `{expectedRevision:number}`; `.../reject` body `{expectedRevision, reason (zorunlu, 10–500 karakter), internalNote?}`. Transaction + satır kilidi: submission PENDING değilse veya revision eşleşmezse 409 `STALE_SUBMISSION`. Onayda: hedef `moderationStatus=APPROVED`, `publishedAt=now()` (sunucu), `moderatedAt/ById`; ilanda `status` ACTIVE değilse ACTIVE. Rette: `REJECTED`, `rejectionReason`. `ModerationAction` audit kaydı (actor, zaman, hedef, gerekçe, submissionId). Bildirim: "İlanın onaylandı ve yayında." / "Konun onaylandı." / "İlanın reddedildi: <gerekçe>" (link sahibin yönetim ekranına).
- `POST /api/admin/moderation/remove` body `{target, id, reason}` — yayındaki ilan/konu/yanıt kaldırma: `REMOVED` + `removalReason` + audit + sahibe bildirim. Mevcut `HIDE_LISTING`/`HIDE_TOPIC` admin aksiyonları da `REMOVED`'a eşlenir (geri uyumluluk; mevcut route'ları kırma). Geri alma (`RESTORE_*`) yalnız ADMIN, yeniden PENDING'e alır (direkt APPROVED değil).
- `GET /api/admin/stats` ve panel ana sayfası: onay bekleyen ilan sayısı, onay bekleyen konu sayısı, onaylanan/reddedilen (son 30 gün), açık şikâyet sayıları (ilan/konu/yanıt ayrı).
- Panel sayfaları (`src/app/yonetim/...`, mevcut admin.css ve ui bileşenleri): `onay/ilanlar`, `onay/forum`, `onay/[submissionId]` (inceleme + Onayla/Reddet formu, gerekçe zorunlu), `onaylanan`, `reddedilen`, `kaldirilan`, mevcut `raporlar` sayfasına hedef tipi sekmeleri (ilan/konu/yanıt), mevcut `denetim` = moderasyon işlem geçmişi (yeni action tipleri Türkçe etiketli). Yönetim nav'da bekleyen sayacı rozetiyle. Sayfalar `requireStaff` ile sunucuda korunur.

## 6. Kullanıcı tarafı
- İlan formu (`/ilan/yeni`, `/ilan/[id]/duzenle`): son buton "Onaya gönder"; başarıda "İlanın incelemeye alındı. Yönetici onayından sonra yayınlanacak." + "İlanlarım" linki. Onaylı ilanı düzenlerken uyarı: "Değişikliklerin yönetici onayından sonra yayına yansır; o zamana kadar ilanın mevcut haliyle yayında kalır."
- `/profil/ilanlarim`: sekmeler + sayaçlar (Taslaklar, Onay bekleyenler, Reddedilenler, Yayındakiler, Teslim sürecinde, Tamamlananlar, Kaldırılanlar). Reddedilende gerekçe + "Düzenle ve tekrar gönder"; bekleyende "İnceleniyor"; yayındaki ilanda bekleyen düzenleme varsa "Düzenleme onay bekliyor" etiketi (ve reddedilen düzenlemenin gerekçesi).
- Profilde "Forum konularım" bölümü: durum + red gerekçesi + düzenle/yeniden gönder.
- Forum yeni konu: "Konun yönetici onayından sonra yayınlanacak." Gönderimden sonra konu sayfası durum bandıyla.
- İlan detay/konu detay: sahip onaysız içeriğini görürse üstte durum bandı (İnceleniyor / Reddedildi: gerekçe / Yayından kaldırıldı: gerekçe).
- "Nasıl çalışır?" adımı ana sayfada varsa: "İlanın yönetici tarafından incelenir" metni.

## 7. Testler (zorunlu)
Integration (`tests/integration/moderation-approval.test.ts`, gerçek Postgres `kampus_test`):
1. A ilan gönderir → B, misafir: liste/arama/detay/profil/görsel/favori/talep/konuşma erişemez (404/409); admin kuyrukta görür.
2. Admin onay → publishedAt sunucu zamanı, listede, A'ya bildirim. Çift onay / eski revision → 409, tek audit kaydı.
3. Ret gerekçesiz → 400; gerekçeli → A gerekçeyi görür, düzenler, yeniden gönderir → yeni revision kuyrukta.
4. A, APPROVED ilanın başlığını ve bir görselini değiştirir → B ve misafir hâlâ ESKİ başlığı/görseli görür (önerilen görsel URL'si 404), ilan listede kalır; admin EDIT onaylar → yeni başlık/görsel görünür, publishedAt değişmez; ret → eski hali kalır, önerilen görsel silinir. Forum konusu için aynı test.
5. USER: admin moderation route'ları 403; body'de `moderationStatus:'APPROVED'`/`publishedAt` ile create/update → yok sayılır veya 400, durum değişmez. Moderatör kendi içeriğini onaylayabilir (2026-12-17).
6. Admin kaldırır → arama, detay, görsel 404; mevcut konuşma taraflarca okunur.
7. Forum: konu PENDING → forum listesi/kategori/arama/profilde yok, yanıt yazılamaz; onay → görünür; ret → gerekçe; önemli düzenleme → yeniden PENDING; yanıtlar ön onaysız yayınlanır ve şikâyet edilebilir.
8. Paralel iki approve → biri 200 biri 409.
Unit: `significance.ts`, görünürlük where üreticileri, Zod şemaları status alanlarını reddeder.
Mevcut testler güncellenir (ilan yayınlama artık direkt ACTIVE+public değil: testlerde helper `approveListingForTest` kullan).
