# Plan 005: Public website

## XNU-552 review mitigation: published system views and source reading

The retained human integration must preserve 005/FR-057 and AC-057.3: selecting a
published internal effect still opens its stored anatomical system and place, while
returning to an external effect restores the retained character state. Timeline
sources required by 005/FR-040 remain available on demand beside the selected
channel, including the exact source link, formulation/route, population and source
context. Internal review administration remains absent. The real API/PostgreSQL
browser suite first reproduces the disconnected system selector and missing source
reading, then verifies the repaired selection, reset and source context.

This preservation slice deliberately retains the existing anatomical atlas for an
internal-system view. The V39 renderer remains mounted with its independent pose
and effect state and returns when the visitor selects an external effect or the
timeline. Seamless anatomical organs attached to the posing V39 skeleton remain
within the open 005/FR-042 transformation review; the abstract tissue illustrations
are not presented as restored anatomical organs. The disclosure lists only the
selected channel's retained sources.

The V39 character is the default, including when the first published sentence names
an internal system. Only a deliberate effect selection opens the retained atlas.
While the atlas is visible, a validated same-origin `active: false` command suspends
V39 animation ticks and renderer calls without unmounting it or advancing its pose
clock. Returning resumes the same frame and state. The browser regression checks the
actual render-sequence receipt stays unchanged while the atlas becomes live.

## PR 351 completion (XNU-522, XNU-448)

The approved 005/FR-019, FR-029 and FR-036 remain the behavior contract. The
integration keeps 039's server readers and generated pages: `CatalogList` selects
the published collection in the browser, and `PeptideOpening` consumes that
selection. Navigation retains the locale and the existing history entry.

Published amount, half-life, storage and regulatory sentences remain complete.
English rows, focused facts and table cells retain the published half-life, route
and storage text, including decimal points and all qualifiers (032/FR-004).
Portuguese presentation retains its existing labels and decimal formatting.
Purpose membership comes from published categories, never an item slug. A form is
drawn only when the published presentation names it; a missing form leaves the
facts and reading available without an invented package. The on-demand reading
uses no browser cache and propagates failed collateral reads to the retry state.
The atlas frames every supported system for either sex, and its credits wrap.

Verification extends `peptide-list.test.ts`, `peptide-hero.test.ts`, scene-layout
tests and `e2e/peptide-hero.spec.ts`. The browser proof reads real published API
records and PostgreSQL, including a republished item, locale-preserving history,
complete facts and a refused reading that can be retried. The 99% coverage gate
and all CI gates remain required; no content is dropped to fit the viewport.

## XNU-52 read-contract restoration

The browser harness always appends a fictitious public-copy deny-list marker to its existing
private configuration, without logging private values. Both test fixtures and API children
receive the same marker, so a missing CI marker cannot turn the guide browser proof into an
early API-only success. Private SDF fixture header lines carry that marker; geometry remains
unchanged. Development tests use the webpack route compiler after an observed stale development
manifest returned 404 before calling the published-product API. Production proof remains
available through `E2E_SITE_PRODUCTION=1` with a build in the test worktree's own Next cache.

The approved baseline 005/FR-003 requires the imported guide sections to reach the product page.
Read the existing optional `products.guide` JSON document through the catalog port, validate it
at the HTTP boundary, and extend the existing typed Product response. Retain the established
scalar, bilingual-text, reconstitution, syringe, protocol-tier and blend-component shapes.
Allow only the known public content keys; preserve scientific references and existing citation
endpoints, while excluding importer provenance, unknown keys and internal gap diagnostics.
The detail response alone includes this document. Lists neither select nor transport guide
payloads, avoiding repeated molecular/text transfers for navigation, catalogs and related items.
The public SDF projection removes the non-scientific generator and comment header lines while
retaining chemical identity, counts and geometry; the stored import remains unchanged.
An absent column, null document or invalid document leaves the existing product response usable
without invented guide values. The SQL projection uses `to_jsonb(products)->'guide'`, so this
read-only change does not require or claim the separately owned import migration.

Verification starts with contract and real-Postgres browser/API regression tests. A test-only
column fixture represents the independently managed import schema; no runtime schema, seed,
write path or import pipeline changes belong to this slice. Existing PGlite catalog tests keep
the legacy schema and verify backwards compatibility. This restores 005/FR-003 and supports
005/FR-025; it does not implement the pending clinical-recommendation amendment 005/FR-026.

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Claude for Eduardo Almeida
- **Last updated:** 2026-12-06

This plan describes how the approved public website spec is built in `apps/site`. It adds no behavior the spec does not ask for. It follows decision 0005:

- Next.js App Router, shared `packages/ui`, and the approved "dark lab" layout;
- object-oriented classes outside React components;
- OWASP ASVS level 2.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 005 is Approved. |
| II. Spec is source of truth | Pass | Every design element cites its requirement. |
| III. Testable requirements | Pass | Each requirement maps to a unit, API, or end-to-end test. |
| IV. Traceability | Pass | Tasks cite FR, NFR, and AC ids. |
| V. Explicit uncertainty | Pass | Spec 005 has no open question. Cross-spec work is listed in §7. |
| VI. Health data is sensitive | Pass | Calculators run in the browser and send nothing. The protocol link shows only what 001/FR-030 allows. |
| VII. Simplicity | Pass | One Next.js app reading one public API. No content service, no analytics in this plan, no client state library. |
| VIII. Decisions are recorded | Pass | Decision 0005. |
| IX. Public artifacts stay neutral | Pass | No reference product is named. |
| X. Linear is the task source | Pass | XNU-31 and the M2 issues. |
| XI. Code standard and security | Pass | Classes outside React; ASVS controls in §6. |

## 2. Approach

### Rendering and freshness

- Every page is rendered on the server per request (NFR-001). Per-request rendering is what lets each response carry its own content security policy nonce (NFR-005).
- The data is cached, not the HTML. Each read through the typed `ApiClient` (`packages/contracts`) is a cached fetch with tags such as `product:<slug>`, `catalog:peptide`, `glossary`, `news`, and `sitemap`.
- Each cached fetch also has `revalidate: 60`, which is the safety net of FR-019.
- A cached render costs only the React render, so it stays inside the NFR-002 budget. Lighthouse CI proves this on every pull request.

