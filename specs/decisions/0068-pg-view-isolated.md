# 0068: pg-view is the data screen of the panel, isolated

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 040-server-panel (FR-008), 035-own-server

## Context

The owner asked for pg-view in the panel, and refused the reduced copy that the panel had. pg-view is published only as
an image for Docker, declares the MIT licence, and its source code was not found. Docker writes rules of its own in the
firewall of the server (035/FR-003), so it is not installed.

## Decision

The setup downloads the layers of one image, chosen by its checksum, and takes the program out of them. systemd runs it
without a container program, with these limits:

- it has no network, and sees only its own files and the socket of PostgreSQL;
- it enters the database as `xnurse-viewer`, a role that is a member of `app_public`, reads only, and has a time limit.
  The grants and the row policies of the product decide what it reads;
- the panel is the only way to it. The page is in a frame without an origin, under an address that ends with the
  session, so its scripts reach neither the page of the panel nor its cookie.

## Consequences

- The Data screen only reads. Accounts, health data, and secrets stay closed. The owner can reverse it.
- Its languages are English and Spanish, because the program has no other.
- A new version arrives only when somebody changes the checksums in `infra/server/pg-view.sh`.

## Addition of 2026-12-29

- The panel keeps one session in pg-view for every opening. A session there keeps up to five connections and the role had
  six, so the second opening had no database. The role now has twelve, which is room for a restart.
- The panel takes out of the list the tables that the role does not read whole. pg-view listed them, and showed the rows
  of the former table under their name.
- A visitor role reads `calendar_tokens` and `protocol_links`, because a link is opened without an account. A policy
  of the product gives the login of this screen no row of them, however the query is written, and the panel leaves both
  out of the list.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Docker on the server | Changes the firewall, and is one more program with every right |
| The copy that the panel had | Refused by the owner |
| Writing by the Data screen | Would pass over the rules and the audit of the backoffice |
