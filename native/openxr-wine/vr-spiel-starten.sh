#!/usr/bin/env bash
# Startet ein Windows-VR-Spiel in der CrossOver-Bottle „Steam“ über OpenComposite und unsere
# OpenXR-Laufzeit (docs/agents/openxr-wine.md) und wartet, bis es beendet ist. Das Spiele-Menü
# (spiele.json) ruft es als `skript` auf und beendet es mit SIGTERM — dann geht auch das Spiel zu.
# Der Prozesspfad von Wine-Programmen taugt nicht zum Erkennen (proc_pidpath zeigt eine Datei aus
# winetemp), darum hält dieses Skript das Spiel selbst.
#
#   native/openxr-wine/vr-spiel-starten.sh thelab
set -uo pipefail
cd "$(dirname "$0")"

WINE=/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine
BOTTLE="$HOME/Library/Application Support/CrossOver/Bottles/Steam/drive_c"
STEAMAPPS="$BOTTLE/Program Files (x86)/Steam/steamapps/common"

case "${1:-thelab}" in
  thelab)
    EXE_WIN='C:\Program Files (x86)\Steam\steamapps\common\The Lab\TheLab\win64\TheLab.exe'
    MUSTER='win64\\TheLab[.]exe'
    OVR=("$STEAMAPPS/The Lab/TheLab/win64/TheLab_Data/Plugins/x86_64/openvr_api.dll")
    ;;
  *) echo "unbekanntes Spiel: $1"; exit 2 ;;
esac

# Die gepatchte CrossOver-Kommandozeile braucht /tmp/hook.dylib (legt sonst erst die App an).
[[ -f /tmp/hook.dylib ]] || cp /Applications/CrossOver.app/Contents/MacOS/hook.dylib /tmp/

# Laufzeit und OpenComposite auf Stand bringen (nur, wenn gebaut bzw. vorhanden).
if [[ -f build/bgvr_xr.dll ]] && ! cmp -s build/bgvr_xr.dll "$BOTTLE/bgvr/bgvr_xr.dll"; then
  mkdir -p "$BOTTLE/bgvr" && cp build/bgvr_xr.dll build/bgvr_xr.json "$BOTTLE/bgvr/"
fi
if [[ -f build/openvr_api.dll ]]; then
  for f in "${OVR[@]}"; do
    cmp -s build/openvr_api.dll "$f" && continue
    [[ -f "$f.orig" ]] || cp "$f" "$f.orig"
    cp build/openvr_api.dll "$f"
  done
fi

SPIELLOG="$HOME/Library/Logs/bgvr-vr-spiel.log"
laeuft() { pgrep -f "$MUSTER" >/dev/null; }
beenden() {
  echo "[vr-spiel] beende $1"
  pkill -TERM -f "$MUSTER"
  for _ in $(seq 1 20); do laeuft || exit 0; sleep 0.25; done
  pkill -KILL -f "$MUSTER"
  exit 0
}
trap 'beenden "$1"' TERM INT

if laeuft; then
  echo "[vr-spiel] $1 läuft schon"
else
  # Steam der Bottle (Spiele prüfen ihre Lizenz); ohne Fenster.
  if ! pgrep -f 'Steam\\steam.exe' >/dev/null; then
    "$WINE" --bottle Steam 'C:\Program Files (x86)\Steam\steam.exe' -silent >/dev/null 2>&1 &
    for _ in $(seq 1 30); do pgrep -f 'steamwebhelper' >/dev/null && break; sleep 1; done
  fi
  # Unity hängt unter Wine manchmal beim Anlegen des Grafikgeräts (16.12.2026, etwa jeder dritte
  # Start, „GfxDevice: creating device client“ und dann nichts). Darum: kein Bild nach 90 s →
  # beenden und noch einmal.
  XRLOG="$BOTTLE/bgvr_xr.log"
  for versuch in 1 2 3; do
    echo "[vr-spiel] starte $1 (Versuch $versuch), Wine-Protokoll: $SPIELLOG"
    rm -f "$XRLOG"
    "$WINE" --bottle Steam --cx-app "$EXE_WIN" >"$SPIELLOG" 2>&1 &
    for _ in $(seq 1 90); do
      grep -q "^Swapchain" "$XRLOG" 2>/dev/null && break
      sleep 1 & wait $!
    done
    grep -q "^Swapchain" "$XRLOG" 2>/dev/null && break
    echo "[vr-spiel] kein Bild nach 90 s (letzte Zeile: $(tail -n 1 "$SPIELLOG")), neu"
    pkill -KILL -f "$MUSTER"
    sleep 2
  done
fi
# Warten, solange das Spiel läuft (sleep im Hintergrund, damit SIGTERM sofort ankommt).
while laeuft; do sleep 2 & wait $!; done
echo "[vr-spiel] $1 beendet"