### Immediate publication (FR-019)

1. A publish, unpublish, or archive in the backoffice goes through the API.
2. Inside that use case, the API's `SiteRefresher` calls the site's internal route `POST /internal/refresh` with the affected tags.
3. The site checks the call's HMAC signature and timestamp, calls `revalidateTag` for each tag, and answers `204`.
4. The API confirms the publication to the backoffice only after the `204`.
5. If no `204` arrives within 10 seconds, the item stays published, and the API stores the tags in `site_refresh_queue`. A job retries the queue every minute with backoff, and the backoffice shows the update as pending until the queue is empty. The 60-second revalidation bounds the staleness if the site was down.

### Routes

All routes take a locale prefix, `en` or `pt`, with the same English path in both languages (FR-016).

| Path | Page |
| --- | --- |
| `/[locale]` | Home |
| `/[locale]/peptides`, `/[locale]/supplements` | Catalogs; filters live in the query string (AC-002.3) |
| `/[locale]/peptides/[slug]`, `/[locale]/supplements/[slug]` | Product |
| `/[locale]/compare/[a]-vs-[b]` | Comparison; canonical order is alphabetical, the reverse order redirects permanently |
| `/[locale]/guide`, `/[locale]/guide/[slug]` | Guide |
| `/[locale]/glossary`, `/[locale]/glossary/[slug]` | Glossary |
| `/[locale]/calculators/[name]` | Calculators |
| `/[locale]/news` | News |
| `/[locale]/about`, `/[locale]/terms`, `/[locale]/privacy` | About, terms, privacy |
| `/p/[token]` | Protocol link; not indexable, never cached |
| `/r/[code]` | Affiliate landing; not indexable, never cached |
| `/sitemap.xml`, `/robots.txt` | Search engine files |
| `/` | Redirects to `/en` or `/pt` from `Accept-Language`, with `Vary: Accept-Language` and no cookie (FR-024) |

### Domain classes

Each class lives in `packages/domain` and has unit tests.

- `ConcentrationCalculator`, `BlendCalculator`, `UnitConverter`, and `TitrationScheduler` serve FR-011. They come from the existing pure functions, and `apps/web` uses the same classes.
- `PublishPolicy` checks that every text an item has in one language also exists in the other (FR-023). The backoffice publish use cases call it.
- `ComparisonPair` builds the canonical comparison order (FR-007).
- `LocaleNegotiator` picks the language for `/` (FR-016).

### Not-found and redirects

- A product slug that is not found is first looked up among the product's former slugs, which answers with a permanent redirect (FR-020).
- Any other unknown address shows the not-found page, which has a search box and links to the catalogs (FR-022).

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Home with search form submitting to `/[locale]/peptides?q=` | e2e of AC-001.1 |
| FR-027 | `apps/site/src/lib/home-domains.ts` turns the public reads into the catalogs to show, with counts, and drops the empty or unreachable ones. `home-showcase.ts` picks the entries to show by how complete their published record is, never from a hardcoded list. `compound-art.tsx` and `home-art.tsx` hold the inline SVG art, `home-compounds.tsx` the catalog map, the catalog showcase, and the sheet, `home-pages.tsx` the other public pages, and `home-apps.tsx` the customer apps under the four roles; all render on the server. Motion reuses the `catalog-*` classes, which show the finished drawing under reduced motion | `home-domains.test.ts`, `home-showcase.test.ts`; e2e `public-home.spec.ts` for AC-027.1 to AC-027.4 |
| FR-002 | Catalog pages; `GET /v1/public/products?type&category&q`; empty sections left out of navigation, page list, and routes | API test; e2e of AC-002.1 to AC-002.4 |
| FR-003 | Product page sections from spec 006 §8; empty sections not rendered | Component test; e2e of AC-003.1 and AC-003.2 |
| FR-004 | Blend components list with links | e2e of AC-004.1 |
| FR-005 | Related products from the same category | Component test |
| FR-006 | "Add to my inventory" link to `APP_URL/estoque?adicionar=<slug>`; the customer app keeps the path and query through sign-up and sign-in and accepts only relative return paths | e2e across both apps (AC-006.1 to AC-006.5) |
| FR-007 | Comparison route on every compound catalog (`/peptideos`, `/suplementos`, `/esteroides`, `/sarms`, `/insumos`), `ComparisonPair`, shared attribute rows; the tray keeps the selection in tab memory only | Unit; e2e of AC-007.1 |
| FR-008 | Curated pairs from `GET /v1/public/comparison-pairs?category`, at most six | API test; component test |
| FR-009 | Guide list and article pages with related products and terms | e2e of AC-009.1 |
| FR-010 | Glossary list, search, and term pages | e2e of AC-010.1 |
| FR-011 | Client calculator components on the domain classes; no network call | Unit; e2e of AC-011.1; request interception for AC-011.2 |
| FR-012 | News page from `GET /v1/public/news` | e2e of AC-012.1 |
| FR-013 | `/p/[token]` from `GET /v1/public/protocol-links/:token`; revoked and malformed tokens look the same | API test; e2e of AC-013.1 |
| FR-014 | `/r/[code]` records a click through `POST /v1/public/affiliate-clicks`, then redirects to sign-up with the code | API test; e2e of AC-014.1 |
| FR-015 | About, terms, and privacy pages; terms and privacy from `GET /v1/public/legal/:kind` | e2e |
| FR-016 | Locale routes, language switch to the same path, `LocaleNegotiator` | Unit; e2e of AC-016.1 and AC-016.2 |
| FR-017 | `generateMetadata` (canonical, alternates, title, description, Open Graph); product JSON-LD | Markup test of AC-017.1 |
| FR-018 | `sitemap.ts` from `GET /v1/public/sitemap`; `robots.ts`; `noindex` on `/p` and `/r` | Test of AC-018.1 |
| FR-019 | Tagged cache; `/internal/refresh`; `SiteRefresher`; `site_refresh_queue` and retry job | Integration of AC-019.1 and AC-019.2 |
| FR-020 | Former slug lookup and permanent redirect | e2e of AC-020.1 |
| FR-021 | `InformationalNotice` in the catalog, product, comparison, guide, and calculator layouts; no control copies a described dose into the visitor's data | e2e of AC-021.1; review |
| FR-022 | `not-found.tsx` with search and catalog links | e2e |
| FR-023 | `PublishPolicy` in every publish use case; error lists the missing texts | Unit; API test of AC-023.1 |
| FR-024 | The site sets no cookie of its own and writes no browser storage; the browser may send the API session cookie on a credentialed call | e2e of AC-024.1 on every page type |
| FR-025 | Product references render 001/FR-059. Sitemap excludes 007 and 008 pages while the launch switch is off | e2e of AC-025.1, AC-025.2, and AC-025.3 |
| NFR-001 | Server rendering | Fetch without scripts; main content present |
| NFR-002 | Cached data, image optimization, self-hosted fonts, client JavaScript only for the header menu and calculators | Lighthouse CI budget: LCP < 1.8 s, CLS < 0.05 on mobile; field data after launch |
| NFR-003 | Metadata, sitemap, and structured data | Lighthouse CI SEO = 100 on home, catalog, and product |
| NFR-004 | `packages/ui` components meeting WCAG 2.1 AA | axe in e2e plus the manual review note |
| NFR-005 | Middleware sets the security headers and a nonce-based strict CSP | Header test; OWASP ZAP baseline with no high alert |
| NFR-006 | Separate origin; the site sends no `Set-Cookie` of its own and never reads the API cookie value | Cookie test |
| FR-033 | Header probes `GET /v1/app/auth/session` with credentials; anonymous offers stay for an answer without an e-mail; a 200 shows the avatar menu. The header re-reads that probe on focus, refreshes the CSRF marker before sign-out, retries once after `csrf_mismatch`, and shows a failed sign-out | e2e of AC-033.1 to AC-033.4 |
| FR-034 | After the first paint the home page re-reads public catalog counts from the API, including foods, on focus and every 60 seconds. A zero count hides HTML and SVG catalog hosts and updates the accessible name | e2e of AC-034.1 and AC-034.2 |
| FR-035 | Section 12: one-row header, Catálogos disclosure, overlay panels on narrow windows | e2e of AC-035.1 to AC-035.6 |
| NFR-007 | `SafeRichText` re-sanitizes with the import allowlist before rendering | Component test with hostile markup |
| NFR-008 | Playwright on Chromium, Firefox, WebKit, and the Edge channel; desktop and mobile viewports | Browser matrix in CI |
| NFR-009 | Approved POC layout and `packages/ui` | Owner review |

