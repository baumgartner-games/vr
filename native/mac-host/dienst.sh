#!/usr/bin/env bash
# Der Mac-Host als Hintergrunddienst (docs/agents/spielemenue.md): baut bgvr-host, packt ihn als
# „BGVR Host.app“ nach ~/Applications (eigene Kennung, damit macOS die Freigaben Bildschirmaufnahme
# und Bedienungshilfen über Neubauten hinweg behält) und richtet einen launchd-Agenten ein, der ihn
# beim Anmelden im Spiele-Menü startet (`--menue`). Im Leerlauf wartet er blockierend auf UDP.
# spiele.json wird nach ~/Library/Application Support/BGVR/ kopiert — nach einer Änderung daran
# dieses Skript noch einmal laufen lassen. Skripte der Profile (Garry's Mod) laufen aus dem Haupt-Checkout des Repositorys.
#
#   native/mac-host/dienst.sh             # bauen, installieren, (neu) starten
#   native/mac-host/dienst.sh stoppen     # anhalten (z. B. um bgvr-host von Hand zu starten)
#   native/mac-host/dienst.sh starten     # wieder an
#   native/mac-host/dienst.sh status      # läuft er, Rechte, letzte Zeilen des Protokolls
#   native/mac-host/dienst.sh entfernen   # Dienst und App wieder weg
set -euo pipefail
cd "$(dirname "$0")"
HERE="$(pwd)"

LABEL=de.baumgartner.vr.host
APP="$HOME/Applications/BGVR Host.app"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/bgvr-host.log"
DOMAIN="gui/$(id -u)"

case "${1:-installieren}" in
  stoppen)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    echo "Dienst angehalten (startet beim nächsten Anmelden wieder; ganz weg: $0 entfernen)."
    exit 0
    ;;
  starten)
    launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null || launchctl kickstart -k "$DOMAIN/$LABEL"
    echo "Dienst läuft."
    exit 0
    ;;
  status)
    launchctl print "$DOMAIN/$LABEL" 2>/dev/null | grep -E "state =|pid =|last exit" || echo "Dienst nicht geladen."
    grep -E "Rechte|Spiele-Menü aus" "$LOG" 2>/dev/null | tail -2 || true
    echo "--- $LOG"
    tail -n 15 "$LOG" 2>/dev/null || true
    exit 0
    ;;
  entfernen)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    rm -rf "$APP"
    echo "Dienst und App entfernt (die Einträge in Datenschutz & Sicherheit kann man dort löschen)."
    exit 0
    ;;
  installieren) ;;
  *)
    echo "unbekannt: $1 (installieren | stoppen | starten | status | entfernen)"
    exit 1
    ;;
esac

swift build -c release
BIN="$HERE/.build/release/bgvr-host"

# App-Hülle: eigene Kennung, kein Dock-Symbol.
# Skripte aus dem Haupt-Checkout (nicht aus einem Arbeitsbaum, der wieder verschwindet).
REPO="${REPO:-$(git worktree list --porcelain | awk '/^worktree /{print $2; exit}')}"
DATA="$HOME/Library/Application Support/BGVR"
mkdir -p "$DATA"
cp "$HERE/spiele.json" "$DATA/spiele.json"

# Die App nur anfassen, wenn sich das Programm geändert hat: macOS bindet die Freigaben
# (Bildschirmaufnahme, Bedienungshilfen) an die Signatur — ein Neubau heißt sonst neu erlauben.
if ! cmp -s "$BIN" "$APP/Contents/MacOS/bgvr-host"; then
  rm -rf "$APP"
  mkdir -p "$APP/Contents/MacOS"
  cp "$BIN" "$APP/Contents/MacOS/bgvr-host"
  cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$LABEL</string>
  <key>CFBundleName</key><string>BGVR Host</string>
  <key>CFBundleDisplayName</key><string>BGVR Host</string>
  <key>CFBundleExecutable</key><string>bgvr-host</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSUIElement</key><true/>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
</dict>
</plist>
EOF
  # Festes, selbst signiertes Zertifikat „BGVR Local Signing“ im Schlüsselbund (wie bei WoWPad):
  # macOS erkennt die App nach jedem Neubau wieder, die Freigaben bleiben. Fehlt es: ad hoc.
  if security find-identity -p codesigning 2>/dev/null | grep -q "BGVR Local Signing"; then
    codesign --force --sign "BGVR Local Signing" --identifier "$LABEL" "$APP"
    echo "neu gebaut, signiert mit „BGVR Local Signing“ (Freigaben bleiben)"
  else
    codesign --force --sign - --identifier "$LABEL" "$APP"
    echo "neu gebaut, ad hoc signiert — die Freigaben in den Systemeinstellungen einmal neu setzen"
    echo "(dauerhaft: Zertifikat „BGVR Local Signing“ anlegen, siehe docs/agents/spielemenue.md)"
  fi
else
  echo "Programm unverändert, App bleibt (Freigaben bleiben gültig)"
fi

mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$APP/Contents/MacOS/bgvr-host</string>
    <string>--menue</string>
    <string>--hevc</string>
    <string>--mbps=45</string>
    <string>--max-qp=24</string>
    <string>--no-aq</string>
    <string>--spiele=$DATA/spiele.json</string>
    <string>--repo=$REPO</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <!-- Gestartete Spiele (und Steam) gehören nicht zum Dienst: beim Anhalten nicht mitbeenden. -->
  <key>AbandonProcessGroup</key><true/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
# bootout kehrt zurück, bevor der Dienst ganz weg ist; bootstrap gleich danach scheitert dann
# (Fehler 5) und der Dienst bliebe aus. Darum ein paar Versuche.
for _ in 1 2 3 4 5 6 7 8 9 10; do
  launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null && break
  sleep 1
done
launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || { echo "Dienst ließ sich nicht starten"; exit 1; }
echo "Dienst $LABEL läuft (Protokoll: $LOG)."
sleep 2
grep -E "Rechte" "$LOG" | tail -1 || true
echo "Fehlt eine Freigabe: Systemeinstellungen → Datenschutz & Sicherheit → Bildschirmaufnahme bzw."
echo "Bedienungshilfen → „BGVR Host“ einschalten, dann: $0 starten"
