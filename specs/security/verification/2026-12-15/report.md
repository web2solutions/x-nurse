# Security verification run — 2026-12-15 (XNU-70 fatia 1)

- **Scope:** dependency vulnerabilities, hard-coded secrets, baseline web exposure (OWASP ZAP
  baseline) of the four apps on the local stack.
- **Code under test:** `origin/main` @ 5d8103c9 (same tree as this branch base).
- **Stack:** real Postgres 16 (docker-compose, worktree `x-nurse-kimi`), API served from the
  running local dev stack on 8788/3100; `apps/web` and `apps/backoffice-web` booted in this
  worktree on 5176/5177 (Vite dev). No code was changed; this is a verification slice.
- **Tool:** `ghcr.io/zaproxy/zaproxy:stable`, `zap-baseline.py` (passive), max 3–5 min per target.

## 1. Dependency audit — CLOSED (evidence renewed)

`bun audit` (855 packages): **no vulnerabilities found**, exit 0.
CI runs this on every build (`.circleci/config.yml`, "Dependency audit" step).
Covers ASVS 1.14.3 / 14.2.1 / 10.3.2 (proof: XNU-16, frozen lockfile with hashes).

- Evidence: `dependency-audit.txt`

## 2. Secret scan — CLOSED (evidence renewed)

`bun run secrets` (custom scanner, `packages/adapters/src/secret-scan.ts`): **exit 0**, no
findings. CI runs this on every build (`.circleci/config.yml`, secret scan step).
Covers ASVS 1.6.3 / 2.10.4 (no hard-coded keys / no secrets in source).

- Evidence: `secret-scan.txt`

## 3. ZAP baseline — API (http://127.0.0.1:8788)

**0 FAIL, 1 WARN (environment artifact), 67 PASS.**

WARN: Non-Storable Content ×3 — the API answers `404` JSON on `/`, `/robots.txt`,
`/sitemap.xml`; a 404 JSON body has no cache directives by design. Not a vulnerability.

Measured headers on the API (curl, any route): `x-content-type-options: nosniff`,
`referrer-policy: no-referrer`, `content-security-policy: default-src 'none';
frame-ancestors 'none'`, `strict-transport-security: max-age=63072000; includeSubDomains`.
ASVS 14.4.3–14.4.6 verified in place for the API in this run.

- Evidence: `zap-api.txt`, `zap-api.html`

## 4. ZAP baseline — site, web, backoffice

| App | Target | FAIL | WARN | Note |
| --- | --- | --- | --- | --- |
| site (Next dev) | :3100 | 0 | 10 | CSP, frame-ancestors, nosniff, permissions-policy **not set** on HTML responses; the rest are dev-mode artifacts (suspicious comments ×41 and timestamp disclosure come from dev chunks/sourcemaps) |
| web (Vite dev) | :5176 | 0 | 1 | Non-Storable Content ×2 (shell HTML) |
| backoffice (Vite dev) | :5177 | 0 | 1 | Non-Storable Content ×3 (shell HTML) |

Direct header measurement (curl `/`) confirms: **no security headers are served by the site,
web, or backoffice in local dev mode.** The ZAP "PASS" rows for CSP/anti-clickjacking on web
and backoffice are false passes — the spider saw no HTML document that triggers those rules.

**What lacks proof and the mitigation already in the approved task lists:**

- ASVS 14.4.3 / 14.4.4 / 14.4.5 / 14.4.6 / 14.4.7 / 5.3.3 for the **site** — proof is `005/T-029`
  (middleware with nonce CSP and the security headers; open). Confirmed gap, already tracked.
- Same rows for **web and backoffice** — proof is `003/T-101` (strict CSP, open). In production
  these apps are static builds served by the host, which is where the headers land.
- ASVS 9.1.x (TLS) — local run is plain HTTP; TLS, HSTS effectiveness and cipher proof stay
  with `002/T-129` (host-managed) and the ZAP-in-CI step planned for XNU-70 fatia 2.

- Evidence: `zap-site.txt/.html`, `zap-web.txt/.html`, `zap-backoffice.txt/.html`

## 5. Result

No new vulnerability found. Dependency audit and secret scan are closed with renewed
evidence; API headers verified. The header gaps on the three front ends are **confirmed** and
remain Planned, closed by the already-approved open tasks 005/T-029 and 003/T-101 — not by
this slice, which changes no product code. ZAP as a CI step stays in XNU-70 fatia 2.
