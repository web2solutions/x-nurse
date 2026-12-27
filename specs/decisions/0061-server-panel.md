# 0061: The panel of the server reuses the monitoring screen of jumentix

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server

## Context

The owner wants to watch and control the processes of the server from a public address. The jumentix
repository, by the same owner, has a monitoring screen for PM2 in progress. It was made for the machine
of a developer: without a token it is open, its live stream asks for none, its restart cuts connections,
it knows one PM2, and its connection starts another PM2 when none runs.

## Decision

The measures, the shared stream, the charts, and the look of that screen are copied into
`infra/server/panel/`, rewritten in TypeScript, and reduced to what this server needs. The rest of that
application is not brought over. The origin and its license are in `infra/server/panel/ORIGIN.md`.

A program without rights faces the visitors. Another, with rights, answers only the first one and runs a
closed list of actions. Both run outside PM2 and outside the releases. The panel has one account, with a
password and the code of a phone, in a file of its own.

## Consequences

- The panel answers while the API or the database is down, which is when it is needed.
- The account is not one of the product: it has its own password, and it is not in the backup. A new
  link, made on the server, replaces it.
- An improvement in jumentix does not arrive by itself.
- One more public address exists. The limits, the lock after five errors, and `fail2ban` cover it.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Run the jumentix application on the server | It edits settings files, serves its own repository, and has no session. |
| A page in the backoffice | It would be down together with the API, and the API would need rights over the server. |
| PM2 Plus | A paid outside service that receives the data of the processes. |
| A text editor for the files of nginx | One line could read any file as root, or close the panel. Values with limits cover what changes from day to day. |
| Only a password | A password that leaks would control the product. The owner chose the code too. |
