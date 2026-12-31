# Specs

x-nurse is built **spec-driven**: every behavior change starts as a written, reviewed
specification, and code exists only to satisfy an approved spec. The spec is the source of
truth; when code and spec disagree, the code is wrong or the spec must be amended first.

Read [constitution.md](constitution.md) before writing or implementing any spec.

## Layout

```
specs/
├── README.md            # this file: workflow + index
├── constitution.md      # non-negotiable principles every spec and change must follow
├── _templates/          # copy these; never edit a feature by editing a template
│   ├── spec.md          # WHAT and WHY (problem, requirements, acceptance criteria)
│   ├── plan.md          # HOW (design, data model, contracts, risks)
│   ├── tasks.md         # ordered, testable work items traced to requirements
│   └── decision.md      # architecture decision record (ADR)
├── features/
│   └── NNN-short-slug/  # one folder per feature: spec.md, plan.md, tasks.md
├── decisions/
│   └── NNNN-short-slug.md
└── security/
    └── asvs-l2.md       # OWASP ASVS Level 2 checklist: control and proof per requirement
```

## Workflow

| Step | Artifact | Gate to move on |
| --- | --- | --- |
| 1. Specify | `features/NNN-slug/spec.md` from `_templates/spec.md` | No `[NEEDS CLARIFICATION]` left; every requirement has acceptance criteria; status `Approved` by the owner |
| 2. Plan | `plan.md` from `_templates/plan.md` | Every requirement mapped to a design element; constitution check passes; new decisions recorded in `decisions/` |
| 3. Tasks | `tasks.md` from `_templates/tasks.md` | Every task names the requirement IDs it covers and how it is verified |
| 4. Implement | code + tests, in task order | Tests for each acceptance criterion pass; tasks checked off |
| 5. Close | spec status `Done`; index updated | Spec, plan, tasks and code agree; nothing implemented that the spec does not ask for |

Rules of thumb:

- Write the spec in user and domain language; keep technology out of `spec.md`.
- Mark every unknown as `[NEEDS CLARIFICATION: question]` instead of guessing.
- Mark every value or rule the author suggests but the owner has not decided as
  `[PROPOSAL: …]`. A spec cannot become `Approved` while it contains `[PROPOSAL]` or
  `[NEEDS CLARIFICATION]` markers; the owner confirms, changes, or removes each one.
- Write specs, plans, tasks, and decisions in English.
- Change of scope means changing the spec first, then the plan, then the tasks, then code.
- A spec, its plan, its tasks and the code that implements them land in the same change
  (or the spec lands first, approved, and code follows).
- The project's task backlog is the Linear team x-nurse (`XNU`):
  <https://linear.app/jumentix/team/XNU/>. A feature `tasks.md` only traces that spec.
  When the two disagree about the work, Linear wins. Specs still win for behavior.

## Numbering and IDs

- Feature folders: `NNN-short-slug` (three digits, kebab-case), next free number.
- Decisions: `NNNN-short-slug.md` (four digits).
- Inside a spec: functional requirements `FR-001`, non-functional `NFR-001`, acceptance
  criteria `AC-001.1` (belongs to `FR-001`). IDs are never reused or renumbered; retire
  them with `~~strikethrough~~` and a note.
- Tasks: `T-001`, each listing the `FR`/`NFR` IDs it satisfies.
- IDs are local to their spec, so `FR-001` exists in every spec. Inside its own spec an ID
  may be written bare. Everywhere else — another spec, plans and tasks of another feature,
  decisions, tests, commit messages, pull requests — always qualify it with the spec
  number: `002/FR-001`, `001/AC-008.1`, `003/§6.1`.

## Status values

`Draft` → `In Review` → `Approved` → `Implementing` → `Done`, or `Superseded by NNN`.
Only `Approved` (or later) specs may be implemented.

## Index

