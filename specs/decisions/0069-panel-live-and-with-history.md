# 0069: The panel is a React page over one live connection, with a history in SQLite

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 040-server-panel, 035-own-server

## Context

The first panel sent its whole state every two seconds, kept no history, and drew its screens by hand. The owner asked
for modern charts, the uptime of each service, every process, and a panel that does not ask again and again.

## Decision

The page is a React application with D3. One WebSocket carries everything, by topics, and only what changed. The agent
keeps measures, uptime, requests, and tickets in one SQLite file. A third program, without rights, is the only one that
reaches Linear and GitHub.

The packages of the page have a lockfile of their own in `infra/server/panel/client/`, and the setup makes the page
from them. The panel stays outside the releases of the product.

## Consequences

- The screens of decision 0062 are replaced. Its two programs, its session, and its closed list of actions stay.
- The server keeps its own measures: nothing is paid, and nothing leaves it.
- The history begins with the installation, and is lost with the server. It is not in the copies.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Prometheus and Grafana | Two more services on a server of 4 GB, and screens that act on nothing |
| Server-sent events and requests | Two ways for one conversation; the owner asked for a WebSocket |
| PostgreSQL for the history | The history is needed most while PostgreSQL is down |
| The components of the backoffice as they are | Their package brings the contracts and the scenes of the product; the panel takes their tokens and patterns |