## 4. Data model

The site stores nothing. The API side adds:

- `comparison_pair`: `id`, `category_id`, `product_a_id`, `product_b_id`, `position`. The pair is unique, both products must share the category, and there are at most six pairs per category.
- `site_refresh_queue`: `id`, `tags` (text array), `created_at`, `attempts`, `next_attempt_at`, `last_error`.
- Guide articles and news items already exist in specs 001 and 003. Glossary terms come from spec 006 §8.

`schemas/entities/` gains `comparison-pair` and `site-refresh` (XNU-35).

## 5. Interfaces and contracts

### Public API

The public read API (`/v1/public/*`) takes no authentication. Every response is rate-limited and returns published data only.

| Method and path | Returns |
| --- | --- |
| `GET /products?type&category&q&page` | Product list with match count |
| `GET /products/:slug` | Product, or `301` data with the new slug for a former slug |
| `GET /categories` | Categories |
| `GET /comparison-pairs?category` | Curated pairs |
| `GET /guide`, `GET /guide/:slug` | Guide articles |
| `GET /glossary?q`, `GET /glossary/:slug` | Glossary terms |
| `GET /news?page` | News items |
| `GET /legal/:kind` | Terms or privacy |
| `GET /sitemap` | Every indexable item with its update time |
| `GET /protocol-links/:token` | The protocol fields allowed by 001/FR-030, or `404` |
| `POST /affiliate-clicks { code }` | `204` |

### Site refresh

- `POST /internal/refresh` takes a body `{ tags: string[] }`.
- Its headers carry `X-Signature: HMAC-SHA256(secret, timestamp + body)` and `X-Timestamp`.
- It is rejected when the timestamp is more than 60 seconds old or the signature differs, which also stops replays.
- It is reachable only from the API's egress. The middleware refuses any other caller.

### Settings

`API_URL`, `APP_URL`, `SITE_URL`, and `SITE_REFRESH_SECRET`. The secret is the same on the API and on the site, comes only from host secrets, and rotates without downtime because two secrets are accepted during a rotation.

## 6. Security and privacy

- **Security headers (NFR-005):**
  - strict CSP: `script-src 'self' 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, and `frame-ancestors 'none'`;
  - HSTS with preload;
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`; the protocol link uses `no-referrer`;
  - a `Permissions-Policy` that denies every unused feature.
- **Input and output (ASVS V5):**
  - every query parameter is parsed with Zod, and invalid values fall back to the default list;
  - rich text is rendered only through `SafeRichText`;
  - JSON-LD is serialized with `<` escaped.
- **Protocol link (FR-013):**
  - the token is random with 128 bits or more;
  - lookups are rate-limited per IP and per token (002/FR-021);
  - responses are `Cache-Control: no-store` and `noindex`;
  - a revoked or malformed token gets the same page and timing as an unknown one.
- **Affiliate click (FR-014):**
  - rate limit per IP held in memory, with no IP stored;
  - an unknown code still redirects to sign-up without a code, so codes cannot be probed by response;
  - the redirect target is fixed to `APP_URL` (no open redirect).
- **No site cookies (FR-024, NFR-006):** an e2e test fails on any `Set-Cookie` header from the site or storage write on any page type. The session probe sends the API cookie; the site never reads its value.
- **Cross-origin session (decision 0030):** CORS allowlist includes the site origin; cookie routes keep the CSRF header; the session probe does not rotate the renewal credential.
- **Calculators (FR-011):** client-only, with no network call; an e2e test intercepts requests to prove it.
- **Refresh endpoint:** HMAC, timestamp window, caller check, and audit of every refresh on the API side.