| ID | Feature | Status | Owner |
| --- | --- | --- | --- |
| 001 | MVP domain | Implementing (XNU-227; amendment Done: Agenda week calendar view, XNU-226) | Eduardo Almeida |
| 002 | Platform backend | Implementing (XNU-228) | Eduardo Almeida |
| 003 | Backoffice (product management) | Done (XNU-229) | Eduardo Almeida |
| 004 | Data model canvas | Done | Eduardo Almeida |
| 005 | Public website | Implementing (XNU-552, provisionally approved FR-057 integration and authorized FR-038–049, FR-056 and FR-058–063 timeline work; visual character reference retained for later refinement; XNU-218, XNU-239, XNU-240, XNU-256; FR-026 approved 2026-12-19, XNU-230; FR-032 one-glance openings approved 2026-12-18; FR-033 signed-in header and FR-034 live counts) | Eduardo Almeida |
| 006 | Seed and catalog import | Implementing (XNU-231; acceptance evidence remains partial) | Eduardo Almeida |
| 007 | Weight training | Done | Eduardo Almeida |
| 008 | Nutrition | Implementing (XNU-358, approved amendment XNU-348) | Eduardo Almeida |
| 009 | Interface experience across product surfaces | Implementing (XNU-232) | Eduardo Almeida |
| 010 | Faster development and verification | Implementing (XNU-223; XNU-224, XNU-233, XNU-277, XNU-361 Done) | Eduardo Almeida |
| 011 | Customer area audit and demo data density | Implementing (XNU-223) | Eduardo Almeida |
| 012 | Customer area coming-soon modules | Done | Eduardo Almeida |
| 013 | Catalog chemistry consistency | Done (XNU-180) | Eduardo Almeida |
| 014 | Nutrition follow-up | Done (XNU-184) | Eduardo Almeida |
| 015 | Food catalog corrections | Implementing (XNU-358, approved amendment XNU-348) | Eduardo Almeida |
| 016 | Personal trainer | Done (XNU-206) | Eduardo Almeida |
| 017 | Ketogenic foods in the catalog | Implementing (XNU-358, approved amendment XNU-348) | Eduardo Almeida |
| 018 | Account active sessions | Done (XNU-225) | Eduardo Almeida |
| 019 | Hosted catalog seed | Implementing (XNU-358, approved amendment XNU-348) | Eduardo Almeida |
| 020 | Diet recipes and menus | Done (XNU-219) | Eduardo Almeida |
| 021 | Professional access, barcode, and meal photo | Done (XNU-188) | Eduardo Almeida |
| 022 | Cycle estimate workbench | Done (XNU-222) | Eduardo Almeida |
| 023 | Food explorer, harm control, and professional attendance | Implementing (XNU-358, approved amendment XNU-348; XNU-445 and XNU-396, approved 2026-12-26) | Eduardo Almeida |
| 024 | Faster complete verification | Done (XNU-276) | Eduardo Almeida |
| 025 | Personal prescription suggestions | Done (XNU-290; amendment 2026-12-24, XNU-315) | Eduardo Almeida |
| 026 | Two verification providers and a current README | Implementing (XNU-325, XNU-326, XNU-355) | Eduardo Almeida |
| 027 | CircleCI Smarter Testing | Implementing (XNU-328, XNU-362) | Eduardo Almeida |
| 029 | Nutrition experience | Implementing (XNU-332, XNU-464) | Eduardo Almeida |
| 030 | X-Coach color and theme system | Done (XNU-330) | Eduardo Almeida |
| 031 | X-Coach rising X | Done (XNU-347) | Eduardo Almeida |
| 032 | Language EN and PT on the site and customer area | Done | Eduardo Almeida |
| 033 | Professional clinic visuals and granted writes | Done | Eduardo Almeida |
| 034 | Catalog data lake | Implementing (XNU-352, XNU-443) | Eduardo Almeida |
| 035 | Own server | Approved (XNU-366) | Eduardo Almeida |
| 036 | Jenkins verification | Draft, on hold (XNU-367) | Eduardo Almeida |
| 037 | Recipe review in the backoffice | Done (XNU-405) | Eduardo Almeida |
| 038 | [Errors, logs, and traces of the backend](features/038-error-management/spec.md) | Done (XNU-500, XNU-546) | Eduardo Almeida |
| 039 | [Static public site and read cache](features/039-static-site-and-read-cache/spec.md) | Implementing (XNU-497) | Eduardo Almeida |
| 040 | [Server panel, second version](features/040-server-panel/spec.md) | Implementing (XNU-500; ten-screen investigation amendment approved 2026-12-29, XNU-532–539; finished product, FR-024 to FR-031, XNU-551) | Eduardo Almeida |
| 047 | [Entry to the server panel by face](features/047-panel-face-entry/spec.md) | Done (XNU-553) | Eduardo Almeida |

