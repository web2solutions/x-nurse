# Plan 048: Webmail of the server panel

## Parts

| Part | Change |
| --- | --- |
| Postfix | Virtual delivery to `/var/mail/xnurse/x-coach.app/<address>/` as Maildir, only for the named addresses |
| Agent | `webmail.ts` reads the Maildir; `mail.ts` gives the reply to Postfix on `127.0.0.1:25` |
| Panel | Asks `mail-list` and `mail-read`, action `mail-reply`, screen `client/screens/mail.tsx` |

No new dependency: the reader of messages is a small parser with limits, because the agent is built on
the server without the packages of the workspace.

## Order

1. **Local.** The laboratory of `test/panel-dev.sh` receives for `x-coach.app` and gets sample messages
   by SMTP. `files/postfix.cf`, the firewall, and DNS are not changed, so a release changes nothing on
   the server.
2. **Production, code (T-005).** `setup.sh` makes the accounts and `files/postfix.cf` receives for them,
   with no relay for outside; port 25 in nftables with limits per address; a fail2ban jail; size and rate
   limits; removal after 90 days (`xnurse-mail-retention`); the daily encrypted copy
   (`xnurse-mail-backup`); the certificate of `mail.x-coach.app` (`certificate.sh`).
3. **Production, release and records, with their own approval**, in this order:
   1. Open TCP 25 (IPv4 and IPv6) in the firewall of the server company.
   2. `setup.sh`, then `confirm` in a new session (the firewall rules change).
   3. Record `A mail` to the server. Then `sudo xnurse-certificate mail.x-coach.app` and `setup.sh` again.
   4. Set the reverse name of the server to `mail.x-coach.app`.
   5. From outside, send to a named address by the address of the server and see it in the panel.
   6. Change `MX` to `mail.x-coach.app`, and SPF to the relay and `mx` without ImprovMX. Test again.
   7. After two days without mail at ImprovMX, remove its domain there. To go back, restore the `MX`.

A content filter (rspamd) and DNS block lists are put off: the filter needs memory that the server does
not have to spare, and the public block lists refuse the resolvers of server companies. Until then spam is
held by the limits, the jail, the blocked senders and the address closed in one press.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| An open SMTP port on the host of the health data | Receive only the named addresses, no relay, size and rate limits, own user for delivery |
| A copy of the mail outside the server holds health data | Encrypted with a key that the server cannot open; kept 30 days |
| Mail is lost while the server is down | Senders retry; `MX` returns to ImprovMX to go back |
| Hostile content | HTML is rebuilt from an allowed list of marks, never passed through; bounded parser |
| Spam | Blocked senders, limits per address, the jail, and the address closed in one press |
| Files of a sender | Saved by the owner, never opened or run by the server |
