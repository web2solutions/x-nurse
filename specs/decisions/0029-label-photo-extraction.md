# 0029: Label-photo extraction runs behind a server-side reader port

- **Status:** Accepted <!-- Proposed | Accepted | Superseded by NNNN -->
- **Date:** 2026-12-17
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-mvp-domain, 002-platform-backend

## Context

001/FR-027 is approved: the person sends a label photo, the system warns if the image
looks poor and still lets them send it, and the response proposes the item fields
(name, type, quantity, unit, form, already reconstituted) with a low-confidence
indication. The form saves only after confirmation (NFR-004). The free-text half of
the proposal flow is implemented (XNU-192); the photo half is the open AC-027.1 gap
(001/T-018 stays open, XNU-196).

The codebase has no OCR and no vision model. The text proposal is deliberately
in-process with no outbound model (002/T-021, FR-014). Plan 001 §6 states that the
client sends no health data to an outside model, and a vial label is health-adjacent
data. The choice of extraction backend is an architecture decision the approved spec
does not make. The owner accepted this decision on 2026-12-17 by merging PR #212
(XNU-196), which recorded it as Proposed together with plan 001 §11.

## Decision

Label-photo extraction runs behind a server-side `LabelReaderPort` in the application
layer, next to the in-process text interpreter. The API container holds the only
adapter; the client never calls a model.

- Only the label image bytes leave the server, only at proposal time, only through
  this adapter. Profile fields, lab files, progress photos, and diary content never
  go to an outside model. This amends plan 001 §6 accordingly.
- The default adapter is a managed vision model on a no-training API tier, configured
  by environment (endpoint and credentials), so the provider stays replaceable.
  An in-process OCR adapter behind the same port is the documented reversal if the
  owner prefers that no bytes leave at all.
- If no adapter is configured, the proposal endpoint fails closed with an
  unavailable error. A fabricated or hardcoded proposal is never returned
  (constitution: no fake implementations).
- The poor-image warning and the low-confidence indication are computed in-process
  and always reach the form, independent of the adapter.
- Nothing is stored: the proposal exists only in the response, the confirmed fields
  create the inventory item through the existing use case, and NFR-004 stays literal
  — the same shape the free-text half proved in XNU-192.

## Consequences

- Plan 001 §6 changes: the server may send a label image to the extraction model;
  the client still sends no health data anywhere.
- One route gains an environment-configured external dependency; the port keeps the
  domain code independent of the provider.
- The e2e for AC-027.1 drives the real screen against the real API on real Postgres
  with a test adapter configured at the port for the outbound call, the same
  substitution pattern the suite already uses for other ports.
- The 99% line gate and the e2e suite stay the merge gates; the adapter contract is
  unit-tested for the field mapping, the warnings, and the fail-closed path.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Client-side extraction call | Model credentials and health-adjacent bytes on the device; every client becomes an integration point. |
| In-process OCR library as the default | No bytes leave, but native dependency weight and label accuracy risk on the extraction the spec makes a Must; kept as the documented reversal adapter behind the same port. |
| Rule-based parsing of the image bytes | There is no text layer to parse in a photo; a canned mapping of bytes to fields would be a fake (constitution section 9). |
| Descope FR-027 | The spec is approved with Must weight; descoping is the owner's call, not a default. |
