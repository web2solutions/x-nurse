# Plan 039: Static public site and read cache

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I to V | Pass | The owner approved the plan on 2026-12-27 |
| VI. Health data is sensitive | Pass | Only public answers are cached |
| VII. Simplicity | Pass | Redis and the generated pages have decisions 0066 and 0067 |
| VIII, IX | Pass | |

## 2. Approach

A write route says which content group it changes. After it succeeds, `ContentEvents` clears the group in `ReadCache`
and asks the site to make the affected pages, through the signed call of 002/FR-024. The write is confirmed when both
ended. A failure of either joins `site_refresh_queue`.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001, FR-004 | `StaticPages` in `apps/site`, nginx | Unit; browser suite of the static site |
| FR-002 | `ContentEvents`, the job `site-refresh`, `release.sh` | Unit; browser suite; release drill |
| FR-003 | `/v1/admin/site-pages`, screen Site of the backoffice | Browser suite |
| FR-005 | Client components of the lists, `/busca.json` | Present browser suites; suite with the program stopped |
| FR-006, FR-008 | `ReadCache`, `RedisCacheStore` | Unit; suite with a real Redis |
| FR-007 | `Route.changes`, `ContentEvents` | Unit; test over every route |

## 4. Data model

No new table. The pages and the state of the last generation are files of the site. The queue is `site_refresh_queue`.

## 5. Interfaces and contracts

- `POST /internal/refresh` of the site: `{ tags }` as before, `{ changed }` makes the pages of the changed content, and `{ generate: "all" | "/address" }` makes them by hand; `{ state }` gives the state.
- The API sends `{ tags }` first and `{ changed }` in a second call. Next forgets a tag only when the call that names it ends, so pages made inside that same call came from the former reads.
  Both are signed.
- `GET /v1/admin/site-pages`, `POST /v1/admin/site-pages` (`{ scope: "all" | "page" | "cache", path? }`).
- Settings: `REDIS_URL` and `READ_CACHE_SECONDS` of the API; `SITE_PAGES_DIR` of the site. Without the first and the
  last, the product works as before, which local development uses.

## 6. Security and privacy

A route with a session or a token cannot be cached. The state of the pages is read with an operator session. The
address of a page to generate must be one of the list, so no other address is asked.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| An empty page because a read failed | The generation counts failed reads and refuses the page |
| A page asks for scripts of the former release | nginx serves the scripts of both releases |
| Many different comparisons fill the disk | A limit of kept comparisons |

## 8. Decisions

0066, 0067.

## 9. Rollout

One release. nginx uses the program while the files do not exist, so the server can be prepared before.

## Approved no-script selection exception (XNU-522, 2026-12-28)

Native filter forms submit `sem_scripts=1` on their existing locale list address. Only food and peptide list requests carrying this marker bypass generated files in nginx. Their server readers supply the submitted selection to the same browser-list component for server rendering; the existing filter projection is reused. Middleware marks these responses no-store. Normal generated pages and browser selection remain unchanged. Unit tests cover selection parsing and middleware, and real-browser tests disable scripts and apply the forms against the real API and PostgreSQL.

Native forms use a server action so the initial generated page can preserve the search from the submitted request address. The action merges only the chosen fields and redirects to the marked no-store selection. nginx also forwards native POST submissions on these two list paths.

### PR 351 public diet registry integration (2026-12-28)

Register the new shared public diet read with the nutrition content group (FR-006,
FR-007, AC-006.1, AC-007.3, AC-008.1). Contract route coverage, API cache reuse and
nutrition invalidation, and site cache tags verify the same registry on both sides.

## PR 351 static opening integration (XNU-522)

Maintain FR-001, AC-001.1 and AC-001.3 for the peptide opening: the published
reading requested by the browser is a generated public JSON asset in both
languages. It participates in the existing catalog page inventory, atomic
replacement and publication/archive invalidation. Keep lazy front/focus reads
and no-store semantics; introduce no dynamic public exception beyond the
approved native filters. Update the stopped-program browser interaction to the
actual opening while retaining filtering, table, reload, history and zero missing
file assertions. The generated reading and its atlas credits are part of that
proof.

Integration with the operator renewal cookie requires the explicit test sign-in
helper to begin without a previous fixture's cookies. An API setup call made
through page.request shares that browser context and can leave a valid renewal
cookie; visiting /entrar then correctly restores that session. Clear cookies
only when the helper explicitly enters another operator's credentials, preserving
the real renewal implementation and its dedicated acceptance tests. The initial
integration failure is retained as a timeout waiting for E-mail on the already
authenticated dashboard; rerun the unchanged cache acceptance after this fixture
correction.

The same integration also updates the category-creation fixture to the current
real category dialog (Nova categoria, Portuguese/English names, identifier and
Salvar categoria). The interrupted old helper was waiting for the removed
Nome da categoria (PT) field. Wait for the actual saved-category notice before
opening the peptide form; retain the real category write and publication flow.

## No site process for visitors (XNU-571, 2026-12-31)

Delivered in two pull requests. Decision 0089.

1. Site: the comparison becomes a client component that reads the pair from the address and the data with
   `browserApi.publicProduct` and `publicCategories`; one shell file for each language and section, `noindex`. The
   native filter action and the `sem_scripts` marker are removed. One `404.html` for each language is generated.
2. Server: nginx sends every address from a file or a redirect (protocol link and affiliate landing to the customer
   app, addresses without a language by a map that a test compares with `SiteLocale`, `/v1` to the API). A socket of
   systemd starts Next for `/internal/refresh`; Next ends after two minutes without a request and without a run. A
   release starts a temporary Next, and reuses the former pages when `PAGES_FINGERPRINT` is the same and no migration or
   seed ran. The panel reads the state of the socket, not of a port.

Risk: a cold start adds seconds to a publication. It is measured in the laboratory; above 2 s, the limit of the signed
call rises from 10 s to 20 s. A call that exceeds it waits in the queue of 002/FR-024.
