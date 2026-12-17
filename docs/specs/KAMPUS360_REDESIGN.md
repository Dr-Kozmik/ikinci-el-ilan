# Spec — Kampüs360 akademik dayanışma yenilemesi

Kaynak: proje sahibinin "KAMPÜS360 — Kapsamlı site düzenleme ve geliştirme komutu" (2026-12-17). Onay/moderasyon kısmı ADR-017 ile TAMAMLANDI (`docs/specs/MODERATION_APPROVAL.md`); bu spec geri kalanıdır ve onu bozmamalıdır. ADR: `docs/decisions/018-academic-sharing-redesign.md`.

Hedef kitle: Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları. Slogan: **Sende durmasın, geleceğe ulaşsın.** Platform üniversitenin resmî hizmeti değildir; mevcut bağımsız platform açıklaması korunur.

## Kararlar (lead, 2026-12-17)
- **Logo dosyaları değişmez** (proje sahibi: "logo dosyaları kalsın şimdilik"). Mevcut logo/ikon kalır; yeni renkler uygulanır.
- Satış, takas, fiyat, pazarlık, ödeme, popüler/trend/öne çıkan YOK. Kartlarda "karşılıksız"/"takas"/fiyat rozeti yok.
- Eski SWAP/FIXED/NEGOTIABLE kayıtları DB'de olduğu gibi kalır (sahip onayı olmadan dönüştürme yok). Yeni/düzenlenen ilanlarda fiyat modu seçimi yok; sunucu `priceMode=FREE, priceKurus=0` yazar. Admin inceleme ekranında eski takas ilanı "Eski takas ilanı" uyarısıyla görünür; admin gerekçeyle reddedip sahibi karşılıksız olarak yeniden göndermeye yönlendirebilir.
- Enum'lardan değer silinmez (additive).
- Mezun alternatif doğrulaması, e-posta bildirim tercihleri: karar bekliyor, bu işte yapılmaz (rapora yaz).

## 1. Tasarım sistemi (`src/app/globals.css`, `docs/DESIGN.md`)
- Tokenlar: lacivert `#061832` (navy, ana metin/başlık/header), turuncu `#FF9000` (CTA butonları; üzerindeki metin lacivert — beyaz metin AA geçmez), turkuaz `#62DCC4` (destek vurgusu, seçili filtre, odak halkası eşlikçisi), zemin beyaz / kırık beyaz `#F7F8FA`, metin koyu. Odak rengi AA kontrastlı lacivert/turkuaz kombinasyonu. Eski `--forest*`/`--lime*` tokenlarını yeni anlamlı isimlerle değiştir (`--navy`, `--accent`, `--support`), tüm kullanım yerlerini güncelle; yeşil kalıntı kalmasın.
- Minimal, akademik: aşırı gölge/animasyon/rozet yok. Ortak Card/Button/Icon/Form bileşenleri `src/features/ui` içinde tekilleştir. `docs/DESIGN.md` güncelle.
- Kontrast: tüm metin/arka plan çiftleri WCAG AA; bunu kontrol eden unit test (renk çiftleri listesi + kontrast hesap fonksiyonu).

