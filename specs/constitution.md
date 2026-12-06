# x-nurse Constitution

- **Status:** Approved by Eduardo Almeida on 2026-12-06

These principles govern every spec, plan, task and line of code. A change that violates
one must either be rejected or amend this document first, through its own reviewed change.

## I. Spec first

No behavior is implemented without an `Approved` spec under `specs/features/`. Bug fixes
that restore specified behavior may cite the existing spec; fixes that change behavior
require a spec update.

## II. The spec is the source of truth

Spec, plan, tasks and code must agree. When they diverge, stop and reconcile the spec
first. Implement exactly what the spec asks for: no unrequested features, no speculative
extension points.

## III. Testable requirements

Every functional requirement has acceptance criteria written as observable
Given/When/Then statements. Every acceptance criterion is covered by at least one
automated test that fails without the implementation.

## IV. Traceability

Requirement IDs (`FR`, `NFR`, `AC`) flow from spec → plan → tasks → tests → commits.
Tasks and pull requests name the IDs they satisfy.

## V. Explicit uncertainty

Unknowns are written as `[NEEDS CLARIFICATION: …]` and resolved by the owner before the
spec is approved. Agents never fill gaps with assumptions silently.

## VI. Health data is sensitive

The domain handles personal health and medication data. Every spec that stores, shows or
transmits such data states who can see it, how it is protected at rest and in transit,
and how it is deleted. The product organizes and records; it does not prescribe or give
medical advice, and specs must not require it to.

## VII. Simplicity

Prefer the smallest design that satisfies the spec. Extra layers, services, or
configuration need a recorded decision in `specs/decisions/` explaining why.

## VIII. Decisions are recorded

Architecture choices, rejected alternatives and trade-offs are written as decision records
using `_templates/decision.md`. Accepted decisions are not edited in substance; they are
superseded by a new record.

## IX. Public artifacts stay neutral

Specs and every other versioned artifact describe x-nurse on its own terms. Competitive or
external reference products are never named; describe ideas generically (for example,
"reference app" or "market benchmark").

## X. Project tasks live in Linear

The source of truth for the project's tasks is the Linear team x-nurse, key `XNU`:
<https://linear.app/jumentix/team/XNU/>.

A feature's `tasks.md` only breaks that spec's requirements into verifiable work. It is not
the project backlog. When Linear and a local list disagree about which work the project is
doing, Linear wins. Specs remain the source of truth for behavior.

## XI. Code standard and security

Outside React components, all code is object-oriented and follows SOLID: classes with a
single responsibility and dependencies injected through the constructor. Interfaces exist
at the ports of the hexagonal architecture; layering is checked by an automated test.

Every change follows OWASP recommendations where they apply. OWASP ASVS 4.0 level 2 is the
security checklist and the OWASP Top 10 is the minimum. Decision 0005 records the details.

## Amendments

| Date | Change | Approved by |
| --- | --- | --- |
| 2026-11-28 | Initial version, drafted by the assistant | Eduardo Almeida, 2026-12-06 (XNU-8) |
| 2026-12-06 | Principle X: Linear team XNU is the source of truth for project tasks | Eduardo Almeida |
| 2026-12-06 | Principle XI: object-oriented, SOLID code outside React components and OWASP ASVS level 2 | Eduardo Almeida |
| 2026-12-06 | Whole constitution approved, with principles X and XI (XNU-8) | Eduardo Almeida |
