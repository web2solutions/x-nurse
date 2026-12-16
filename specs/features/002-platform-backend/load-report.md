# Load report

Spec 002 NFR-004: common reads answer within 300 ms at p95, and confirming a dose answers within 500 ms.

The check is `packages/domain/src/load.test.ts`. It times 200 local-day reads and 200 dose confirmations in process. The suite fails when either p95 is over its budget.

This is the in-process budget on the fixture calls, not a measurement against a deployed server. A deployed run replaces this report after production exists.
