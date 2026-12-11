# 0020: Backoffice workspace layout

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Eduardo Almeida
- **Related specs:** 003-backoffice, 009-interface-experience
- **Builds on:** 0005 (visual base and WCAG 2.1 AA), 0008 (shared interface composition), 0017 (identity, color, and typography)

## Context

The owner asked for a new layout of every backoffice screen, built end to end, without a separate approval round. The audit of 2026-12-11 (`docs/audits/backoffice-2026-12-11/`) found the following problems:

- half the menu leads to unfinished pages;
- the sidebar scrolls away;
- the catalog renders 143 rows on one page;
- tables overflow on narrow screens;
- every page builds its own header, filters, table, and confirmation.

The backoffice reuses the customer `AppShell`, which is built for a phone-first app.

## Decision

1. **Operator shell.** The backoffice has its own shell, `OperatorShell` in `packages/ui/src/components/UI/operator/`.
   - **Sidebar.** Fixed, grouped by Clientes, Conteúdo, and Operação, and collapsible to icons. It shows only the areas the operator's roles may open (003/FR-003, §6.1). No "em breve" entries.
   - **Topbar.** Fixed. It holds the page trail, the session countdown, and the operator menu: e-mail, roles, sign-out.
   - **Content.** Only the content scrolls. Below 1024 px the sidebar becomes a drawer. The page never scrolls sideways; wide tables scroll inside their frame.
2. **Workspace kit.** Every screen is built from one kit in `packages/ui/src/components/UI/operator/`, reusing the existing `PageHeader`, `EmptyState`, and `StatCard` of `packages/ui`:

   | Part | Role |
   | --- | --- |
   | `PageHeader` (existing) | Title, count line, primary action, secondary actions |
   | `FilterBar` | Search, selects, and an apply button, in one row that wraps |
   | `DataTable` | Sticky header, sortable columns, paging, row count, empty state, row selection that opens a drawer |
   | `DetailDrawer` | Side panel with the record's facts and actions; the list stays in place |
   | `StatCard` (existing) | Aggregate number with label; the text alternative stays next to each chart |
   | `StatusBadge` | One color per state family: draft, published, archived, pending, failed, and so on |
   | `ConfirmDialog` | Confirmation of every data change (003/FR-022) |
   | `TypeToConfirmDialog` | Destructive actions: the operator types the target's name or e-mail, and the server checks it too |
   | `BilingualField` | Portuguese and English side by side, with the missing language named before publishing |
   | `PublishBar` | Sticky bar at the bottom of editors: state, last save, site-update state (003/FR-029), and the publish and archive actions |
   | `HistoryPanel` | Published versions with author and date, and restore as a draft (003/FR-009) |
   | `DeniedPanel` | Shown when a route is outside the operator's roles; the API also refuses the call |

3. **Visual base.** The kit uses the dark tokens of decision 0017:
   - primary `#4265f9`, cyan `#38bdf8`;
   - surfaces `#0b1220` to `#172340`;
   - Inter for text and controls, JetBrains Mono for ids and numbers, Orbitron only for the wordmark.

   Density is compact: 40 px table rows, 13 to 14 px body text. Every text pair meets WCAG 2.1 AA contrast, and every control can be reached by keyboard with a visible focus.
4. **Language.** Operator copy never shows task ids, spec ids, or "chega em". An unfinished capability is not shown at all.
5. **Seed.** The local seed creates one operator per role, plus one with two roles, and data for every area, so each screen can be tried filled and empty. Production never runs it.

## Consequences

- One pattern for 17 areas makes each new area faster to build and review.
- The customer `AppShell` stays as it is, for the customer app only.
- The existing `data-testid` hooks stay, so the current end-to-end tests keep their meaning. A hook that moves is updated in the same change.
- The backoffice is designed for desktop first. Below 1024 px it stays usable, without a separate mobile design.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep `AppShell` with an operator flag | The customer shell carries a bottom bar and phone layout that the operator does not need. Branches inside it would make both harder to change. |
| A separate approval board before building | The owner chose to review the built screens in the browser instead. |
| A third-party admin template | It brings its own tokens and components, which conflicts with decisions 0008 and 0017. |
