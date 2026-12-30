# 0084: Local customer-lake custody and erasure

- **Status:** Accepted
- **Date:** 2026-12-30
- **Deciders:** Kimi, implementing approved 034/FR-012–014 with the fail-closed default required by AGENTS.md section 7
- **Related specs:** 034-catalog-data-lake; decisions 0053 and 0081

## Context

Spec 034 reads customer health only from the local product database on the owner's Mac. The product exporter writes an aggregate `customer.sealed`, and x-extract copies that envelope into `customer-zone`. Removing a member from the SQL projection does not remove either historical file. Catalog runs remain immutable, public collectors must not share a private writer lock, and x-extract must never receive product database credentials.

The earlier PR 344 head was not merged or released. Private materialization therefore starts with a new managed root; arbitrary historical paths are not accepted as current inputs.

## Decision

`LAKE_CUSTOMER_ROOT` is an absolute local path shared by the local API, product exporter and x-extract private-copy operation. It is separate from the catalog store and from supported catalog backup and restore roots. Private envelopes live only in `ROOT/exports/export-*/customer.sealed` and `ROOT/customer-zone/<catalog-hash>.sealed`.

The root has a private authority with a random identity, a random generation and a blocked flag. A singleton `lake_customer_custody` row binds the product database to that identity and contains no health data. A configured API establishes the binding when consent is saved. A consent that is older than the custody is bound at the next save of that profile, because the form sends the consent only when it changes; a custody that is busy, blocked, or out of reach does not refuse that save. The server journal keeps the error that the save hides, and the exporter goes on refusing until a later save binds. The exporter refuses private rows when the binding or authority is missing, different or blocked. An API without the matching root cannot complete withdrawal or deletion for a bound database; an unbound database keeps the existing SQL-only lifecycle.

Every private operation takes the exclusive `ROOT/.lease` directory before reading a consent snapshot or private envelope and holds it through file publication or erasure and database commit. Catalog-only exports and public collectors do not take this lease. A lease left by an interruption is not broken automatically.

Each export has a `customer-receipt.json` containing the authority identity, generation and ciphertext SHA-256. x-extract validates the current authority and complete receipt under the same lease before copying. It refuses missing, stale, blocked, out-of-root, symlinked and non-regular inputs and never opens the product database. The copy finishes by rename.

Withdrawal, member deletion and account deletion first advance and block the generation, then remove every managed export and customer-zone aggregate. This deliberately removes other consenting members' cached copies too; their source rows stay in Postgres and only a fresh export can materialize them again. No plaintext is opened and no other member's data is printed. The database mutation commits under the lease. Only successful file removal and commit unblock the new generation. A committed transaction that verifies the requested member or account is already absent is a successful idempotent erasure; an account-close conflict that refuses a stale ownership plan is not, unless the account is gone from every group, which another request erased. An account that moved to another group still exists, so its conflict stays blocked. Failure, interruption or an uncertain commit leaves the authority blocked. A retry repeats erasure; missing authority is never recreated as recovery.

Erasure validates fixed roots and exact filenames, rejects symlinks and unexpected entries, and never recursively deletes an arbitrary directory. Catalog JSONL, manifests and demo envelopes stay unchanged. Catalog-only backup and restore contain neither the private root nor its authority, receipts or envelopes.

## Consequences

The local API can confirm physical erasure without a remote service. A failed or interrupted private operation fails closed while public catalog work continues. Other consenting members may need a fresh export after one member withdraws. A stale lease or blocked authority requires an explicit retry or operator repair rather than silent recovery. The fixed managed root prevents omission of an environment variable from silently disabling custody after a database is bound.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Remove only the SQL projection | Historical export and customer-zone envelopes survive |
| Rewrite one member inside each aggregate | Opens other members' health ciphertext and complicates immutable-run receipts |
| Rewrite catalog runs | Mixes private lifecycle with public catalog history |
| Let x-extract inspect consent tables | Violates decision 0053's credential boundary |
| Delete arbitrary discovered paths | Risks catalog loss and path traversal |
| Automatically break a stale lease or recreate authority | Can publish stale private data after an uncertain interruption |
