# @x-nurse/backoffice-web

The operator console of x-nurse: the internal single-page application the team uses to run
the product — catalog and product guides, accounts and support, audit, scheduled work —
behind operator sign-in with role-based screens (spec 003). It replaces the string-HTML
prototype in `apps/backoffice` (decision 0005) and is not distributed to customers.

## Stack

- Vite 8 + React 19 + React Router 8 (a data router via `createBrowserRouter`, so screens
  can block navigation with unsaved changes).
- Tailwind CSS 4 (`@tailwindcss/vite`) and the shared components of `@x-nurse/ui`; icons
  from `lucide-react`.
- Talks to the API only through the typed client and schemas of `@x-nurse/contracts`; the
  dev server proxies `/v1` to `API_ORIGIN` (default `http://127.0.0.1:8788`).
- Operator session: refresh token in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie;
  access token in memory (decision 0005).

## Run

Usually through the root stack (`bun run dev`), which starts it on port 5177. Standalone:

```sh
bun run --filter @x-nurse/backoffice-web dev     # http://127.0.0.1:5177
bun run --filter @x-nurse/backoffice-web build   # tsc + vite build
```

In end-to-end runs the port moves by `E2E_PORT_OFFSET` (see `e2e/origins.ts`). Outside CI
the offset is required: a local run that omits `E2E_PORT_OFFSET` stops before it starts a
server (XNU-277). CI may omit it and use 0. A test operator is created with
`bun run operator:create`.

## Layout

```
src/
├── main.tsx             # entrypoint
├── app.tsx              # route table (see below)
├── shell.tsx            # office shell: sidebar/navigation for operator areas
├── session.tsx          # OfficeSessionProvider + RequireOperator gate
├── api.ts               # API client wiring (contracts)
├── router-link.tsx      # link wrapper
└── pages/               # dashboard, accounts, catalog, product-editor, audit,
                         # training, nutrition, sign-in, coming-soon, out-of-scope
```

Routes: `/entrar` (sign-in); gated by `RequireOperator`: `/painel`, `/contas`,
`/catalogo`, `/catalogo/:id`, `/auditoria`, `/treinos`, `/alimentos`. Menu areas still
planned (`/feedback`, `/afiliados`, `/categorias`, `/guia`, `/noticias`, `/termos`,
`/jobs`, `/cambio`, `/operadores`) land on an explicit coming-soon page; anything else
falls to the out-of-scope catch-all.

## Workspace dependencies

- `@x-nurse/contracts` — route paths, schemas, typed API client.
- `@x-nurse/ui` — shared interface components (decision 0008).

## Environment

No server-side variables of its own. The Vite dev server and preview read `API_ORIGIN`
from the root `.env` to proxy `/v1`; the API must list this app's origin in
`ALLOWED_ORIGINS` (`http://127.0.0.1:5177` locally).

## Governing specs and decisions

- [spec 003 — Backoffice](../../specs/features/003-backoffice/spec.md) — the primary spec
  (roles: super admin, catalog editor, support, affiliate finance).
- [spec 009 — Interface experience](../../specs/features/009-interface-experience/spec.md)
  (visual and interaction experience of the surface).
- [007 — Weight training](../../specs/features/007-weight-training/spec.md) and
  [008 — Nutrition](../../specs/features/008-nutrition/spec.md) for the `/treinos` and
  `/alimentos` admin screens.
- Decisions [0002](../../specs/decisions/0002-backend-backoffice.md) and
  [0005](../../specs/decisions/0005-web-platform-and-code-standard.md).
