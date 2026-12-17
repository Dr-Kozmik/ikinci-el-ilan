# Ek geliştirme komutu — Yönetici onay ve moderasyon sistemi (proje sahibi, 2026-12-17)

Hem ilanlar hem forum konuları için zorunlu yönetici onayı. Özet (tam metin proje sahibinde):

1. İlan: her yeni ilan onaya gider; onay bekleyen ilan başkalarına görünmez; admin onaylar / gerekçeli reddeder; reddedilen düzenlenip yeniden gönderilir; yayındaki ilanda önemli değişiklik yeniden onay ister.
2. Forum: her yeni konu onaya gider; onaysız konu forumda, aramada, profillerde görünmez; admin başlık/açıklama/ekleri inceler; onay/gerekçeli ret; reddedilen düzenlenip yeniden gönderilir; önemli değişiklik yeniden onay; yanıtlar ön onaysız yayınlanır ama şikâyet/moderasyona tabidir.
3. Yönetici paneli: onay bekleyen ilanlar, onay bekleyen konular, onaylanan, reddedilen, şikâyet edilen ilanlar/konular/yanıtlar, yayından kaldırılan içerikler, moderasyon işlem geçmişi; bekleyen sayıları; incele/onayla/reddet/kaldır; tarih, işlem sahibi, gerekçe kaydı.
4. Bildirimler: onaya gönderildi, onaylandı, reddedildi (gerekçe), kaldırıldı, yeniden onay gerekiyor; kullanıcı durumları profilinden izler.
5. Güvenlik: kural backend/API/DB/arama/dosya erişiminde de uygulanır; normal kullanıcı onayı atlayamaz, doğrudan yayınlayamaz, yönetici yetkisine erişemez. Farklı rollerle test edilecek. Çelişkide bu belge, önceki Kampüs360 geliştirme dokümanına üstün gelir.

Uygulama spesifikasyonu: `docs/specs/MODERATION_APPROVAL.md`.
