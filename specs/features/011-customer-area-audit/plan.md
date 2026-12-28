# Plan 011: Customer area audit and demo data density

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Created:** 2026-12-12
- **Last updated:** 2026-12-28 (XNU-223 evidence reconciliation)

This is the approved audit design, with the evidence qualifications below. Current
language selection follows 032/FR-001–003, the demo customer count follows 006/FR-023,
and the explicit own-server demo exception follows 035/FR-004. These later approved
contracts take precedence over the original five-account, Portuguese-only and
production-refusal baseline; the audit's remaining density requirements stay open.

## 1. Design

### 1.1 Number and date formatting (FR-002)

A single formatter module in `apps/web/src/format.ts` exposes
`formatNumber(value, digits)`, `formatGrams(value)` and `formatDay(isoDay)` built on
`Intl.NumberFormat('pt-BR')` and `Intl.DateTimeFormat('pt-BR')`. The nutrition pages,
measurements, and the weight source line use it instead of `toFixed` string templates.

### 1.2 Diary nutrient detail (FR-001)

`apps/web/src/nutrients.ts` maps every nutrient key of the food snapshot (40 keys) to a
Portuguese label and its display unit. The diary row shows calories and protein inline
(unchanged), then a `<details>` disclosure per entry; the summary shows the count of
relevant nutrients and the panel lists only non-zero secondary nutrients as
`label value,unit`. The `diary-detail-<id>` test id stays on the disclosure.

### 1.3 Mobile bottom navigation (FR-003)

`apps/web/src/shell.tsx` swaps the `poc` Protocolos item for Nutrição in `mobileNav`.

### 1.4 Table overflow at 375 px (FR-004)

The Agenda and Estoque tables get `overflow-x-auto` on a wrapper and `whitespace-nowrap`
on cell content that must not wrap, so the page never exceeds the viewport. Verified by
AC-004.1.

### 1.5 Estimate placeholders (FR-005)

`apps/web/src/pages/estimate.tsx` placeholders become Portuguese
(`500 mcg` stays a value example; `daily` becomes `diária`, `28 days` becomes
`28 dias`).

### 1.6 Inventory underscore (FR-006)

`apps/web/src/pages/inventory.tsx` renders the product sub-line only when the product
has a subcategory/name suffix; the empty branch that prints `_` is removed.

### 1.7 Seed enrichment (FR-007, FR-008)

`tools/seed/src/usage-demo.ts` grows, keeping idempotence (every block checks for
existing data before writing):

- **Schedules:** when stocking, each item gets a schedule entry with a dose and a time,
  so Agenda and Hoje show complete rows (2 items for the main account today; all items
  scheduled daily at staggered hours).
- **Inventory usage:** usage entries consume part of the stock; one item falls below 25%
  remaining; one item is finished and archived.
- **Weight:** 90 daily weight entries per person, a gentle trend toward the goal.
- **Measurements:** 8 weekly measurement days (waist, hip, neck, skinfolds) per person.
- **Diary:** 30 past days, 3–5 foods per day, rotating over a wider food list.
- **Training:** 12 completed sessions per person spread over the last 6 weeks, each with
  recorded sets (weight, reps) so history, records, volume and ranking have data.
- **Social:** the twelve demo accounts follow each other (a follow ring), with reactions
  and comments on sessions, so Social and Ranking are alive.
- **Group:** each account's group gets a name and a second dependent member.
- **Writing:** one entry in each writing area (aparência, blogs) for every demo customer.
- **Programs:** two catalog training programs are published through the same path the
  backoffice uses, so Treinos shows the published section.

### 1.8 End-to-end proof (NFR-003)

A new `e2e/customer-area-audit.spec.ts` covers AC-001.1, AC-002.1, AC-003.1, AC-004.1,
AC-005.1 and AC-006.1 against the real API and database, using records created by the
tests. `tools/seed/src/usage-demo.test.ts` provides supporting PGlite counts for seed
density and programs. Its aggregate assertions do not prove the per-account history,
ranking, measurements or published-program screens required by 011/AC-007.1 and
011/AC-008.1. Keep those criteria open under XNU-223 until Playwright drives the
freshly seeded screens through the real API and database. The requester-only writing
API regression in `apps/api/src/coach-routes.test.ts` likewise needs its browser proof
for 011/FR-010 and 011/AC-009.1.

## 2. Data model

No schema change. The seed writes through the existing stores and use cases.

## 3. Contracts

No API change.

## 4. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Seed run time grows | Writes stay batched per person; the suite keeps the 120 s timeout; measured in the seed test |
| Social API surface differs from the seed's direct writes | The seed uses the same application services the API uses, never raw inserts, for customer data |
| pt-BR audit wording is applied to an English account | Read the Portuguese audit cases alongside the chosen-language contract of 032/FR-001–003; do not change English formatting to satisfy a Portuguese assertion |

## 5. Constitution check

- I/II: this plan traces to spec 011, approved by owner order.
- VI: section 9 of the spec; production omits demos unless the explicit own-server
  exception of 006/FR-023 and 035/FR-004 is enabled with its separate password.
- IX: no external product named.
- XI/XII: no layering change; suites run on PGlite locally.
