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
2. **Production, with its own approval.** In `setup.sh` and `files/`: the virtual delivery, `smtpd_relay_restrictions = permit_mynetworks, reject_unauth_destination` (the present
   `reject` would refuse all incoming mail), TLS with a
   certificate of `mail.x-coach.app`, port 25 in nftables, limits of size and rate, rejection of unknown
   addresses, removal after 90 days, a fail2ban jail that closes by itself who is refused many times, and a backup decision. Then the records: `A mail`, `PTR`, `MX`, SPF,
   and the removal of ImprovMX. First check that port 25 reaches the server from outside.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| An open SMTP port on the host of the health data | Receive only the named addresses, no relay, size and rate limits, own user for delivery |
| Mail is lost while the server is down | Senders retry; `MX` returns to ImprovMX to go back |
| Hostile content | HTML is rebuilt from an allowed list of marks, never passed through; bounded parser |
| Spam | Blocked senders and the mark of the filter; a content filter (rspamd) and DNS block lists come with reception in production |
| Files of a sender | Saved by the owner, never opened or run by the server |
