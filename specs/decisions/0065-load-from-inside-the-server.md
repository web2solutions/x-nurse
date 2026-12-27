# 0065: The CI orders the stress test, and the load is born inside the server

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server (AC-017.16 to AC-017.19)

## Context

The owner asked for an area of stress tests in the panel. A job of the CI, only for it, starts the test with a
large number of requests. Nothing may block it, and GitHub must not block the account because of the requests of
an action.

The terms of GitHub, read on 2026-12-27, allow an action to test the software of its repository. They forbid a
burden on the servers of GitHub without proportion, and say that excessive use in a public repository can close
the hosted runners or the account. They give no number of requests that is safe. The policy of the server company
forbids flooding a system, and says nothing about a customer who tests their own server. Our own limits, the
firewall, and fail2ban refuse exactly this kind of traffic from one address.

## Decision

The job sends the order and follows the result, with one small request each ten seconds. The load is born and
ends inside the server: a program there opens the public names by the local address `127.0.0.2`, through the
same nginx, certificates, and product that a visitor uses.

nginx does not count that address in the limits for each visitor and does not write it in the log. A packet from
outside cannot have a local address as its destination, because the kernel discards it. So there is no list of
addresses to open, nothing to close after the test, and no way around the limits for anybody else.

The order carries the identity that GitHub signs for each job (OIDC), and no secret is stored. The server checks
the signature, the repository by its number, the file of the workflow on `main`, and that a person started it.

## Consequences

- GitHub sees some dozens of requests for a test of any size. No packet of the load leaves the server.
- The program of the load uses the processor of the same server. It has a lower priority, and its share is shown
  beside the total, so the real limit is a little higher than the measured one.
- The network between a visitor and the server is not measured.
- Real visitors are served during the test. It rises in steps, and stops by itself when the pages become slow.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| The load comes from the runner of GitHub | The account could be closed for excessive use, and each protection of the server would need an opening for addresses that other people also use. |
| A load service of another company | A cost, an account, and an opening in the protections. |
| A second server for the load | A monthly cost for a test of some minutes. It is the next step if the network must be measured. |
| A secret of the repository for the order | It can leak and has to be changed. The signed identity ends in minutes. |
