# 0001: Platform, architecture and quality

- **Status:** Proposed
- **Date:** 2026-11-28
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp

## Context

Together with the MVP scope, the owner defined how the product is built and where it runs. Spec 001 holds the behavior; this record holds the platform. It stays Proposed until the spec becomes Approved.

## Decision

- A single TypeScript client built with Vite and Ionic. It is the desktop and mobile web app, installable, and the package distributed in the Apple and Google stores.
- The client organizes code by feature.
- The server runs as Vercel functions. The server architecture is hexagonal. The language is TypeScript.
- The database is relational (SQL).
- Sessions use JWT. Accounts sign in with e-mail and password or with Google.
- Object-oriented code following single responsibility, open/closed, substitution, interface segregation, and dependency inversion.
- ESLint with the Airbnb style. Angular-style commits, enforced by Husky.
- Unit and end-to-end tests. Coverage target is 99% of production lines, as in the spec (NFR-006).

## Consequences

- One UI codebase serves the browser and the stores. Store-specific code stays at the client's edge, not in business rules.
- Serverless functions push business rules into the hexagonal core, away from the HTTP adapter.
- 99% coverage lengthens every task. The spec is not implemented before it is Approved.
- Airbnb and Angular commits make the local flow fail when code or messages stray from the standard.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Web only, no stores | The owner required a client distributed in both stores |
| Long-running server | The owner required Vercel functions |
| Non-relational database | The owner required SQL |
| Opaque server-side session | The owner required JWT |
