#!/usr/bin/env bash
# Startet ein Windows-VR-Spiel in der CrossOver-Bottle „Steam“ über OpenComposite und unsere
# OpenXR-Laufzeit (docs/agents/openxr-wine.md) und wartet, bis es beendet ist. Das Spiele-Menü
# (spiele.json) ruft es als `skript` auf und beendet es mit SIGTERM — dann geht auch das Spiel zu.
# Der Prozesspfad von Wine-Programmen taugt nicht zum Erkennen (proc_pidpath zeigt eine Datei aus
# winetemp), darum hält dieses Skript das Spiel selbst.
#
#   native/openxr-wine/vr-spiel-starten.sh thelab
#   native/openxr-wine/vr-spiel-starten.sh thelab --zeigen   # Pfade und Suchmuster, ohne Start
set -uo pipefail
cd "$(dirname "$0")"

WINE=/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine
BOTTLE="$HOME/Library/Application Support/CrossOver/Bottles/Steam/drive_c"
STEAMAPPS="$BOTTLE/Program Files (x86)/Steam/steamapps/common"

ARGS=()
# Spiel → Ordner unter steamapps/common und Programm darin (64 Bit). Neues Spiel: eine Zeile hier
# und ein Profil in native/mac-host/spiele.json (mit `datei` auf die .exe).
case "${1:-thelab}" in
  thelab) ORDNER='The Lab'; EXE='TheLab/win64/TheLab.exe' ;;
  aperture-hand-lab) ORDNER='Aperture Hand Lab'; EXE='Knux.exe' ;;
  blocks) ORDNER='Blocks'; EXE='Blocks.exe' ;;
  # Laufen noch nicht (docs/agents/openxr-wine.md): Portal Stories VR beendet sich nach dem
  # Sitzungsstart, Earth VR rendert mit OpenGL, Open Brush mit D3D12 (mit -force-d3d11 hängt es).
  portal-stories-vr) ORDNER='Portal Stories VR'; EXE='Lift/Binaries/Win64/Lift-Win64-Shipping.exe' ;;
  open-brush) ORDNER='Open Brush'; EXE='OpenBrush.exe' ;;
  earth-vr) ORDNER='Google Earth VR'; EXE='Earth.exe' ;;
  *) echo "unbekanntes Spiel: $1"; exit 2 ;;
esac
EXE_WIN="C:\\Program Files (x86)\\Steam\\steamapps\\common\\$ORDNER\\${EXE//\//\\}"
NAME="${EXE##*/}"
MUSTER="\\\\${NAME%.exe}[.]exe"  # pgrep -f: „\TheLab[.]exe“ in der Wine-Kommandozeile
# openvr_api.dll im Spiel (nur 64 Bit) → OpenComposite. OpenXR-Spiele haben keine, die laden die
# Laufzeit direkt.
OVR=()
while IFS= read -r -d '' f; do
  file "$f" | grep -q "x86-64" && OVR+=("$f")
done < <(find "$STEAMAPPS/$ORDNER" -iname openvr_api.dll -print0 2>/dev/null)
if [[ "${2:-}" == "--zeigen" ]]; then
  printf '%s\n' "$EXE_WIN" "$MUSTER" ${OVR[@]+"${OVR[@]}"}
  exit 0
fi

# Die gepatchte CrossOver-Kommandozeile braucht /tmp/hook.dylib (legt sonst erst die App an).
[[ -f /tmp/hook.dylib ]] || cp /Applications/CrossOver.app/Contents/MacOS/hook.dylib /tmp/

# Laufzeit und OpenComposite auf Stand bringen (nur, wenn gebaut bzw. vorhanden).
if [[ -f build/bgvr_xr.dll ]] && ! cmp -s build/bgvr_xr.dll "$BOTTLE/bgvr/bgvr_xr.dll"; then
  mkdir -p "$BOTTLE/bgvr" && cp build/bgvr_xr.dll build/bgvr_xr.json "$BOTTLE/bgvr/"
fi
if [[ -f build/openvr_api.dll ]]; then
  for f in ${OVR[@]+"${OVR[@]}"}; do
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
    "$WINE" --bottle Steam --cx-app "$EXE_WIN" ${ARGS[@]+"${ARGS[@]}"} >"$SPIELLOG" 2>&1 &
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
