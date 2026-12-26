# 0058: The server is protected without a company in front of it

- **Status:** Proposed
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server, 002-platform-backend (FR-021)

## Context

The owner asked for domain records, a firewall that opens only what is needed, and rules
against denial of service. They first chose Cloudflare in front of the server, and on the same
day decided against it, for any use.

DigitalOcean [protects every server against attacks on layers 3 and 4](https://docs.digitalocean.com/platform/ddos-protection/),
always on and without cost. It does not cover layer 7, which is a flood of valid requests. When
an attack passes its limit, it
[stops all traffic to the address for a time](https://docs.digitalocean.com/support/what-do-i-do-if-my-traffic-is-blackholed/).

## Decision

- **Records.** DigitalOcean holds them, without cost. The owner moved the name servers there on
  2026-12-26.
- **Firewall.** The company's firewall admits 22, 80, and 443. Everything else is refused before it
  reaches the server. nftables
  repeats the rules on the server and adds limits for each address.
- **Administration.** SSH accepts only a known key, from any network, because the owner's address
  is not fixed. Passwords and the root account are refused. Each address may open 6 new
  connections a minute, and an address that fails three times is closed for a day.
- **Certificate.** Let's Encrypt, by the HTTP check, renewed by the system. Port 80 answers that
  check and sends everything else to HTTPS.
- **Unknown names.** nginx ends a connection that does not ask for one of our names.
- **Layer 7.** nginx limits requests and connections for each visitor, more strictly on sign-in,
  sign-up, and password routes, and cuts slow requests. An address that keeps going over the
  limit is closed by the firewall for ten minutes. The limits of the API stay.
- **Visitor address.** nginx is the only thing in front of the API. It overwrites `x-real-ip` with
  the address of the connection.

## Consequences

- Port 22 is visible, and strangers will try it. Without the key they cannot enter, and the limits
  keep the attempts from costing the server.
- No other company reads the traffic between the visitor and the server.
- The address of the server is public, as with any site without a service in front.
- A large flood of valid requests from many addresses can slow or stop the product. The limits
  reduce it and do not remove it. The written procedure of the plan is the answer, and a service
  in front stays possible by a new decision of the owner.
- Visitors behind one shared address, as on mobile networks, share its limits. The values start
  high and are adjusted with the measured traffic.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Cloudflare in front | The owner decided against it. |
| The load balancer of the server company | It has a monthly cost, and with one server it does not add protection on layer 7. |
| Port 22 open to a list of addresses | The owner's address changes, and each change would close the access. |
| SSH inside a WireGuard tunnel | The owner decided against it. |
| Records at the registrar | They were there until the owner moved them on 2026-12-26. |
