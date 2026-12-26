# Configuration review

Reviewed 2026-11-29 against spec 002 NFR-003 and decision 0002.

- The database is Supabase Postgres in the eastern United States.
- Files stay in the same region.
- There is no São Paulo database and no preview environment.
- The running environments are local and production.
- Health data is handled under United States law for patient health data.
- The master key for health fields stays in the host secret store, not in the database.

At the time of the initial review the production project had yet to be provisioned.

## Read-only review on 2026-12-26 • XNU-228 and XNU-43

The original plan above predates provisioning. Production aliases for the customer
app, backoffice and API point to deployments of `b7cc5ad6`. Deployment metadata
lists `iad1`. This identifies compute placement only. Verify the actual database
and object storage regions independently before accepting NFR-003.

The API hosting configuration marks DATABASE_URL, ACCESS_TOKEN_SECRET,
OPERATOR_SECRET_KEY, HEALTH_FIELD_KEYS and JOB_SECRET sensitive in production
and preview. Scope metadata alone cannot establish role separation, rotation,
effective access or the deployed account inventory. No values are recorded here.
The backoffice preview login setting includes production scope, so both built
clients must ignore it in production (006/AC-023.3).

Prior public checks of the sign-in pages and API health endpoint returned HTTP 402
DEPLOYMENT_DISABLED at 15:31 UTC. Track service restoration under XNU-364.
Automatic deployment and Supabase changes are suspended by the owner. Keep
hosted verification separate from local checks and repeat it after resumption.
