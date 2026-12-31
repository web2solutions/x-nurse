#!/usr/bin/env bash
# 048: makes the laboratory receive for the named addresses, and sends it sample messages. The setup installs
# neither this file nor its directory. Nothing leaves the laboratory: what it would relay is thrown away.
set -euo pipefail

domain=x-coach.app
root=/var/mail/xnurse
boxes=(contato postmaster abuse dmarc eduardo no-reply)

id xnurse-mail >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin xnurse-mail
# Postfix reads the list of addresses as its own user, so it passes this directory and sees no mail.
install -d -m 711 -o xnurse-mail -g xnurse-mail "$root"
install -d -m 700 -o xnurse-mail -g xnurse-mail "$root/$domain"
for box in "${boxes[@]}"; do
  # An account without mail yet is listed too (FR-007). A removed one stays removed.
  [ -e "$root/virtual" ] || install -d -m 700 -o xnurse-mail -g xnurse-mail "$root/$domain/$box" "$root/$domain/$box"/{new,cur,tmp}
done
# The panel writes this list again when an account is created or removed (FR-015).
[ -e "$root/virtual" ] || for box in "${boxes[@]}"; do echo "$box@$domain $domain/$box/"; done > "$root/virtual"
postconf -e "virtual_mailbox_domains=$domain" "virtual_mailbox_base=$root" \
  "virtual_mailbox_maps=texthash:$root/virtual" \
  "virtual_uid_maps=static:$(id -u xnurse-mail)" "virtual_gid_maps=static:$(id -g xnurse-mail)" \
  "default_transport=discard:laboratory" "relayhost=" \
  "transport_maps=inline:{ { slow.example.test = retry:laboratory } }" \
  "smtpd_authorized_xclient_hosts=127.0.0.1" \
  "smtpd_relay_restrictions=permit_mynetworks, reject_unauth_destination"
systemctl restart postfix
# The agent files and marks messages. Production gets this line in its own step (plan 048).
install -d /etc/systemd/system/xnurse-panel-agent.service.d
printf '[Service]\nReadWritePaths=%s\n' "$root" > /etc/systemd/system/xnurse-panel-agent.service.d/90-mail-lab.conf
systemctl daemon-reload && systemctl restart xnurse-panel-agent

# One message that waits in the queue, for the server tab (FR-016).
if ! postqueue -j | grep -q slow.example.test; then
  printf 'Subject: fila\n\nx\n' | sendmail -f contato@x-coach.app carla@slow.example.test
fi

# The samples of one run are enough: a second run adds no copy.
if [ -z "$(find "$root/$domain" -type f -print -quit)" ]; then
send() { # from, to, and the message
  sendmail -f "$1" "$2"
}
send ana@example.test "contato@$domain" <<'MAIL'
From: =?UTF-8?Q?Ana_Lima?= <ana@example.test>
To: contato@x-coach.app
Subject: =?UTF-8?Q?D=C3=BAvida_sobre_o_protocolo?=
Message-ID: <lab-1@example.test>
MIME-Version: 1.0
Content-Type: text/plain; charset=utf-8

Olá! Comecei a usar o aplicativo e queria saber se consigo exportar
meu histórico em uma planilha.

Obrigada,
Ana
MAIL
send bruno@example.test "eduardo@$domain" <<'MAIL'
From: Bruno Souza <bruno@example.test>
To: eduardo@x-coach.app
Subject: Proposta de parceria
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary=lab

--lab
Content-Type: text/html; charset=utf-8

<html><body><p>Ol&#225; Eduardo,</p><p>Segue a <b>proposta</b> em anexo.</p>
<img src="https://example.test/pixel.gif"><script>alert(1)</script></body></html>
--lab
Content-Type: application/pdf; name="proposta.pdf"
Content-Disposition: attachment; filename="proposta.pdf"
Content-Transfer-Encoding: base64

JVBERi0xLjQKJSBsYWJvcmF0b3J5Cg==
--lab--
MAIL
send noreply-dmarc@example.test "dmarc@$domain" <<'MAIL'
From: noreply-dmarc@example.test
To: dmarc@x-coach.app
Subject: Report domain: x-coach.app
MIME-Version: 1.0
Content-Type: text/plain; charset=utf-8

This is a sample of a daily DMARC report.
MAIL
fi

# 048/FR-017: the rules of the panel close port 25 too, and past days and refused connections for the drawings.
install -m 644 /repo/infra/server/files/guard.nft /usr/local/lib/xnurse/guard.nft
nft delete table inet xnurse_guard 2>/dev/null || true
systemctl restart xnurse-panel-agent
/opt/xnurse/bun/current/bun /repo/infra/server/panel/dev/mail-traffic.ts
