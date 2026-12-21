# 0034: The product has no Vercel SSO; login is only the product login

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-mvp-domain, 002-platform-backend, 003-backoffice, 005-public-site

## Context

On 2026-12-21 a person opening `https://x-coach.app/` from a computer that was not logged
into the Vercel team saw **Log in to Vercel**. The same wall covered `www.x-coach.app`,
the customer app under `/app`, the API host, the backoffice host, and preview URLs.
All three Vercel projects (`x-coach-app`, `x-coach-api`, `x-coach-backoffice`) had
`ssoProtection.deploymentType: "all"`.

That wall is Vercel Authentication. It is not the product login. Spec 005 already says a
visitor without an account reads the public site. Spec 001 is the customer sign-in.
Spec 003/FR-002 is the operator sign-in. Decision 0007 names `x-coach.app` as the public
host. The owner stated on 2026-12-21 that the product has its own login and that there
is no Vercel SSO anywhere in the product.

The site and the backoffice still send `x-vercel-protection-bypass` when
`API_PROTECTION_BYPASS` is set. That header exists only to cross the Vercel wall.

## Decision

- Vercel Authentication is off on every product project: `ssoProtection` is null on
  `x-coach-app`, `x-coach-api`, and `x-coach-backoffice`. Production and preview
  deployments do not ask for a Vercel login.
- The only login is the product login: the customer session of specs 001 and 002, and
  the operator e-mail, password, and second factor of 003/FR-002.
- A visitor with no product account and no Vercel login sees the public site.
  **Entrar** and **Criar conta** open the customer app sign-in. The backoffice opens
  the operator sign-in. The API answers product session routes and public reads.
- The bypass header and `API_PROTECTION_BYPASS` leave the site middleware, the site
  catalog reads, and the backoffice `/v1` proxy. CORS stays as decision 0030 states it.
- This change does not alter customer or operator authentication.

## Consequences

- Preview URLs are reachable without a Vercel login. Product routes that need a session
  still refuse an anonymous caller. CORS still allows only the listed origins.
- A computer that is logged into the Vercel team no longer has a different view of the
  product hosts from any other computer.
- The bypass secret on each project is unused. The code no longer reads it.
- Hosted proof is a cookieless request to the production hosts. Local Playwright still
  proves the product login against Postgres.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep Vercel Authentication on preview deployments only | The owner required no Vercel SSO anywhere, including preview URLs. |
| Keep Vercel Authentication and give every visitor a bypass | A bypass is still a Vercel wall. Visitors without the secret would still see **Log in to Vercel**. |
| Leave the bypass header in the code after the wall is off | The header exists only for that wall. Dead protection code would keep a secret in the deployment. |
| Put a password on the deployments instead of SSO | A password wall is still not the product login, and a visitor still could not read the public site. |