005 has a [home page amendment](features/005-public-site/amendment-home-editorial.md) approved on 2026-12-30, with FR-050 to
FR-055 (XNU-555), in implementation.

009 retains its approved baseline. The
[molecular-explorer amendment](features/009-interface-experience/amendment-molecular-explorer.md)
is approved for implementation, with FR-013–018, following the owner's explicit
2026-12-09 instruction to implement after the audit.
The [current-baseline delivery plan](../docs/plans/design-delivery-2026-12-09/plan.md)
is coordinated in XNU-139. The owner waived additional audits of internal tools and a
new image-approval round and instructed implementation of the approved public experience.

## Decisions

| ID | Decision | Status |
| --- | --- | --- |
| 0001 | Platform, architecture and quality | Accepted |
| 0002 | Backend and backoffice | Accepted |
| 0003 | Data model schemas and canvas | Accepted |
| 0004 | Canvas survey and detail panel | Accepted |
| 0005 | Web platform, code standard, and catalog source | Accepted |
| 0006 | Customer session lifetime | Accepted |
| 0007 | x-coach name and domain extension | Accepted |
| 0008 | Shared interface composition | Accepted |
| 0009 | Production mail through Gmail SMTP | Accepted, superseded by 0057 |
| 0010 | Group settings and the assume-taken window | Accepted |
| 0011 | Members, the single-use invitation, and what a linked member sees | Accepted |
| 0012 | The profile belongs to the member, and its health fields are sealed | Accepted |
| 0013 | x-coach scope map | Accepted |
| 0014 | Six deferred x-coach items pulled into the product | Accepted |
| 0015 | Molecular viewer and data graphics | Accepted |
| 0016 | Accepting an invitation serializes and the emptied group is removed | Accepted |
| 0017 | Official public identity, color and typography (supersedes the old color in 0008 only) | Accepted |
| 0018 | The pre-push hook no longer dies after green gates | Accepted |
| 0019 | Answers to the data model's open gaps | Accepted |
| 0021 | Bun tooling with Node.js production | Production host superseded by 0049 |
| 0020 | Backoffice workspace layout: operator shell and workspace kit | Accepted |
| 0022 | CircleCI continuous integration | Accepted (amended by 0042) |
| 0023 | Product philosophy: one coach for four professional roles | Accepted |
| 0024 | Give the information; customer area from age 21, identified by AI | Accepted |
| 0025 | Customer files in Postgres, sealed, behind signed grants | Accepted |
| 0026 | Illustrated 3D scenes for the public domains (extends 0015) | Accepted |
| 0027 | Product is English-only, with the nutrition exception in 0043 | Accepted |
| 0028 | The nutrition history is recorded, not recomputed | Accepted |
| 0029 | Label-photo extraction behind a server-side reader port | Accepted (XNU-196) |
| 0030 | Public site reads the API, including the customer session | Accepted (XNU-218) |
| 0031 | Hosted catalog seed records success and failure in CircleCI cache | Accepted (XNU-214) |
| 0032 | Professional access, barcode on own foods, and meal-photo proposals | Accepted (XNU-188) |
| 0033 | Claude Haiku 5.5 reads the meal photo, with a free reader as fallback | Accepted (XNU-254) |
| 0034 | The product has no Vercel SSO; login is only the product login | Accepted (XNU-278) |
| 0035 | Hosted catalog seed reaches the database through the session pooler | Accepted (XNU-214) |
| 0036 | Prescription suggestions | Accepted (XNU-290) |
| 0037 | A consenting client keeps their own records | Accepted (XNU-290) |
| 0038 | Google sign-in uses an ID token | Accepted (XNU-43) |
| 0039 | Parallel browser slices, CI coverage and impact scheduling | Accepted (XNU-276) |
| 0040 | Acceptance is one transaction, and the suggestion body is sealed | Accepted (XNU-315) |
| 0041 | The hosted schema moves before the hosted code | Accepted (XNU-315) |
| 0042 | CircleCI and GitHub Actions cover for each other (amends 0022) | Accepted (XNU-325) |
| 0043 | The nutrition area of the customer app is in Portuguese (exception to 0027) | Accepted (XNU-332) |
| 0044 | CircleCI Smarter Testing | Accepted (XNU-328) |
| 0045 | Browser failed reruns keep complete receipts | Accepted (XNU-328) |
| 0046 | Browser rerun cache misses fail closed | Accepted (XNU-328) |
| 0047 | Separate palette and appearance preferences | Accepted |
| 0048 | Coverage reruns keep the CircleCI workspace identity | Accepted (XNU-328) |
| 0049 | Bun for production and verification | Accepted (XNU-361) |
| 0050 | Nutrition dishes in 3D (extends 0026) | Accepted (spec 029) |
| 0051 | Anatomical atlas from openly licensed models (amends 0026) | Accepted (XNU-329) |
| 0052 | Collaterals, evidence, and facts as sourced records | Accepted (XNU-329) |
| 0053 | Catalog data lake on the owner Mac | Accepted (XNU-352) |
| 0054 | The hosted database and applications change only when the owner asks (amends 0031 and 0041) | Accepted (spec 019) |
| 0055 | The product runs on the owner's own server | Accepted (spec 035) |
| 0056 | Jenkins is the only verification provider | Proposed, on hold (spec 036) |
| 0057 | Account mail through a local queue and an outside relay (supersedes 0009) | Accepted (spec 035) |
| 0058 | Server protection without a company in front | Accepted (spec 035) |
| 0059 | The API runs on Elysia, in several Bun processes kept by PM2 | Accepted (spec 035) |
| 0060 | The recipe review lives beside the catalog | Accepted (spec 037) |
| 0061 | Site and customer area speak English and Portuguese (supersedes 0027 for those surfaces; spec 032) | Accepted |
| 0062 | The panel of the server reuses the monitoring screen of jumentix | Accepted (spec 035) |
| 0063 | Errors use the jumentix classes and the journal of the server | Accepted (spec 038) |
| 0064 | The panel explores the database, as a visitor of the product | Accepted (spec 035) |
| 0065 | The CI orders the stress test, and the load is born inside the server | Accepted (spec 035) |
| 0066 | The public pages are files, and Next only makes them | Accepted (spec 039) |
| 0067 | The public reads of the API are cached on Redis | Accepted (spec 039) |
| 0068 | pg-view is the data screen of the panel, isolated | Accepted (spec 040) |
| 0069 | The panel is a React page over one live connection, with a history in SQLite | Accepted (spec 040) |

