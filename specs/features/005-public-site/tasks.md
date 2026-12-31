# Tasks 005: Public website

XNU-552 review mitigation for T-074/T-093 (005/FR-057, AC-057.3, FR-040): restore
published internal-system/place selection and the source reading for each reviewed
timeline channel. Add the real screen/API/PostgreSQL regression before the repair;
verify switching back clears the internal view and retains the human pose/time.
The source disclosure must retain the source URL, formulation/route, population
and context while excluding internal review fields.

## PR 351 completion (XNU-522, XNU-448)

- [x] T-061 — Integrate the purpose opening with the static site's browser list,
  preserving locale, query, history and complete published facts (FR-019,
  FR-029; AC-029.7 to AC-029.11). Verify with unit, component and real
  screen/API/PostgreSQL tests in `e2e/peptide-hero.spec.ts`.
- [x] T-062 — Keep the reading retryable and current after publication; omit
  unpublished package forms and retain full atlas credits and system framing
  (FR-019, FR-029, FR-036). Verify the reading route and the browser flow.

Verification on 2026-12-28: 121 focused tests, all 28 production food/peptide/locale
cases, and all 14 production domain-guide/list-tool cases passed. Existing browser
baseline titles and IDs are preserved. Scene fixtures explicitly publish their
package instead of depending on an inferred vial.

## XNU-52 optional guide read-contract slice

- [ ] 005/T-010: First write contract and real-browser/API/Postgres checks for optional guide
  delivery, scientific references, zero versus null, invalid documents, unpublished records
  and unknown/private key exclusion (005/FR-003, 005/FR-025, 005/NFR-010).
- [ ] 005/T-011: Read and validate the existing persisted guide without changing import, schema,
  seed, catalog writes or citation ownership. Keep the legacy no-guide database usable.
- [ ] Verify focused tests and normal CI. This slice alone does not complete the guide UI,
  all of 005/T-010 or 005/T-011, or the independently owned importer.

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

Start after M1 delivers the API pipeline, the public rate limiter, and the `ApiClient`, and after the XNU-33 amendments to specs 002 and 003. Linear tracks the work (milestone M2, label "005 Public site"). This file only traces the requirements to tests.

Write each test before the code that makes it pass, and check a box only when its verification passes. Every task keeps the 99% line coverage of 001/NFR-006.

