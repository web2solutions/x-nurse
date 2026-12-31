#!/usr/bin/env bash
# 048/T-004: the e-mail screen of the real panel, with a real Postfix, in a disposable Ubuntu 24.04, driven
# by a browser. Nothing leaves the laboratory. Needs Docker. It removes what it creates.
# Usage: infra/server/test/panel-mail-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

# shellcheck source=infra/server/test/panel-lab.sh
. "$(dirname "$0")/panel-lab.sh"

cd "$root"
PANEL_PORT="$port" PANEL_PIN="$pin" PANEL_LINK="$link" PANEL_PASSWORD="$password" PANEL_SERVER="$name-server" \
  bun infra/server/test/panel-mail-drill.ts

log="$(server journalctl -u xnurse-panel -u xnurse-panel-agent --no-pager -o cat)"
# 048/NFR-002: no address, subject, or text of a message in the log of the panel or in its record.
case "$log" in *ana@example.test* | *"Dúvida sobre"* | *resposta_do_ensaio*) fail "the journal has mail" ;; esac
if server grep -rqa -e 'resposta_do_ensaio' -e 'ana@example.test' -e 'ensaio@x-coach' /var/lib/xnurse-panel /var/lib/xnurse-panel-agent; then
  fail "the panel keeps mail"
fi
pass "the log and the record of the panel have no mail"
