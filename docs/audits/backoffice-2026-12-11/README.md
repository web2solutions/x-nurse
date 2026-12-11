# Backoffice audit: 2026-12-11

- **Status:** Done for the current product. These are captures of the product as it is, not the new design.
- **Linear:** XNU-67, XNU-51.
- **Code at capture:** `origin/dev` `fe047f8`.
- **Stack:** an isolated local database, `xnurse_bo`, migrated and filled by `pnpm seed`: 5 customer accounts, 143 catalog products, and 233 foods. The API ran on port 8798 and the backoffice on 5187.
- **Operator:** the seeded `admin@x-nurse.test` (super admin). The second factor was enrolled through the real screen. The enrollment capture is not kept, because it shows the second-factor secret.
- **Captures:** `assets/capture-manifest.json` lists each capture with its route, viewport, and file, at 1440, 1024, and 390 px wide.

## How the captures were taken

The operator session lives only in memory. A full page load signs the operator out. The capture script therefore signs in once and then moves between screens inside the app with the history API, as a click on the menu does.

## Findings and mitigations

Each finding names the change that removes it. Waves are those of the backoffice plan (XNU-67, XNU-51).

| # | Finding | Evidence | Mitigation |
| --- | --- | --- | --- |
| 1 | Nine of the seventeen menu entries open an "em breve" page: feedback, affiliates, categories, guide and glossary, news, terms, jobs, exchange rate, and operators. Every role sees all of them. | `feedback-1440.jpg`, `operadores-1440.jpg` | Build each area end to end (waves 2 to 6). The menu shows only the areas allowed to the operator's roles (003/FR-003). The `poc` menu flag and `coming-soon.tsx` are removed. |
| 2 | Contas shows three disabled buttons that name task ids: reveal with a reason, schedule deletion, and resend confirmation. The dashboard says that deletion and jobs "chega em 003/T-111" and "T-116". Task ids are not operator language. | `painel-1440.jpg` | Build T-110, T-111, and T-112 (wave 2) and jobs (wave 6). Screens never show task ids. |
| 3 | The super admin is refused on Alimentos ("Seu papel não permite esta ação.") and sees an empty food catalog, although 233 foods exist. The API admits only the catalog editor, while the role matrix in §6.1 gives the super admin write access to the catalog. | `alimentos-1440.jpg`, `apps/api/src/nutrition-controller.ts` `#operator` | The food gate admits super admin and catalog editor (wave 1), with an e2e test for both roles and a denied test for support. |
| 4 | The catalog lists all 143 products on one page, 13,170 px tall, with no paging and no sticky header. The form for a new category sits at the bottom of that page. | `catalogo-1440.jpg` | A data table with paging, sorting, a sticky header, and a row count (wave 1). Categories move to their own area (wave 4). |
| 5 | The topbar and sidebar are sticky, but only the content of the page should scroll. A full-page capture shows the sidebar only on the first viewport, which is a limit of the capture, not of the screen. | `painel-1440.jpg` | The operator shell keeps the sidebar and the topbar fixed, and only the content scrolls (wave 1). The captures of the new design are taken per viewport. |
| 6 | At 390 px the pages scroll sideways: tables overflow the viewport, and the page is 594 px wide. | `painel-390.jpg` | Tables scroll inside their own frame, and the page never scrolls sideways (wave 1). The backoffice remains a desktop tool (009/FR-002), but a phone must stay usable. |
| 7 | Every screen visit writes a read row to the audit ("Consultou a auditoria", "Leu o catálogo"). The activity panel on Painel and the audit list are filled with the operator's own reads, which hides the changes. | `auditoria-1440.jpg`, `painel-1440.jpg` | The reads stay audited (002/FR-016). The audit screen gets a "changes only" filter, on by default, and the dashboard's recent activity shows changes only (wave 1). |
| 8 | Contas shows a group as "Grupo 4725dc23" and the last access as "—". The table uses 60% of the width, and there is no detail view of an account. | `contas-busca-1440.jpg` | The account table shows the group name, and the detail opens in a side drawer with group, members, item and protocol counts, and the support actions (wave 1, actions in wave 2). |
| 9 | Treinos shows empty tables: the local seed does not import programs and exercises. | `treinos-1440.jpg` | `pnpm seed` also imports the training snapshot, when it is present (wave 1). |
| 10 | The food form labels nutrients with English keys ("Nutriente: calories", "protein"). | `alimentos-1440.jpg` | Nutrient labels use the interface copy in Portuguese and English (wave 1). |
| 11 | Each page builds its own header, filters, table, and empty state. Confirmation before saving (FR-022) is uneven. Alimentos and Treinos use inline password prompts, while other screens do not confirm at all. | all screens | One workspace kit for every page: header with the primary action, filter bar, data table, detail drawer, confirm dialog, and a dialog that asks to type the target's name (decision 0020, wave 1). |
| 12 | The local seed has a single operator. Role-specific screens and denials cannot be tried without hand-made operators. | `tools/seed/src/usage-demo.ts` | The seed adds one operator per role and one with two roles, outside production only (wave 1). |

## Kept capabilities

The redesign keeps everything the current screens do:

- second-factor enrollment and sign-in;
- the session countdown and the server-side idle end;
- dashboard aggregates and the text alternative of the charts (XNU-109);
- account search, CSV export, and filters;
- catalog filters, the product editor, publish, archive, and provenance;
- audit filters, paging, and export;
- program and exercise confirmation, and the launch switch;
- food creation, provenance, confirmation, estimates, and calorie acceptance.