| 0075 | Backoffice menu by product domain | Accepted (spec 009) |
| 0076 | Backoffice dashboards by product domain | Accepted (spec 009) |
| 0077 | Long backoffice screens as tabs | Accepted (spec 009) |
| 0078 | Repair retained Data delegation paths without losing evidence identity | Accepted (spec 040) |
| 0080 | A shared kit of original template components, used first by the server panel | Accepted (spec 040, XNU-547) |
| 0081 | A branch tests what it changes, and `dev` tests everything before production | Accepted (specs 010, 026, 040, XNU-548) |
| 0082 | The panel acts at once, draws with D3, and loads each screen alone | Accepted (specs 035, 040, XNU-551) |
| 0086 | The verification runs once for the same files, and leaves the seeds out (amends 0081) | Accepted (specs 019, 026, 035, XNU-561, XNU-562) |
| 0087 | CircleCI verifies the private repository | Accepted (spec 026, XNU-569) |
| 0088 | The package of a release comes from a private repository, built and signed on CircleCI | Accepted (spec 035, XNU-570) |
| 0084 | Local customer-lake custody and erasure | Accepted (spec 034, XNU-443) |
| 0085 | One mixed scene opens the home page (extends 0026) | Accepted (spec 005, XNU-555) |
| 0090 | [Retain the reviewed peptide-human correction runtime](decisions/0090-reviewed-peptide-human-runtime.md) | Accepted for local integration (spec 005, XNU-552) |
| 0091 | [Publish authored body timelines through catalog guide insights](decisions/0091-published-body-timelines.md) | Accepted for authorized local timeline work (spec 005, XNU-552) |

## Security

| Document | Purpose | Status |
| --- | --- | --- |
| [asvs-l2.md](security/asvs-l2.md) | OWASP ASVS 4.0.3 Level 2 mapping; gaps G-01 to G-11 closed into specs and tasks | Approved |

Decision 0079: [No-script public list selections](decisions/0079-no-script-list-selections.md), Accepted, owner approval 2026-12-28 (XNU-522).
