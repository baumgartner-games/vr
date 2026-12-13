#!/usr/bin/env bash
# Baut den Mod, startet Stardew Valley mit SMAPI und lädt auf Wunsch einen
# Test-Spielstand (nur Ordner, die mit VR_ anfangen — die echten bleiben
# unberührt). Siehe docs/agents/stardew-vr.md.
#
#   native/stardew-vr-mod/spiel-starten.sh            # nur starten, Titelbild
#   native/stardew-vr-mod/spiel-starten.sh neu        # neuer Test-Spielstand „Diorama“
#   native/stardew-vr-mod/spiel-starten.sh VR_123456  # diesen Test-Spielstand laden
set -euo pipefail
cd "$(dirname "$0")"

SPIEL="${STARDEW_PFAD:-$HOME/Library/Application Support/Steam/steamapps/common/Stardew Valley/Contents/MacOS}"
LOG="${TMPDIR:-/tmp}/stardew-smapi.log"
PORT=8615

dotnet build -nologo -v q

if curl -s -m 1 "http://localhost:$PORT/karte.json" >/dev/null; then
  echo "Das Spiel läuft schon (Port $PORT) — erst beenden, sonst lädt es den neuen Mod nicht."
  exit 1
fi

(cd "$SPIEL" && SMAPI_USE_CURRENT_SHELL=true ./StardewModdingAPI >"$LOG" 2>&1 &)
echo "Stardew startet, Protokoll: $LOG"

until curl -s -m 1 "http://localhost:$PORT/karte.json" >/dev/null; do sleep 1; done
# Das Titelbild braucht nach dem Server noch einen Augenblick.
sleep 6
case "${1:-}" in
  "") ;;
  neu) curl -s "http://localhost:$PORT/befehl/neues-spiel"; echo ;;
  *) curl -s "http://localhost:$PORT/befehl/laden?name=$1"; echo ;;
esac
