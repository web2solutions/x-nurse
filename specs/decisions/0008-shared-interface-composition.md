# 0008: Shared interface composition

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Eduardo Almeida
- **Related specs:** 009-interface-experience, 001-dominio-mvp, 003-backoffice, 005-public-site, 007-weight-training, 008-nutrition
- **Supersedes:** the primary color values of the visual base in decision 0005; its other visual tokens, client, shell, accessibility, and architecture requirements remain in force.

## Context

The owner approved a dark, electric-blue visual direction across product surfaces and asked
that interface components be distributed from `components/UI`. The existing shared package
already exports primitives, layouts, interactive components, and a signed-in shell. Public
server rendering, separate operator permissions, and health-data privacy must continue to
follow the governing domain specifications.

## Decision

Use `packages/ui/src/components/UI/` as the home for new and progressively consolidated
shared visual components, grouped by purpose. Keep existing public package exports compatible
while moving or extending components. Separate server-renderable elements from client-only
interactive elements. Shared components accept data and event handlers; authorization,
fetching, persistence, and domain decisions remain in the existing application boundaries.
Each frontend composes the shared elements according to its audience and actual permissions.

Use approved or authorized media and accessible chart alternatives. An illustrative molecular
image must not claim to depict a specific chemical structure. Training exercise media remains
out of scope until the owner supplies media this product may distribute.

The initial electric-blue primary token is `#60a5fa`, with `#4594ff` on hover and
`#04111a` as the button foreground. Dark background, surface, card, and foreground tokens
remain those of decision 0005. Text and focus contrasts must satisfy WCAG 2.1 AA on the
surfaces where each token is used; an inaccessible pairing is corrected at the component.

## Consequences

Common controls and visual states can be reviewed and improved once, while application
containers retain their own routing and security. Compatibility exports prevent an atomic
rename from breaking consumers. Public rendering does not depend on turning the entire package
into client components. Real UI, API, and Postgres end-to-end proof remains required before
a task is complete.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Duplicate the full component set in each frontend | It would make equivalent interactions and accessibility diverge. |
| Put data access and authorization inside shared components | It would couple public and private surfaces and duplicate server rules. |
| Move every existing component in one breaking change | It would disrupt concurrent work and consumers without improving a user flow. |
