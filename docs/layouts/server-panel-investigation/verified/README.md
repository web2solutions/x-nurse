# Verified laboratory renders

These twenty images are actual browser renders of the isolated panel laboratory,
not production screenshots or a replacement for the running product. The panel,
nginx, authentication, agent, SQLite, PostgreSQL, Redis and system services are
real. Product HTTP endpoints and external provider responses are labelled
laboratory fixtures. The CPU-history and retained-request fixtures deliberately
exercise large histories and unequal timestamps; they are not production measures.

Only application screens are retained here. Password, phone-pairing, account,
invitation-link and failure captures are excluded. The images preserve each page
from its top, including navigation. The full-page Access capture deliberately
contains one complete page of one hundred request records.

The 2026-12-29 recapture uses runtime source `14ebb22b` after the complete local
laboratory passed. It includes the merged program/cache memory and global source
states, and follows the Data-path privacy repair. The capture waits for the first
valid global availability reading instead of preserving a transient restart gap.
[The image manifest](manifest.json) records source, checks and file hashes. Both panel processes
were restarted, invalidating earlier laboratory capabilities. All twenty captures
passed visible-text capability checks, complete-frame accessibility scans and
page-width checks. The Server captures include actual readable service and process
tables as well as both logical CPUs. No pixels were generated or edited.

| Screen | Desktop (1440 px) | Phone (390 px) |
| --- | --- | --- |
| Overview | [View](geral-1440.png) | [View](geral-390.png) |
| Problems | [View](problemas-1440.png) | [View](problemas-390.png) |
| Access | [View](acessos-1440.png) | [View](acessos-390.png) |
| Logs | [View](logs-1440.png) | [View](logs-390.png) |
| Server | [View](servidor-1440.png) | [View](servidor-390.png) |
| PostgreSQL | [View](postgresql-1440.png) | [View](postgresql-390.png) |
| Data | [View](dados-1440.png) | [View](dados-390.png) |
| nginx | [View](nginx-1440.png) | [View](nginx-390.png) |
| Release | [View](deploy-1440.png) | [View](deploy-390.png) |
| Load and CI | [View](carga-1440.png) | [View](carga-390.png) |

The panel viewport scans passed WCAG 2.1 AA automated checks at both widths with
no page-level horizontal overflow. A separate complete scan also passed inside the opaque Data iframe at both
widths, including real forward/back pagination and adapter isolation checks. The
mandatory final suite no longer excludes that iframe. See the requirement receipts under
[`specs/features/040-server-panel/evidence`](../../../../specs/features/040-server-panel/evidence/).
The complete fresh local runner passed on `14ebb22b`. Provider acceptance still
requires the narrow source-guard correction and a fresh exact-commit three-gate
CI result with independent review. These images alone close no pending gate.
