# 0075: Lake console session is the owner Mac

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** Eduardo Almeida (owner request of 2026-12-28), recorded by Cursor
- **Related specs:** 045-lake-console-owner-mac-session, 039-lake-gap-crawlers, 043-lake-mac-menu, decision 0034, decision 0073

## Context

Spec 039 required the operator to post `LAKE_CONSOLE_SECRET` in the browser. On 2026-12-28 the owner found that form counterproductive, then wrote that the console must not ask for login because only the owner uses this Mac.

## Decision

- Opening the loopback console shows the signed-in screens. There is no Entrar form and no product login.
- The access gate is the loopback bind. The environment secret still binds the cookie and CSRF to this process and is never typed or shown.
- Writes still confirm. Decision identity is the owner on this Mac.

## Consequences

- The owner no longer needs to remember a local secret to open the console.
- Anyone sitting at this unlocked Mac can operate the lake.
- Product e-mail, password, and Touch ID stay out of the lake console.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Product operator e-mail and password | The owner refused any login form |
| Touch ID or the Mac login password | The owner refused any login form |
| Keep the local-secret field | The owner called it counterproductive |
