# Public runtime reference — 2026-12-09

These are captures of the implemented public site, not replacement mockups or a new
approval gate. The owner can exercise the same runtime at <http://127.0.0.1:3310>.
The local API at port 8808 reads the existing populated Postgres catalog at port 54340.
No source import, reseed or production-data edit was performed for these captures.

`manifest.json` records the exact source commit, route, width and interaction state.
The reference covers home, the populated peptide catalog, the full DSIP guide,
calculators, terms, privacy and the existing coming-soon page at 1440, 1024 and 390 pixels.
Additional DSIP views show a real coordinate measurement, a changed concentration input
and question search. The calculated model has 108 atoms and 109 bonds; its geometry
comes from the persisted guide, rather than an illustration or a runtime fixture.

The capture pass verifies HTTP 200, no horizontal document overflow and no browser
JavaScript error. It supplements the acceptance suites, which drive the real screen,
API and isolated Postgres and verify publication, controls, persistence and recovery.
Screenshots alone are not acceptance proof.

Private publisher aliases belong to the runtime public-copy guard configuration. They
must not be added to versioned source or substituted for the repository-history guard.
The API accepts `PUBLIC_NAME_GUARD_PATTERNS` or `PUBLIC_NAME_GUARD_FILE`; its dedicated
default file is `~/.config/x-nurse/public-name-guard`. Explicit public configuration takes
priority over generic overrides; an explicit empty or missing public configuration fails
closed. Tests cover this precedence. The existing git-history list and CI secret remain intact.
The final populated preview was scanned through all public product responses with its
complete protected runtime list; the original database content was preserved.
