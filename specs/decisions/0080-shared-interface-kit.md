# 0080: A shared kit of original template components, used first by the server panel

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 040-server-panel (FR-023), XNU-547
- **Builds on:** 0008, 0062, 0069
- **Amends:** 0020, which refused a third-party admin template, and 0069, which kept the panel apart from `packages/ui`

## Context

The owner asked to remake the server panel with a reference admin template. A first proposal copied only its look. The
owner refused it on 2026-12-29 and ordered the original components with Tailwind, imported so that the product uses them
later.

The panel is made on the server during the setup, outside the releases, and is served under `style-src 'self'`. In a browser
with that policy, the sheet, the select, and the chart of the template each had a style refused.

The product already gives a meaning to `muted` and `accent` as colors of text. The template uses the same names for
surfaces.

## Decision

1. Every interface component of the template is in `packages/ui/src/components/kit/`, with its markup and classes. The
   import addresses change, from the alias of the template to relative ones, and `calendar.tsx` and `sonner.tsx` have one
   type corrected each for the strict compiler of this repository.
2. The kit has its own stylesheet, `kit/theme.css`. A page loads it in place of `packages/ui/src/styles.css`, never beside it.
3. An application imports one component at a time, as `@x-nurse/ui/kit/button`. The main entry of `@x-nurse/ui` does not
   export the kit, so a page that does not use it carries none of it.
4. The panel is the first consumer. Its controls, cards, tables, notices, dialogs, and frame come from the kit. Its charts
   stay in D3, because FR-003 asks for zoom, marks, and a complete table.
5. The setup compiles the styles with Tailwind, from the lockfile of the panel. No generated file is versioned.
   `client/styles.ts` uses the library of Tailwind and not its command line, which brings a package with an installation
   script: the trusted packages of the repository stay as they are.
6. The policy of the panel does not accept `unsafe-inline`, and the panel uses no component in a way that adds a style
   while the page is open: its dialogs are not modal for the kit and keep the focus rules of T-030, and its sidebar does
   not collapse. A page that needs such a component gives its style a nonce, made anew for each answer.
7. The colors are the neutral dark surfaces of the template, with the blue of X-Nurse as the primary one.
8. The license notice of the template is in `kit/LICENSE`.

## Consequences

- The product can adopt the kit one screen at a time. Each adoption needs its own spec, and resolves the names of the colors
  for that screen.
- `packages/ui` has more dependencies. The versions of the panel and of `packages/ui` are compared by a test.
- The setup installs Tailwind on the server, and only the setup runs it.
- The page of the panel is larger. NFR-001 and AC-023.5 limit it.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Copy only the look into the stylesheet of the panel | Refused by the owner: the product needs the components |
| Keep the components inside the panel | The product could not use them without a second copy |
| Run the template as the panel | Needs a Next.js process on the server |
| Accept every inline style in the policy | Weakens a page that controls the server |
