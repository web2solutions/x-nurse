# 0064: The panel explores the database, as a visitor of the product

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server (AC-017.15)

## Context

The owner asked to study a lightweight web client for PostgreSQL and to integrate it in the panel of the server.
What it does is useful: tables, rows, structure, and SQL in the browser. The database holds health data
(constitution VI), and the panel is public behind a password and a phone code.

## Decision

The panel has these functions itself. No image of another project is installed.

The rows are read by a role of its own, `xnurse-viewer`. It is a member of `app_public`, the role with which the
product serves a visitor, so the grants and the row policies of the product decide what is open. It enters by the
local socket as a user of the system without a password. PostgreSQL opens the query as a cursor in a read-only
transaction: a second statement, a write, or a longer time is refused by the database, and not by a filter of text.

## Consequences

- A new table is closed until the product opens it to visitors. No list has to be kept here.
- The owner does not see the rows of customers, drafts, or accounts in the panel. The backoffice has the ones
  that its roles may see, with an audit.
- No row is edited here. A correction goes through the rules of the product.
- The copies of the database name the role, and a restore creates it without a login.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| The image of the reference client | No public source was found, it has only a moving tag of one author, and it would keep a password of a database with health data. |
| Another open client on the server | One more service, account, and public door, with its own rights over the database. |
| The administrator of the database, with a filter for writes | A filter of text can be passed, and the administrator can read files and run programs. |
| A role that reads every table | A stolen session of the panel would show the health data of every customer. |
