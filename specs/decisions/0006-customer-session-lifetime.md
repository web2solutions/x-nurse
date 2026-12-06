# 0006: Customer session lifetime

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma

## Context

Decision 0005 adopts OWASP ASVS 4.0.3 Level 2. Requirement 3.3.2 at Level 2 asks for
re-authentication within 12 hours of use or after 30 minutes idle. Customers confirm doses
several times a day from an installed web app, often on a phone. Signing in again twice a day
would push people to weaker passwords or to stop recording doses, which harms the product's
purpose. Operators are a different case and already sign in again after 30 minutes idle
(003/FR-002).

## Decision

A customer renewal lasts at most 30 days from sign-in and ends after 7 days without use
(002/FR-030). This is a recorded deviation from ASVS 3.3.2 at Level 2, accepted by the owner.

The following controls reduce the risk that a stolen renewal credential is abused:

- the renewal credential is only in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie, and every
  renewal replaces it; reuse ends every session of that sign-in (002/FR-026);
- sensitive changes, data export, and deletion require the password again (002/FR-029);
- the person sees active sessions and ends them; a credential change ends the others
  (002/FR-030);
- renewal reuse alerts the owner (002/FR-032);
- the e-mail notice after credential changes warns the person (002/FR-028).

## Consequences

- Customers stay signed in on their own devices for up to 30 days.
- A renewal credential copied from a device works until it is used by the real client, the
  person ends the session, or the limits above are reached.
- Operator sessions keep the Level 2 limits.

## Alternatives considered

- **Strict Level 2 (12 hours or 30 minutes idle):** rejected because frequent sign-in on the phone
  would make dose recording worse.
- **No absolute limit:** rejected because a stolen credential would never expire while in use.
