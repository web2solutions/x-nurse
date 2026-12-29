#!/usr/bin/env bash
# 040/FR-030, FR-031: prepares the laboratory so that the real `xnurse-update` and `xnurse-release` work in it. The
# commits, the package and the attestation come from github.ts, and never from GitHub. Runs inside the laboratory only.
set -euo pipefail
bun=/opt/xnurse/bun/current/bun
dev=/repo/infra/server/panel/dev
[ -e /repo/infra/server/panel/dev/release-lab.sh ] || { echo "only in the laboratory" >&2; exit 2; }

template=/opt/xnurse/template
if [ ! -d "$template" ]; then
  cp -a "$(readlink -e /opt/xnurse/current)" "$template"
  install -m 644 "$dev/next.cjs" "$template/apps/site/node_modules/next/dist/bin/next"
  mkdir -p "$template/apps/backoffice-web/dist"
  echo app > "$template/apps/backoffice-web/dist/index.html"
  echo '{"scripts":{"db:migrate":"sleep 6","seed":"sleep 4"}}' > "$template/package.json"
fi

# `git` answers for main, and `curl` gives the package. Every other question goes to the real programs.
cat > /usr/local/bin/git <<'SHIM'
#!/bin/sh
[ "$1" = ls-remote ] || exec /usr/bin/git "$@"
printf '%s\trefs/heads/main\n' "$(/usr/bin/curl -fsS http://127.0.0.1:8097/lab/main)"
SHIM
cat > /usr/local/bin/curl <<'SHIM'
#!/bin/bash
set -eu
target="" commit="" name=""
for each in "$@"; do
  if [[ "$each" =~ ^https://github\.com/web2solutions/x-nurse/releases/download/package-([a-f0-9]{40})/(.+)$ ]]; then
    commit="${BASH_REMATCH[1]}"; name="${BASH_REMATCH[2]}"
  fi
done
[ -n "$commit" ] || exec /usr/bin/curl "$@"
/usr/bin/curl -fsS -o /dev/null "http://127.0.0.1:8097/lab/package/$commit" 2>/dev/null || exit 22
while [ $# -gt 0 ]; do case "$1" in -o | --output) target="$2"; shift ;; --head) exit 0 ;; esac; shift; done
store=/opt/xnurse/packages/$commit
if [ ! -d "$store" ]; then
  work="$(mktemp -d /opt/xnurse/packing.XXXX)"
  cp -a /opt/xnurse/template "$work/$commit"
  echo "$commit" > "$work/$commit/RELEASE"
  mkdir -p "$store.new"
  tar -C "$work" -cf - "$commit" | zstd -q -T0 -1 -o "$store.new/xnurse-$commit.tar.zst"
  (cd "$store.new" && sha256sum "xnurse-$commit.tar.zst" > "xnurse-$commit.tar.zst.sha256" && echo '{}' > "xnurse-$commit.tar.zst.sigstore.json")
  rm -rf "$work" && mv "$store.new" "$store"
fi
sleep 2
cp "$store/$name" "$target"
SHIM
chmod 755 /usr/local/bin/git /usr/local/bin/curl
mkdir -p /opt/xnurse/gh/stand-in /opt/xnurse/packages
printf '#!/bin/sh\nsleep 2\n' > /opt/xnurse/gh/stand-in/gh
chmod 755 /opt/xnurse/gh/stand-in/gh
ln -sfn /opt/xnurse/gh/stand-in /opt/xnurse/gh/current
[ -s /etc/xnurse/name-guard ] || echo example > /etc/xnurse/name-guard
cd / && runuser -u postgres -- psql -qd xnurse -c 'CREATE TABLE IF NOT EXISTS "SequelizeMeta" (name text)'

# The versions in use get the names of commits, as on a real server.
read -r current former <<< "$("$bun" -e 'const { shaOf } = await import("/repo/infra/server/panel/dev/commits.ts"); console.log(shaOf(4), shaOf(2))')"
if [ "$(basename "$(readlink /opt/xnurse/current)")" != "$current" ]; then
  for sha in "$former" "$current"; do
    rm -rf "/opt/xnurse/releases/$sha"
    cp -a "$template" "/opt/xnurse/releases/$sha"
    echo "$sha" > "/opt/xnurse/releases/$sha/RELEASE"
  done
  ln -sfn "/opt/xnurse/releases/$former" /opt/xnurse/former
  ln -sfn "/opt/xnurse/releases/$current" /opt/xnurse/current
  systemctl restart xnurse-api xnurse-site
fi

# The programs of the working tree, and the timer at the pace of the laboratory.
install -m 755 /repo/infra/server/{release,update,instances}.sh /usr/local/lib/xnurse/
printf '[Timer]\nOnCalendar=\nOnActiveSec=5s\nOnUnitInactiveSec=10s\nAccuracySec=1s\n' > /etc/systemd/system/xnurse-update.timer.d/95-panel-dev.conf
printf '[Service]\nEnvironment=OUTSIDE_LINEAR=http://127.0.0.1:8098/linear OUTSIDE_GITHUB=http://127.0.0.1:8097/github\n' > /etc/systemd/system/xnurse-panel-outside.service.d/drill.conf
printf '[Unit]\nDescription=GitHub of the laboratory\n[Service]\nExecStart=%s %s/github.ts\nRestart=always\n' "$bun" "$dev" > /etc/systemd/system/lab-github.service
systemctl daemon-reload
systemctl restart lab-github xnurse-panel-outside xnurse-update.timer
