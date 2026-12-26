# 0057: Account mail leaves through a local queue and an outside relay

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida, who chose Resend among the relays compared here
- **Related specs:** 035-own-server, 002-platform-backend (FR-028). When accepted, it supersedes 0009.

## Context

Decision 0009 sends account mail through Gmail on port 465. DigitalOcean
[blocks ports 25, 465, and 587 on every server](https://docs.digitalocean.com/products/droplets/details/limits/)
and advises against a mail server of one's own. The owner asked for a simple mail service, for
its domain records, and for a way around the block.

On 2026-12-26, from the present server, `smtp.gmail.com:465` did not answer, and
`smtp.resend.com:2465` answered with a valid certificate and an SMTP greeting. Ports 2525 of
two other services also answered. The domain had no MX, SPF, or DKIM record, and a DMARC policy
of `quarantine`.

## Decision

- **Sending.** The API gives each message to Postfix on the same server, at `127.0.0.1:25`.
  Postfix keeps a queue and sends it to Resend on port 2465, always with TLS and a checked
  certificate. It receives nothing from the network.
- **Queue.** A message waits at most four hours, because its links expire. The owner is told
  when the queue has a message older than ten minutes.
- **Exchange.** The relay is one setting of Postfix. Another service on port 2525 or 2465
  replaces it without a release. Its account and records are made only when needed.
- **Sender.** `no-reply@x-coach.app`, region São Paulo. Resend signs with DKIM for the domain, and
  its return address uses the `send` and `rsend` subdomains, so it does not collide with the mail the domain receives.
- **Receiving.** A forwarding service receives the contact addresses and sends them to an inbox of
  the owner. The server has no mailbox. Default: ImprovMX, without cost for one domain, 25
  addresses, and 500 messages a day. It reads those messages, so the contact page says not to
  send health data by e-mail.
- **Code.** The API gains one SMTP transport with host, port, and sender. Gmail settings are
  removed. Mailpit stays for local use and CI.

## Consequences

- Mail works on this server, and a short failure of the relay loses nothing.
- The free plan allows 100 messages a day. Sign-up limits and an alert protect that number, and
  a paid plan removes it.
- Resend can read account messages. They hold an address and a short-lived link, and never
  health data.
- The queue is on the server's disk, readable only by Postfix and root.

## Relays compared

Prices read on the services' own pages on 2026-12-26. The ports were open from the present
server. Every one works with the same Postfix settings.

| Relay | Port | Without cost | Then | Note |
| --- | --- | --- | --- | --- |
| Resend | 2465 | 3,000 a month, 100 a day | US$ 20 for 50,000 | Chosen: TLS from the first byte, simple records |
| Brevo | 2525 | 300 a day, after they approve the account | Paid plans | Highest daily number without cost |
| Mailgun | 2525 | 3,000 a month, 100 a day | US$ 15 for 10,000 | Keeps logs for one day without cost |
| Postmark | 2525 | 100 a month | US$ 15 for 10,000 | Made for account messages; too small without cost |
| Amazon SES | 2465 | Credits for new customers | US$ 0.10 for each 1,000 | Cheapest at volume; new accounts wait for approval |

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Receiving at Resend | It keeps the messages in its panel, and forwarding them needs code of our own. |
| A complete mail server | Its ports are blocked, new addresses are often refused by large inboxes, and it needs memory and care. |
| Ask the company to open the ports | The documentation offers no exception, and the product would wait for an answer. |
| Gmail over HTTPS | It needs a user's consent that can expire, and the sender would not be the domain. |
| The relay straight from the API | A failure of the relay would lose the message, because the API does not try again. |
