# Retained request volume read

Requirements: 040/AC-009.3, NFR-001, T-011 and T-024; XNU-533 and XNU-539.

The isolated Linux laboratory `xnurse-drill-22039-server` ran Bun 1.4.5 and the
actual panel SQLite database. The test-only fixture inserted 1,000,001 requests
dated 100 days earlier, in addition to 250 equal-time pagination records and an
exclusive-end boundary record. Fixture insertion took 1,980.4 ms.

The current `Requests.find()` implementation then queried the 180-day interval
with the `/volume-proof/` text filter. It returned 100 first-page rows and a total
of 1,000,001 in **367.1 ms**. The read adapter refused every firewall action.
No production database, PostgreSQL product table or external service was changed.

This measurement proves the retained SQLite volume and query budget in the
laboratory. It does not by itself prove browser pagination, screen rendering,
five-page resource cost or final CI. Those remain covered by the expanded panel
drill and must pass before their acceptance criteria are closed.
