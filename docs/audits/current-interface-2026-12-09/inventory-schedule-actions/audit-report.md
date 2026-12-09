# Inventory, schedule and today interaction audit

Date: 2026-12-09

Runtime served by the active x-nurse-guide checkout at `d6dad093420052c72785ff769efc0aeba410a8e1`. Audit planning checkout: `c7ec441ad9cfacbcb5ef7e15ab9eeca1d3622a08`. Browser: headless Chrome, Playwright, 1440×1000 and 390×844. Customer UI: `http://127.0.0.1:3311`; public site: `http://127.0.0.1:3310`; API: `http://127.0.0.1:8808`; Postgres-backed local stack. A disposable customer QA actor was created through the real sign-up UI and local Mailpit confirmation. Credentials remain outside the repository under the protected secrets directory.

## Component and purpose map

### Inventory (`/estoque`)

- Header, active-item count and add action explain ownership state and start item entry.
- Active/archive tabs separate current stock from retained history.
- Inventory row exposes product identity, batch, lifecycle badge, remaining quantity, concentration and expiry.
- Row actions expose reconstitution, finish, edit, duplicate and discard. Edit preserves quantities as usage-derived; duplicate opens a pre-filled unsaved draft; reconstitution asks for diluent volume/date and previews concentration.
- Empty state explains the first action and why remaining quantity comes from usage records.

Observed real result: DSIP was selected from the published catalog handoff and saved with QA-only quantity 10 mg and batch value. API returned 201 for the inventory mutation. The row displayed `Lacrado`, `10 mg de 10 mg`, and the five actions above. No discard or finish confirmation was submitted.

### Schedule (`/agenda`)

- Protocol heading and table communicate group scope and active lifecycle.
- New-protocol action opens a prerequisite state when no linkable in-use item exists.
- Protocol rows show product/member, lifecycle badge, dose, frequency, time and mutation actions.
- Existing active ad-hoc protocol row exposed edit, pause, complete and delete controls. These controls were inspected, not submitted, because completion/deletion are irreversible for the QA record.

Observed real result: the inventory form's blank protocol choice created an active `Avulso` protocol for DSIP with `0,1 mg`, `Diária`, `08:00`, despite no dose being entered in the audit. This behavior is visible in the real schedule and must remain an explicit product decision; it is not treated as a recommendation in this report.

### Today (`/hoje`)

- Day heading and progress counters show the current group day.
- Batch-confirm and ad-hoc-use actions are available to an owner.
- Dose list distinguishes the no-dose state and explains that doses need an active protocol linked to an in-use item.
- Inventory alert block separates low-stock alerts from the dose list.

Observed real result: no dose was generated while the QA item remained sealed. Therefore confirm, reject and undo controls were not clicked or declared absent. The screen correctly showed zero doses, no next dose and no low-stock alert.

## Findings and mitigations

### F-001 — Published DSIP handoff advertises a dead app origin

The real DSIP product page returned `http://127.0.0.1:5176/estoque?adicionar=dsip`, while the active customer app was `3311` and port `5176` refused the connection. The audit had to rewrite only the host in-memory to continue testing; runtime configuration was not changed.

Trace: `005/FR-006`, `005/AC-006.1`, `009/AC-012.1`.

Mitigation: route through the existing XNU-139/XNU-45 integration work. The public site must consume the deployed customer origin, and a real Playwright test must follow the DSIP link through authentication without hard-coding a local fallback. Do not create a duplicate Linear issue.

### F-002 — Authenticated handoff does not open or preselect DSIP

After navigating to `/estoque?adicionar=dsip` as the QA customer, the page showed the empty inventory state and only the generic `Adicionar item` button. No add dialog opened and no product was selected. The audit had to open the generic dialog and select DSIP manually. This violates the explicit “product stays preselected” contract.

Trace: `005/FR-006`, `005/AC-006.1`, `009/FR-005`, `009/AC-012.1`.

Mitigation: XNU-139/XNU-45 must preserve the query intent through sign-up/sign-in, open the add-item form, select the exact product, and test the refresh/reload path. The safe fallback is to show a visible “DSIP ready to add” state with a retry, never silently discard the intent.

### F-003 — Mobile inventory and schedule actions are clipped outside the viewport

At 390 px, the inventory row is wider than the viewport and its action buttons do not appear in the visible control set. On `/agenda`, the row width was 808.36 px while the viewport and document width were 390 px; `Editar`, `Pausar`, `Concluir` and `Excluir` had left coordinates from 467 px to 751 px. The root document reported `overflowX: visible`, but no usable horizontal action affordance was presented. A narrow-screen customer cannot reach core lifecycle actions.

Trace: `009/FR-002`, `009/AC-002.1`, `009/FR-012`, `009/AC-012.1`, `001/FR-009`, `001/FR-010`.

Mitigation: XNU-139/XNU-45 should replace wide tables with responsive cards or a labelled action disclosure at mobile widths. Keep all actions keyboard reachable, preserve order, and add Playwright 390 px assertions that edit, pause/resume and inventory actions are visible/focusable. Do not rely on an invisible scrollbar.

### F-004 — Blank protocol selection creates an active ad-hoc dose without an entered dose

The add-item dialog defaults to `Nenhum — criar ciclo` and says it creates an ad-hoc cycle. After saving a sealed DSIP item, the real Agenda immediately showed an active `Avulso` protocol at `0,1 mg`, daily at 08:00. No dose field was entered in the inventory flow. This creates a personal schedule value at the boundary between inventory capture and protocol creation.

Trace: `001/FR-007`, `001/FR-010` to `001/FR-013`, `009/FR-010`, `009/AC-010.1`.

Mitigation: coordinate with the existing domain-owner work (XNU-58/XNU-59) through XNU-139. Safe default: inventory capture remains sealed and does not activate a dose until the person explicitly reviews and confirms the ad-hoc protocol dose. If the existing ad-hoc default is retained by owner decision, make the generated value and its lifecycle explicit before save and add an acceptance test proving no catalog dose is silently copied.

## Scope limits

- Reconstitution success, in-use transition, protocol edit/pause/resume, and dose confirm/reject/undo could not be completed in the second pass because the shared API/Postgres stack was reseeded by concurrent work and invalidated the disposable actor session between runs. No absence claim is made for these actions.
- Finish, discard, complete and delete were intentionally not submitted: they are irreversible or archival mutations, and the instruction limited the audit to the QA actor without irreversible actions.
- No product/category publication, import, reseed, migration, or data belonging to another actor was performed.

Evidence: `manifest.json`, `inspection-before-actions.json`, `http-statuses.json`, `mobile-layout-metrics.json`, and the JPEG captures in this directory. HTTP evidence shows successful real reads and the inventory 201 mutation; the lone initial auth-renew 401 is the expected unauthenticated bootstrap before sign-in.
