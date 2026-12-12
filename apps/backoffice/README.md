# @x-nurse/backoffice

The original operator console, written as dependency-free TypeScript that renders string
HTML straight into the DOM. **Superseded:** decision 0005 replaced this app with
[`apps/backoffice-web`](../backoffice-web/README.md) (React + shared `packages/ui`). It
stays in the tree as a tested reference of the backoffice flows and copy; new operator
features go to `apps/backoffice-web`.

## Stack

- Vite + plain TypeScript, no UI framework, no React.
- Screens are classes/functions that return HTML strings; interactions bind through a
  minimal click-root wrapper (`src/main.ts`).
- `@x-nurse/domain` for rules and `@x-nurse/i18n` for copy — the only runtime deps.

## Run

```sh
bun run --filter @x-nurse/backoffice dev     # http://127.0.0.1:5174
bun run --filter @x-nurse/backoffice build
```

Note: the root `bun run dev` stack and the Playwright harness start `apps/backoffice-web`
(port 5177), not this app. This app is not part of the running product.

## Layout

```
src/
├── main.ts / index.ts   # boot: mounts the office shell on #app
├── office.ts / shell.ts # screen composition and navigation
├── catalog.ts, news.ts, accounts.ts, affiliates.ts, audit.ts, operators.ts,
│   deletion.ts, feedback.ts, jobs.ts, terms.ts, resend.ts, reveal.ts
│                        # one module per backoffice area, each with its .test.ts
├── guards.ts, session.ts, origin.ts, confirm.ts, a11y.ts, copy.ts, dashboard.ts
└── *.test.ts            # bun:test unit tests next to each module
```

## Workspace dependencies

- `@x-nurse/domain` — domain rules the screens exercise.
- `@x-nurse/i18n` — screen copy.

## Environment

None of its own. As a static prototype it does not talk to the API; the real operator
console (`apps/backoffice-web`) is the one that consumes `/v1` through `API_ORIGIN`.

## Governing specs and decisions

- [spec 003 — Backoffice](../../specs/features/003-backoffice/spec.md) (roles, areas,
  draft/publish, audit).
- [Decision 0005](../../specs/decisions/0005-web-platform-and-code-standard.md) — records
  that `apps/backoffice-web` replaces this app.
