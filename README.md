<div align="center">

# Kampüs360

**Üniversite öğrencileri için ders kitabı paylaşım platformu: karşılıksız ver, takas et, talip ol.**

Öğrenci e-postasıyla giriş · Fiyatsız kitap ilanı (karşılıksız / takas) · Maskeli isim ve hayvan avatarı · Fotoğraf onayı · İki taraflı teslim onayı · Forum

`Next.js 16` · `React 19` · `TypeScript` · `PostgreSQL` · `Prisma` · `Better Auth` · `Tailwind CSS` · `Playwright`

</div>

<p align="center">
  <img src="docs/evidence/screenshots/1440/home.png" alt="kampüs. ana sayfa, masaüstü" width="100%">
</p>

<table>
  <tr>
    <td width="62%" valign="top">
      <img src="docs/evidence/screenshots/1440/mesajlar-detay.png" alt="Sohbet içinde teklif kartı: kabul et, karşı teklif, reddet">
      <p align="center"><sub>Sohbet içinde teklif ve karşı teklif</sub></p>
      <img src="docs/evidence/forum-home-1440.png" alt="Kampüs forumu">
      <p align="center"><sub>Sadece üyelere açık kampüs forumu</sub></p>
    </td>
    <td width="38%" valign="top">
      <img src="docs/evidence/screenshots/390/ilan-detay.png" alt="Mobil ilan detayı">
      <p align="center"><sub>Mobil ilan detayı (390 px)</sub></p>
    </td>
  </tr>
</table>

## Ne yapıyor?

Ders kitabını bitiren öğrenci ilanını açar, ihtiyacı olan öğrenci bulur, sohbette pazarlık eder ve kampüste buluşurlar. Platform ödeme, kargo ya da komisyon almaz. Akdeniz Üniversitesi'nde pilot olarak tasarlandı; marka adı geçicidir ve resmî bir üniversite hizmeti değildir.

- **Öğrenci e-postasıyla giriş:** Sadece `ogr.akdeniz.edu.tr` adresleri, tek kullanımlık kodla (OTP) giriş yapar. Giriş yapmamış ziyaretçiler ilanlara göz atabilir (salt okunur: teklif, mesaj, favori ve ilan verme için giriş gerekir).
- **İlan ve arama:** Fotoğraflı ilan, durum (yeni gibi, iyi durumda), ders ve bölüm etiketi. Arama Türkçe karakterleri normalize eder ve ders takma adlarını anlar (`termo 2` → Termodinamik II).
- **Teklif akışı:** Teklif, karşı teklif, kabul ve ret sohbetin içinde. Bir ilanda aynı anda tek kabul edilmiş anlaşma olabilir; bu kural veritabanında da korunur.
- **Gerçek zamanlı:** Mesajlar ve teklifler sayfa yenilemeden SSE ile gelir. Bağlantı koparsa kaldığı yerden devam eder, gerekirse polling'e düşer.
- **Misafir gezintisi:** gezinti çubukları herkes için aynıdır; üyelere özel sayfalar (mesajlar, bildirimler, profil, ilan verme…) giriş yapmamış ziyaretçiye sayfa içinde "giriş yap" kartı gösterir. `/kesfet` ve ilan ayrıntısı giriş yapmadan açılır; yalnızca yayındaki ilanlar, satıcının sadece görünen adı, IP başına hız sınırı, arama motorlarına kapalı (ADR-012).
- **Forum:** Ders yardımı, kampüs yaşamı, kitap/not, staj ve kariyer için forum. Doğrulanmış üyeler konu açar ve kategori ekler (günde 3, kampüste en fazla 60 aktif kategori); moderatörler kategorileri düzenler veya arşivler. Yayın başlangıcında altı hazır kategori oluşturulur.
- **Yönetim paneli:** Kullanıcı / moderatör / yönetici rolleri, rapor kuyruğu, geçici yasaklama ve değiştirilemez denetim günlüğü.
- **Gizlilik:** Fotoğraflarda EXIF temizleme, özel depolama, hesap silme talebi, fixture'larda gerçek kişisel veri yok.

## Mühendislik notları

- **Modüler monolit:** Tek Next.js App Router uygulaması; `src/features/*` altında bağımsız modüller (ilanlar, sohbet, teklif, forum, yönetim). Arayüz ham veritabanı kayıtlarını değil, izin verilmiş DTO'ları görür.
- **Doğruluk veritabanında:** Fiyatlar kuruş cinsinden tamsayı. Denetim günlüğü bir trigger ile UPDATE/DELETE'e kapalı. Kullanıcı başına olay sırası kilitli sayaçla atanıyor.
- **Güvenlik:** Paylaşılan hız sınırlayıcı (mesaj, teklif, ilan, yükleme), CSP ve HSTS başlıkları, akış sırasında sayılan 8 MB yükleme sınırı, her okuma ve yazmada sahiplik kontrolü.
- **Test hattı:** `lint → typecheck → unit → integration (ayrı PostgreSQL) → build → e2e (Playwright)`. Ekranlar 360, 390, 768, 1024 ve 1440 px'de test edilip kaydedildi ([docs/evidence](docs/evidence)).
- **Kararlar yazılı:** Mimari kararlar [ADR](docs/decisions/README.md) olarak tutuluyor.

## Yerelde çalıştırma

Node 24, pnpm 10 ve Docker Compose gerekir. Ayrıntılar: [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md).

```bash
cp --no-clobber .env.example .env
docker compose up -d --wait postgres postgres-test mailpit minio
docker compose run --rm --no-deps minio-init
pnpm install --frozen-lockfile
pnpm db:generate && pnpm db:migrate && pnpm db:seed
pnpm dev
```

`localhost:3000` açılır. Giriş kodu Mailpit'e (`127.0.0.1:18025`) düşer. Seed yalnızca sentetik demo hesapları ve ilanlar yükler.

Tüm kontroller:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm db:migrate && pnpm test:integration && pnpm build && pnpm test:e2e
```

Canlı ortamda `AUTH_TRUSTED_IP_HEADER` (ör. `x-real-ip`) ayarlanmalıdır; yoksa başlangıçta uyarı loglanır.

## Belgeler

[Mimari](docs/ARCHITECTURE.md) · [Tasarım](docs/DESIGN.md) · [Kararlar](docs/decisions/README.md) · [Proje durumu](docs/PROJECT_STATE.md) · [Denetim ve plan](docs/AUDIT-2026-12.md) · [Agent sözleşmesi](AGENTS.md)

---

<p align="center">
  <a href="https://koraycalap.com">Koray Çalap</a> tarafından geliştiriliyor.
</p>
