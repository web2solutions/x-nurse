#!/usr/bin/env bash
# 048: makes the laboratory receive for the named addresses, and sends it sample messages. The setup installs
# neither this file nor its directory. Nothing leaves the laboratory: what it would relay is thrown away.
set -euo pipefail

domain=x-coach.app
root=/var/mail/xnurse

# setup.sh made the accounts and the reception. What keeps the mail of the laboratory here changes, and the
# limits by address: the sample traffic sends a fortnight from a few addresses in one minute.
postconf -e "default_transport=discard:laboratory" "relayhost=" \
  "transport_maps=inline:{ { slow.example.test = retry:laboratory } }" \
  "smtpd_authorized_xclient_hosts=127.0.0.1" \
  "smtpd_client_event_limit_exceptions=static:all"
systemctl restart postfix

# One message that waits in the queue, for the server tab (FR-016).
if ! postqueue -j | grep -q slow.example.test; then
  printf 'Subject: fila\n\nx\n' | sendmail -f contato@$domain carla@slow.example.test
fi

# The samples of one run are enough: a second run adds no copy.
if [ -z "$(find "$root/$domain" -type f -print -quit)" ]; then
send() { # from, to, and the message
  sendmail -f "$1" "$2"
}
send ana@example.test "contato@$domain" <<MAIL
From: =?UTF-8?Q?Ana_Lima?= <ana@example.test>
To: contato@$domain
Subject: =?UTF-8?Q?D=C3=BAvida_sobre_o_protocolo?=
Message-ID: <lab-1@example.test>
MIME-Version: 1.0
Content-Type: text/plain; charset=utf-8

Olá! Comecei a usar o aplicativo e queria saber se consigo exportar
meu histórico em uma planilha.

Obrigada,
Ana
MAIL
send bruno@example.test "eduardo@$domain" <<MAIL
From: Bruno Souza <bruno@example.test>
To: eduardo@$domain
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
send noreply-dmarc@example.test "dmarc@$domain" <<MAIL
From: noreply-dmarc@example.test
To: dmarc@$domain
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