## 2. Header / footer / genel kopya
- Header: logo → `/`; Ana Sayfa, Keşfet, Forum; arama kutusu placeholder "Kitap, ders notu, araç gereç ara..." (tüm kategorilerde arar → `/kesfet?q=`); sağda Favoriler, Mesajlar, Bildirimler (gerçek okunmamış sayılar mevcut altyapıdan), Profil menüsü, turuncu "İlan paylaş". Misafirde giriş/kayıt. Mobil: mevcut alt navigasyon korunur, hiçbir işlev kaybolmaz, ikonlarda erişilebilir etiket.
- Footer: Hakkımızda, Nasıl çalışır?, SSS, İletişim, Topluluk kuralları, Gizlilik politikası, Kullanım koşulları + "Kampüs360 bağımsız bir öğrenci platformudur; Akdeniz Üniversitesi'nin resmî hizmeti değildir." (mevcut ifade varsa koru).
- Tüm kitap/takas/satış odaklı kopyaları, sayfa başlıklarını, metadata/SEO açıklamasını, manifest adını/açıklamasını, boş durum ve sistem mesajlarını güncelle. `grep -ri "takas\|satış\|satıl\|fiyat\|pazarlık\|ikinci el"` kullanıcıya görünen metinlerde sıfır olmalı (kod identifier'ları, eski enum adları ve hukuki "satış yapılmaz" cümleleri hariç).

## 3. Ana sayfa (`/`)
- Hero/slider: mevcut hero/slider altyapısını koru, içerik 3 slayt: (1) "Sende durmasın, geleceğe ulaşsın." genel amaç, (2) "Bilgini bir sonraki nesle aktar." kitap ve notlar, (3) "Kullanmadığın araçlar başkasına yeter." araç gereç. Görseller: kitap, not kağıdı, pergel, T cetveli, hesap makinesi, dosya/bulut simgeleri (lucide ikonları veya yerel SVG; harici görsel yok). İki eylem: "İlan paylaş" (turuncu), "İlanları keşfet". Otomatik geçiş varsa: duraklat butonu, `prefers-reduced-motion`'da kapalı, klavye ile gezinme.
- Kategoriler: Kitaplar, Ders notları, Araç gereçler, Dijital kaynaklar, Diğer akademik materyaller → `/kesfet?kategori=<slug>`.
- Son ilanlar: statik/sentetik örnek kartlar KALDIRILIR; gerçek, onaylı (`publicListingListWhere`) son 8 ilan `publishedAt DESC`; misafir de görür (ADR-012 kampüs kuralı). Kart: görsel (dijitalde dosya türü simgesi), başlık, kategori, bölüm/ders, yayın zamanı, favori butonu. "Tüm ilanları keşfet" + gerçek boş durum.
- Nasıl çalışır: Materyalini paylaş → İlanın yönetici tarafından incelenir → Onaylanınca öğrencilerle iletişime geç → Dayanışmaya katkıda bulun. "Paylaşmak anında yayın değil, onaya göndermektir" açıkça.

## 4. Veri modeli (additive migration `20261218000100_academic_categories`)
- `ListingCategory` ekle: `NOTES, EQUIPMENT, DIGITAL, OTHER` (BOOK kalır). URL slug eşlemesi: kitaplar=BOOK, ders-notlari=NOTES, arac-gerecler=EQUIPMENT, dijital-kaynaklar=DIGITAL, diger=OTHER.
- `Listing.materialType` enum `PHYSICAL | DIGITAL` (default PHYSICAL; DIGITAL kategori ⇒ DIGITAL; NOTES fiziksel veya dijital olabilir). `condition` yalnız fiziksel için zorunlu → kolonu nullable yap (mevcut değerler korunur).
- Yeni model `ListingFile`: `id, listingId, storageKey @unique, originalName, mimeType, sizeBytes, fileKind (PDF|DOCX|PPTX|XLSX|TXT|IMAGE), revisionState (LIVE|PROPOSED|PROPOSED_DELETE — ListingImage ile aynı mantık), createdAt`. Dijital ilanda en az 1, en çok 5 dosya; dosya başı 20 MB.
- `Listing.rightsConfirmedAt DateTime?` — dijital ilan gönderiminde "Bu dosyayı paylaşma hakkım var / telif ihlali içermiyor" onay kutusu zorunlu; sunucu zaman yazar.
- Moderasyon: dosya ekleme/silme "önemli değişiklik" (ADR-017 EDIT akışı), snapshot'a dosya listesi girer, admin inceleme ekranında dosyalar indirilebilir.

## 5. Dijital dosya güvenliği
- Yükleme: streaming limit, magic-byte doğrulama (PDF `%PDF`, OOXML zip + `[Content_Types].xml` içeriği, TXT UTF-8, görseller mevcut image pipeline), uzantı/mime uyuşmazlığı reddi, dosya adı sanitize, özel S3 anahtarı (mevcut `src/lib/storage.ts`). Makro içeren `docm/pptm/xlsm` reddedilir. Virüs taraması yok → rapora "karar bekliyor" olarak yaz.
- İndirme `GET /api/listings/[id]/files/[fileId]`: yalnız giriş yapmış kampüs üyesi + ilan public detail kuralını (APPROVED) geçiyorsa + dosya LIVE; sahip ve staff her durumda. `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, rate limit. Misafir: giriş kartı.
- Dijital ilanda fiziksel teslim/talip ol/rezervasyon YOK; detayda "Dosyayı indir" ve isteğe bağlı mesaj.

## 6. Keşfet (`/kesfet`)
- Takas/Karşılıksız filtresi kaldırılır. Filtreler: kategori, bölüm, ders, materyal tipi (fiziksel/dijital), kullanım durumu (yalnız fiziksel), dosya türü (yalnız dijital). İlgisiz filtreler gizlenir. Varsayılan sıralama en yeni (`publishedAt DESC`); popülerlik yok.
- Arama başlık, açıklama, kategori adı, ders ve bölümde; Türkçe karakter ve büyük/küçük harf duyarsız (mevcut alias/normalize altyapısını genişlet; "termo 2" çalışmaya devam etmeli).
- Filtreler URL'de; geri dönüşte korunur; sonuç sayısı, "Filtreleri temizle", sonuç yok durumu. Mobil filtre paneli. Kartlar ana sayfayla aynı bileşen.
- Bölüm listesi `prisma` kampüs kataloğundan gelir (sabit kodlama yok). Kataloğu Akdeniz Üniversitesi Mühendislik Fakültesi'nin resmî bölüm listesiyle karşılaştır (resmî site: muhendislik.akdeniz.edu.tr); eksik bölüm varsa `ensureCampusReference` içine yalnız EKLE (mevcut satırları değiştirme), kaynağı rapora yaz. Doğrulayamazsan değiştirme, raporla.

## 7. İlan detay / form
- Detay: galeri veya dosya listesi, başlık, kategori, yayın tarihi, açıklama, bölüm/ders, fizikselde durum, dijitalde dosya türü/boyut. İlan sahibi profil linki ve "Kampüs e-postası doğrulandı" ifadesi (aktif öğrencilik garantisi gibi sunma). E-posta/telefon gösterme. Eylemler: Talip ol (yalnız fiziksel), Mesaj gönder, Favori, Bağlantıyı paylaş (Web Share API + kopyala yedeği), İlanı bildir. Sahip kendi ilanında yönetim eylemlerini görür. Fiziksel ilanda "Kampüste kalabalık, kamusal bir yerde buluşun" güvenlik notu. Durumlar: Yayında / Teslim sürecinde / Tamamlandı.
- Form (`/ilan/yeni`, `/ilan/[id]/duzenle`): kategoriye göre dinamik alanlar; fiyat/takas/karşılık alanı yok; dijitalde dosya yükleme (ilerleme göstergesi) + hak onayı; fizikselde durum + görseller (mevcut 6 sınır). Taslak ve ön izleme mevcut akışla korunur. Son buton "Onaya gönder" (ADR-017).

## 8. Taleplerim (`/profil/talepler`)
- Sekmeler "Gelen talepler" / "Gönderdiğim talepler": ilan, karşı taraf (maskeli ad), tarih, durum, sohbet linki; kabul/ret (sahip), iptal (gönderen). Mevcut Offer servisini kullan (ADR-013 amount 0, tek ACCEPTED kısıtı korunur). Profil menüsüne link. Gerekirse küçük liste API'si `GET /api/me/offers?direction=incoming|outgoing`.

## 9. Profil / favoriler / ayarlar
- Profil menüsü: İlanlarım, Taleplerim, Favorilerim, Forum paylaşımlarım, Profili düzenle, Ayarlar, Çıkış yap. Profil: bölüm, sınıf veya mezun durumu (mevcut alanlar; yoksa additive opsiyonel alan `studentStatus` enum STUDENT|GRADUATE ve `classYear Int?`), kısa biyografi (`bio String?` max 280, yoksa ekle), katılım tarihi, isteğe bağlı tamamlanan paylaşım sayısı. Puan/sıralama yok. Başkasının profilinde yalnız herkese açık bilgi + onaylı yayındaki ilanlar.
- Favoriler: aynı kart bileşeni; artık yayında olmayan ilan için yalnız "Artık yayında değil" + kaldır butonu (ADR-017 maskesi korunur). Boşsa Keşfet'e yönlendir.
- Ayarlar: mevcut profil düzenleme, şifre değiştirme (yoksa Better Auth changePassword ile ekle, mevcut oturum güvenliği kurallarına uy), engellenen kullanıcılar, hesap silme talebi (veri etkisini açıklayan metin + teyit), çıkış. Bildirim tercihleri: yalnız mevcutsa koru.

## 10. Forum
- "Satış ilanları" vb. ifadeleri kaldır; konu oluşturma formunda "İlan paylaşmak için İlan paylaş'ı kullan; forumda satış/takas yasaktır" topluluk notu.
- Önerilen kategoriler: Genel, Ders yardımı, Akademik kaynaklar, Kampüs yaşamı, Staj ve kariyer, Mühendislik projeleri ve takımlar, Öneri ve geri bildirim. Bootstrap'e yalnız EKSİK olanları ekle (`akademik-kaynaklar`, `muhendislik-projeleri-ve-takimlar`); mevcut `kitap-ve-notlar` slug'ını değiştirme, görünen adını yalnız bootstrap yeni kurulumda "Akademik kaynaklar" ile çakışmayacak şekilde bırak; mevcut DB satırlarına dokunma (admin panelden yeniden adlandırılabilir — rapora yaz).

## 11. Bilgi sayfaları
Yeni statik sayfalar: `/hakkimizda`, `/nasil-calisir`, `/sss` (ilan onayı, red, yeniden gönderme, düzenleme onayı, mezun kaydı, dijital kaynaklar, güvenli buluşma), `/iletisim` (info@kampus360.online, mailto; form yok), `/topluluk-kurallari` (karşılıksız paylaşım, uygunsuz içerik, telif, güvenlik, satış/takas yasağı), `/gizlilik` ve `/kullanim-kosullari` (gerçek veri akışına uygun: kampüs e-postası, maskeli ad, profil fotoğrafı moderasyonu, mesajlar, S3 depolama, Hostinger SMTP, silme talebi; "Son güncelleme" tarihi). Hukuki metinler proje sorumlularının onayına sunulacak taslaktır → rapora yaz. sitemap'e yalnız bu statik sayfalar eklenebilir. 404 sayfası yeni tasarımla.

## 12. Testler
- Unit: kategori slug eşlemesi, filtre görünürlük mantığı, dosya magic-byte doğrulayıcı, kontrast.
- Integration: dijital ilan oluştur → hak onayı yoksa 400 → onaya gönder → onaysızken dosya indirme başkasına 404 → onay → üye indirir, misafir 401 → dosya değiştirme EDIT akışı; makrolu/uyumsuz dosya reddi; yeni ilanda body'deki priceMode/priceKurus yok sayılır; kategori+materyal+dosya türü filtre kombinasyonları; offers listesi API yetkisi.
- E2E: ana sayfa gerçek son ilanları gösterir; kategori kartı doğru filtreyle Keşfet'i açar; dijital ilan akışı; Taleplerim sekmeleri; bilgi sayfaları ve footer linkleri 200; 360/390/768/1440 taşma yok; kullanıcıya görünen metinlerde takas/satış/fiyat yok.
- Mevcut testler (unit 212, integration 235, e2e 52) güncellenerek geçmeye devam etmeli.
