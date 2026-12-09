# 0014: The owner pulled six deferred x-coach items into the product

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 007-treinos, 008-nutricao

## Context

Decision 0013, on the branch `docs/x-coach-scope-map`, left several product areas deferred.
On 2026-12-08 the owner pulled six of them into the product immediately. This record states
the reversal. It does not edit 0013.

## Decision

1. An exercise video is a server row. The catalog ships with no media file. The page says so
   until a rights-cleared file is stored. The product does not invent a file.
2. A leaderboard, a public ranking, and a reaction count are real counts of server rows.
   The rank uses completed sessions and reactions. It does not use loads, meals, or measurements.
3. Completing a session applies a load suggestion that the member's own history supports.
   A separate accept step is no longer required. The suggestion still does not invent a load,
   and the Epley estimate still does not set the next load. Dismiss does not erase a target
   the completion already wrote. The earlier rule, that a suggestion becomes a target only
   when accepted, is reversed.
4. Logging a food in the category Suplementos creates a catalog link only when that food row
   already carries a product id. A food row that does not name a product creates no link.
5. Looksmaxxing and blogs are member-written areas. They do not include affiliates, ranked
   vendor lists, or vendor offers.
6. The diary and the training session are server rows. A second sign-in reads the same rows.
   The browser store is not the source of truth.

Still deferred: the technical rename of the repository, the npm scope, the Linear key, and
the package names; logging for a member who has no account; naming a reference product;
importing a training log from the nutrition source.

## Consequences

The suggestion, the reaction count, the Suplementos link, and the exercise media now disagree
with the earlier wording of specs 007 and 008. Those specs are amended on this branch so the
code and the spec describe the same behavior. Decision 0013 stays on its own branch.