**Definition of done (AGENTS.md section 9).** A box is checked only when its verification passes against the real stack: Playwright drives the real site and backoffice, through the real API, against real Postgres. A unit or contract test is a step, not a delivery. No runtime path may read fixtures, use a mocked API, or return hardcoded data.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Contract tests for the public API: products, categories, comparison pairs, guide, glossary, news, legal, sitemap, protocol link, affiliate click; published data only; rate limits | FR-002, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014, FR-015, FR-018 | M1, XNU-33 | Tests fail without the handlers |
| T-002 | Move the POC to the spec routes (`/[locale]/peptides`, `/[locale]/supplements`, and the rest); replace fixtures with the `ApiClient`; remove `@x-nurse/fixtures` from the site | FR-016, NFR-009 | M1 | Build passes; no fixture import in `apps/site` |
| T-003 | Public API handlers and `comparison_pair` migration | FR-002, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014, FR-015, FR-018 | T-001 | T-001 passes |
| T-004 | Unit tests for `LocaleNegotiator`, `ComparisonPair`, and `PublishPolicy` | FR-007, FR-016, FR-023 | — | Tests fail without the classes |
| T-005 | `LocaleNegotiator`, `ComparisonPair`, and `PublishPolicy`; publish use cases call `PublishPolicy` (AC-023.1) | FR-007, FR-016, FR-023 | T-004 | T-004 passes; API test of AC-023.1 |
| T-006 | Unit tests for `ConcentrationCalculator`, `BlendCalculator`, `UnitConverter`, and `TitrationScheduler` from the existing functions (AC-011.1 values) | FR-011 | — | Tests fail without the classes |
| T-007 | Calculator classes in `packages/domain`; `apps/web` switches to them | FR-011 | T-006 | T-006 passes; existing tests still pass |
| T-008 | e2e tests for home and catalogs (AC-001.1, AC-002.1, AC-002.2, AC-002.3, AC-002.4) | FR-001, FR-002 | T-002 | Tests fail before T-009 |
| T-009 | Home and catalog pages with query-string filters and hidden empty sections | FR-001, FR-002 | T-003, T-008 | T-008 passes |
| T-010 | e2e and component tests for the product page (AC-003.1, AC-003.2, AC-004.1), related products, hostile rich text | FR-003, FR-004, FR-005, NFR-007 | T-002 | Tests fail before T-011 |
| T-011 | Product page, `SafeRichText`, blend components, related products | FR-003, FR-004, FR-005, NFR-007 | T-003, T-010 | T-010 passes |
| T-012 | e2e test across both apps for "Add to my inventory" (AC-006.1 to AC-006.5), including sign-in, a signed-in visit, an unknown slug, and a rejected absolute return path | FR-006 | T-011, 001 sign-up | Test fails before T-013 |
| T-013 | Link from the site to `/estoque?adicionar=<slug>`; the customer app keeps the path and query through sign-up and sign-in and accepts only relative return paths | FR-006 | T-012 | T-012 passes |
| T-014 | e2e tests for comparison (AC-007.1), reversed-order redirect, same product, and curated pairs | FR-007, FR-008 | T-005 | Tests fail before T-015 |
| T-015 | Comparison page and suggested pairs | FR-007, FR-008 | T-014 | T-014 passes |
| T-016 | e2e tests for guide (AC-009.1), glossary (AC-010.1), and news (AC-012.1) | FR-009, FR-010, FR-012 | T-002 | Tests fail before T-017 |
| T-017 | Guide, glossary, and news pages | FR-009, FR-010, FR-012 | T-003, T-016 | T-016 passes |
| T-018 | e2e tests for calculators (AC-011.1) with request interception (AC-011.2) | FR-011 | T-007 | Tests fail before T-019 |
| T-019 | Calculator pages as client components | FR-011 | T-018 | T-018 passes |
| T-020 | e2e tests for the protocol link (AC-013.1, malformed token, `no-store`, `noindex`) and the affiliate landing (AC-014.1, unknown code, rate limit) | FR-013, FR-014 | T-003 | Tests fail before T-021 |
| T-021 | `/p/[token]` and `/r/[code]` | FR-013, FR-014 | T-020 | T-020 passes |
| T-022 | About, terms, privacy, and not-found pages | FR-015, FR-022 | T-003 | e2e of each page |
| T-023 | Tests for language switch (AC-016.1, AC-016.2), metadata and structured data (AC-017.1), sitemap and robots (AC-018.1), former-slug redirect (AC-020.1) | FR-016, FR-017, FR-018, FR-020 | T-011 | Tests fail before T-024 |
| T-024 | Locale root redirect, `generateMetadata`, JSON-LD, `sitemap.ts`, `robots.ts`, former-slug redirect | FR-016, FR-017, FR-018, FR-020 | T-023 | T-023 passes |
| T-025 | Integration tests for immediate refresh (AC-019.1), site down and retry (AC-019.2), bad signature, old timestamp, foreign caller | FR-019 | T-003 | Tests fail before T-026 |
| T-026 | Tagged data cache, `/internal/refresh`, `SiteRefresher`, `site_refresh_queue`, and retry job | FR-019 | T-025 | T-025 passes |
| T-027 | e2e test for the informational notice on every listed page type (AC-021.1) | FR-021 | T-011, T-015, T-017, T-019 | Test passes; review finds no dose-copy control |
| T-028 | e2e test: the site sets no cookie of its own and writes no storage on any page type (AC-024.1) | FR-024, NFR-006 | T-022 | Test passes |
| T-029 | Middleware with nonce CSP and the security headers; header test and ZAP baseline | NFR-005 | T-002 | Header test passes; ZAP has no high alert |
| T-030 | No-script fetch test of the main content | NFR-001 | T-011 | Test passes |
| T-031 | Lighthouse CI budgets: LCP < 1.8 s, CLS < 0.05 on mobile, SEO = 100 on home, catalog, and product | NFR-002, NFR-003 | T-024 | CI job passes and blocks on regression |
| T-032 | axe checks in every e2e page and the manual WCAG review note | NFR-004 | T-027 | No axe violation; review note written |
| T-033 | Browser matrix: Chromium, Firefox, WebKit, and Edge; desktop and mobile | NFR-008 | T-027 | Matrix passes in CI |
| T-034 | Owner review of the finished pages against the approved layout | NFR-009 | T-033 | Owner approval recorded in Linear |
| T-035 | Product citations by class, unnamed reference app, and sitemap exclusion of food, exercise, and program pages while the launch switch is off | FR-025, AC-025.1, AC-025.2, AC-025.3 | T-011, 007/T-016 | Playwright e2e of AC-025.1, AC-025.2, and AC-025.3 |
| T-036 | Playwright test across backoffice and site on real Postgres: an operator publishes a product and the site shows it on the next load (AC-019.1); a product missing its English summary is refused and the field is named (AC-023.1) | FR-019, FR-023, NFR-010 | T-026, S1 operator sign-in | `e2e/site-publish.spec.ts`, tests titled `AC-019.1 …` and `AC-023.1 …`, green in the CI e2e job; box unchecked until then |
| T-037 | Run every e2e task of this file (T-008 to T-036) in the CI e2e job against the API and Postgres seeded by `pnpm seed`; no mocked API route | NFR-010 | 006/T-032 | CI e2e job green; grep finds no request mock outside AC-011.2 |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-004

