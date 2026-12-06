---
name: nodejs-best-practices
description: >-
  Apply Node.js best practices for this repository's API and jobs: startup,
  async failures, configuration, and process lifetime. Use when writing,
  editing, or reviewing Node.js server code, adapters, seed commands, or
  process setup in apps/api.
---

# Node.js best practices

`apps/api` is the driving HTTP adapter around the hexagonal core. Routes are `/v1/app`, `/v1/admin`, `/v1/public`, and `/v1/jobs`. Node code outside a React view is a class. Secrets and I/O stay in adapters. OWASP ASVS 4.0.3 Level 2 (`specs/security/asvs-l2.md`) wins if this skill conflicts with it.

## Rules

- Validate environment at startup. A missing required secret aborts before the process listens or the function serves. Do not fall back to an empty secret.
- Read configuration once, through a class. Do not call `process.env` from a use case or from domain code.
- Do not log passwords, password hashes, session cookies, raw authorization headers, encryption keys, or catalog import credentials.
- `await` every promise on the request path. An unhandled rejection fails the request. Do not swallow it.
- Put timeouts on outbound HTTP, database, and mail calls. A hung provider must not pin the request.
- Do not block the event loop with synchronous crypto over large payloads, a large `JSON.parse` of untrusted bulk, or a busy loop.
- On the long-running server, close the listener and pools on `SIGTERM` and `SIGINT`: stop accepting, finish in-flight work, then exit. A serverless invocation must not keep process-local state as the source of truth.
- Dependency versions come from the lockfile. Do not add a package for a function the standard library already has.
- Client-supplied file paths stay inside the configured directory. Reject `..` and absolute paths.
- Return a typed refusal from the use case. The HTTP adapter maps it to a status and a safe body. Do not throw a generic `Error` across the port when the caller must distinguish the case.
- Seed and test accounts take passwords from the environment or generate them at seed time. Never commit a password.
- Set security headers on responses. Do not reflect untrusted input into a header.

## Checks before finishing

- A failed dependency prevents listen, or the use case refuses without pretending the side effect happened.
- Logs and responses from the change contain no secret field.
- The new I/O sits in an adapter class, not in the core.
