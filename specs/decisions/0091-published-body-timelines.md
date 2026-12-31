# 0091: Published body timelines belong to the catalog guide

- **Status:** Accepted for the owner-authorized local implementation
- **Date:** 2026-12-31
- **Related:** 005/FR-038–049, FR-056 and FR-058–063, XNU-552; 0090

## Context

The owner requires a different bodily evolution for each peptide and its own chronology.
The current renderer has reviewed composition, hair and pose corrections, but selecting a
published effect does not yet change it. A name/category lookup in the component would hide
scientific associations in runtime code and risk carrying a prior compound's effect forward.

## Decision

Curate an explicit body timeline in the existing guide insights JSONB. Retain exact compound,
source, route, population, review disposition, independent channels and authored frames.
Validate the public shape at the contracts boundary and omit withheld/private review fields.
Carry the result through the existing real API and published-reading route. Use a separate
presentation class for reversible frame interpolation and a typed same-origin renderer command.
The renderer maps qualitative feature states to visual references, never efficacy scores to
body measurements. Pose and effect clocks remain independent. No new database table is needed.

## Consequences and mitigation

The source review is explicit data work: a seed patch changes only the owned insights key,
backs up the old value, reconciles the live catalog and never patches a hosted database.
Unreviewed or absent associations keep the neutral person and published reading; they are not
counted as completed coverage. Untimed findings remain untimed and retain their original context.
Published treatment spans and qualitative render interpolation remain distinct. Every new
surface feature is visually reviewed across the preserved five-pose/composition correction
runtime. The immutable V39 checkpoint and current viewport tests prevent regression.