Note on T-004: the `LocaleNegotiator` and `ComparisonPair` classes and unit tests exist
in PR #21, but the box stays unchecked until a Playwright e2e against the real screens,
the real API, and Postgres covers the negotiated locale (FR-016) and the canonical
comparison address (FR-007). The publish refusal naming missing texts (FR-023 /
AC-023.1) is already proven on main by `CatalogPublication` (XNU-80); PR #21 does not add
a second publish rule. Per AGENTS.md section 9, a domain rule with a unit test is a step,
not a finished task.
- [ ] T-005 (partial, XNU-80: `CatalogPublication` names missing texts; publish refuses them, e2e AC-023.1; `LocaleNegotiator` and `ComparisonPair` open)
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009
- [ ] T-010
- [ ] T-011
- [x] T-012 (XNU-218)
- [x] T-013 (XNU-218)
- [ ] T-014
- [ ] T-015
- [x] T-016 (XNU-154)
- [x] T-017 (XNU-154)
- [ ] T-018
- [ ] T-019
- [ ] T-020
- [ ] T-021
- [ ] T-022
- [ ] T-023
- [ ] T-024
- [ ] T-025 (partial, XNU-80: pages read the API with `no-store` at request time, e2e AC-019.1; tagged cache, refresh hook, and AC-019.2 open)
- [ ] T-026 (XNU-156 + XNU-165: `/internal/refresh` route, `site_refresh_queue`, signed caller, retry job, backoffice pending state, and the tagged data cache all landed — public reads are cached under the refresh scopes with a 60-second self-revalidate. The e2e harness turns the cache off (`SITE_PUBLIC_READS_CACHE=off`) because those suites write beside the publish flow; the dedicated site-cache suite (`bun run e2e:site-cache`, own database, cache on) proves AC-019.1 — a publish revalidates the cached read on the spot — and AC-019.2 — a write the refresh missed reaches the page by the 60-second self-revalidate. Unit coverage of the gate and the wiring lives in `apps/site/src/lib/catalog.test.ts`; box closes when the production CI e2e of T-036/T-037 and the site-cache suite stay green)
- [ ] T-027
- [ ] T-028
- [ ] T-029
- [ ] T-030
- [ ] T-031
- [ ] T-032
- [ ] T-033
- [ ] T-034
- [ ] T-035
- [x] T-036 (XNU-86: `e2e/site-publish.spec.ts` with tests titled `AC-019.1 …` and
  `AC-023.1 …`, green in the CI e2e job; the proof moved out of `catalog-publish.spec.ts`,
  which keeps the role-gate test)
- [ ] T-037

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing Playwright test through the real site and API against Postgres (NFR-010)
- [ ] No runtime path of the site reads fixtures, a mocked API, or hardcoded data
- [ ] Spec status set to `Done` and `specs/README.md` index updated

## Visual wave addendum (2026-12-06, XNU-87, audit-visual/site/CRITICA.md)

Visual/UX fixes inside the approved scope; no new functional requirements.

- [x] Honest navigation: dead header links removed; dead footer links badged "Em breve" pointing to a designed coming-soon page (FR-002)
- [x] /termos and /privacidade exist as marked preliminary drafts pending the backoffice-published version (FR-015) — owner review required before launch
- [x] Real 404 with catalog search and catalog links (FR-022)
- [x] Single health notice per page, in the footer; in-body copies removed (FR-021)
- [x] Product page: fact strip uses auto-fit (no stretched empty cell); sections render only when data exists, with a designed placeholder otherwise (FR-003, AC-003.1)
- [x] Inline-SVG illustration system (hero, product glyphs, empty states, coming soon, 404)
- [x] ~~Supplements empty catalog: illustrated state with CTA~~ — reversed by XNU-99: FR-002 and AC-002.4 require an empty catalog to be not-found. The hero badge still hides zero counts
- [x] Hero primary action unified to the electric-blue hierarchy; accent variant no longer used on the site
- [x] Home FAQ section with structured data
- [x] Calculadoras: "Em breve" badges instead of "Fora da POC"; syringe ruler enlarged on mobile; disclaimer deduplicated
- [x] Mobile: solid header background (blur smeared the logo), category pills break at word boundaries, secondary text contrast raised from text-subtle to text-muted

## Empty catalogs and the honest home (2026-12-08, XNU-99)

Corrections inside the approved scope; no new functional requirements.

- [x] A catalog list with no published item returns not-found and is left out of the header, the footer, the sitemap, the 404 page, and the coming-soon page. The links are built per request from the public catalog API; when the API cannot be reached, no catalog is linked (FR-002, AC-002.4). Proven by `e2e/empty-catalog/empty-catalog.spec.ts` (`pnpm e2e:empty-catalog`, XNU-112) through the real site, API, and an isolated Postgres where nothing is published: both catalogs empty, then a supplement published, then archived again.
- [x] The home hero no longer shows an invented household, doses, or stock figures; a three-step "Como funciona" panel replaces it. The catalog section is labelled "Publicados no catálogo" instead of claiming a ranking, lists only products a catalog page lists, and category links go to the catalog of their products (FR-001).
- [ ] T-008 and T-009 stay open: AC-001.1 and AC-002.1 to AC-002.3 still need their own e2e.

