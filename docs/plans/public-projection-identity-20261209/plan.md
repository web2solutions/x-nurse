# Plan: public catalog identity projection

- **Spec:** [005 public site](../../../specs/features/005-public-site/spec.md) (Approved), [009 interface experience](../../../specs/features/009-interface-experience/spec.md)
- **Scope:** XNU-52 narrow follow-up; public projection only
- **Status:** Implementing, 2026-12-09

## Intent

Keep scientific facts, references, URLs and guide structure in public responses while removing
commercial/private identity and calls to action from imported text. The deny-list comes from the
existing `NAME_GUARD_PATTERNS` or `NAME_GUARD_FILE` contract and is injected at the composition
root. Missing configuration fails closed for records carrying an imported guide; legacy published
products without a guide keep their existing response shape.

## Design

- `PublicCatalogProjection` owns public-only sanitization; admin projections remain unchanged.
- Product lists and details use the projection; the database, importer, seed and citation records
  are not changed.
- Plain strings, JSON-encoded strings, HTML fragments, URLs and attribution are normalized before
  matching. Numbered reference entries are split before filtering so neighboring scientific and
  monograph citations survive.
- A blocked product name or unavailable guard for imported guide data removes that product from
  public projection; a blocked field becomes absent/null without inventing replacement facts.

## Verification

Unit tests use a fictitious blocked marker and assert neighboring facts/citations remain. The
existing real API/Postgres guide browser test must run with the guard configured; without it the
imported guide is expected to fail closed while legacy no-guide products remain available.

## Runtime configuration

Public projection uses `PUBLIC_NAME_GUARD_PATTERNS` or `PUBLIC_NAME_GUARD_FILE` first. When neither
is set, `~/.config/x-nurse/public-name-guard` is used if present; only when that dedicated file is
absent does the loader fall back to the generic `NAME_GUARD_PATTERNS`/`NAME_GUARD_FILE` contract.
An explicitly empty or missing public configuration fails closed. Pattern values stay in protected
host configuration and are never committed or logged.
