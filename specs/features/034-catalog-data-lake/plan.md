# Plan 034: Catalog data lake

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Codex
- **Last updated:** 2026-12-29

## 1. Constitution check

I–V: owner approval recorded, trace tasks below. VI and XIII: independent opt-in, withdrawal and erasure. VII–XI: one Go resolver, name guard, no direct database credentials in x-extract. XII: integration tests against isolated PostgreSQL.

## 2. Approach

The product exports a local catalog projection and seed inputs. Every public catalog row enters, with every catalog field and the lifecycle or publication state the product already stores (FR-025). Working copies of glossary terms, guide articles, and news enter with that state. Publication snapshots, blend components, half-life drafts, and comparison pairs of public catalog products also enter. Group-visibility products and their formula rows, publication snapshots, and recommendations stay out of the catalog JSONL and out of `customer.sealed`. `customer.sealed` holds only `lake_member_projection`. `food_catalog_links` stays out because it is member data. The Go CLI in x-extract stages immutable bronze lines, resolves evidence into columnar silver, writes gold only by explicit promotion, and rejects damaged manifests. Jobs run on the Mac. Local retrieval selects attributed catalog excerpts and preserves conflict labels. It cannot grant publishing rights. A separate offline MLX QLoRA job uses Python because mlx-lm provides Apple GPU training. Train on catalog review rules, excluding health records and food numbers. Hold out unseen examples and reject ungrounded output before allowing any assistance. The model never resolves identity or writes the catalog.

Silver projects product field values, food nutrients, foods, products, product facts, citations, texts, collaterals, glossary terms, guide articles, recipes, publications, news, blend components, half-life drafts, and comparison pairs. The Go resolver ports the chemistry identity rule of decision 0007 (FR-008): chemistry keys come from exported catalog rows, `review.json` is only a reviewed overlay, a shared normalized name merges when no key contradicts, and a failed match stays a gap.

Collection may follow one further public link on an accepted host when the first page matched (FR-005, AC-005.2). Crawl rules, throttle, no login, and no account page still apply. The followed page must contain the same quote.

Promotion writes gold from confirmed, working, and agent-resolved facts, and writes `confirmed-catalog.json` of operator-confirmed facts only. Committed seed JSON stays byte-identical until an operator confirms a seed change. Public pages still read the product database (FR-011, FR-018).

The exporter reads `lake_member_projection` and writes a sealed customer zone beside the catalog export. Catalog collectors never read that zone (FR-012, FR-013). Withdrawal removes the projection; the next export writes no row for that member.

Python remains the identity reference until the Go parity tests pass. Then Python extraction is retired.

## 3. Requirement coverage

See [tasks](tasks.md) for FR-001 through FR-025. Keep the existing extractor as a reference until parity is demonstrated.

## 4. Data model

Scope immutable runs by content hash. Keep the demo and customer zones outside catalog runs with separate encryption keys. Persist no raw pages. Delete private rows on revocation and keep them out of backup restores.

## 5. Interfaces and contracts

A local product export owns database access. Agents read verified files. The seed consumes the same checksummed artifact in local and hosted runs. Only the product can expose operator-confirmed facts.

## 6. Security and privacy

Refuse remote database hosts, unsafe links, absent secrets, missing opt-ins, unverified files, and unsupported assertions. No health data goes into shared retrieval. The customer zone uses `LAKE_CUSTOMER_KEY`, distinct from the demo key.

## 7. Risks and mitigations

Interruptions leave staging unreadable. Deduplicate repeat inputs. Report every rejected identity and missing field. Use a small training batch and unload the inference model during tuning. A new member-table migration still changes `seed/lake-derivations.json`. FR-024 lists that file and continues outside the hosted seed.

## 8. Decisions

[0053](../../decisions/0053-catalog-data-lake.md) supersedes the language constraint of 0007.

## 9. Rollout

Verify an isolated export twice, restoration, consent and deletion through Playwright, artifact parity and CI before promotion. Leave the live hosted seed unchanged until parity passes.

## Retrieval and evaluation

T-007 uses an in-process sparse TF-IDF cosine index over the verified silver catalog. Rank fields as groups and retain all citations. Qwen classifies retrieved names using a constrained vocabulary. Validate against the evidence independently. Evaluate both the previous holdout and a fresh set. No customer or food numbers in model inputs.

## Consent and portable snapshot

Use a security-invoker projection of encrypted profiles under the existing account row policy. It has no independent storage. Member deletion cascades and revocation makes the projection empty in the same transaction. The exporter reads this projection only to write the sealed customer zone. Keep all customer data out of shared training and retrieval. Additional health classes require equivalent erasure tests before exposure.

Materialize the release's JSON files at their existing seed paths. Pin them with tools/lake/promotion.json. Verify every byte before the seed runs locally or on the hosted runner. Never promote a changed JSON input without its validated release manifest.

Only the hosted seed passes `--strict`, which refuses a file that the release does not cover. Everywhere else the check lists those files and continues (FR-024).

## PR 344 integration and catalog boundary

T-009 closes the exporter review findings against the integrated product schema. Public visibility, not group origin, decides catalog membership (FR-025). An operator-reviewed, now-public group-created product and its catalog children enter; customer ownership and operator identity columns do not. Group-only products and related rows remain excluded. The exporter includes catalog identity-pair provenance only when both named products are public, and includes supplement source identifiers. Tests use the real migrated PGlite schema and assert both inclusion and privacy exclusions before the query implementation changes.

The existing T-005 projection test is historical partial proof. It does not establish physical erasure of previously materialized envelopes; T-010 must prove that lifecycle before private export is delivered. The latest commit requires fresh provider gates and independent review. No live member export or training is part of validation.

## Materialized private lifecycle (T-010)

Implement [decision 0080](../../decisions/0080-local-customer-lake-custody.md) with a filesystem custody adapter and a product-database binding. Add tests before each runtime slice: private paths and leases; old-generation refusal; purge failures and interruption; opt-in binding; profile withdrawal; member/account deletion; exporter fresh-snapshot ordering; Go copy and supported restore. All browser proof drives the actual profile/deletion screen, API and isolated PostgreSQL and checks pre-existing synthetic envelope files afterwards. Projection-only assertions remain useful but do not close T-010.

Catalog-only work never reads the customer projection or a customer key. Private export requires both a valid key and matching configured custody before any private fetch. Preserve FR-024's non-hosted warning and hosted strict refusal. The latest integrated commit must pass the same provider's checks, e2e and zap-baseline gates and independent review.
