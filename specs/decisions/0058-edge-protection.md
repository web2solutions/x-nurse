# 0058: Cloudflare stands in front of the server

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server, 002-platform-backend (FR-021)

## Context

The owner asked for domain records, a firewall that opens only what is needed, and rules
against denial of service. Rules on the server act after the traffic has already filled its
connection, so they stop small abuse and not a large attack. The domain records are at the
registrar's name servers, with no DNSSEC.

## Decision

- **Records.** Cloudflare holds the domain records, on its free plan. Every product address is
  proxied, so the address of the server is in no record.
- **Large attacks.** Cloudflare absorbs them. Its
  [protection is not metered on any plan](https://developers.cloudflare.com/ddos-protection/about/).
- **Firewall.** The firewall of the server company admits port 443 only from the published
  ranges of Cloudflare, and port 22 only from the addresses the owner lists. Everything else is
  refused. Port 80 stays closed, because Cloudflare answers it. nftables repeats the same rules
  on the server.
- **Proof of origin.** nginx accepts only connections with the client certificate of our own
  zone, so another Cloudflare customer cannot reach the server.
- **Visitor address.** nginx takes it from `CF-Connecting-IP` only when the connection comes
  from those ranges, and overwrites `x-real-ip` for the API.
- **Small abuse.** nginx limits requests and connections per visitor, with a stricter limit for
  sign-in, sign-up, and password routes, and short times for slow requests. Cloudflare's single
  free rule covers the same routes. The limits of the API stay.
- **Private content.** `/v1` and the internal routes are never cached, and no content is logged.

## Consequences

- Strangers cannot open any port of the server.
- Cloudflare ends the visitor's TLS, so it can read the traffic, health data included. The owner
  was told this and accepted it on 2026-12-26.
- If Cloudflare stops, the product stops, until the written bypass is used.
- The ranges of Cloudflare change at times. A weekly check compares them and warns.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Only the server's own rules | A large attack fills the connection before they act. |
| Proxy the site and leave the API direct | The API would reveal the address of the server, and it is the part that holds health data. |
| A tunnel instead of an open port | It needs one more process and makes the bypass harder. The firewall already refuses strangers. |
| Keep the records at the registrar | The proxy needs the records at Cloudflare on the free plan. |
