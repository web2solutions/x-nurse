# 0038: Google sign-in uses an ID token

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-mvp-domain, 002-platform-backend

## Context

Specs 001/FR-001 and 002/FR-004 require Google sign-in. The domain already models a
Google subject, and the adapter already verifies a Google ID token. Production AuthStore,
API, and the customer screen do not yet complete that path. The owner placed the Google
OAuth client id and secret in the host environment on 2026-12-22 and approved a local
and CI end-to-end stub of Google tokeninfo that lives only in the test process.

## Decision

The customer screen uses Google Identity Services to obtain an ID token and posts that
token to `POST /v1/app/auth/google` with the device time zone. The API verifies the token
against Google tokeninfo, requires a matching audience and a verified e-mail, stores
`accounts.google_subject`, and issues the same session cookies as password sign-in.

The client id is public (`GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID`, or the host names
`X_COACH_GOOGLE_CLIENT_ID`). The client secret stays on the host and is never sent to the
browser. Production verification calls Google. Local and CI end-to-end runs set
`GOOGLE_TOKENINFO_URL` and `VITE_GOOGLE_GIS_URL` to a stub that exists only in the test
process.

A Google account has no password hash. Sensitive actions of 002/FR-029 then require a
fresh Google ID token.

## Consequences

The browser never holds the client secret. A missing client id hides the Google button
and the Google route refuses the token. The end-to-end stub never ships in runtime code.

Google checks the origin of the page through the referrer of its button. The server sends the
app with `Referrer-Policy: no-referrer`, so a screen that offers Google sets `strict-origin` in the
document: the origin leaves, and never a path or a token. Protocol link pages have no Google button
and keep `no-referrer` (002/T-122).

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Authorization-code flow with the client secret on every sign-in | The existing adapter already verifies an ID token; the secret is unused on that path |
| Real Google in local and CI end-to-end runs | The owner approved a test-process tokeninfo stub |
| A runtime fake Google identity | Runtime fakes are forbidden |
