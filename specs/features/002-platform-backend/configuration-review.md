# Configuration review

Reviewed 2026-11-29 against spec 002 NFR-003 and decision 0002.

- The database is Supabase Postgres in the eastern United States.
- Files stay in the same region.
- There is no São Paulo database and no preview environment.
- The running environments are local and production.
- Health data is handled under United States law for patient health data.
- The master key for health fields stays in the host secret store, not in the database.

No production project has been created in this repository yet. This review records the decision the pipeline must follow when that project is created.
