#!/bin/bash
# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
#
# SchmidbaurPM im Codespace testen.
#
#   bash codespace.sh           bauen und starten, danach steht die Adresse da
#   bash codespace.sh beispieldaten       Beispielprojekte anlegen
#   bash codespace.sh beispieldaten neu   Beispielprojekte löschen und frisch anlegen
#   bash codespace.sh stop      anhalten, die Testdaten bleiben erhalten
#   bash codespace.sh status    zeigt, welcher Stand läuft
#   bash codespace.sh log       Meldungen der Dienste ansehen (Ende mit Strg+C)
#
# Das Skript ist nur für Tests gedacht. Es löscht keine Daten, außer bei
# "beispieldaten neu", und dann nur den Arbeitsbereich "Beispielbetrieb".

set -euo pipefail
cd "$(dirname "$0")"

PORT=8080
GEHEIM=.devcontainer/.env.local # steht in .gitignore

schritt() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fehler() {
  printf '\n\033[31mAbgebrochen: %s\033[0m\n' "$1" >&2
  exit 1
}

BEFEHL=start
LOKAL=nein
NEU=()
for wert in "$@"; do
  case "$wert" in
    start | stop | status | log | beispieldaten) BEFEHL=$wert ;;
    neu) NEU=(--neu) ;;
    --lokal) LOKAL=ja ;;
    *) fehler "Unbekannte Angabe \"$wert\". Möglich sind: start, stop, status, log, beispieldaten." ;;
  esac
done

if [ ${#NEU[@]} -gt 0 ] && [ "$BEFEHL" != beispieldaten ]; then
  fehler "\"neu\" gibt es nur zusammen mit beispieldaten."
fi

# Schutz vor einem versehentlichen Start auf dem Server.
if [ "${CODESPACES:-}" != "true" ] && [ "$LOKAL" = nein ]; then
  fehler "Das hier ist kein Codespace. Dieses Skript ist nicht für den Server gedacht."
fi

if [ "${CODESPACES:-}" = "true" ]; then
  export SCHEMA=https SSL_AKTIV=1
  export HOST_NAME="${CODESPACE_NAME}-${PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  export SCHEMA=http SSL_AKTIV=0 HOST_NAME="localhost:${PORT}"
fi
export ADRESSE="${SCHEMA}://${HOST_NAME}"

# Zufällige Schlüssel, einmalig je Codespace.
if [ ! -f "$GEHEIM" ]; then
  zufall() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
  (umask 077 && printf 'SECRET_KEY=%s\nLIVE_SERVER_SECRET_KEY=%s\n' "$(zufall)" "$(zufall)" >"$GEHEIM")
fi

dienste() { docker compose --env-file "$GEHEIM" -f .devcontainer/docker-compose.yml "$@"; }

stand() {
  echo "Branch:  $(git rev-parse --abbrev-ref HEAD)"
  echo "Stand:   $(git log -1 --format='%h vom %cd, %s' --date=format:'%d.%m.%Y %H:%M')"
  if [ -n "$(git status --porcelain)" ]; then
    echo "Hinweis: Im Codespace gibt es Änderungen, die nicht auf GitHub sind."
  fi
}

case "$BEFEHL" in
  stop)
    dienste stop
    echo "Angehalten. Die Testdaten sind noch da."
    exit 0
    ;;
  status)
    stand
    echo "Adresse: $ADRESSE"
    dienste ps --format 'table {{.Service}}\t{{.Status}}'
    exit 0
    ;;
  beispieldaten)
    if ! curl -fsS -o /dev/null "http://localhost:${PORT}/api/instances/" 2>/dev/null; then
      fehler "Die Anwendung läuft nicht. Zuerst: bash codespace.sh"
    fi
    dienste exec -T api python manage.py schmidbaur_beispieldaten "${NEU[@]}" ||
      fehler "Es wurde nichts angelegt. Der Grund steht darüber."
    echo "Ansehen: $ADRESSE/beispiel/"
    exit 0
    ;;
  log)
    dienste logs -f --tail 50
    exit 0
    ;;
esac

BEGINN=$SECONDS
schritt "1/4  Programme prüfen"
stand
docker info >/dev/null 2>&1 || fehler "Docker läuft nicht. Kurz warten und erneut starten."

export PATH="$HOME/.local/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
SOLL="$(cat .node-version)"
node_passt() { command -v node >/dev/null && [ "$(printf '%s\n%s\n' "$SOLL" "$(node -v | tr -d v)" | sort -V | head -1)" = "$SOLL" ]; }
if ! node_passt; then
  NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  [ -s "$NVM_DIR/nvm.sh" ] || fehler "Node $SOLL fehlt."
  # nvm verträgt "set -eu" nicht.
  set +eu
  . "$NVM_DIR/nvm.sh"
  nvm install "$SOLL" >/dev/null
  nvm use "$SOLL" >/dev/null
  set -eu
  node_passt || fehler "Node $SOLL ließ sich nicht installieren."
fi
mkdir -p "$HOME/.local/bin"
corepack enable --install-directory "$HOME/.local/bin" pnpm
echo "Node:    $(node -v), pnpm $(pnpm -v)"

schritt "2/4  Oberfläche bauen (beim ersten Mal mehrere Minuten)"
# Leere Adressen heißen: Die Oberfläche nutzt die Adresse, unter der sie geöffnet wird.
export VITE_API_BASE_URL="" VITE_WEB_BASE_URL="" VITE_ADMIN_BASE_URL="" VITE_SPACE_BASE_URL="" VITE_LIVE_BASE_URL=""
export VITE_ADMIN_BASE_PATH=/god-mode VITE_SPACE_BASE_PATH=/spaces VITE_LIVE_BASE_PATH=/live
export TURBO_TELEMETRY_DISABLED=1
CI=true pnpm install --frozen-lockfile
pnpm turbo run build --filter=web --filter=admin --filter=live --output-logs=errors-only

schritt "3/4  Dienste starten"
dienste up -d --build --quiet-pull
# Neuen Programmstand in die laufenden Dienste übernehmen und Datenbank anpassen.
dienste up -d --force-recreate --no-deps migrator api worker beat-worker live proxy

schritt "4/4  Warten, bis alles antwortet"
bereit=nein
for _ in $(seq 1 120); do
  if curl -fsS -o /dev/null "http://localhost:${PORT}/api/instances/" 2>/dev/null &&
    curl -fsS -o /dev/null "http://localhost:${PORT}/live/health" 2>/dev/null &&
    curl -fsS -o /dev/null "http://localhost:${PORT}/" 2>/dev/null; then
    bereit=ja
    break
  fi
  printf '.'
  sleep 3
done
echo
if [ "$bereit" = nein ]; then
  dienste ps --all --format 'table {{.Service}}\t{{.Status}}'
  dienste logs --tail 15 proxy migrator api
  fehler "Die Anwendung antwortet nach 6 Minuten nicht. Die letzten Meldungen stehen oben."
fi

EINGERICHTET="$(curl -fsS "http://localhost:${PORT}/api/instances/" | grep -o '"is_setup_done": *true' || true)"
printf '\n\033[32mFertig nach %s Minuten.\033[0m\n' "$(((SECONDS - BEGINN + 59) / 60))"
stand
echo "Adresse: $ADRESSE"
if [ -z "$EINGERICHTET" ]; then
  echo
  echo "Erster Start: Zuerst $ADRESSE/god-mode/ öffnen und das Testkonto anlegen."
  echo "Danach hier im Terminal: bash codespace.sh beispieldaten"
fi
