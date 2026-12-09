# Plan: Public home, catalog and utility presentation

- **Spec:** [005 public website](../../../specs/features/005-public-site/spec.md) (Approved), [009 interface experience](../../../specs/features/009-interface-experience/spec.md) (Implementing)
- **Status:** Approved for implementation by owner instruction, 2026-12-09
- **Owner lane:** XNU-53, coordinated with XNU-52 and XNU-45
- **Last updated:** 2026-12-09

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Uses approved 005 and 009 requirements only. |
| II. Spec is source of truth | Pass | Preserves public routes, API contracts, honest empty states and existing actions. |
| III. Testable requirements | Pass | Real Playwright proof at 390, 1024 and 1440 is a delivery gate. |
| IV. Traceability | Pass | Every slice maps to 005 FR/AC and 009 FR/AC below. |
| V. Explicit uncertainty | Pass | No new domain behavior or data source introduced. |
| VI. Health data | N/A | Public screens never read or store personal data. |
| VII. Simplicity | Pass | Presentation-only composition; existing typed API reads remain authoritative. |
| VIII. Decisions | Pass | ADR 0017 official X-Coach identity, #4265f9 and Orbitron/Inter. |
| IX. Public artifacts | Pass | No ownership disclosure or commercial attribution. |

## 2. Approach

Improve the public home and catalog with a clear X-Coach identity, Orbitron display hierarchy,
Inter reading copy, the official `#4265f9` blue and dark surfaces from ADR 0017. Use meaningful
inline illustrations and progressive disclosure that explain how a visitor moves from search to
published information. Keep all search, category, count, query-string, locale, legal and recovery
routes. Cards and feature panels render values from the real public API; no fabricated metrics,
ranking, health outcome or product identity is introduced. Header and footer keep only available
destinations and mark unavailable routes as the existing coming-soon flow.

Utility routes (terms, privacy, not-found and coming-soon) receive the same hierarchy and recovery
affordances without claiming final publication where the API says content is preliminary.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 005/FR-001, 005/AC-001.1 | Home hero, search form, category discovery, explanatory process illustration | Playwright submits `bpc` and asserts peptide catalog query; screenshots at 390/1024/1440 |
| 005/FR-002, 005/AC-002.1–002.4 | Catalog search/filter/count/cards, published-only states and empty recovery | Playwright populated and isolated-empty catalog flows; URL and count assertions |
| 005/FR-015, 005/FR-022 | Utility page hierarchy, not-found search and catalog recovery, legal navigation | Playwright route/heading/link assertions and 390/1024/1440 visual evidence |
| 005/FR-021, 009/FR-001, 009/FR-003 | Informational notice, neutral language, shared header/footer action treatment | Existing real-route tests plus accessibility/keyboard checks |
| 009/FR-009, 009/AC-009.1–009.2 | Meaningful home/catalog art with equivalent text and no invented values | DOM text alternative and no-fake-metrics assertions; screenshots |
| 009/FR-012, 009/AC-012.1–012.2 | Reusable public header/footer/cards/illustration components | Component contract checks and route-level Playwright proof |

## 4. Data model

None. Existing `ApiClient.publicProducts`, `publicCategories` and product/catalog contracts remain
the only content source. No browser storage, mutation or new persistence.

## 5. Interfaces and contracts

- Home search submits to the existing peptide catalog route with `q` in the query string.
- Catalog filters preserve `q` and category in the current query-string contract.
- Product cards retain existing links and labels; no card invents price, stock, ranking or efficacy.
- Utility routes retain current paths and legal content source. Unknown destinations use the current
  `not-found` route and only link to catalogs returned as available.
- Public header/footer use the visible X-Coach wordmark while repository/package names remain unchanged.

## 6. Security and privacy

No new inputs beyond existing search/filter parameters. Continue API-side publication filtering,
safe text rendering, no cookies/storage on public routes, and existing CSP/security headers.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Art implies a scientific identity or measured outcome | Label illustrations as explanatory; use real text alternatives; never use fabricated charts or metrics. |
| Empty catalog accidentally becomes a marketing page | Preserve 005/AC-002.4 not-found behavior and dynamic navigation omission. |
| Official blue fails contrast in small text | Use tested foreground/action pairings; reserve `#4265f9` for verified emphasis surfaces. |
| Header/footer exposes unavailable or ownership links | Build destinations from existing availability; keep coming-soon recovery and no ownership disclosure. |
| Mobile layout clips navigation or legal content | Test 390 and 200% zoom; use wrapping/grid auto-fit and keyboard checks. |

## 8. Decisions

Uses accepted ADR 0017. No new architecture decision.

## 9. Rollout

No migration or feature flag. Validate against isolated real-stack browser routes before opening a
draft PR. Root agent integrates after independent review and green CI.
