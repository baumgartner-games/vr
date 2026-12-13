#!/usr/bin/env bash
# Baut und installiert Modul + Addon, startet Garry's Mod über Steam im Fenster (beide Augen
# nebeneinander) mit einer Karte und wartet, bis das Addon geladen ist. docs/agents/gmod-vr.md.
#
#   native/gmod-vr/spiel-starten.sh                       # gm_construct
#   native/gmod-vr/spiel-starten.sh d1_trainstation_01    # Half-Life 2 (muss installiert sein)
#   native/gmod-vr/spiel-starten.sh de_dust2              # Counter-Strike: Source
#   BREITE=1920 HOEHE=960 native/gmod-vr/spiel-starten.sh # Fenstergröße (= beide Augen)
#
# Danach: native/mac-host/.build/release/bgvr-host --source=gmod
set -euo pipefail
cd "$(dirname "$0")"

KARTE="${1:-gm_construct}"
BREITE="${BREITE:-1920}"
HOEHE="${HOEHE:-960}"
STEAM="$HOME/Library/Application Support/Steam/Steam.AppBundle/Steam/Contents/MacOS/steam_osx"
GMOD="${GMOD_PFAD:-$HOME/Library/Application Support/Steam/steamapps/common/GarrysMod/garrysmod}"

if pgrep -f "GarrysMod_Signed.app/Contents/MacOS/gmod" >/dev/null; then
  echo "Garry's Mod läuft schon — erst beenden (das Modul wird nur beim Start geladen)."
  exit 1
fi

./build.sh

# Über Steam starten (sonst fehlt dem Spiel die App-ID). -condebug schreibt garrysmod/console.log.
rm -f "$GMOD/console.log"
"$STEAM" -applaunch 4000 -windowed -noborder -w "$BREITE" -h "$HOEHE" -condebug -novid \
  +gamemode sandbox +map "$KARTE" >/dev/null 2>&1 &

echo "Garry's Mod startet mit $KARTE (${BREITE}×${HOEHE}), Protokoll: $GMOD/console.log"
for _ in $(seq 1 180); do
  if grep -q "\[bgvr\] geladen" "$GMOD/console.log" 2>/dev/null; then
    echo "Addon geladen."
    exit 0
  fi
  sleep 1
done
echo "Nach drei Minuten kein „[bgvr] geladen“ im Protokoll — Fenster ansehen (Dialog von macOS oder Steam?)."
exit 1