## Home and catalog ACs (2026-12-14, XNU-72)

- [x] AC-002.1 and AC-002.3 proven by `e2e/catalog-ac/catalog-ac.spec.ts`
  (`bun run e2e:catalog-ac`), on a database no other suite publishes into, through
  the real site, the real API, and real Postgres; AC-002.4 stays proven by
  `e2e/empty-catalog`.
- [ ] AC-001.1 — spec/code divergence, owner decision needed. The criterion says a
  home search for "bpc" lands on the peptide catalog filtered by the term; the
  approved public experience (XNU-87, XNU-139) opens the matching record (the
  product page), or — with no match — the site search page `/busca?q=…`. The
  current behavior is pinned by `e2e/catalog-ac/catalog-ac.spec.ts` so the
  reconciliation is verifiable. Mitigation: the owner amends AC-001.1 to the
  approved behavior, or asks for a behavior change; until then the box stays
  unchecked and the test title names the divergence.
- [ ] AC-002.2 — blocked on the peptide import. The only specified runtime source
  of peptide synonyms is the x-synth import (006/T-001, XNU-73 with the owner; the
  `XSynthCatalogSource` adapter of T-007/T-008 is not built), and the operator
  catalog API intentionally has no synonym field (006 §8: synonyms live on the
  import profile). Mitigation: land the x-synth source and the CI seed step
  (006/T-032), then add the "PL 14736" e2e here.
- [ ] T-008 and T-009 stay open until AC-001.1 and AC-002.2 resolve; the home and
  catalog pages themselves exist and the three provable ACs pass.


## Home with the four roles (2026-12-16, XNU-178)

- [x] T-038 — Present the four roles and every published catalog on the home page (FR-027).
  Verified by `apps/site/src/lib/home-domains.test.ts` and `e2e/public-home.spec.ts`
  (AC-027.1 to AC-027.4) through the real site, the real API, and real PostgreSQL.
- [x] T-039 — Put the compound catalogs first on the home page, with affirmative copy (FR-027 as
  amended on 2026-12-16). Verified by `apps/site/src/lib/home-showcase.test.ts` and
  `e2e/public-home.spec.ts` (AC-027.1 to AC-027.4).
  XNU-310 exercises AC-027.3 with a published supply, including the required map and card title.
  XNU-318 keeps AC-027.3 green when the supply category chip uses the official catalog name.
  The test expands GoalFinder when needed, requires the official chip when
  a published product already used that category before the page load, and
  exempts every occurrence of that name. If the chip is missing, the test
  re-reads the listed category and fails only when a published product remains.

## Domain guides (2026-12-16, XNU-179)

- [x] T-040 — Scene engine, guide hub, and reserved guide addresses (FR-009, FR-028, AC-028.2 to
  AC-028.5). Verified by `e2e/domain-guides.spec.ts` and `packages/application/src/editorial.test.ts`.
- [x] T-041 — Peptides: guide, list identity, and item opening (FR-028 to FR-030). Verified by
  `e2e/domain-guides.spec.ts` and `packages/ui/src/residues.test.ts`.
- [x] T-042 — Steroids, SARMs, supplements, and supplies (FR-028 to FR-030). Verified by
  `e2e/compound-guides.spec.ts` and the unit tests of `apps/site/src/lib`.
- [x] T-044 — Lists with tools and one hero per item page (AC-029.4 to AC-029.6, AC-030.3). Verified by
  `e2e/list-tools.spec.ts` and the unit tests of `list-bands`, `item-facts`, and `food-reading`.
- [x] T-043a — XNU-353, AC-030.2. Prove the food ranking fits a 390 px viewport with a
  long food name and its amount visible in `e2e/training-guides.spec.ts`.
- [x] T-043 — Stacks, foods, exercises, and programs (FR-028 to FR-030, AC-028.7 to AC-028.9).
  Verified by `e2e/training-guides.spec.ts`, `apps/site/src/lib/wave-scenes.test.ts`, and the
  contract, store, and route tests of the three public lists.

## One-glance openings (2026-12-18, XNU-211)

- [x] T-045 — Fit the item hero, the domain-guide first screen, and the home hero in one
  1280×800 glance (FR-032, AC-032.1 to AC-032.5). Verified by `e2e/hero-glance.spec.ts`
  through the real site, the real API, and real PostgreSQL.

## Public handoff, signed-in header, and live counts (2026-12-19, XNU-218)

