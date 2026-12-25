# 0043: The nutrition area of the customer app is in Portuguese

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 029-nutrition-experience (FR-003), 020-diet-recipes (NFR-003)

## Context

Decision 0027 made the product English-only and left the existing Portuguese text in
place. The nutrition area ended up with both: most of its screens and the whole food and
diet catalog are in Portuguese, and later pieces, such as the access page and the barcode
and photo dialogs, are in English. A member reads two languages in one task (XNU-337).

## Decision

Every page under `/nutricao` in the customer app is in Portuguese, including its dialogs,
errors, and notices. This is an exception to decision 0027, which stands for the rest of
the product. No translation framework and no language switch are added.

The owner approved this on 2026-12-24 as a default of spec 029.

## Consequences

- The English pieces inside the area are rewritten, and their tests with them.
- The shell around the area, the professional's screens, and the mails keep the language they have.
- A new screen of this area is written in Portuguese.
- The product still has two languages across areas. A later decision can settle one for all.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Move the area to English | It needs new names for the food catalog, the diets, and the recipes |
| Support both languages | It doubles copy, tests, and review, which 0027 refused |
| Leave it as it is | It is the finding of XNU-337 |
