# 0009: Production mail through Gmail SMTP

- **Status:** Proposed <!-- owner confirms at review; the transport is forced by the approved spec 002/FR-028, this record fixes the mechanism -->
- **Date:** 2026-12-07
- **Deciders:** Kimi builder (under 002/FR-028, XNU-88); owner confirmation pending
- **Related specs:** 002-backend-plataforma

## Context

Spec 002/FR-028 requires account notices through Gmail, and the API refused to start with
`APP_ENV=production` until a production transport existed (XNU-88). Local development and CI
keep Mailpit (docker-compose.yml), so the transport must be selectable without code changes
and without ever mixing the two.

## Decision

Production sends account mail (confirmation, recovery, and the FR-028 notices) through Gmail
SMTP on `smtp.gmail.com:465` with TLS, authenticated with a 16-character Gmail app password
(`GMAIL_USER` + `GMAIL_APP_PASSWORD`; the account password is never accepted). `MAIL_FROM`
defaults to `GMAIL_USER` in production. The sender is `GmailMailer` in
`packages/adapters`, an `AuthMailer` with the nodemailer transport injected through the
constructor; `createGmailTransport` builds the real transport so the API app holds no
nodemailer import. `ApiConfig` exposes a discriminated `mail` union (`gmail` | `mailpit`) so
the composition root can only build one transport, and message bodies live in one shared
module (`auth-mail-messages`) so Mailpit and Gmail cannot drift apart in copy.

## Consequences

The API can start in production; mail delivery depends on Gmail SMTP reachability and valid
app-password credentials, which are owner-supplied and out of the repo. The app password is a
single point of compromise worth rotating, but it is revocable without a code change.
Mailpit remains mandatory outside production, keeping e2e deterministic.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Gmail API (OAuth2) with a service account or web-client flow | More moving parts (token refresh, consent screen, scopes) than SMTP with an app password for a single sender; can be revisited if SMTP is ever restricted. |
| A transactional provider (e.g. a generic SMTP relay) | FR-028 names Gmail; a relay adds an external dependency and cost the spec does not ask for. |
| Hand-written SMTP over `node:tls` | Error-prone to get right for production (AUTH, TLS, MIME, errors); nodemailer is the maintained standard. |