## 7. Risks and mitigations

Every risk has a mitigation in this plan.

| Risk | Mitigation |
| --- | --- |
| A nonce-based CSP forces per-request rendering, which could miss LCP < 1.8 s. | The data is cached by tag, so a request costs only the render. Server components send no JavaScript for content. Lighthouse CI blocks a merge that breaks the budget. If a page still misses it, that page drops its client components first. |
| The site is down when an operator publishes. | 10-second limit, then `site_refresh_queue` with retries, a pending state in the backoffice, and 60-second self-revalidation (AC-019.2). |
| The refresh endpoint is abused to purge caches. | HMAC with timestamp, a caller check, the request rate-limited, and only tags as input (no paths or code). |
| An open redirect through "Add to my inventory" or the affiliate landing. | The site builds URLs only from `APP_URL` and a slug or code that passed validation. The customer app accepts only relative return paths. |
| Product slugs collide with static section names. | Products live under `/peptides` and `/supplements`, never at the root, so a product slug cannot collide with a section. |
| Search engines index thin or duplicate pages (empty sections, filters, reversed comparisons). | Empty sections show not-found; filtered lists are canonical to the unfiltered page; reversed comparisons redirect; `/p` and `/r` are `noindex`. |
| The POC routes (`/peptideos`, `/suplementos`) and fixtures do not match the spec. | T-002 moves them to the spec routes and replaces the fixtures with the `ApiClient`. No old route is public yet, so no redirects are needed. |
| Spec 003 does not yet describe curated pairs, `PublishPolicy`, or the pending refresh state. | The XNU-33 amendment adds them to spec 003, and spec 002 gains the public endpoints and the refresh contract. Tasks here depend on that amendment. |
| A bot inflates affiliate clicks. | Per-IP rate limit before recording. Commissions follow orders, not clicks (spec 001), so inflated clicks pay nothing. |
| Imported texts carry medical-content risk. | Fixed informational notice (FR-021), no control turns a dose range into a user dose, and bilingual review before publishing (FR-023). |
| The Edge or WebKit runs are unstable in CI. | Playwright pinned browsers, retries limited to one, and a failing browser blocks the release. |

## 8. Decisions

- Decision 0005 covers the platform, the code standard, and the security standard.
- No new decision record: per-request rendering with a tagged data cache is the standard App Router pattern when a nonce CSP is required. The reason is written above.

## 9. Rollout

1. Build after M1 delivers the API pipeline, the public rate limiter, and the `ApiClient`. Spec 006 provides the catalog.
2. Deploy to the test environment first. Lighthouse CI, ZAP, and the browser matrix run there.
3. Production needs the domains, chosen before M6.
4. Rollback: redeploy the previous build. The site stores no data, so a rollback loses nothing.

## 10. Domain guides (XNU-179, FR-028 to FR-030)

For XNU-353 (AC-030.2), keep food rankings within the guide's content width even when a long
published name leads a ranking. Let the name wrap beside the amount. Verify every guide and
list on a 390 px screen with a real high-protein food row, independent of previous seed order.

- **Scenes.** `packages/ui/src/components/UI/scenes/` holds one `StageScene` (renderer, light, drag, pause, disposal) and the figures of the nine domains. The React `DomainStage` shows the server-drawn SVG first and loads Three.js after it (decision 0026). `@x-nurse/ui/scenes` is its own entry, so other pages do not compile it.
- **Domains.** `apps/site/src/lib/domain-guides.ts` is the one registry of slug, color, sentence, and list address. The guide hub, the routes, the sitemap, the lists, and the item pages read it.
- **Data.** Only public reads. `sequenceTokens` and `readableChain` in `packages/ui` read a published sequence; a blend or a sequence with a note that changes the chain is not drawn as a chain.
- **Peptide opening.** `peptide-goals.ts` joins the categories of the catalog into the purposes of the public. `peptide-list.ts` counts every option from the other filters and turns each product into the short row that the browser gets. `peptide-words.ts` writes the published half-life, amount, storage, and status in Portuguese. `peptide-board.tsx` holds the address. `peptide-desktop-hero.tsx` and `peptide-phone-hero.tsx` are the two heroes. `peptide-desktop-controls.tsx` and `peptide-phone-controls.tsx` are the two sets of choices. On the list, the board draws the published form of the peptide in front, without its chain, smaller than the reading, and shows two tabs beside it: the published expected effects, with the body and one station for each effect, and the published expectation timeline, as a Gantt of the published spans. The open tab shows its stage, with its own camera. An external effect shows the person with skin, whole and large. On a window of at least 1280×800, the list opening stays inside that window, and the effects stage takes the height the window leaves. On that wide screen the body stands as a portrait, and the sentence of the view, the icons, and the credit sit beside it. An internal effect opens the system of its place. A drag turns the body. The full published sentences of the effects, and the labels of the timeline, stay in HTML beside the stage, and none of them is cut. The pointer on the effects body names no muscle and no organ. The camera controls sit under the stage. The Gantt keeps every bar and the axis in view, and the floor of the body does not cross it. On a phone, the Gantt stays above the list of spans. The effects camera keeps the head and the feet, and a reset returns the body to the front. The same `pack` object, with the chain when the sequence is published, is drawn when one peptide is open. The board asks for the published effects and the timeline of the peptide in front, and for the summary when that peptide is in focus. `name-strip.tsx` and `list-search.tsx` are shared with the food opening. The address holds the filters, the page of the list, the open stage, and the peptide in focus.
- **Reserved addresses.** `EditorialDesk` refuses a guide article with a reserved slug as `slug_taken`.
- **Waves.** 1: hub and peptides. 2: steroids, SARMs, supplements, supplies. 3: stacks, foods, exercises, programs. Until a domain's wave lands, the hub opens its list.

| Risk | Mitigation |
| --- | --- |
| Three.js slows the first screen. | The SVG is in the server HTML; the scene loads in a separate chunk when the stage is visible. |
| A scene traps the page scroll on a phone. | The stage handles only horizontal drags (`touch-action: pan-y`). |
| A scene states a wrong chemistry. | The chain comes from one tested reader that returns nothing when it is in doubt. |
| A scene hides content from assistive technology. | The canvas is hidden from it; buttons and links outside the canvas hold every control and value. |

