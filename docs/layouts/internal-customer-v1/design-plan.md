# Internal customer surfaces — design plan v1

Status: design reference, awaiting owner review  
Scope: customer shell, dashboard (`Hoje`), inventory (`Estoque`) and scheduling (`Agenda`)  
Related approved spec: `009-interface-experience`  
Governing domain spec: `001-dominio-mvp`

## Intent

Create one coherent customer workspace for people who need to understand what is due now,
what is available, and what is scheduled next. The layout favors a calm decision path:
status first, next action second, details third. It does not add clinical advice, change
domain rules, or hide existing actions.

The browser board is a visual reference only. Its records are explicitly illustrative and
must never be copied into runtime code, fixtures, API responses, or Postgres.

Image references:

- [Dashboard / Hoje](assets/today-overview.svg)
- [Estoque](assets/inventory-overview.svg)
- [Agenda](assets/schedule-overview.svg)
- [Interactive design board](internal-customer-board.html)

## Page map

| Page | Primary purpose | Existing capability preserved | New composition |
| --- | --- | --- | --- |
| Hoje | Answer “what needs attention now?” | Dose list, confirm/reject/undo/edit, retroactive batch, stock alerts | `TodayHero`, `TodayMetricRail`, `DoseTimeline`, `StockWatch`, `NextAction` |
| Estoque | Answer “what do I have and what needs action?” | Active/archive tabs, add, reconstitute, open, use, finish, edit, duplicate, discard | `InventoryHero`, `StockHealthRail`, `InventoryTable`, `InventoryCard`, `InventoryActionDialog` |
| Agenda | Answer “what is scheduled and when?” | Create/edit, member selection, pause/resume/complete, daily/weekly recurrence | `ScheduleHero`, `ProtocolTimeline`, `ScheduleTable`, `ProtocolDialog` |
| Customer shell | Keep navigation and context stable | Main, tracking and account navigation; responsive drawer | `CustomerShell`, `CommandBar`, `SectionRail`, `MobileNav` |

## Component inventory

Components are intended for `packages/ui/src/components/UI/` during implementation. This
artifact does not move or change runtime components.

| Component | Purpose | States required |
| --- | --- | --- |
| `CustomerShell` | Persistent identity, nav, member context and responsive layout | signed-in, loading, denied, narrow viewport |
| `CommandBar` | Search, quick action, language, profile | idle, open, no-result, keyboard focus |
| `PageHeader` | Page title, local date/context, primary action | default, loading, error |
| `StatusCard` | One fact with label, value, unit and provenance | value, zero, no data, unavailable |
| `MetricRail` | Three to four high-signal facts | loading, populated, partial |
| `DoseTimeline` | Chronological doses with local status | pending, taken, rejected, assumed, undo window |
| `StockWatch` | Inventory warnings linked to real items | normal, low, expiring, empty, no items |
| `InventoryTable` / `InventoryCard` | Desktop table and mobile card equivalent | active, archived, filtered, no-result |
| `ProtocolTimeline` | Calendar-like recurrence and next occurrence | active, draft, paused, completed |
| `ActionDialog` | Confirm destructive or state-changing actions | initial focus, validation, failure, success |
| `EmptyState` | Explain absence and one next action | no doses, no inventory, no schedule, no result |
| `Feedback` | Inline and global outcome feedback | loading, success, failure, denied |

## Information architecture

1. Header: brand, global search, locale, profile.
2. Section rail: `Hoje`, `Agenda`, `Estoque`, `Treinos`, `Protocolos`, `Nutrição`.
3. Tracking rail: `Progresso`, `Exames`, `Pedidos e gastos`.
4. Account rail: `Meu perfil`, `Grupo e membros`, `Compartilhar`, `Configurações`.
5. Page body: one visual priority, one primary action, then details.

The mobile version collapses the three rails into a bottom navigation plus a focus-trapped
drawer. No page depends on horizontal scrolling. Tables become stacked cards; the same fields
and actions remain reachable.

## State and data rules

- `loading`: skeleton with labels, never blank cards.
- `empty`: explain why the list is empty and show the authorized next action.
- `no-result`: preserve filters and offer “limpar filtros”.
- `unavailable`: say “Sem dado publicado” or the domain-specific reason; never turn absence
  into zero.
- `failure`: `role=alert`, retry and keep unsaved input; never show success after a failed save.
- `denied`: show a neutral access message without leaking another member’s health data.
- `success`: show the persisted server result and a bounded undo action where the domain allows.
- Charts show only values returned or explicitly derived by a documented formula. Every chart
  includes a label, unit and text/table alternative.
- Health and medication data remain private to authorized members. The UI organizes and
  records; it does not prescribe.

## Acceptance criteria for the design handoff

- `009/FR-001`, `009/FR-002`, `009/FR-003`: same electric-blue dark system, Orbitron display
  hierarchy, readable body text, responsive shell, consistent actions.
- `009/FR-005`: today, inventory and schedule retain all current customer capabilities.
- `009/FR-008`: loading, empty, validation, denied, failure and success states are visible in
  the board and mapped to components.
- `009/FR-009`, `009/AC-009.1`, `009/AC-009.2`: illustrative charts are labeled as visual
  references; runtime must use real values or an explicit empty state.
- `009/FR-010`: no clinical recommendation or cross-member data appears in the design.
- `009/FR-012`, `009/AC-012.1`: every page region maps to a shared component or an existing
  app-owned adapter.
- `001/FR-007` to `001/FR-009`: inventory states and derived remaining quantity are shown
  without allowing negative stock.
- `001/FR-018` to `001/FR-022`: today and schedule preserve confirmation, rejection, undo,
  local-day and protocol-state rules.

## Implementation boundary

This handoff intentionally stops before runtime code. The next agent must first claim the
Linear implementation issue, update `009` tasks if the owner accepts the new composition, and
write Playwright tests against the real API and Postgres before changing `apps/web` or
`packages/ui`.
