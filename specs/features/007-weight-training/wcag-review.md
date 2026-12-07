# WCAG 2.1 AA review note — training screens (007/T-027, NFR-004)

Date: 2026-12-06. Reviewer: agent F4 (implementation window 4).

## Automated check

`e2e/training-a11y.spec.ts` drives every training screen of the customer app
(`/treinos`, `/treinos/rotinas/nova`, `/treinos/sessao/:id`, `/treinos/historico`,
`/treinos/social`, `/treinos/ajustes`) on the real stack and asserts:

- exactly one `h1` per screen (1.3.1 Info and Relationships);
- every `input`, `select`, and `textarea` has an accessible name — a `label[for]`, an
  `aria-label`, or a wrapping `label` (1.3.1, 3.3.2 Labels or Instructions, 4.1.2 Name/Role/Value);
- every `button` has an accessible name (4.1.2).

## Manual review

- **Keyboard (2.1.1, 2.4.7).** All actions are native `button`/`input`/`select`/`a` elements
  from `@x-nurse/ui`; no custom keyboard traps. Focus-visible outlines come from the shared
  `focus-visible:outline-2` style on the interactive primitives.
- **Contrast (1.4.3).** Text uses the design tokens (`foreground`, `muted`, `subtle`) on
  `card`/`surface` backgrounds, the same pairings already reviewed for the S1/S2 screens;
  `subtle` is used only for supplementary text at 12–14 px alongside a stronger primary
  control or value.
- **Errors (3.3.1, 3.3.3).** Form refusals render `role="alert"` with a Portuguese message
  naming the problem ("Série recusada. Revise os valores.", "Carga indisponível com a sua
  barra e anilhas."); the suggestion accept control is disabled with a reason visible in
  context when no routine line matches.
- **Status messages (4.1.3).** Async outcomes use `role="status"` ("Ajustes salvos.",
  "Peso registrado.", "Dados de treino apagados.").
- **Language (3.1.1).** Screens ship in Portuguese (`pt-BR` number and date formats) inside
  the app shell that already declares the language; the fixed texts exist in English and in
  Portuguese through the i18n notices of T-023..T-026.
- **Timer (2.2.1).** The rest timer is user-started and user-stopped, not auto-advancing;
  stopping fills a plain numeric field that stays editable, so no timing adjustment is
  needed (2.2.1 exception: the timer is not essential to the task).

## Findings

No blocker found. One known limitation carried to the PR: the plate-breakdown hint and the
previous-set hint are visual-only text; a screen reader reaches them as regular paragraph
text in form order, which is acceptable for supplementary hints (they duplicate nothing the
form requires).