## 11. One-glance openings (XNU-211, FR-032)

The item hero is one grid aligned to the start. The left column holds the name and the published opening facts in two columns. The right column holds the scene, capped at 12 rem so the preparation card and the stock action stay inside the first screen, and the preparation card with the stock action when the page has them. The preparation card uses the short row diagram. The second full-width band and its divider go away. Sheet scenes of food, exercise, program, and stack use the same cap. Domain-guide stages use `min(calc(100dvh - 26rem), 22rem)` so the title, the scene controls, and the list button stay with the scene. The home hero drops the large vertical padding and the wide gap. List openings keep the title over the empty top of the scene. The peptide list opening, with the peptide in front and its open stage, ends inside 1280×800. The peptide list keeps the purpose list and draws no grade cards, also when the address names that view. Pages that open with a page header stay as they are.

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-032, AC-032.1 | `SheetHero`, product page, `HeroFacts`, sheet scene cap | Playwright at 1280×800 on a published peptide |
| FR-032, AC-032.2 | Food and exercise sheet scenes | Playwright at 1280×800 on a published food |
| FR-032, AC-032.3 | Domain-guide stage cap | Playwright at 1280×800 on `/guia/peptideos` |
| FR-032, AC-032.4 | Stacked opening, existing overflow rule | Playwright at 390 px |
| FR-032, AC-032.5 | Home hero padding and gap | Playwright at 1280×800 on `/` |

| Risk | Mitigation |
| --- | --- |
| The preparation card under the scene pushes the stock action below the fold. | The scene cap and the two-column facts leave the card in the right column of the same grid; the proof fails if the stock action is not fully visible. |
| A shorter scene becomes a thumbnail. | The cap keeps a minimum height of 12 rem, and the scene stays operable. |
| A phone loses the stacked reading. | Below the large breakpoint the columns stack; AC-032.4 keeps the 390 px overflow check. |

### XNU-310 — affirmative copy with a populated supply catalog (005/FR-027)

Exercise the required title in the live map and catalog card. Limit the
AC-027.3 title exception to those two labels. Keep checking the entire
remaining copy, every claim, the age rule and the illustrated dose guard.

### XNU-318 — official catalog name on the home category chip (005/FR-027)

The committed seed names a supply category `Controle de danos`. GoalFinder
shows that chip on the home page, after expanding the category list when
the chip is off the first twelve. When a published product already used
that category before the page load, the test requires the chip. If the
chip is missing after the list is expanded, the test reads the same
query again and fails only when a published product is still listed.
FR-027 allows the official catalog name and forbids any other harm term.
AC-027.3 still requires the map and card titles, then exempts every
occurrence of that official name before the harm-term check. The test
does not rename a fixture category.

## 12. Site header (XNU-322, FR-035)

The header wrapped because `globals.css` set `flex-wrap: wrap` on it after the component's
own `flex-nowrap`. Earlier one-row fixes changed only the component. The e2e database
publishes few catalogs, so the case passed while the published site was broken.

- `site-header.tsx` groups the compound and stack catalogs under one disclosure button.
  The panel holds plain links: it is navigation, not an application menu, so it takes no
  `menu` role.
- `use-dismiss.ts` closes a panel on Escape and on an outside press, for the header panels
  and the account menu.
- `use-session.ts` holds the session probe that the account control and the narrow menu read.
- Below 1024 px the search and the menu are panels positioned over the page.
- The wrap rules of the header stay only as the fallback for enlarged text.

| Requirement | Design | Proof |
| --- | --- | --- |
| AC-035.1, AC-035.6 | Grouped links, flexible search field, wrap fallback | `e2e/site-header.spec.ts` with every catalog published |
| AC-035.2 to AC-035.5 | Disclosure, `useDismiss`, `aria-current` | `e2e/site-header.spec.ts` |

| Risk | Mitigation |
| --- | --- |
| A new catalog makes the row overflow again. | Catalogs grow the panel, not the row; the proof publishes every kind. |
| Sign-in is harder to find on a phone. | It is the first item of the menu, and account creation stays on the row. |

## 13. Harm control as a living anatomical plate (XNU-329, FR-028 to FR-030, FR-036, FR-037)

The domain is a relation: a compound causes a collateral, and an item of any catalog acts on
it, sometimes through another collateral. The opening draws that relation over a body.

- `tools/anatomy` builds one glTF file for each system from the sources of decision 0051. The
  files are in `apps/site/public/anatomia` and load only when a scene needs them.
- Each system has a file for a man and one for a woman (`women-…`). `bodies.ts` poses both skins of
  MakeHuman to the atlas; `woman.ts` seats the organs of the Human Reference Atlas and moves the
  other parts to her proportions; `head.ts` gives both the face. The commands are `build`, `person`,
  `places`, and `pictures`.
- `person.glb` is the body with skin (023/FR-023). The hair loss and the spots are drawn by the
  shader from shares stored in the model; the coarse hair is a mesh of its own (`hairs.ts`).
- `compound-scenes.ts` turns contexts, evidence, and paths (023/FR-017) into signals. The place of
  a collateral is stored (023/FR-019). An unknown one keeps its name and gets no place.
- `harm-map.ts` puts each collateral on the side of its place and builds the case of a chosen one:
  causes, items, and drivers. `signal-threads.tsx` draws the lines. The scene reports where each
  place is on the screen on every frame, so the lines follow the body without a React render.
- `signal-stage.tsx` holds the sentence with two native selects, the names, the places where a
  collateral acts beside what acts on it, and the foot with its causes and with how it happens. `catalog-opening.tsx` gives it the whole width.
- Without a chosen collateral the list is one row for each one (`CollateralIndex`). The sources
  open with the collateral (`CollateralGroups`).
- `stack-scenes.ts` gives the weeks of each item beside those of the other compounds. It carries
  no dose and names no post-cycle phase (023/FR-009).