- [x] T-046 — e2e of AC-006.1 to AC-006.5, AC-007.1 on a steroid pair, AC-024.1 without
  storage, AC-033.1 to AC-033.4, AC-034.1 and AC-034.2, and CORS refusal of a foreign origin.
  Verified by `e2e/public-site-session.spec.ts`.
- [x] T-047 — Keep a relative return path and query through sign-in, sign-up, confirmation,
  and a refresh of `/entrar`; refuse an absolute return (FR-006).
- [x] T-048 — Open the inventory dialog from `?adicionar=<slug>` with the product selected;
  unknown slug writes nothing (FR-006).
- [x] T-049 — Comparison routes for steroids, SARMs, and supplies; tray in tab memory only
  (FR-007, FR-024).
- [x] T-050 — CORS allowlist always includes the site origin; session cookie on the API host
  with `SameSite=None`; CSRF marker in JSON; session probe without rotation (FR-033,
  decision 0030).
- [x] T-051 — Signed-in header and account offers (FR-033).
- [x] T-052 — Home counts re-read in the browser, including foods (FR-034).
- [x] T-053 — Header re-reads the session on focus, refreshes the CSRF marker before
  sign-out, retries once after `csrf_mismatch`, and shows a failed sign-out (FR-033,
  AC-033.2, AC-033.3, XNU-239). Verified by `e2e/public-site-session.spec.ts`.
- [x] T-054 — Live count zero hides HTML and SVG catalog hosts and keeps the accessible
  name in step (FR-002, FR-034, AC-002.4, XNU-240). Verified by
  `e2e/empty-catalog/empty-catalog.spec.ts`.
- [x] T-055 — Deliberate sign-out stays on `/entrar` under React StrictMode (FR-006,
  XNU-256). Verified by `e2e/development/development.spec.ts`.
- [x] T-056 — One-row header with the Catálogos disclosure and overlay panels on narrow
  windows (FR-035, FR-002, FR-033, AC-035.1 to AC-035.6, XNU-322). Verified by
  `e2e/site-header.spec.ts`.
