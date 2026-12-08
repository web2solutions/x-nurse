# WCAG 2.1 AA review note — nutrition screens (008/T-035, NFR-004)

Date: 2026-12-08. Reviewer: agent Kimi.

## Automated check

`e2e/nutrition-a11y.spec.ts` drives every nutrition screen on the real stack (real screens,
real API, real Postgres) and asserts, per screen:

- exactly one `h1` per screen (1.3.1 Info and Relationships);
- every `input`, `select`, and `textarea` has an accessible name — a `label[for]`, an
  `aria-label`, or a wrapping `label` (1.3.1, 3.3.2 Labels or Instructions, 4.1.2
  Name/Role/Value);
- every `button` has an accessible name (4.1.2).

Screens covered: the member app (`/nutricao` diary with one logged entry, `/nutricao/meta`,
`/nutricao/medidas`, `/nutricao/ajustes`), the backoffice food editor (`/alimentos`, including
the provenance panel opened on a seeded food), and the public site food page
(`/alimentos/:id`).

## Manual review

The manual audit on main `1df53e8` (owner, recorded in XNU-101) found controls without
accessible names on the diary (search, food, quantity, unit), measurements (labels not
associated with the numeric controls), and macro settings (three values without visible or
accessible labels). All are fixed in this change:

- **Diary.** Search, food, quantity and unit controls carry `aria-label`s; each diary entry's
  grams input is named `Gramas de <food>`; the delete button already had `aria-label`.
- **Measurements.** Every measurement label is now a wrapping `<label>` around its numeric
  input, so the visual text is the programmatic name (1.3.1, 3.3.2).
- **Settings.** Factor, goal, the three macro values, and the activity select carry
  `aria-label`s (the macro inputs keep their placeholders as visible hints).
- **Backoffice food editor.** Already conformant: every form control is rendered through the
  shared `Field` component (`label[for]`) or carries an `aria-label` (row name inputs);
  verified by the automated check with the provenance panel open.
- **Site food page.** No form controls; the shared header search keeps its `sr-only` label;
  one `h1` per page.

Further checks:

- **Keyboard (2.1.1, 2.4.7).** All actions are native `button`/`input`/`select`/`a` elements
  from `@x-nurse/ui`; no custom keyboard traps. Focus-visible outlines come from the shared
  `focus-visible:outline-2` style on the interactive primitives.
- **Contrast (1.4.3).** Text uses the design tokens (`foreground`, `muted`, `subtle`) on
  `card`/`surface` backgrounds, the same pairings already reviewed for the training screens;
  `subtle` is used only for supplementary text alongside a stronger primary control or value.
- **Errors (3.3.1, 3.3.3).** Mutation failures on the diary, measurements, and settings
  screens now render `role="alert"` with a Portuguese message naming the failed action;
  the backoffice food editor already rendered `role="alert"` through `nutritionFailure`.
- **Status messages (4.1.3).** The app shell keeps its `role="status"` system-status line;
  the backoffice catalog outcomes are echoed in the alert region above the editor.
- **Language (3.1.1).** Member and backoffice screens ship in Portuguese inside shells that
  declare the language; the public food page declares `pt-BR` on the document.

## Findings

No blocker found. One known limitation carried to the PR: the nutrient detail line of a diary
entry (`diary-detail-<id>`) is visual-only text; a screen reader reaches it as regular
paragraph text in form order, which is acceptable for supplementary detail (it duplicates
nothing the form requires).
