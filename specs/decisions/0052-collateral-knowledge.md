# Decision 0052: Collaterals, evidence, and facts as sourced records

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decided by:** Eduardo Almeida (requests of 2026-12-24), recorded by Claude Code
- **Related:** spec 023 (FR-007, FR-008, FR-016 to FR-019, FR-022), spec 005 (FR-037)

## Context

A harm-control context was free text on one product. It could not say who causes a collateral, that
DHT leads to virilization, or that an item does not reach a compound. Many catalog fields were empty.
The owner asked for new entities and sources where needed, and does not accept a gap that a public
source can fill.

## Decision

- `collaterals`, `collateral_evidence`, `collateral_paths`, `collateral_effects`, and
  `product_facts` are tables of public knowledge. They hold no personal data.
- Each row of evidence, each path, and each fact stores the title and the address of a public source.
  The database refuses a row without them.
- The records are curated in `seed/` and reviewed as code. The seed replaces them as a whole. The API
  reads them and has no route that writes them. The contexts of the operator stay as they are.
- Accepted sources are drug labels (DailyMed, openFDA), PubMed articles by DOI, PubChem, official
  pharmacopoeias, and regulators. A maker's sheet may support a physical property only.
- `body_places` and `product_classes` hold what the site had in its code until 2026-12-25: the point of
  each collateral on the body and the Portuguese name of each published class. No rule over the text
  of a class ties an item to a collateral.
- `collateral_effects` says where a collateral acts on the body, in men, in women, or in both, and how.
  `body_place_points` holds the point of a place on the body of a man and on the one of a woman; the
  seed refuses an effect in a sex that has no point there. `look` says how an effect on the hair or
  on the skin shows, and is empty for an effect inside the body.
- A value that no source states is not stored. The sentences are short paraphrases in Portuguese.

## Consequences

- A new relation is a change in `seed/` with its source, not a change in code.
- Doses, evidence grades, and scores are not filled from these sources.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| More free text in the contexts | Cannot relate two collaterals or leave an item out |
| Rules in the site code | Hides the source from the visitor and from review |
| An editor in the back office now | Adds a route that writes health claims before a review process exists |
