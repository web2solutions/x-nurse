# @x-nurse/site

The public website: server-rendered pages that search engines can index — the peptide and
supplement catalog, product pages, guides, calculators, nutrition and training public
pages, and the legal pages — leading visitors to the free customer app (`apps/web`).
Anyone can read it; no sign-in exists here. The product is informational only: no prices,
no commerce.

## Stack

- Next.js 16 (App Router) + React 19, server-side rendering; Tailwind CSS 4
  (`@tailwindcss/postcss`) and shared components of `@x-nurse/ui`.
- `transpilePackages` pulls `@x-nurse/ui`, `@x-nurse/contracts` and `@x-nurse/i18n`
  straight from the workspace (`next.config.mjs`).
- The server side calls the API directly at `API_ORIGIN`; catalog access goes through
  `src/lib/catalog.ts`.
- **Read `AGENTS.md` in this directory before changing code:** this Next.js version has
  breaking changes versus training data; consult `node_modules/next/dist/docs/`.

## Run

Usually through the root stack (`bun run dev`), which starts it on port 3100. Standalone:

```sh
bun run --filter @x-nurse/site dev      # http://127.0.0.1:3100
bun run --filter @x-nurse/site build
bun run --filter @x-nurse/site start
```

Development, builds and production `start` run Next.js under the pinned Bun runtime.

In end-to-end runs the port moves by `E2E_PORT_OFFSET` (see `e2e/origins.ts`); Playwright
waits on `/v1/health` (the site proxy to the API). Outside CI the offset is required: a local run that omits
`E2E_PORT_OFFSET` stops before it starts a server (XNU-277). CI may omit it and use 0.

## Layout

```
src/
├── app/                     # App Router routes (Portuguese slugs)
│   ├── page.tsx             # home
│   ├── peptideos/           # peptide catalog index + [slug] product pages
│   ├── suplementos/         # supplement catalog index + [slug] pages
│   ├── alimentos/[id]/      # public food pages (spec 008)
│   ├── exercicios/[name]/   # public exercise pages (spec 007)
│   ├── programas/[id]/      # published training programs (spec 007)
│   ├── calculadoras/        # public calculators (e.g. reconstitution)
│   ├── em-breve/            # coming-soon
│   ├── privacidade/         # privacy policy
│   └── termos/              # terms of use
├── components/              # catalog-page, product-page, product-card,
│                            # nutrition-pages, training-pages, reconstitution-calc,
│                            # faq, illustrations, legal-page, site-header, site-footer
└── lib/                     # catalog.ts (API reads), urls.ts
```

## Workspace dependencies

- `@x-nurse/contracts` — API schemas and typed client for server-side reads.
- `@x-nurse/ui` — shared interface components (decision 0008).

## Environment

- `API_ORIGIN` — where the server fetches the catalog (default
  `http://127.0.0.1:8788`); the API must list this origin in `ALLOWED_ORIGINS`
  (`http://127.0.0.1:3100` locally).
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL` — public addresses written in
  the build. A production build stops without them (035/FR-010).
- `SITE_REFRESH_SECRET` — verifies the signed refresh of the API (002/FR-024).
- The site stores no data of its own.

## Governing specs and decisions

- [spec 005 — Public website](../../specs/features/005-public-site/spec.md) — the primary
  spec (indexable catalog, product pages, comparisons, guide, glossary, calculators).
- [001 — MVP domain](../../specs/features/001-mvp-domain/spec.md) (catalog and calculator
  rules), [006 — Seed and catalog import](../../specs/features/006-seed-and-catalog-import/spec.md)
  (where the catalog content comes from),
  [007 — Weight training](../../specs/features/007-weight-training/spec.md) and
  [008 — Nutrition](../../specs/features/008-nutrition/spec.md) (public exercise, program
  and food pages), [009 — Interface experience](../../specs/features/009-interface-experience/spec.md).
- [Decision 0005](../../specs/decisions/0005-web-platform-and-code-standard.md) (SSR on its
  own origin, separate from the customer app).
