# ADR-009 — Local implementation baseline
Date: 2026-12-04. Status: accepted for local implementation.

Use the existing modular monolith contract. Pin Node 24.22.0, pnpm 10.32.1, Next.js 16.5.0, React 19.3.1, Prisma/client/pg adapter 7.10.1, Better Auth 1.7.29, TypeScript 5.9.3 and Tailwind 4.3.5. Prisma's default npm tag currently resolves to an 8.0 release candidate; explicitly retain stable 7.x supported by Better Auth's peer range. PostgreSQL is the sole durable authority. No production deployment is authorized.

Prisma generated code is ignored and regenerated during build. A single SQL migration owns auth and application tables. Enforce one ACCEPTED offer per listing with a partial unique index, combined with a listing row lock. Allocate user event cursors under sorted per-user locks within the business transaction. Auth, marketplace and realtime agents own disjoint paths; lead owns shared contracts and route integration.

Public landing uses labeled synthetic examples; actual listings require verified campus membership. Local mail is captured by Mailpit. Never add a demo authentication bypass. All test accounts are synthetic and no real mailbox is contacted. Skill provenance and licenses are recorded separately in docs/RESEARCH.md.

Verification pending: actual package installation, generated schema, PostgreSQL migration, lint/typecheck/build, auth/realtime/browser tests. See PROJECT_STATE.md for gate evidence.
