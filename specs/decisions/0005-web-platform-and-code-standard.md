# 0005: Web platform, code standard, and catalog source

- **Status:** Accepted, amended by [0059](0059-elysia-pm2.md)
- **Date:** 2026-12-06
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-mvp-domain, 002-platform-backend, 003-backoffice, 005-public-site, 006-seed-and-catalog-import
- **Supersedes:** the client parts of 0001 (one Ionic client for web, installable app, and stores) and the `apps/client` and `apps/backoffice` layout in 0002. Everything else in 0001 and 0002 stays in force.

## Context

Decisions 0001 and 0002 chose one Ionic client for desktop web, mobile web, the installable app, and the store builds, plus a separate backoffice. On 2026-12-06 the owner changed the client strategy:

- The public pages must be indexed by search engines, so they need server-side rendering. The public surface grows: catalog of peptides and supplements, product pages, comparisons, guide, glossary, calculators, and news.
- The signed-in customer area becomes a single-page application that can be installed as a PWA, built with React and shadcn components.
- The backoffice stays React and shadcn.
- The Ionic mobile app continues later and is not a priority now.
- The web clients and the mobile client are adapters of the same hexagonal application.
- Outside React components, all code must be object-oriented and follow SOLID. This is a project requirement.
- Everything follows OWASP recommendations where they apply.
- The MVP seeds its initial data: the full catalog, a test super admin, and a test customer.
- The catalog comes from the x-synth application and uses its peptide data model.

The owner approved the layout proof of concept on 2026-12-06 (commit `6956d8d`).

## Decision

### Clients

| App | Technology | Audience | Rendering |
| --- | --- | --- | --- |
| `apps/site` | Next.js (App Router), React, Tailwind, shared `packages/ui` | Anyone, search engines | Server-side rendering and incremental static regeneration; English and Portuguese routes |
| `apps/web` | Vite, React, React Router, Tailwind, shared `packages/ui` | Signed-in customers | Single-page application, installable PWA |
| `apps/backoffice-web` | Vite, React, React Router, Tailwind, shared `packages/ui` | Operators | Single-page application, desktop |
| `apps/mobile` (later) | Ionic | Customers on the stores | Native shell; consumes the same `/v1` contract |

- `apps/backoffice-web` replaces the string-HTML `apps/backoffice`. `apps/web` replaces `apps/client` for the web; `apps/client` is retired once `apps/web` covers spec 001, and its Ionic work moves to `apps/mobile`.
- The site and the customer app live on different origins. The site links to the customer app for sign-in and sign-up.
- Each frontend proxies `/v1` to the API on its own origin. The refresh token travels only in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie scoped to that origin; the access token lives in memory. No health data in `localStorage` or in the service-worker cache; the PWA caches only the static shell.
- Clients depend only on `packages/contracts` (schemas and a typed API client class) and `packages/ui`. Domain rules do not decide results in the browser.

### Visual base

The approved POC fixes the look ("dark lab"): background `#0b1220`, primary `#22d3ee`, text `#e2e8f0`, accent `#f59e0b`, with the tokens in `packages/ui/src/styles.css`. The signed-in shell (sidebar on desktop, drawer and bottom bar on mobile), the auth layout, and the component set in `packages/ui` are the base for every screen. Interfaces meet WCAG 2.1 AA.

### Code standard

- Outside React components, all code is object-oriented: classes with a single responsibility, dependencies injected through the constructor, no free functions that hold business rules. React components may be functions.
- SOLID applies to every class. Interfaces exist at hexagonal ports, where a second implementation is real (an adapter and a test fake). Concrete classes are used elsewhere, which keeps constitution VII (simplicity).
- Layers: `packages/domain` (entities, value objects, domain services, repository interfaces) imports nothing; a new `packages/application` (one use-case class per use case with `execute(command)`, ports, authorization policies) imports only the domain; `packages/adapters` implements the ports; `apps/*` assemble everything in a composition root. An automated architecture test fails on any violation.
- Existing domain functions become methods of classes; their tests stay as the specification.

### Security standard

OWASP ASVS 4.0 level 2 is the security checklist, and the OWASP Top 10 is the minimum. `specs/security/asvs-l2.md` maps each applicable requirement to its control and to the test that proves it. The CI runs a dependency audit, the secret scan, and an OWASP ZAP baseline scan against the three apps in the test environment.

### Catalog source and seed

- The peptide data model follows the x-synth `Product Catalog`, `Product Categories`, and `Molecule Descriptions` tables. Supplements use the same x-nurse model with a product type; in x-synth they live in a separate supplement table (owner decision of 2026-12-06, spec 006).
- The catalog is imported from x-synth. Prices, variants, markups, cost bands, internal notes, text history, and source maps are not imported. Imported rich text is sanitized.
- Items missing in x-synth are staged into x-synth from private sources by tooling kept outside this repository, so the repository knows x-synth as its only catalog source.
- Imported texts are kept as they are, by owner decision. Each product records where its content came from, so it can be rewritten later.
- A seed command loads the catalog everywhere and, only in local and test environments, one test super admin and one test customer. Their passwords come from environment variables or are generated at seed time; they are never committed.

Spec 006 states the behavior; spec 005 states the public site.

## Consequences

- Search engines index server-rendered catalog and content pages; the signed-in app stays a fast SPA without SEO constraints.
- Two web frontends and a backoffice share one component package and one API contract, so the mobile app later needs no backend change.
- The object-oriented mandate adds classes where functions sufficed; the architecture test and the "interfaces only at ports" rule keep the cost bounded.
- The site, the customer app, and the backoffice need three deployments and three origins with separate cookies and content security policies.
- Imported texts carry provenance and medical-content risk that the owner accepted; product pages show a fixed "informational, not a recommendation" notice (001/FR-031).

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| One Ionic client for everything (0001) | No server rendering for search engines; the owner wants React and shadcn on the web. |
| One Next.js app for the public site and the signed-in area | The owner chose two separate apps; separate origins also isolate customer cookies from public pages. |
| Functional core with free functions | The owner requires object-oriented code that follows SOLID outside React components. |
| Catalog written from scratch | x-synth already holds a curated peptide model and data that the owner wants to reuse. |
