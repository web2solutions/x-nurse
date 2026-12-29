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
and how it is deleted. The product organizes, records, and helps the person control
published collaterals. The signed-in platform may suggest a prescription to the member.
A Coach may suggest a prescription to a client who consented. A credentialed professional
with access in force may suggest a prescription to that member. A suggestion is not an
acceptance. Only the member accepts. A public page does not address a visitor with a
personal dose. A cited range becomes one suggested dose only by the rule of the
prescription spec, and the published range stays visible.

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

## XII. Local tests run on PGlite

Local test runs, by a developer or an agent, use PGlite, an in-process PostgreSQL
engine, for unit and integration suites. The shared Postgres container is reserved
for CI/CD: continuous integration runs every gate, including the end-to-end tests,
against real Postgres, and green CI stays the merge gate. A branch runs the browser
jobs of what it changes, and `dev` runs every gate before production. Local end-to-end runs
prefer PGlite where the harness supports it; otherwise they use isolated ports on
the shared container. PGlite is a real PostgreSQL engine, not a fake or a stub;
this principle changes where local runs execute, never what the product proves.

The reasons are speed, isolation, and an end to shared-database flakes and
collisions recorded when several agents tested against one container, such as the
`auth_attempts` sign-in-limit flake and the `food_source_ids_pkey` collision.

## XIII. One coach, four roles

X-Coach is one coach. Technology carries, to a person who cannot pay several
professionals at the same time, the work of four roles: nutrition, personal
training, harm containment, and high-performance coaching. The phrase "x-pecial
coach" names that idea. It is not a second public name. The visible wordmark stays
X-Coach, as decision 0017 records it.

Each role works from the published record and from what the person logged.
Nutrition is the food record, the diary, and targets from the person's own numbers.
Personal training is the person's routines, sessions, and history. Harm containment
is the handling, risk, and regulatory status the catalog publishes. High-performance
coaching is the published programs and the person's own progression.

The coach gives access to that information. Withholding it leaves the person being
coached to face the risk without the record. The customer area is only for a person
aged 21 or older. Age verification is mandatory there, and AI identifies that age.
Decision 0023 records the four roles. Decision 0024 records access and the age gate.

## Amendments

| Date | Change | Approved by |
| --- | --- | --- |
| 2026-11-28 | Initial version, drafted by the assistant | Eduardo Almeida, 2026-12-06 (XNU-8) |
| 2026-12-06 | Principle X: Linear team XNU is the source of truth for project tasks | Eduardo Almeida |
| 2026-12-06 | Principle XI: object-oriented, SOLID code outside React components and OWASP ASVS level 2 | Eduardo Almeida |
| 2026-12-06 | Whole constitution approved, with principles X and XI (XNU-8) | Eduardo Almeida |
| 2026-12-08 | Principle XII: local test runs use PGlite; CI/CD keeps the real-Postgres gate | Eduardo Almeida |
| 2026-12-13 | Principle XIII: one coach for nutrition, training, harm containment, and high performance | Eduardo Almeida |
| 2026-12-13 | Principle XIII: give the information; the customer area is 21 or older, identified by AI | Eduardo Almeida |
| 2026-12-19 | Principle VI: the product helps control published collaterals and still does not turn a cited range into a personal dose | Eduardo Almeida, 2026-12-21 |
| 2026-12-22 | Principle VI: the platform, a Coach, and a credentialed professional may suggest a prescription; only the member accepts; health data stays protected | Eduardo Almeida |
| 2026-12-29 | Principle XII: a branch tests what it changes; every gate runs on `dev` before production (decision 0081) | Eduardo Almeida |
