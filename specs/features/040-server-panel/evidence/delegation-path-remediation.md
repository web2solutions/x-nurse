# Data delegation path remediation

040/AC-015.1 and NFR-004 apply to the opaque `/dados/` capability as well as conventional
passwords and API keys. Possession of a valid delegation URL grants the delegated, restricted
pg-view access while its owning panel session remains open. It does not require the request's
panel cookie. The existing approved opaque-origin sandbox and PostgreSQL permissions remain
unchanged.

The shared narrative redactor removes the recognized 48-hex capability segment before
truncation, export or public issue content. Legacy evidence paths instead retain their distinct
lineage through a deterministic, invalid bearer: an underscore followed by the first 47 hex
characters of SHA-256 of the capability. The segment remains 48 characters long and cannot match
DataTool's bearer grammar. The mapping is idempotent and preserves the host, prefix and suffix.
Request ingestion classifies the original request, then persists this safe evidence path. Its
request identifier, immutable classification, count and snapshot boundary are preserved.
Defensive request and fault projections use the same mapping, as do exact path/search filters.
Origin/event narrative text uses ordinary redaction instead.

The versioned privacy repair runs one atomic data-only SQLite transaction before any schema
migration backup. Request/origin/event text is processed in batches of at most 250 records.
Legacy ticket primary keys, observation references, body keys, aggregate membership and target
paths use the same deterministic mapping, with collision and malformed-evidence preflight.
Issue IDs, observations, verification clocks and retained links survive. A failure rolls all
request/ticket/reference/version writes back and prevents startup from serving partial state.
No row is deleted or merged. This narrowly approved data-only scrub creates no raw credential
backup, because doing so would copy the defect; subsequent DDL/schema migrations retain their
ordinary private backup requirement. See decision 0078.

nginx uses a separate log-only path variable for both access formats. It redacts the recognized
delegation segment while preserving its suffix. The original request URI, routing, classification
signals and public asset hashes remain unchanged. Named log-map captures are unique to prevent
another nginx map from overwriting them.
The matcher is bounded to the literal 48-hex delegation segment, including both hexadecimal
letter cases, at a bare path, trailing slash or suffix, with query arguments omitted as before.
It does not introduce percent decoding or change DataTool's rejection of encoded paths.

## Existing deployments and artifacts

This code change does not rewrite production files or operate production services. Previously
written raw source logs, private schema backups and any already-sent provider content require
the separately coordinated production remediation. Keep those artifacts private; do not copy
them into screenshots, CI receipts, issue descriptions or shared exports. Restarting the panel
during the authorized setup/apply invalidates every in-memory delegation; creating a replacement
delegation invalidates the former delegation of that same owning session. An expired owning
session or process restart also invalidates it. No independent capability lifetime is claimed.

The repair does not claim physical erasure of old host logs, rollback/WAL remnants, private
copies or provider history. Those pre-fix artifacts remain the separately coordinated XNU-545
production remediation. No production operation is part of the local proof or code delivery.

All affected screenshots must be regenerated from the real disposable lab after its panel
restart and SQLite migration. Do not edit screenshots to hide the defect. Verify Access at
desktop and mobile widths, fault summaries, log views, retained details and exports, then
capture the corrected interface. Report only counts/booleans for credential scans; never print
capability values.

## Regression evidence

`server-panel-delegation-path.test.ts` covers redaction before truncation, public issue text,
nginx parsing, direct ingestion, SQLite backfill, immutable IDs/classification/snapshot counts,
normalized filters, legacy recovery matching and defensive read projection. It also covers 601
rows across repair batches, disk close/reopen, no newly created raw backup and injected mid-write
failure across the request/ticket/observation/version boundary. The companion legacy ticket test
covers malformed JSON, collisions, aggregate references, retained links and preserved clocks.
The unit tests use generated synthetic capabilities and do not launch a browser.

`delegation-path-drill.sh` runs real nginx with both access formats, verifies the actual routed
URI is unchanged, confirms public asset hashes remain intact, and fails if a Data capability or
query secret survives either access format. Lowercase and uppercase samples each exercise the
bare path, trailing slash, suffix and query cases, alongside unchanged public asset hashes.
`request-path-drill.sh` remains the independent
original-public-asset routing/classification regression. Real browser evidence remains required
before the UI acceptance criteria are closed.

## Existing laboratory repair and actual recapture

The retained disposable laboratory contained 1,001,259 requests before the repair,
including 654 recognized raw delegation paths. Applying the corrected setup and
restarting both the panel and agent preserved the request count and its minimum
and maximum IDs; the raw-path count became zero. A read-only scan of text columns
across all 19 application SQLite tables found zero recognized raw capability
paths. This measures structured records, not physical erasure from old files.

Twenty new real browser captures passed at 1440 px and 390 px. Each capture was
checked for visible raw capabilities, complete-frame WCAG 2.1 AA violations and
page-level horizontal overflow before it was saved. The Server captures also
required actual populated service and process tables. No pixels were edited.

This targeted laboratory evidence does not replace the complete fresh mandatory
runner, the product's real-PostgreSQL CI suite or the separately authorized
production remediation in XNU-545.