- [x] T-057 — Harm control as a map over the body: scene, list opening, guide, item page, and
  cards (FR-028 to FR-030, FR-037, AC-028.10, AC-028.11, AC-029.5, AC-037.1 to AC-037.5,
  023/FR-007, 023/FR-008, 023/AC-008.3, XNU-329). Verified by
  `e2e/harm-control-signals.spec.ts` and `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-058 — Anatomical atlas with a focus on each system (FR-036, AC-036.1 to AC-036.3, decision
  0051, XNU-329). Verified by `e2e/harm-control-signals.spec.ts` and `atlas-figure.test.ts`.
- [x] T-059 — Models of a man and of a woman, and the body with skin for outer effects (FR-036,
  AC-036.4, AC-036.5, 023/FR-023, decision 0051, XNU-329). Verified by
  `e2e/harm-control-signals.spec.ts` and `atlas-figure.test.ts`.
- [x] T-060 — Opening of the peptide list (XNU-448, FR-029, AC-029.4, AC-029.7 to AC-029.11). Verified by
  `peptide-list.test.ts`, `peptide-words.test.ts`, `peptide-hero.test.ts`, `pack-pieces.test.tsx`, and
  `e2e/peptide-hero.spec.ts`.

Final review follow-up (032/FR-004): extend the English facts regression with a
decimal storage temperature and the real browser opening with focused facts and
table half-life/route assertions. Retain published qualifiers and the existing
Portuguese formatting; verify tests fail before the locale rendering correction.

Final review regression coverage (005/AC-029.8, 032/FR-003/FR-004): regulatory
priority reads the stored status independently of its complete display sentence.
English browser proofs cover suggestions and empty searches, sort/filter labels,
published effect/timeline accessible names, the food reference profile and local
number formatting. No stored source prose is translated by these interface fixes.

Final review verification: 138 tests across 15 files passed with 2,457 assertions,
including the production dependency regression from dev. The rebuilt production
site passed all 29 food, peptide and language cases in 2.1 minutes, including the
English regulatory ordering, complete fixed copy and accessible instructions.

- [x] XNU-522 final review maintenance (FR-002, FR-029, AC-029.8–AC-029.11):
  prove sort reset/default validation, removable unique statuses, shared native
  initial selection, an empty result after focus, complete focus navigation
  names, and untimed timeline rows outside the numeric axis. Preserve canonical
  query values and all existing real browser cases.

Technical implementation proof for T-060: the complete production food, peptide,
language, editorial and public-layout-v3-w7 suites passed 38 cases (1.9m). The
extended existing peptide search case then passed Right Arrow completion from a
unique prefix before the original ArrowDown/Enter selection. The separate
AC-029.4 band cases in list-tools passed for steroids, stacks and programs (T-044);
they are not attributed to the peptide tests. Additional real peptide and food
cases verify native initial selection with JavaScript disabled, complete long
names without clipping or page overflow on desktop and phone, retained mostrar,
and focus-to-empty transitions without browser errors. The mixed timed/untimed
English reading preserves its full source text and has no invented coordinate.

Both complete native Bun shards passed locally before incorporating PR 350:
3520 tests across exactly 626/626 files, no omissions or duplicates; unchanged
CoveragePolicy accepted 132156/133309 lines (99.14%). These local proofs mark
implementation complete, not provider CI or integration. Same-SHA checks/e2e/
zap-baseline and independent review remain merge gates. Global owner layout
acceptance T-034 and the broader spec status remain unchanged.

- [x] T-063 (FR-029, AC-029.7, AC-029.9, AC-029.11, XNU-522): bind the
  reading to the active viewport's actual addressed front through paging/filter
  and history, with no hidden-layout read of another item. Preserve duplicate
  published effects with unique positional pager keys. Keep raw-space completion
  coherent by suppressing a misaligned ghost, without losing suggestions/search.
  Prove regressions before code and real screen/API/PostgreSQL afterwards.
- [x] T-064 (FR-002, 032/FR-004, XNU-522): translate the visible evidence-grade
  prefix on English steroid/SARM/supplement lists, preserving canonical filter
  values and all published facts. Verify real localized facets and query behavior.

Technical proof for T-063/T-064: the five new isolated regressions first failed
against the prior runtime. The complete food/peptide unit files then passed
21 tests with 182 assertions. A production browser first reproduced the English
facet as “Grau A”; the corrected case exercises real published steroid, SARM and
supplement records, displays “Grade A” and retains the canonical evidencia=A.
Four focused production browser cases passed in 34.4 seconds with the real API
and PostgreSQL. They cover raw-space Right Arrow safety and normal completion;
all repeated effect occurrences and selection reset; addressed reading through
paging, Back/Forward, phone-to-desktop resize and filtering; and no request for
an inactive layout's different front. The food expansion acceptance is traced
in 023/T-033. These are technical proofs; exact-head review and provider gates
remain mandatory, and global owner acceptance T-034 stays open.

The final complete affected production files (food opening, peptide opening and
language) passed all 35 cases with two workers in 2.6 minutes, retaining their
existing accessibility, no-script, published-fact, retry and history assertions.
Focal lint finished without errors or warnings.

T-063 native-first-render addendum: the new real no-script acceptance reproduced
HTTP 200 with the first desktop item instead of the explicit seventh front when
viewport readiness defaulted to five rows. Before viewport resolution, the board
now retains the addressed row and lets each existing CSS layout apply pageOf;
reading stays disabled. The same native address selects the seventh desktop
front and first phone front without any reading fetch. After rebuilding, the
complete peptide file passed 10/10 in 44.3 seconds, retaining all later paging,
resize, history and filter assertions; both unit files passed 21/21 with 182
assertions, and focal lint was clean. Other food and language source remains
identical to the preceding complete 35-case proof. Provider verification remains
a separate merge gate.


- [x] T-065 (005/FR-002, AC-002.3; 039/FR-001, FR-005; XNU-522): reproduce
  stale dirty search text after clear and history in real published steroid,
  SARM and supplement catalogs, then bind only the input reset to its catalog
  path and committed query. Preserve unsent typing with unchanged identity,
  native GET/hidden filters, Back/Forward and cross-catalog document behavior.
  Run the affected complete production file, lint and types before claiming
  technical completion; provider verification remains a separate gate.


Technical proof for T-065: the real production browser first removed q from
the address while retaining the dirty input value. After the input-only reset
identity, the focused case passed 1/1 in 2.4s across the three catalogs; the
complete language file first passed 10/10 in 23.4s. After the explicit dirty
draft/same-q cross-catalog addendum, the final full file passed 10/10 in 18.8s,
including native GET serialization, hidden evidence filters, same-query drafts,
history and cross-catalog documents.
Focal lint and the canonical typecheck passed. Provider gates remain separate.

- [x] T-066 (005/FR-029, AC-029.1, AC-029.2; XNU-522): mitigate the reproduced
  non-idempotent focus retry in the existing domain-guide browser acceptance.
  Wait for the owned filtered row/front, accept already-focused state only for
  the exact item address, retain the original click/assert budgets and both
  published sequence counts, and prove the failing prefix plus the full file.
  No runtime or publication contract changes are authorized by this task.


Technical proof for T-066: the unchanged preceding keyboard case passed, then
the original pointer case exhausted 120000ms at the provider's same outer retry
location. The trace records the intended owned item focused immediately after
the first 1000ms click deadline, followed by 58 retries for the removed button.
After the identity-specific readiness/idempotence change, that prefix passed
2/2 in 14.3s and the complete domain-guide file passed 10/10 in 31.0s. Original
titles, pointer/keyboard actions, nine-/three-residue assertions and budgets are
preserved. Canonical types and the subsequent browser types passed; focal lint
was clean. Historical provider scheduling remains unattributed; exact-head
review and all three provider gates still determine integration.


- [x] T-067 (005/FR-029; 039/AC-005.2; XNU-522): reproduce native submission
  retaining a previous valid peptide front; reset it like the existing scripted
  path while preserving unrelated filters, no-script selection and no-store.
- [x] T-068 (005/FR-029; XNU-522): reproduce duplicate timeline keys from
  repeated published label/text occurrences; preserve every row and its order
  with positional identity, then verify reading transitions and selection.

The preceding combined run9e9 was deliberately cancelled after both review
findings required a later commit, reducing duplicate provider cost. Its unfinished
jobs are not failures or verification; panel-e2e had not finished. Both fixes
are batched before a single next push and full provider run.


T-067/T-068 technical proof: both real production regressions failed before
runtime changes. The no-script action returned HTTP200/no-store but retained
the prior valid front. The repeated timeline changed from three to two rows
and incorrectly returned four rows when revisiting the first reading. After
only clearing native frente and adding positional timeline identity, the focal
pair passed 2/2 in 4.1s and the complete peptide file passed 12/12 in 51.5s,
including native first-render selection, viewport/history/focus, language, axe,
full timeline ordering, selection reset and SQL source preservation. Native
selection units passed 4/4 and canonical types passed. The independent bounded
audit found no additional must-fix within its then-limited inspection of adjacent
reset helpers or repeatable-list keys. That historical conclusion is superseded
by the complete T-069–T-071 address-parity review below, which includes food
expansion and collection/address readiness. Pagination/front/stage helpers retain
their intentional selection state.
Focal formatting is checked before committing. These local proofs do not verify
a later provider head; both review threads close only after exact remote review.


- [x] T-069 (023/FR-002, 039/FR-005): prove native new-filter expansion divergence with real owned foods; reset mostrar while preserving filters/no-store and same-result expansion.
- [x] T-070 (005/FR-029, AC-029.11): unify first-value address projection and prove complete semantic collection readiness, including valid explicit order presence, without mixing harm or presentation parameters. Prove duplicates/empty-first/encoding/unknown keys and real front/request ownership; complete relevant browsers, units, lint/types and two reviews.

- [x] T-071 (023/AC-002.5/.8, 039/FR-005): prevent an unfiltered first-paint food read before its actual address collection/selection is ready. Preserve the original exact three-request browser assertion, focused units and full relevant browser proof.


T-069/T-070/T-071 technical evidence: the old runtime failed the real native mostrar reset and duplicate first-value reading cases. A separate controlled post-hydration URL-notification gap (resize before popstate) emitted two previous-product reads for each of explicit nome, meia-vida, objetivo=forca and faixa=longos. Natural explicit-name loading passed before the fix; no natural openPage interleaving is attributed. The first complete relevant run was 31/32: the unchanged food AC-002.5 exact-three-request assertion exposed an unrelated unfiltered first-paint read. T-071's focused stale-collection unit reproduced it without prefetched amounts. Final source gates the family's collection and own address selectors, preserving that browser assertion.

Final canonical unit run: 29/29, 202 assertions, four files, 654 ms. Final real production food/peptide browser run: 32/32 in 59.5 s with two workers, including first-value frente/item/inicio, Back/Forward, native POST/GET/no-store, same-result expansion, selected-front ownership, language, keyboard, accessibility and the exact food read array. Canonical types, focal lint and production Site build exit 0. These are local technical receipts, not provider verification or global owner acceptance. The previous b7 automatic provider run was deliberately canceled because a new candidate was necessary; the next automatic run is held for completed Bugbot review before full dispatch on the same SHA.


## XNU-552: V39 product integration

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-072 | Preserve the approved V39 checkpoint and its provenance; record provisional scope | FR-057 / AC-057.5 | — | Archive checksum and recovery manifest |
| T-073 | Add the real API/Postgres browser proof before the implementation | FR-057 / AC-057.1–4 | T-072 | Fails before integration |
| T-074 | Integrate the complete local renderer and typed responsive product controls | FR-057 / AC-057.1–4 | T-073 | Types, focused tests and browser proof |
| T-075 | Inspect product desktop/phone poses, retry, reduced motion and published navigation | FR-057 / AC-057.1–4 | T-074 | Saved actual product screenshots and browser results |

- [x] T-072 — Checkpoint archive preserved outside the repository; exact hashes recorded with the asset.
- [x] T-073 — The real API/PostgreSQL browser fixture failed before integration and passes
  after it. Publication, stored guide reading, all five poses, motion, responsive mounting,
  published timeline and failed-resource retry are covered.
- [ ] T-074
- [ ] T-075

T-075 visual regression found during the 2026-12-31 continuation: the requested hand
cameras show shorts at rest, the abdomen in side chest, and miss the lowered right hand
in the classic pose. Preserve corrected-pass captures 0111/0112/0115/0116/0120 as RED
visual evidence. Before closing T-075, add the real-product regression, fit the view to
the corrected hand surface with torso-occlusion handling, and inspect both hands in
all five poses and the connecting motion. The existing transport assertions do not
prove that the named hand is visible.

T-075 hand-camera correction is locally verified: the new actual-draw regression first
failed for the resting left hand, then passed for both sides in all five poses and during
movement. The complete real API/PostgreSQL file passed 4/4 in 1.6m; the final focused case
passed 1/1 in 49.2s. The hot-reload browser audit retains 46 inspected originals, six
transition sheets and timed 38.187s/38.180s cycles. See [hand-camera-audit.md](hand-camera-audit.md).
The camera regression is closed; the broader T-075 owner review and T-079/T-094 character
refinement remain open. The owner subsequently authorized a pull request to `dev`.

The issue remains In Progress until the product verification and owner review are complete.
The explicit owner approval on 2026-12-31 permits opening the pull request to `dev`.
Historical artifacts stay local only; Linear records their absolute Mac paths.

- [x] T-076 (FR-057 / AC-057.6): contain the hero and canvas within the viewport at all
  breakpoints, keep internal navigation scroll and transparent host composition, and verify
  the real product bounds and all five poses visually on desktop and phone.

Local viewport verification: `e2e/peptide-human.spec.ts`, Chromium, isolated PostgreSQL
database `xnurse_e2e_1600`: 2 passed (3.1m). Bounds are asserted at 1440×1000,
1280×800, 390×844 and 568×320. The actual 101-record local catalog was separately
inspected through Playwright: all five poses on desktop and phone, light/dark transparent
composition, long left-column scrolling and focused-mode containment. Desktop bounds were
89–977 at height 1000; laptop 89–777 at height 800; phone 105–837 at height 844;
short landscape 105–313 at height 320. Site types, focused lint and diff whitespace pass.
This is local proof for the integration/viewport slice, not provider verification, a new
performance benchmark or completion of compound-specific transformations. T-074/T-075
remain open for the wider integration and transformation review; XNU-552 remains held.

| ID | Task | Covers | Verification |
| --- | --- | --- | --- |
| T-077 | Validate and project sourced per-compound timeline documents; resolve independent channels and reversible authored frames | FR-038–046, FR-056 and FR-061–063 | Contract and presentation RED/GREEN tests, including withheld sources, mismatched identity and no score inference |
| T-078 | Review and reconcile live catalog associations; seed only the owned insights key with rollback data | FR-040, FR-043–045, FR-061, FR-063 | Live API/SQL reconciliation and source inventory |
| T-079 | Add typed independent scene transport, corrected composition/hair and coherent surface/functional channels | FR-039, FR-042, FR-047–049 and FR-058–060, FR-062 | Numerical state checks and crossed visual review |
| T-093 | Connect the real published station/effect transport to the human while preserving viewport and responsive parity | FR-038, FR-043, FR-045–046, FR-058, FR-056, FR-057 | Real API/PostgreSQL Playwright with independent clocks, reverse, selection reset, reduced motion and bounds |
| T-094 | Inspect every curated sequence and all five poses crossed with supported transition families, including intermediate/reversal states and pose bridges | AC-041.2, AC-047.3, AC-048.3–4, AC-058.1–4, AC-059.1–2, AC-060.1–3, AC-062.1 | Saved exact build/state captures, read log, corrected findings and complete browser proof |

- [ ] T-077
- [ ] T-078

T-077/T-078 source-integrity repair: add RED/GREEN public-shape reference and identity
regressions; withhold only the GHK-Cu repair channel whose retained citation is a tesamorelin
trial; retain the supported skin channel; pin the ipamorelin study to PMID 10496658. Reconcile
the current curated totals after withholding. Do not patch the shared database from this
review; any later authorized local patch retains a rollback copy of the owned insights key.

- [ ] T-079
- [ ] T-093
- [ ] T-094

**T-079/T-094 acceptance blocker: reviewed regions are not yet enforced by the surface
shader.** The current skin and expression feature transport discards the channel region;
the shared shader can therefore apply a facial association to the trunk, neck or hands.
Preserve a reviewed region for each feature, restrict its masks to that region, and keep
the independent age reference unchanged. Before delivery, add source/state integrity
regressions and inspect actual shader output at endpoints, middle states and reversal,
crossed with all five poses and the existing composition/age states. Preserve RED evidence
and repeat the corrected audit. This is a must-fix before marking the PR ready or merging;
the source-only draft does not claim regional surface fidelity or character acceptance.

Owner delivery override on 2026-12-31: stop further tests, force the commit and push, and
open the PR as a draft. The in-progress final browser run is canceled; it is not a passing
final-candidate receipt. Commit and push hooks are skipped for this explicit request.
All open acceptance tasks remain unchecked, all generated artifacts remain local, and the
draft cannot merge or deploy.
