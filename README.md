# kampüs. — Üniversite ikinci el ilan platformu

Öğrenci e-postasıyla erişilen, ödeme almayan ilan, teklif ve sohbet uygulaması. Akdeniz Üniversitesi pilot; marka adı geçicidir.

Başlangıç: [AGENTS.md](AGENTS.md), [ürün ve mimari](docs/ARCHITECTURE.md), [tasarım](docs/DESIGN.md), [kararlar](docs/decisions/README.md), [kurallar](.agents/rules/engineering.md), [skills](.agents/skills/README.md), [uygulama promptu](docs/TERMINAL_PROMPT.md), [durum](docs/PROJECT_STATE.md).

Uygulama çalışır durumda: ilan, arama, sohbet/teklif, bildirim, forum (`/forum`), yönetim paneli (`/yonetim`, USER/MODERATOR/ADMIN rolleri, denetim günlüğü) ve hesap silme talebi (`/ayarlar`). Yerel kurulum: [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md). Kontroller: `pnpm lint && pnpm typecheck && pnpm test && pnpm db:migrate && pnpm test:integration && pnpm build && pnpm test:e2e`. Denetim ve plan: [docs/AUDIT-2026-12.md](docs/AUDIT-2026-12.md). Canlıda `AUTH_TRUSTED_IP_HEADER` (ör. `x-real-ip`) ayarlanmalı; yoksa başlangıçta uyarı loglanır.
