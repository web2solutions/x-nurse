# 0080: Local customer-lake custody and erasure

- **Status:** Proposed
- **Date:** 2026-12-29
- **Deciders:** Proposed by Codex for the successor implementing approved 034/FR-012–014
- **Related specs:** 034-catalog-data-lake; decision 0053

## Context

Spec 034 reads health only from the local product database on the Mac. The proposed exporter and x-extract #7 create aggregate customer envelopes. Removing a member from a SQL view does not erase prior files. The existing immutable catalog runs must remain unchanged, and collectors must remain independent of any private writer lock.

## Decision

This is an unfinished implementation proposal saved for handoff. No custody runtime, database binding, Go protocol or erasure proof has been implemented. The successor must resolve the findings in the handoff before accepting this design.

Private export requires an explicit `LAKE_CUSTOMER_ROOT`, shared by the local API, product exporter and private x-extract operations. It is outside the catalog lake and its supported backup. A private authority records an identity, generation and blocked state. A singleton binding in the product database ties that database to the authority; it contains no health data and is never a catalog export family. The configured local API establishes the binding. An exporter refuses private rows when the binding or authority does not match. An API without the matching custody cannot complete withdrawal or deletion for a bound database. An unbound deployment keeps the existing opt-in screen but cannot materialize private rows.

All private operations acquire an exclusive directory lease before taking a SQL snapshot or reading an envelope. Catalog collection and catalog-only exports do not acquire this lease. The product export writes private envelopes only in `ROOT/exports/export-*/customer.sealed`; Go copies only to `ROOT/customer-zone/<catalog-hash>.sealed`. Each export carries an identity, generation and ciphertext checksum receipt. Go validates the current authority and the complete receipt while holding the same lease. Old, unregistered, out-of-root and symlinked inputs are refused. It holds no product database credential.

Withdrawal, member deletion and account/group deletion first advance and block the private generation, then remove every managed aggregate envelope. Coarse erasure deliberately drops other consenting members' cached copies; a later fresh export can restore those rows. The database mutation commits under that lease. Only successful removal and commit release the blocked generation for fresh exports. An unlink failure, process interruption or uncertain commit leaves the authority blocked, and no private operation recreates a missing authority as a recovery shortcut. A retry performs erasure again. Operator repair purges all managed private files before allowing a fresh database snapshot; it never restores an old private generation.

The supported lake backup and restore contain catalog manifests and catalog artifacts only. They never contain the private authority, receipts, customer envelopes or demo envelopes. Existing unregistered private exports must be removed through an explicit legacy inventory before enabling the new custody; they cannot be ingested as new inputs. Validation uses synthetic local members only. No live member export or training is authorized by this integration.

## Consequences

The local API can confirm physical erasure without a remote dependency or a new lake service. A private operation can fail closed while catalog collection continues. Filesystem and database failures require a visible failed request and a retry or operator repair; they cannot produce a successful withdrawal receipt. The singleton binding prevents silently disabling custody by omitting an environment variable.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Remove only the SQL projection | Historical envelopes remain |
| Rewrite immutable catalog runs | Mixes member lifecycle with public catalog history |
| Let Go inspect product consent tables | Violates decision 0053's credential boundary |
| Coordinate a remote server with an offline Mac | Hosted health copying is outside spec 034 |
| Decrypt each aggregate to remove one member | Adds health exposure and complexity; coarse cache erasure satisfies the approved retention contract |
