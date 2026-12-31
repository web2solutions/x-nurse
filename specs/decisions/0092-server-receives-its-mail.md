# 0092: The server receives the mail of the domain

- **Status:** Accepted
- **Date:** 2026-12-31
- **Deciders:** Eduardo Almeida
- **Related specs:** 048-server-webmail, 035-own-server. It supersedes the receiving part of 0057.

## Context

Decision 0057 forwards the contact addresses through ImprovMX to an outside inbox, and keeps port 25
closed. The owner asked for a webmail in the panel of the server.

## Options

| Option | Why not chosen |
| --- | --- |
| Read the outside inbox by IMAP | The owner chose the server |
| Webhook of ImprovMX | A paid plan; the owner chose the server |

## Decision

Postfix receives for the named addresses of `x-coach.app` and delivers them as files. The panel reads
them and replies through the relay of 0057.

## Consequences

- Port 25 opens on the host that holds health data. The limits of plan 048 are a condition of opening it.
- Until the production step of plan 048 is approved and done, ImprovMX keeps receiving.
