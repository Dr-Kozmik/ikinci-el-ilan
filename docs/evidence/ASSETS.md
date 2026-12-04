# Demo & Fixture Assets

All demo product photos in `public/assets/demo/` are original synthetic assets generated locally for this project via [`scripts/generate-demo-photos.ts`](../../scripts/generate-demo-photos.ts) (SVG scene composited and encoded to WebP with `sharp`). No third-party stock images, publisher covers, or copyrighted materials are used.

- **License**: Project-owned (original synthetic assets created in-repo).
- **Format & dimensions**: `1200×900` (4:3), WebP (quality 86), no EXIF/GPS metadata.
- **Reproduce locally**: `pnpm exec tsx scripts/generate-demo-photos.ts`

## Asset Inventory

| File | Course / Subject | Dimensions | Used In |
| --- | --- | --- | --- |
| `public/assets/demo/termodinamik-2.webp` | Termodinamik II (`MAK-202`) | 1200×900 WebP | Public landing sample (`/`), `prisma/seed.ts` MinIO upload, responsive E2E capture |
| `public/assets/demo/mukavemet-1.webp` | Mukavemet I (`MAK-201`) | 1200×900 WebP | Public landing sample (`/`), `prisma/seed.ts` MinIO upload |
| `public/assets/demo/akiskanlar-mekanigi.webp` | Akışkanlar Mekaniği (`MAK-301`) | 1200×900 WebP | Public landing sample (`/`), `prisma/seed.ts` MinIO upload |
| `public/assets/demo/lineer-cebir.webp` | Lineer Cebir (`MAT-104`) | 1200×900 WebP | `prisma/seed.ts` MinIO upload |
| `public/assets/demo/veri-yapilari.webp` | Veri Yapıları ve Algoritmalar (`BM-204`) | 1200×900 WebP | Public landing sample (`/`), `prisma/seed.ts` MinIO upload |
| `public/assets/demo/genel-kimya-1.webp` | Genel Kimya I (`KIM-101`) | 1200×900 WebP | `prisma/seed.ts` MinIO upload |
