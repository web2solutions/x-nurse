# Plan 022: Cycle estimate workbench

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-19
- **Revision:** The normalizer reads the phrase families the seed stores. Choosing a compound does not copy the first protocol level. A stack total shows both bands. The saved list joins the compound name. Sold vial masses are suggestions.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Owner authorized spec 022 on 2026-12-19 |
| II. Spec is source of truth | Pass | This plan adds no behavior outside the spec |
| III. Testable requirements | Pass | Each acceptance criterion has a test |
| IV. Traceability | Pass | Tasks name the requirement ids |
| V. Explicit uncertainty | Pass | Section 11 of the spec is empty |
| VI. Health data is sensitive | Pass | Saved estimates stay on the account |
| VII. Simplicity | Pass | One board read, the existing estimate write, one list read |
| VIII. Decisions are recorded | Pass | No new architecture decision |
| IX. Public artifacts stay neutral | Pass | The spec names x-synth as spec 006 already does |

## 2. Approach

`GET /v1/app/cycle-estimate` returns the board: published compounds with stored dose, frequency, cycle, vial, protocol levels, reference prices, the member's protocols, and published stacks. `POST /v1/app/cycle-estimate/preview` runs the existing domain account and stores nothing. `POST /v1/app/cycle-estimate` still saves. `GET /v1/app/cycle-estimates` lists the account's saved rows.

A phrase normalizer turns catalog text into text `CycleEstimate` already reads. The domain arithmetic stays in `packages/domain/src/cycle-estimate.ts`.

Reference prices live on `products`. The seed writes them only when a snapshot row contains them. The current committed snapshots contain none, so the columns stay null until a price is stored.

The screen suggests levels, own protocols, and stacks, fills the form, previews, saves, and lists.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Price columns, board read of guide levels and stacks | Store test and seed read |
| FR-002 | Phrase normalizer and compound fill | Unit test of the normalizer; e2e fill |
| FR-003 | Board suggestions | e2e |
| FR-004 | Stack estimate on the screen and preview | e2e |
| FR-005 | Protocol fill | e2e |
| FR-006 | Editable fields, existing labels | Existing estimate e2e |
| FR-007 | Preview route | API test and e2e |
| FR-008 | Existing save | Existing fixture e2e |
| FR-009 | List route | API test and e2e |
| FR-010 | RLS and export | Isolation e2e |

## 4. Data model

`products.reference_unit_price_usd` and `products.second_reference_unit_price_usd`, nullable, no variant code. `member_cycle_estimates` already stores the saved result and already grants select to `app_customer`.

## 5. Interfaces and contracts

Paths in `packages/contracts/src/coach.ts`. The board, preview, and list schemas sit beside the existing estimate response.

## 6. Risks

- Catalog phrases such as `2x Daily` and `6w on / 2w off` do not parse today. The normalizer covers the phrases the seed actually stores.
- No committed price exists. The screen leaves price empty rather than inventing one.
- PGlite shares one connection. Board reads stay sequential.
