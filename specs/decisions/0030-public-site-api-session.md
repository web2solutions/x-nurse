# 0030: Public site reads the API, including the customer session

- **Status:** Accepted
- **Date:** 2026-12-19
- **Deciders:** Eduardo Almeida
- **Related specs:** 005-public-site, 002-platform-backend

## Context

Decision 0005 put the public site and the customer app on different origins and kept the
renewal cookie `SameSite=Strict` on the origin that received it. The site never asked
whether a session existed. On 2026-12-19 the owner asked that a signed-in customer not
see sign-in on the public site, that the site query the API, that CORS list the site
origin in every environment, and that the home page show live public counts.

The production hosts `x-coach.vercel.app`, `x-coach-app.vercel.app`, and
`x-coach-api.vercel.app` are different sites, because `vercel.app` is a public suffix.
A `SameSite=Strict` cookie set on the app host never reaches the site. Ports of
`127.0.0.1` share a cookie, so a local proof that uses only ports would hide the
production failure.

## Decision

- The browser of the site and of the customer app calls the API origin. CORS allows
  credentials only for an exact origin on the allowlist. The allowlist always includes
  `SITE_URL`, `APP_ORIGIN`, and `BACKOFFICE_ORIGIN`, plus any extra origin in
  `ALLOWED_ORIGINS`. A wildcard stays forbidden.
- The renewal cookie and the CSRF marker are set by the API host, `HttpOnly` for the
  renewal cookie, `Secure`, `SameSite=None`. This reverses the `SameSite=Strict` and
  per-origin cookie clauses of decisions 0005 and 0006. Those decisions stay in force
  for every other clause.
- The CSRF marker is also returned in the JSON of sign-in, renewal, and the session
  probe, because a page on another origin cannot read a cookie of the API host. The
  client keeps the marker in memory and sends `x-csrf-token` on the cookie routes.
- `GET /v1/app/auth/session` reads the renewal cookie, does not rotate it, and answers
  the account e-mail and the CSRF marker, or `{ "email": null }` when nobody is signed
  in. It answered 401 until 2026-12-29: the browser wrote that as an error on every page of
  every visitor. The client still reads "nobody" as a failure, so its callers did not change. The site never calls renewal, so it
  cannot trip reuse detection (002/FR-026).
- The site still sets no cookie of its own and writes nothing to browser storage.

## Consequences

- A signed-in customer can be recognised on the public site in every environment,
  including production hosts that do not share a cookie jar by port.
- `SameSite=None` lets a cross-site request carry the cookie. The CSRF header, the
  exact CORS allowlist, and the JSON content type remain the controls on the cookie
  routes.
- A browser that blocks third-party cookies leaves the public header anonymous. The
  site then keeps the sign-in offers. It never invents a session.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep `SameSite=Strict` and the per-origin cookie | The public site on another production host never sees the session. |
| Share a cookie with `Domain=` | `__Host-` forbids `Domain`, and the production hosts do not share a registrable domain. |
| Bounce through the customer app to copy the session | The owner asked the site to query the API. |
| Call renewal from the site | Renewal rotates the credential and a second tab can look like reuse. |
