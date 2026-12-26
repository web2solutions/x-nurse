# @x-nurse/web

The customer app: the signed-in single-page application where a person (and their group)
tracks inventory, protocols and dose schedules, weight training, and nutrition (specs 001,
007, 008). It replaces the Ionic prototype `apps/client` as the customer web app and is
installable as a PWA (decision 0005). The product records and calculates; it never
prescribes and it is not a store.

## Stack

- Vite 8 + React 19 + React Router 8; Tailwind CSS 4 (`@tailwindcss/vite`) and the shared
  components of `@x-nurse/ui`; icons from `lucide-react`.
- Server state through `@tanstack/react-query`; the API is reached only via the typed
  client and schemas of `@x-nurse/contracts`. Domain rules do not decide results in the
  browser (decision 0005).
- Session: refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie; access
  token in memory; no health data in `localStorage` or the service-worker cache.
- The dev server and preview proxy `/v1` to `API_ORIGIN` (default
  `http://127.0.0.1:8788`).

## Run

Usually through the root stack (`bun run dev`), which starts it on port 5176. Standalone:

```sh
bun run --filter @x-nurse/web dev      # http://127.0.0.1:5176
bun run --filter @x-nurse/web build    # tsc + vite build
```

In end-to-end runs the port moves by `E2E_PORT_OFFSET` (see `e2e/origins.ts`); Playwright
uses this app as `baseURL`. Outside CI the offset is required (XNU-277).

## Layout

```
src/
├── main.tsx               # entrypoint
├── app.tsx                # route table (see below)
├── shell.tsx              # app shell and navigation
├── session.tsx            # customer session provider and gates
├── api.ts                 # API client wiring (contracts + react-query)
├── art.tsx, empty.tsx, skeletons.tsx, system-status.tsx
│                          # shared visual states (decision 0008, spec 009)
├── router-link.tsx        # link wrapper
└── pages/                 # today, schedule (agenda), inventory, estimate, nutrition
                           # (+ measurements, target, settings), training (+ routine,
                           # session, history, social, ranking, settings), profile,
                           # members, invitation, settings, appearance, writing,
                           # auth (sign-in/up, recovery), coming-soon
```

Routes (Portuguese slugs): `/entrar`, `/criar-conta`, `/esqueci-a-senha`,
`/recuperar-senha`, `/confirmar`, `/convite/:token`, and the signed-in area: `/hoje`,
`/agenda`, `/estoque`, `/estimativa`, `/nutricao` (+ `/medidas`, `/meta`, `/ajustes`),
`/treinos` (+ `/rotinas/:id`, `/sessao/:id`, `/historico`, `/social`, `/ranking`,
`/ajustes`), `/perfil`, `/grupo`, `/configuracoes`, `/aparencia`, `/blogs`.

## Workspace dependencies

- `@x-nurse/contracts` — route paths, schemas, typed API client.
- `@x-nurse/ui` — shared interface components (decision 0008).
- `@x-nurse/i18n` — screen copy.
- `@x-nurse/fixtures` — test/dev fixtures only; runtime code must not read it
  (AGENTS.md §9).

## Environment

A production build needs `VITE_API_URL`, the public address of the API (035/FR-010). The Vite dev server and preview read `API_ORIGIN`
from the root `.env` to proxy `/v1`; the API must list this origin in `ALLOWED_ORIGINS`
(`http://127.0.0.1:5176` locally), and `APP_ORIGIN` points to it for e-mail links.

## Governing specs and decisions

- [spec 001 — MVP domain](../../specs/features/001-mvp-domain/spec.md) — the primary spec
  (inventory, protocols, schedule, members).
- [007 — Weight training](../../specs/features/007-weight-training/spec.md),
  [008 — Nutrition](../../specs/features/008-nutrition/spec.md),
  [009 — Interface experience](../../specs/features/009-interface-experience/spec.md).
- Session and security behavior comes from
  [spec 002 — Platform backend](../../specs/features/002-platform-backend/spec.md) and
  decisions [0005](../../specs/decisions/0005-web-platform-and-code-standard.md),
  [0006](../../specs/decisions/0006-customer-session-lifetime.md) (session lifetime),
  [0008](../../specs/decisions/0008-shared-interface-composition.md) (shared interface).
