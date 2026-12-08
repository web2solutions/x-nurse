# Component inventory for interface implementation

> **Integration update, 2026-12-08:** The tables below are a historical inventory, not a
> current delivery report. On `origin/main` at `1df53e8`, customer training, nutrition and
> profile routes, the backoffice food editor, and public food, exercise and program routes
> exist. Customer inventory and schedules, public catalog reads, and backoffice dashboard
> and audit also have real-stack integrations. Availability of a route does not establish
> completion of every requirement or state. Consult Linear for current ownership and
> `docs/audits/peptide-guide-component-audit.md` for observed behavior and remaining gaps.
> The older statements below about these routes being absent or entirely fixture-backed
> describe the earlier snapshot and must not be used to overwrite integrated work.

This inventory compares the shared UI on `codex/ui-ux-spec` with
the page families in 009/FR-012. It records implementation work, not a second backlog.
Linear owns work assignment and the governing specs own behavior. Current proof-of-concept
screens contain runtime fixtures or local-only interactions and do not satisfy the real-stack
completion rule. Replace them in the owning slices rather than exposing demo behavior.

## Shared components

| Present component | Current purpose | Required work and owning trace |
| --- | --- | --- |
| `Button`, `Input`, `Textarea`, `Select`, `Label` | Actions and basic fields. | Keep compatible exports; review focus, labels, validation, localization, disabled and error states. 009/T-002, T-003. |
| `Card`, `Badge`, `Progress`, `Table`, `Avatar` | Layout and simple data presentation. | Use server-derived values; text accompanies color; chart and progress values have labels. 009/T-003, T-009. |
| `Field` | Connect a label, hint, and error. | Hints and errors are associated with the control. Callers still pass the translated label. 009/T-002, T-003. |
| `Tabs` | Switch a visible section. | Arrow keys, Home, and End move the selected tab. The panel stays with the caller. 009/T-002, T-003. |
| `Dialog` | Present a modal action. | Initial focus, Tab containment, focus return, and Escape are in the shared dialog. 009/T-002, T-003. |
| `Feedback` | Show failure or success in text. | A refused action uses `role="alert"` and does not reuse the success style. 009/T-002, T-003. |
| `AppShell`, `PageHeader`, `EmptyState`, `AuthLayout`, `Disclaimer` | App navigation, headings, feedback, sign-in layout, and informational notice. | The mobile drawer traps focus. Public pages, localization of page copy, and notices stay with 009/T-003 to T-006. |

## Existing public site

| Page family and current source | Present components | Gap and mitigation |
| --- | --- | --- |
| Home, `apps/site/src/app/page.tsx` | Header, search, product and category cards. | Replace fixture data through the public API and implement language routes and empty navigation in 005/T-002, T-009 and XNU-80. |
| Catalogs, `catalog-page.tsx`, `product-card.tsx` | Search, category filters, cards and counts. | Read published results from the API, expose real search and filter states, and support both locales in 005/T-003, T-009. |
| Product pages, `product-page.tsx` | Identity, grades, facts, section navigation, tables, calculator, notice and related cards. | Replace fixtures and hardcoded example dose, safety, and reference text with the published product's actual available content; omit absent sections; show classified citations. 005/T-011, T-035, XNU-80. |
| Calculators, `reconstitution-calc.tsx` | Concentration inputs and output. | Deliver the calculators and no-network input rule under 005/T-006 to T-007 and T-018 to T-019. |
| Header and footer, `site-header.tsx`, `site-footer.tsx` | Navigation, menu, language display and links. | Make locale selection functional and use published navigation; ensure mobile keyboard and focus behavior. 005/T-002, T-023 to T-024, 009/T-002. |
| Comparison, guide, glossary, news, legal, public links and not-found | No complete page implementation in the existing site routes. | Deliver each required page and states with 005/T-014 to T-028 and XNU-52 to XNU-55. |
| Food, exercise and program pages | No existing page implementation. | Follow launch and source-label rules with 007/T-106 and 008/T-106 after PR 16 and prerequisites merge. |

## Existing customer app

| Page family and current source | Present components | Gap and mitigation |
| --- | --- | --- |
| Sign-in and sign-up, `auth.tsx` | Authentication layout, fields, password reveal, and failure alert. | Sign-in keeps the session the API returns. A refusal stays on the form and shows the API failure. Sign-up asks for the confirmation mail. Google sign-in stays with XNU-88. |
| Today, `today.tsx`, `dose-status.tsx` | Dashboard, dose cards, status, local buttons, inventory alerts and site rotation. | Replace fixture records, fixed dates and local-only dose changes with authorized API-backed outcomes; remove invented metrics and recommendations. XNU-81 and 001/FR-018 to FR-022. |
| Schedule, `schedule.tsx` | Week navigation and cards. | Obtain the local day, member, schedule and actions from the real contract; test manual and assume modes. XNU-81. |
| Inventory, `inventory.tsx` | Filters, desktop table, mobile cards and reconstitution dialog. | Replace fixture rows and local actions with persisted inventory, domain-derived stock and actual shelf life. XNU-81 and 001/FR-007 to FR-009. |
| Profile, group, protocols, usage, progress, labs, orders, sharing, alerts and account controls | Current router sends unimplemented routes to an out-of-scope page. | Deliver page-specific forms, controls, states and access checks with XNU-56 to XNU-65 and XNU-81 to XNU-82. |
| Training and nutrition | No existing customer route or screen. | Deliver only after approved 007/008 changes and named dependencies are merged, using XNU-84 and XNU-85. |

## Existing backoffice

| Page family and current source | Present components | Gap and mitigation |
| --- | --- | --- |
| Sign-in, `sign-in.tsx` | Operator sign-in layout and fields. | Use real operator identity, role checks and required TOTP. XNU-79 and 003/FR-001 to FR-003. |
| Dashboard, `dashboard.tsx` | Summary cards and activity layout. | Replace samples with authorized aggregate counts only. XNU-83 and 003/FR-021. |
| Accounts, `accounts.tsx` | Search, table, detail panel and reveal dialog. | Replace fixture data and local reveal with audited, justified, time-limited server access; add deletion and resend flows. XNU-66 and XNU-83. |
| Catalog and editor, `catalog.tsx`, `product-editor.tsx` | Filters, product table, editor tabs, fields and publication panel. | Replace fixtures, default fallback to an unrelated product, invented history and local-only controls with real drafts, validations, provenance, publishing and refresh status. XNU-80 and 003/FR-005 to FR-009, FR-029 to FR-031. |
| Audit, `audit.tsx` | Audit list and filter layout. | Use authorized real audit data and export. XNU-83 and 003/FR-018. |
| Affiliates, operators, feedback, scheduled work, rates and legal versions | Current router sends unimplemented routes to an out-of-scope page. | Deliver role-gated pages and confirmations in XNU-67 and XNU-83. |

## Model canvas and later mobile

The model canvas already implements its own board, filter, relationships, detail panel and
schema errors. Preserve 004/FR-001 to FR-013 and do not introduce customer data. The later
store application is not a current screen implementation; reuse the same application rules
and contracts when that separately planned delivery starts.
