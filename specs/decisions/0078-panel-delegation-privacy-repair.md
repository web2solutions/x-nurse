# 0078: Repair retained Data delegation paths without losing evidence identity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Codex, implementing the owner's approved security and investigation requirements
- **Related specs:** 040-server-panel, AC-015.1, AC-019.2, NFR-004

## Context

The isolated Data viewer uses a session-owned, process-local delegation capability
in its path. Logging that path verbatim retained a credential segment in requests
and derived problem evidence. A panel restart invalidates its capabilities, but
does not remove the segment from retained records. Replacing every historical
segment with the same text would merge distinct ticket keys or break the links
between tickets, observations, aggregate members and matching requests.

The correction must preserve request retention, issue identities, verification
clocks and historical evidence. It must not create another raw recovery copy while
repairing existing credential-bearing records. Production operations remain outside
this delivery.

## Decision

Normalize recognized Data capability segments before either nginx access log is
written, without changing the actual request URI or routing. The shared narrative
redactor also removes these segments before truncation, export or provider output.

For existing structured records, use a deterministic, non-credential surrogate:
an underscore followed by the first 47 hexadecimal characters of the capability's
SHA-256 digest. Its 48-character length preserves existing bounds; the underscore
prevents it from being accepted as a hexadecimal capability. This is a stable
identifier, not an authentication mechanism. Apply it consistently to request
paths, ticket identities, observations, nested member references and evidence
targets. Preserve unrelated public asset paths.

A startup coordinator preflights every affected reference, then repairs these
existing values in one versioned SQLite transaction before serving them or making
a generic schema recovery snapshot. Conflicting identities, malformed retained
structures or a write failure abort the complete transaction. No request, issue,
clock or observation is deleted or merged. Repeating the repair is a no-op.

This is a data-only privacy repair; it adds no schema shape. Existing schema
migrations still require their verified recovery backups. Those backups run after
the atomic privacy repair and therefore do not create a new raw credential copy.

## Consequences

Historical evidence remains addressable without retaining a usable capability
segment in current structured records. Regression proof must include distinct old
capabilities on the same route, all referenced identities and clocks, more than
one batch, failure rollback and restart idempotence. Actual browser and nginx proof
must retain working Data access and its read-only and session restrictions.

This decision does not claim physical erasure from old private files, SQLite
recovery material, log rotations or previously sent provider content. Existing
production material and capability invalidation at an explicitly authorized
rollout remain tracked by XNU-545, coordinated with XNU-500. No production file is
rewritten and no deployment is authorized by this decision.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Restart and redact output only | Leaves the original credential segments in structured persistence. |
| Replace every historical key with one redacted path | Collides distinct identities and can orphan observations or merge issues. |
| Hash complete keys without preserving their structure | Loses the existing family and evidence semantics. |
| Take a new raw backup before this data repair | Duplicates the material being removed; the all-or-nothing DML transaction provides rollback without changing the schema-backup requirement. |
| Rewrite or delete production logs immediately | Production changes are suspended and required retained evidence must be preserved. XNU-545 owns the authorized remediation. |
