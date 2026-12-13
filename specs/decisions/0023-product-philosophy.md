# 0023: Product philosophy

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Eduardo Almeida
- **Related specs:** 005-public-site, 007-weight-training, 008-nutrition, 009-interface-experience

## Context

On 2026-12-13 the owner stated the purpose of the product. X-Coach is a coach. The
phrase the owner used, "x-pecial coach", means one coach that technology can carry
to a person who does not have the money to hire several professionals at once: a
nutrition professional, a personal trainer, someone for harm containment
("contentor de danos"), and a high-performance coach.

Decision 0007 already names the product x-coach. Decision 0017 already fixes the
visible wordmark as X-Coach. Neither record said who the product is for, or which
professional roles the technology stands in for.

## Decision

X-Coach is one coach. Technology carries, to a person who cannot pay several
professionals at the same time, the work of four roles:

- Nutrition: the published food record, the person's own diary, and targets computed
  from the person's own numbers.
- Personal training: the person's routines, sessions, and history.
- Harm containment: handling, risk, and regulatory status published in the catalog.
- High-performance coaching: published programs and the person's own progression.

"x-pecial coach" names that idea. It is not a second public name. The visible
wordmark stays X-Coach.

Constitution principle XIII states the same rule for every later spec. This
decision does not change the home page, the footer, or any screen. Public copy
that should say this philosophy needs its own approved spec.

## Consequences

- Later specs for food, training, catalog safety, and performance serve one of the
  four roles.
- A food guide shows the published name, category, and composition per 100 g.
- The public wordmark is not renamed. Repository, package, and Linear names stay as
  decision 0007 left them.
- Screens keep their current sentences until a copy spec changes them.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Rewrite the home hero in this change | The owner asked to mark the philosophy, not to publish new copy. The home stays until a spec. |
| Adopt "x-pecial coach" as the public wordmark | Decision 0017 already fixes the visible name as X-Coach. The phrase names the idea only. |
