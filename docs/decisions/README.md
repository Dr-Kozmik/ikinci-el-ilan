# ADR register

- [ADR-019 owner deletion](019-deletion.md): owners delete own listings in every state except during an agreement (hard delete without history, otherwise `DELETED` status with requests rejected, favorites and photos/files removed, audit); "Sohbeti sil" hides a conversation and its history for one member until a new message arrives.

- [ADR-018 academic sharing redesign](018-academic-sharing-redesign.md): academic navy/orange/turquoise design system (logo files unchanged), free-only sharing with legacy swap preservation, academic categories and private digital resource files, optional profile fields, Taleplerim, password change, draft legal/info pages, and open pilot decisions.

- [ADR-016 passwords and profile photos](016-password-and-profile-photos.md): one-time verification, password login/recovery, optional moderated private profile photos.

- [ADR-015 production SMTP](015-production-smtp.md): dedicated Kampüs360 sender and required Coolify runtime SMTP configuration.
Status: baseline proposed unless user decision explicitly identified. Record date, context, options, decision, consequences, verification and superseding ADR.
- ADR-001 accepted direction: TypeScript/PostgreSQL/Prisma; self-host first. Proposed implementation: single Next.js modular monolith rather than separate NestJS; lower ops burden, revisit when measured.
- ADR-002 product: no transactional commerce; accepted offer is negotiation, explicit reservation.
- ADR-003 proposed: Better Auth Email OTP + exact campus allowlist; no evidence of active enrollment, no documents.
- ADR-004 proposed: durable DB events + SSE + HTTP writes + polling; per-user ordered cursor, atomic outbox. No Redis until measured.
- ADR-005 accepted visual direction: white canvas, forest/lime, responsive V2; exact tokens/typography provisional.
- ADR-006 proposed: private S3 storage adapter, local synthetic demo.
- ADR-007 proposed: pnpm, strict TS, Vitest, Playwright and CI; version compatibility gate.
- ADR-008 proposed: single campus/book MVP, multi-campus schema; additional categories gated.
- [ADR-009 implementation baseline](009-implementation-baseline.md): exact package pins, local-only operation, migration authority and transactional invariants.
- [ADR-010 campus forum](010-forum.md): forum as a module of the monolith; plain text, pg_trgm search, one-way block hiding, rate limits.
- [ADR-011 admin role, audit log, reports](011-admin-roles-and-audit.md): `ADMIN` role, append-only `AuditLog`, generalized `Report` targets, demo seed guard, `promote-admin`.
- [ADR-012 guest browsing](012-guest-browsing.md): signed-out visitors browse ACTIVE listings of the default campus read-only; no seller ids, no writes; per-IP rate limit; stays noindex. Reverses the old members-only listing rule.
- [ADR-013 Kampüs360](013-kampus360-sharing.md): no prices (giveaway or swap), interest requests on `Offer` with amount 0, two-sided handover, masked names + animal avatars, photo moderation queue, rename to Kampüs360. Supersedes the price/offer parts of ADR-002.

- [ADR-017 mandatory moderation](017-mandatory-moderation.md): every new listing and forum topic needs moderator approval; edits of approved content go to review while the live version stays public; submissions, revisions, reasons and audit.
Note: ADR-001 to ADR-008 are one-line records only; their dates, options and consequences were never written down in separate files (audit F-26). They are listed unchanged and are not reconstructed here. ADR-009 and later use the full format.
