#!/usr/bin/env bash
# 040/FR-030: the panel on this computer, with hot reload. It starts the laboratory server of panel-lab.sh, sends
# visitors to it, and serves the screens from the working tree on http://localhost:8099. A change of a screen or
# of a style appears at once, and a change of the agent restarts it in the laboratory. Needs Docker.
# Usage: infra/server/test/panel-dev.sh          Ctrl+C ends it and removes what it created.
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"
# shellcheck source=infra/server/test/panel-lab.sh
. "$(dirname "$0")/panel-lab.sh"

# The setup takes its firewall rules back when nobody confirms them by SSH. Here they stay.
server systemctl stop xnurse-firewall-return.timer
# This computer signs in many times while the programs restart, so the rule of the panel lets it pass.
gateway="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}' "$name-server")"
server fail2ban-client set xnurse-panel addignoreip "$gateway"
server bash -c 'set -e
  systemctl stop xnurse-panel-agent
  /opt/xnurse/bun/current/bun /repo/infra/server/panel/dev/past.ts /var/lib/xnurse-panel-agent/panel.db
  /opt/xnurse/bun/current/bun /repo/infra/server/panel/dev/past-files.ts
  /repo/infra/server/panel/dev/release-lab.sh
  systemctl start xnurse-panel-agent
  runuser -u postgres -- psql --quiet -d xnurse -v ON_ERROR_STOP=1 < /repo/infra/server/panel/dev/past.sql'
visitors="$name-visitors"
account="/tmp/$name.account"
end() { rm -f "$account"; docker rm -f "$visitors" > /dev/null 2>&1 || true; cleanup; }
trap end EXIT
address="$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$name-server")"
docker run -d --name "$visitors" --network "$name" -e SERVER="$address" \
  -v "$root/infra/server/test/visitors.ts:/visitors.ts:ro" "oven/bun:$(cat "$root/.bun-version")" bun /visitors.ts > /dev/null

# 048: the laboratory receives the mail of the domain, and gets sample messages by SMTP. Production does not
# receive until its own step (plan 048).
server bash /repo/infra/server/panel/dev/mail-lab.sh

cd "$root"
# An error in the program that serves the screens must not cost the laboratory.
while true; do
  PANEL_PORT="$port" PANEL_LINK="$link" PANEL_PASSWORD="$password" PANEL_SERVER="$name-server" PANEL_ACCOUNT="$account" \
    bun infra/server/panel/dev/serve.ts || true
  sleep 3
done
