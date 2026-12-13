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

# Gerade beendet (Spiele-Menü wechselt)? Kurz warten, bis der alte Prozess weg ist.
for _ in $(seq 1 20); do
  pgrep -x gmod >/dev/null || break
  sleep 1
done
if pgrep -x gmod >/dev/null; then
  echo "Garry's Mod läuft schon — erst beenden (das Modul wird nur beim Start geladen)."
  exit 1
fi

./build.sh

# Fenster größer als 1920 × 1080? macOS begrenzt ein Fenster auf seinen Bildschirm. Darum ein
# virtueller Bildschirm in passender Größe (90 Hz) als Hauptbildschirm, solange Garry's Mod läuft —
# unabhängig vom Monitor. Schärfe in der Brille hängt an der Fenstergröße (docs/agents/gmod-vr.md).
if [[ "$BREITE" -gt 1920 || "$HOEHE" -gt 1080 ]]; then
  if [[ ! -x build/virtueller-bildschirm || virtueller-bildschirm.m -nt build/virtueller-bildschirm ]]; then
    mkdir -p build
    clang -fobjc-arc -O2 virtueller-bildschirm.m -framework Foundation -framework CoreGraphics \
      -o build/virtueller-bildschirm 2>/dev/null
  fi
  pkill -x virtueller-bildschirm 2>/dev/null || true
  VB_LOG="$(mktemp -t bgvr-bildschirm)"
  nohup build/virtueller-bildschirm "$BREITE" $((BREITE * 9 / 16 > HOEHE ? BREITE * 9 / 16 : HOEHE)) 90 >"$VB_LOG" 2>&1 &
  for _ in $(seq 1 50); do grep -q "^bereit" "$VB_LOG" && break; sleep 0.2; done
  cat "$VB_LOG"
fi

# Über Steam starten (sonst fehlt dem Spiel die App-ID). -condebug schreibt garrysmod/console.log.
rm -f "$GMOD/console.log"
"$STEAM" -applaunch 4000 -windowed -noborder -w "$BREITE" -h "$HOEHE" -condebug -novid \
  ${GRAFIK:-+mat_motion_blur_enabled 0 +mat_hdr_level 0 +mat_antialias 0 +r_waterforceexpensive 0} \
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
