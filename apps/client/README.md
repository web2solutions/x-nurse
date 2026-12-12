# @x-nurse/client

The original customer app prototype: an Ionic-flavored, framework-free TypeScript client
with Capacitor configuration for store builds. **Being retired:** decision 0005 made
[`apps/web`](../web/README.md) (React SPA) the customer web app, and the Ionic work
continues later as `apps/mobile`. This app remains as a tested reference of the customer
screens; it is not part of the running product (the root `bun run dev` stack does not start
it).

## Stack

- Vite 8 + plain TypeScript; Ionic UI components loaded from `@ionic/core`
  (`defineCustomElements`), no framework runtime.
- Capacitor 8 (`capacitor.config.json`: appId `app.xnurse.client`, `webDir: dist/store`)
  for the store target.
- `vite-plugin-pwa` for the installable targets.
- `@x-nurse/contracts`, `@x-nurse/domain`, `@x-nurse/i18n` as the only workspace deps.

## Run

```sh
bun run --filter @x-nurse/client dev           # http://127.0.0.1:5173 (proxies /v1 to 127.0.0.1:8788)

# Three build targets, one per mode (vite.config.ts):
bun run --filter @x-nurse/client build:web     # dist/web
bun run --filter @x-nurse/client build:pwa     # dist/pwa  (PWA manifest + service worker)
bun run --filter @x-nurse/client build:store   # dist/store (Capacitor webDir; no PWA plugin)
bun run --filter @x-nurse/client build         # all three
```

## Layout

```
src/
├── main.ts / index.ts   # boot: loads Ionic, mounts the shell
├── shell.ts, routes.ts  # screen composition and navigation
├── *-screen.ts          # one module per screen: catalog, compare, simulator, calculator,
│                        # inventory, protocol, schedule, progress, lab, alerts, news,
│                        # proposal, order, affiliate, free, public, delete, account
├── household.ts, members.ts, profile.ts, group.ts, sites.ts, uses.ts,
│   quantity.ts, windows.ts, outcome.ts
│                        # domain-facing modules, each with its .test.ts
├── copy.ts              # screen copy
└── app.css
capacitor.config.json    # store build settings
public/                  # static assets
```

## Workspace dependencies

- `@x-nurse/contracts` — API contract and typed client.
- `@x-nurse/domain` — domain rules the screens exercise.
- `@x-nurse/i18n` — screen copy.

## Environment

None of its own. The dev server proxies `/v1` to `http://127.0.0.1:8788` (hardcoded in
`vite.config.ts`); the production customer app is `apps/web`.

## Governing specs and decisions

- [spec 001 — MVP domain](../../specs/features/001-dominio-mvp/spec.md) — the customer
  flows this prototype covers.
- [Decision 0005](../../specs/decisions/0005-web-platform-and-code-standard.md) — records
  the replacement by `apps/web` and the move of Ionic work to `apps/mobile`.
