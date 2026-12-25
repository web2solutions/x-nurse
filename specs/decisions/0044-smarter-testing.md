# 0044: CircleCI Smarter Testing

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida
- **Related specs:** 027-smarter-testing, 024-faster-complete-verification, 010-development-toolchain

## Context

The owner asked to set up CircleCI Smarter Testing. Spec 024 already splits coverage
across two workers inside a three-node verification job, and splits the main browser
suite across four isolated executors with the legacy timing split. The default detected
suites would drop coverage flags, browser wrappers, and legal ordering. Credit-charged
capabilities would skip cases on feature branches and would conflict with the 99% gate.

## Decision

Use named suites in `.circleci/test-suites.yml` that wrap the current unit and browser
commands. Enable only the free capabilities. Keep the spec 024 topology: two coverage
shards, static checks on the third verification node, four main browser slices, isolated
suites, legal acceptance in the fan-in, and the required status names. Hide the mixed
verification parallelism from the test-suite runner so it cannot assign unit files to
the static-checks node. Keep the 024 shard receipts for the 99% combine.

## Consequences

A failed browser rerun repeats the full saved slice, as decision 0045 records, so the
lane receipt stays complete. Unit coverage reruns stay full-shard. Results appear on
the Tests tab. The 99% gate, case inventory, and isolated Postgres proof stay.
Feature-branch CI still runs every case.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Use the detected default suites | They omit coverage flags, browser wrappers, and legal exclusion |
| Enable test impact analysis | Feature branches would skip cases and the 99% gate needs the full unit run |
| Let the test-suite runner split the three-node verification job | Node 2 does not run coverage |
| Replace 024 shards with a two-node coverage job in this change | Larger topology change than the owner asked for |
