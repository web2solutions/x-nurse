# WCAG 2.1 AA review — backoffice shell

Date: 2026-11-30.

The automated check is `checkShell` in `apps/backoffice/src/a11y.ts`, run by `a11y.test.ts` on `apps/backoffice/index.html`.

What the tool checked:

- 1.1.1 Non-text content: an `img` without `alt` fails. The shell has no images.
- 1.3.1 Info and relationships: the page has a `main` landmark.
- 2.4.2 Page titled: the document has a non-empty `title`.
- 3.1.1 Language of page: `html` has `lang="en"`.
- 4.1.2 Name, role, value: each `button` has visible text. An empty button fails.

The shell passed these checks. Firefox 153.0.1 rendered the heading "x-nurse backoffice" and a "Sign in" button.

This pass does not measure color contrast, focus order, or text resize. Those remain for a later manual pass when the screens have visual design. T-020 records this tool run, not a claim that every future screen is certified.