| Requirement | Design | Proof |
| --- | --- | --- |
| AC-028.10, AC-029.5 | `ListSignals`, `GuideSignals` | `e2e/harm-control-signals.spec.ts`, `compound-scenes.test.ts` |
| AC-028.11 | `entryPlans`, `SupplyWeeks` | `e2e/harm-control-signals.spec.ts`, `wave-scenes.test.ts` |
| AC-036.1, AC-036.2 | `SystemFocus`, `AtlasCredit`, `tools/anatomy` | `e2e/harm-control-signals.spec.ts`, `atlas-figure.test.ts` |
| AC-036.3 | `AtlasFigure`, `tools/anatomy` | `atlas-figure.test.ts`, `e2e/harm-control-signals.spec.ts` |
| AC-036.4, AC-036.5 | `placeIn`, `SexChoice`, `atlas-person.ts`, `women-*.glb` | `atlas-figure.test.ts`, `harm-map.test.ts`, `hairs.test.ts`, `e2e/harm-control-signals.spec.ts` |
| AC-037.1 to AC-037.5 | `harm-map.ts`, `SignalThreads` | `harm-map.test.ts`, `e2e/harm-control-signals.spec.ts`, `e2e/guide-seed/harm-collaterals.spec.ts` |

| Risk | Mitigation |
| --- | --- |
| A visitor reads the place as a place of action. | A fixed caption with the scene, on the list, the guide, and the item page. |
| A new collateral is stored. | It keeps its name, its items, and its sources, and gets no point. |
| The body weighs on a phone. | One file for each system, on demand, with a size cap in `atlas-figure.test.ts`; the SVG stays when the scene cannot run. |
| A visitor takes the woman's muscles for a female atlas. | The page says which parts are adapted, beside the model. |
| The skin is read as a photograph of a case. | The page says that it is an illustration on a synthetic body. |
| A pressed name leaves the screen with the choice. | The focus goes to the way back. |

### Final review: regulatory ordering and complete locale chrome (2026-12-28)

005/AC-029.8 orders by the meaning of the stored regulatory status, independently
of its full display sentence. Regression tests place an approved product and a
cosmetic ingredient ahead of better-grade research in the same purpose, retaining
all qualifiers. 032/FR-003, FR-004 and FR-007 apply to every new opening control,
counter, accessible name, empty/error state and nutrient comparison. Existing
locale helpers format those strings and numbers; source prose remains the stored
localized reading. Unit tests and real English peptide/food browser tests cover
sort order, suggestions, empty search, hidden filters and focused nutrient copy.

The CI site-page smoke also verifies 005/FR-008 and 032/FR-004 comparison links.
Normalize the complete curated-pair address through SiteLocale after appending
the internal comparison segment; normalize neither the source names nor slugs.
The existing real editorial browser case retains its assertions and additionally
checks the canonical href before following it. Singular result headings follow
the already-approved count rather than a fixed plural in the smoke assertion.

The complete production editorial-site and public-layout-v3-w7 suites passed
(6/6), including the canonical curated-pair href, two real product selections,
the comparison tray, side-by-side result, browser Back, clearing the selection,
guide timer, glossary and sitemap. Existing baseline identities are preserved.

## Final review state and readability maintenance (XNU-522)

Under FR-002, FR-029 and AC-029.8–AC-029.11, validate an explicit sort against
the existing sort keys; the purpose choice clears another sort. Every active
status not represented by an option remains a removable chip. Native initial
selection reaches all nested address consumers, and leaving focus for an empty
result never reads an unmounted ref. Focus navigation keeps complete published
names readable inside its row without page overflow. Untimed published timeline
stations stay explicitly outside the numeric axis; retain their complete words.
Canonical route/status query values remain stable across locales; only visible
and accessible copy follows the page language.

## T-063 — late review: one current reading and coherent name completion (XNU-522)

For FR-029 and AC-029.7/AC-029.9/AC-029.11, derive the peptide in front from
the address and the active viewport's page. Do not retain an earlier front as
another source of truth after paging or filtering clears it. Both mounted
layouts may reuse only that active front's reading; resolve viewport readiness
before loading so a hidden layout never starts another peptide's read. Preserve
focus/explore history and the existing static-address readiness guard. Give each
published effect occurrence a unique positional key without deduplicating text.
Prove repeated effects and a changed reading retain every pager item and correct
selection. When raw search spacing no longer aligns with a displayed prefix,
suppress the ghost completion rather than concatenate a trimmed suffix onto raw
input; suggestions and trimmed text submission remain available. Write regression
tests before these component changes, then prove the real public browser flows.

## T-064 — late review: English evidence facet labels (XNU-522)

005/FR-002 and 032/FR-004 localize the visible grade prefix on English steroid,
SARM and supplement lists. Keep the stored evidence grade and canonical query
values unchanged. Prove the visible label and selected query in the real browser
against published API/PostgreSQL fixtures.

T-063 also preserves the explicit addressed front in the server render before the
active viewport is known. The native no-script desktop and phone layouts must
each retain their existing pageOf selection. Published reads remain disabled
until viewport/query readiness; a real no-script regression verifies a front
that belongs to the desktop page but not the phone page before that fallback is
changed.


## T-065 — catalog search follows the selected address (XNU-522)

Approved 005/FR-002 and 039/FR-005 require the visible catalog search to agree
with the current browser selection. The non-peptide search currently uses an
uncontrolled default without an address identity; a dirty field can survive a
clear link or browser history and submit a search that the visitor removed.
First reproduce that boundary through the real production page, API and
PostgreSQL in the steroid, SARM and supplement catalogs. Preserve the original
English labels and canonical filter values.

Keep the native GET form and its hidden filters. Limit the reset identity to
the search input's public catalog path and committed q, retaining unsent typing
while that identity stays unchanged and avoiding any scene/list remount. Prove
clear, Back/Forward, submission after clearing, native GET serialization and a
new catalog document with the same query. A different catalog path is already a
plain anchor/document navigation under 039/FR-001; no new navigation policy is
introduced. Exact-head review and provider gates remain mandatory.


## T-066 — idempotent peptide focus acceptance (XNU-522)

