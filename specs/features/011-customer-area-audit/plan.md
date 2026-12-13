# Plan 011: Customer area audit and demo data density

- **Spec:** [spec.md](spec.md)
- **Created:** 2026-12-12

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
- **Social:** the five demo accounts follow each other (a follow ring), with reactions
  and comments on sessions, so Social and Ranking are alive.
- **Group:** each account's group gets a name and a second dependent member.
- **Writing:** one entry in each writing area (aparência, blogs) for the main account.
- **Programs:** two catalog training programs are published through the same path the
  backoffice uses, so Treinos shows the published section.

### 1.8 End-to-end proof (NFR-003)

A new `e2e/customer-area-audit.spec.ts` covers AC-001.1, AC-002.1, AC-003.1, AC-004.1,
AC-005.1 and AC-006.1 against the real API and database. AC-007.1 and AC-008.1 are
covered by seed-level tests (`tools/seed/src/usage-demo.test.ts`) that run the seed
against PGlite and assert the counts.

## 2. Data model

No schema change. The seed writes through the existing stores and use cases.

## 3. Contracts

No API change.

## 4. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Seed run time grows | Writes stay batched per person; the suite keeps the 120 s timeout; measured in the seed test |
| Social API surface differs from the seed's direct writes | The seed uses the same application services the API uses, never raw inserts, for customer data |
| pt-BR formatting in an English account | The customer area is Portuguese-only today (009); the formatter is a single module, ready for a locale switch later |

## 5. Constitution check

- I/II: this plan traces to spec 011, approved by owner order.
- VI: section 9 of the spec; the seed never runs in production (existing guard kept).
- IX: no external product named.
- XI/XII: no layering change; suites run on PGlite locally.
