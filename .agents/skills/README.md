# Skill registry
Project skills in this directory are authored for kampüs. External upstream sources were checked for relevance; their full packages are not yet installed. Before installation inspect source, license, dependencies/scripts and pin revision; install project-local only, never global. Use official tools' documented agent-specific discovery paths. Project rules prevail. Do not use remote deploy skills.
| Upstream | Scope |
|---|---|
| https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices | React/Next performance |
| https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines | UX/accessibility |
| https://github.com/anthropics/skills/tree/main/skills/frontend-design | intentional visual implementation; license review |
| https://github.com/anthropics/skills/tree/main/skills/webapp-testing | browser testing; license review |
| https://github.com/supabase/agent-skills/tree/main/skills/supabase-postgres-best-practices | PostgreSQL indexes, concurrency and security |
| https://github.com/prisma/skills | Prisma CLI/client for chosen version |
Use npx skills --help and list upstream skill names before installing; review and pin the CLI and upstream revision. Prefer local SKILL.md for domain invariants. No scripts executed during this documentation bootstrap.

See [the research report](../../docs/RESEARCH.md) for reviewed upstream revisions, licenses, and installation status. Upstream installation is pending.