The approved 005/FR-029 and AC-029.2 still require the real published structure
and the sequence fallback. The unchanged AC-029.1→AC-029.2 browser prefix
reproduced a fixture failure: the first Abrir click exceeded its 1000ms budget,
then the correct owned item reached focused=true. Every retry searched the
removed Abrir button and never reached the focus assertion, eventually exhausting
the unchanged 120000ms test budget at the same location as provider CI. The
closed trace receipt proves item/query identity; it does not attribute historical
provider scheduling. No product runtime defect is established by this boundary.

Before opening, wait for the intended owned result and front identity. Make
the retry idempotent: only skip the click when focused=true and the address
names that exact owned item. Otherwise keep the original click and focus checks.
Always assert the expected item address and preserve both nine- and three-residue
visibility checks. Apply the same identity guard to the preceding AC-029.1 keyboard retry,
retaining both row Enter and Abrir Enter when opening is still required.
Retain all existing budgets, titles, fixture facts and API/PG publication. Prove the original prefix RED, then the corrected prefix and full
domain-guide file GREEN; do not change runtime or broaden timeouts.


## T-067/T-068 — native front reset and repeated timeline occurrences (XNU-522)

Approved 005/FR-029 and 039/AC-005.2 require native peptide submissions to apply
the same selection rules as peptideHref. A form submission clears the prior
front as well as focus and page, retaining unrelated filters and the native
no-store marker. Prove a real no-script submission from a valid seventh front
first, then change only that reset boundary.

Timeline stations have occurrence identity, not unique published wording. Prove
duplicate label/text keys with repeated real published timeline rows and browser
console diagnostics. Add positional identity without removing content, changing
timing, selection or source order. Verify repeated rows and transitions between
readings in the real screen/API/PostgreSQL; preserve all existing budgets. Freeze
both fixes for one next candidate and exact-head provider verification.


### T-069/T-070: canonical address parity (FR-029, AC-029.7/.9/.11; 023/FR-002; 039/FR-005)

Use one first-value projection for browser address parsing and the hydration guard. Preserve the strict scalar no-script marker and first array value used by server selection. Prove duplicate, empty-first, encoding, and unknown-key behavior. A new native search/filter selection resets item/alimento/inicio/frente/mostrar, matching domain link builders; same-result food navigation preserves mostrar, and peptide page/front/stage links preserve their intended front. Keep unrelated filters and the native no-store response.

The peptide reading guard compares only collection semantics: q, categoria, via, status, evidencia, sequencia, objetivo, faixa, ordem, and whether a valid explicit order was requested. It must not compare harm-only uso/tipo or presentation/stage state. Prove order-only and explicit ordem=nome, objective/band, and address-owned item/frente/inicio hydration through real screen/API/Postgres before extending the guard. Preserve no off-front reading and native SSR selection.

Implementation follows controlled REDs for native expansion and conflicting duplicate values, then the complete relevant food/peptide browser files, focused units, lint/types and two independent reviews. Provider verification remains separate.


### T-071: food reading ownership during address hydration (023/AC-002.5/.8, 039/FR-005)

The complete food/peptide browser run exposed a real additional request before the expected three own food reads in food-hero AC-002.5. The food board started useAmounts from the unfiltered first paint before the browser address selected the real collection. Preserve the original exact request assertion. Gate that read against the food family's normalized q/categoria/dieta/glicemia/ordem (vista remains presentation) and the board's own address selectors before asking for amounts. Use the same first-value projection, retain same-result focus/history/expansion and unknown-address fallback behavior. Prove the stale-collection boundary in a focused unit and the original real full browser file; no runtime mock, timeout or request filtering.


## XNU-552: provisionally approved V39 integration (005/FR-057)

T-075 camera repair (2026-12-31, AC-057.2): the normal product skips the optional
inspection field, so its hand meshes miss the inspector's animated-bounds safeguard.
Move that rendering safeguard into normal character loading. Prove the hand mesh is
submitted in the actual rendered frame, rather than checking only the requested view.
Track a cached sample of the corrected skinned hand surface after pose/composition
updates, fit its bounds in camera space and follow it during motion. Preserve the
character, materials, existing orbit/zoom controls and reduced-motion behavior. Test
both sides in all five poses through the real API/PostgreSQL screen; retain full-cycle
local hot-reload recordings and inspected transition samples before acceptance.

The owner approved this integration slice on 2026-12-31. Preserve the complete reviewed
asset bundle and its native Three.js renderer, built into local static resources. A small
typed React boundary embeds that renderer in the actual peptide hero and provides localized,
accessible product controls. The embedded document isolates the reviewed runtime's existing
DOM bindings from the two responsive heroes. It exposes only validated same-origin commands
for pose, play/pause, view and zoom; inspection controls and debug metrics stay out of the UI.
The bundle uses the project's pinned Three.js and includes no runtime CDN request.

Use IntersectionObserver to mount only the visible stage. On visibility loss stop its
render loop, and dispose the embedded document on unmount. On a failed resource keep the
real published reading available with retry. Preserve the existing API-backed reading,
Gantt, selection/history and internal anatomy path. Do not infer peptide transformations.
Keep a portrait stage large enough for the human in each responsive composition.

Traceability: AC-057.1 and AC-057.3 use a Playwright fixture published through the real API
and verified in PostgreSQL; AC-057.2 exercises all five actual poses and reduced motion;
AC-057.4 verifies retry and inactive-layout requests. The asset manifest pins the approved
source and a local checkpoint archive preserves correction source plus visual evidence
(AC-057.5). Browser inspection covers desktop and phone after integration. Existing PGlite
unit suites and the repository's isolated PostgreSQL browser harness remain authoritative.

No database migration, new data service, clinical association or deployment. Hot reload uses
Next development mode in an owned worktree from origin/dev. The owner subsequently
authorized a PR to dev on 2026-12-31. Historical artifacts stay local only. Decision 0090 records the renderer boundary and its mitigation.


### Unified chronology phase

Reuse the real published guide insights (onset area, effect, weeks and sources) and existing parsed time spans as the chronology input. A typed presentation model preserves each peptide identity and independent effect timings. It selects supported physical or explanatory scene channels, never numerical effect scores or synergy multipliers. The human stays visible in both effects and timeline states. Its composition, hair and local skin channels advance reversibly with the selected published station, independently of posing. A transparent, same-origin renderer occupies center/right; title, peptide navigation and time controls occupy the left. Attribution moves to a collapsible credits section outside the hero. Test distinct catalog onsets, missing time, resets and multiple timelines before wiring the renderer.

