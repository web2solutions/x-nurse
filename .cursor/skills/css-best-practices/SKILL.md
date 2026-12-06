---
name: css-best-practices
description: >-
  Apply CSS best practices for this repository: Laboratório escuro tokens,
  Tailwind v4, shadcn, cascade hygiene, and WCAG 2.1 AA. Use when writing,
  editing, or reviewing CSS, Tailwind classes, or component styles in
  packages/ui, apps/site, apps/web, or apps/backoffice-web.
---

# CSS best practices

`packages/ui` is the only design system. Site, customer app, and backoffice consume it. Do not add a second palette, a second component kit, or feature rules in a global sheet.

The approved look is Laboratório escuro. Tokens live in `packages/ui/src/styles.css` (`@theme`): background `#0b1220`, surface and card steps, foreground `#e2e8f0`, primary `#22d3ee`, accent `#f59e0b`. Decision 0005 and WCAG 2.1 AA win if this skill conflicts with them.

## Rules

- Prefer a shadcn component and its CSS variables. Add a Tailwind utility before a new stylesheet.
- Custom CSS lives next to the component that uses it. Do not put feature rules in `styles.css`.
- The base layer may set document color, font, and `:focus-visible`. Do not add more element selectors (`button { }`, `a { }`, `h1 { }`).
- Use the existing color, radius, spacing, and font tokens. Do not invent a parallel palette or a raw hex in a feature.
- Do not use `!important`. Fix the selector or the source order.
- Prefer logical properties (`margin-inline`, `padding-block`) when writing CSS by hand.
- Interactive controls keep a visible `:focus-visible` style. Do not remove an outline without replacing it.
- Honor `prefers-reduced-motion`. Do not run a non-essential animation with no reduced-motion path.
- Do not hide content with `display` tricks that remove it from the accessibility tree unless that is the intent.
- Text and controls meet WCAG 2.1 AA contrast against the dark surfaces.
- Keep specificity flat. A class beats a long selector chain.
- Do not use IDs as style hooks.

## Checks before finishing

- The change still uses the Laboratório escuro tokens.
- No new global element selector and no new hex outside `styles.css`.
- Keyboard focus stays visible on any control the change touches.