### Viewport containment (AC-057.6)

Bound the opening to the small viewport height minus the existing header and page spacing.
Use a shrinking flex chain at every breakpoint and a min-zero grid for the scene. The
left column owns vertical overflow; the character canvas never determines the hero height.
The focused reading has its own internal scroll. Reframe the body after a renderer resize.
Synchronize the embedded document's color scheme with the host so Chromium preserves
transparent composition in both appearances. Prove bounds at desktop, laptop, phone and
short landscape sizes with the real API/PostgreSQL browser fixture, then inspect captures.

## XNU-552: published per-compound body timelines (FR-038–049, FR-056 and FR-058–063)

Source-integrity repair: validate retained-reference and identity integrity on both public
and stored shapes. Remove the unsupported GHK-Cu tissue-repair association and its unrelated
tesamorelin citation, retaining the separately sourced skin association. Pin the ipamorelin
source to PMID 10496658. Versioned curation is corrected first; shared database state is not
changed by this review. A subsequent explicit local patch must back up the owned insights key.

The owner explicitly instructed implementation to continue after the viewport slice, with
visual review of every pose and transition and hot reload. The subsequent explicit request
authorizes a PR to dev without merge or deployment. Keep the approved V39
source immutable; extend only the retained product renderer and its typed command boundary.

Store curated `bodyTimeline` documents inside each real product guide's existing insights
JSONB. Each document names the exact compound, reviewed sources and route/population,
independent appearance or mechanism channels, and ordered bilingual frames. A frame keeps
its actual published span or no span. Channel values are qualitative illustration states,
not body measurements, effect scores, synergy multipliers or a modeled clinical curve.
The public contract validates references and projects only published associations, omitting
review administration. Unknown, withheld, mismatched and ancillary documents contribute no
transformation. Publication never guesses a scene from a product name or category.

A presentation class resolves frames from the document from the beginning for every seek,
so reverse playback and compound changes cannot retain another frame's channel state.
Rendering can ease between those authored illustration states; the UI displays the selected
published station, not an invented medical time between measured observations. Untimed
experimental illustrations retain their context and acquire no clinical treatment duration.

The existing API-backed reading carries the projected document to both responsive heroes.
One effect transport owns play, pause, previous/next, selected station and keyboard scrubbing;
it is independent of the native pose clock. Typed scene messages include the compound identity,
active channels and resolved values, and are reapplied after renderer readiness/retry. Changing
compound resets the complete scene immediately and rejects late old-identity messages.

Reuse the corrected body-composition and rooted hair runtime. Add coherent skin/line/repair
surface channels without replacing textures, face or skin identity. An internal effect has a
localized explanatory view in the same body; it does not manufacture a change in organ size.
Keep references internal except concise effect context and a source available through the
reading. Attribution remains outside the hero. Compact control rails preserve the existing
viewport bound, including short landscape; never increase the hero to fit controls.

Curated seed input is versioned data, loaded into local PostgreSQL by an explicit patch tool
that backs up and changes only the owned guide insights key. It does not change schemas,
repair the unrelated shared migration conflict, or write a hosted database. Reconcile the
then-current catalog before claiming all-record coverage. Every disposition has a mitigation:
supported appearance, supported mechanism, ancillary, or neutral until a completed source
association is available. Neutral entries are not counted as completed transformation work.

Tests precede implementation: source/projection withholding, identity mismatch, per-channel
timing, reverse/seek, missing time, score independence and catalog reconciliation; then a real
API/PostgreSQL browser path for distinct compounds, pose/effect clock independence, resource
recovery, reduced motion, phone parity and viewport containment. Visually inspect each distinct
channel's endpoints, middle states and reversal crossed with all five poses, plus all curated
compound sequences and pose bridges. Save exact state and image hashes. A failed visual review
is corrected and repeated before delivery. Decision 0091 records the publication boundary.

The owner's follow-up explicitly requires visual records for later character refinement.
Save original captures and continuous recordings, not only a written pass/fail summary.
Each accepted capture records the loaded renderer build, original GLB hash, compound,
channel, authored position, actually rendered feature values, pose time, camera, viewport,
reduced-motion state and browser errors. Preserve initial failures as reference and keep
them separate from the final corrected acceptance set. Recordings retain sampled-frame
inspection logs; never equate a recorded file with every frame having been inspected.

The first crossed review exposed stale reduced-motion mechanism frames: the still-render
signature omitted mechanism channel values. T-079/T-093 include a regression assertion on
the actually rendered canvas before changing focus, followed by signature invalidation and
a separate re-recording of all affected mechanism channels. The original failing images
remain part of the character reference archive. Character-quality observations requested
for later refinement stay explicitly open on XNU-552 rather than becoming final acceptance.

The source review also found that surface-channel amounts currently discard their reviewed
region. The shared skin shader can affect the trunk, neck and hands for an association
limited to the face. T-079 must retain a region for each feature and restrict its shader
masks accordingly, preserving the independent age reference. T-094 then proves source/state
integrity and actual shader output at endpoints, middle states and reversal across all five
poses and interacting age/composition states. Retain failed originals and repeat the
corrected crossed visual audit. This blocks delivery, a ready PR and merge; the source-only
draft preserves the unfinished work and makes no regional surface-fidelity claim.

### Local artifact continuity and pre-PR reconciliation

Retain every historical candidate, source generator, material, mesh, checkpoint and visual
receipt in its original local directory. The stable entry point at
`/Users/eduardoalmeida/apps/XpertMinds/local-artifacts/xnu-552-peptide-hero/` links both
sessions and the source worktree. Inventory every file and hash authored/source artifacts
without copying large files, relaxing permissions, or uploading history. Record the absolute
paths and access procedure in Linear XNU-552 for other agents on the same Mac.

Reconcile colliding unmerged identifiers through the amendment retired-alias table; preserve
accepted home identifiers and ADRs. Rebase the owned feature branch on origin/dev, run the
relevant real API/PostgreSQL and source gates, then open the PR with dev as base. A merge
and deployment are outside this request.
