#!/usr/bin/env bash
# Baut das binäre Modul gmcl_bgvr (x86_64 — Garry's Mod läuft auf Apple Silicon unter Rosetta)
# und legt es samt Lua-Addon in die Garry's-Mod-Installation. Siehe docs/agents/gmod-vr.md.
#
#   native/gmod-vr/build.sh            # bauen + installieren
#   native/gmod-vr/build.sh entfernen  # Modul und Addon wieder herausnehmen
#
# Die Header von Facepunch (gmod-module-base) kommen beim ersten Bau aus dem Netz nach
# build/ — sie liegen nicht im Repository.
set -euo pipefail
cd "$(dirname "$0")"

GMOD="${GMOD_PFAD:-$HOME/Library/Application Support/Steam/steamapps/common/GarrysMod/garrysmod}"
BASE_COMMIT=e0156e5f96cd0bad8eed738f0d20e2c9a14b2a0d
BUILD=build

if [[ "${1:-}" == "entfernen" ]]; then
  rm -f "$GMOD/lua/bin/gmcl_bgvr_osx.dll" "$GMOD/lua/bin/gmcl_bgvr_osx64.dll"
  rm -rf "$GMOD/addons/bgvr"
  echo "Modul und Addon entfernt."
  exit 0
fi

mkdir -p "$BUILD"
if [[ ! -d "$BUILD/gmod-module-base" ]]; then
  git clone -q https://github.com/Facepunch/gmod-module-base.git "$BUILD/gmod-module-base"
  git -C "$BUILD/gmod-module-base" checkout -q "$BASE_COMMIT"
fi

# Welche Architektur hat das Spiel? (Rosetta: x86_64)
BIN="$(dirname "$GMOD")/hl2_osx"
[[ -e "$BIN" ]] || BIN="$(ls -d "$(dirname "$GMOD")"/*.app/Contents/MacOS/* 2>/dev/null | head -1 || true)"
ARCH=x86_64
if [[ -n "$BIN" && -e "$BIN" ]] && lipo -archs "$BIN" 2>/dev/null | grep -q arm64 && ! lipo -archs "$BIN" | grep -q x86_64; then
  ARCH=arm64
fi

clang++ -arch "$ARCH" -std=c++17 -O2 -shared -fPIC -fvisibility=hidden \
  -I "$BUILD/gmod-module-base/include" \
  -o "$BUILD/gmcl_bgvr_osx64.dll" modul/bgvr.cpp
echo "gebaut: $BUILD/gmcl_bgvr_osx64.dll ($ARCH)"

if [[ ! -d "$GMOD" ]]; then
  echo "Garry's Mod nicht gefunden ($GMOD) — nur gebaut, nicht installiert."
  exit 0
fi
mkdir -p "$GMOD/lua/bin" "$GMOD/addons"
# Zweig „x86-64“ sucht *_osx64.dll, der Hauptzweig *_osx.dll — beide hinlegen.
cp "$BUILD/gmcl_bgvr_osx64.dll" "$GMOD/lua/bin/gmcl_bgvr_osx64.dll"
cp "$BUILD/gmcl_bgvr_osx64.dll" "$GMOD/lua/bin/gmcl_bgvr_osx.dll"
rm -rf "$GMOD/addons/bgvr"
cp -R addon "$GMOD/addons/bgvr"
echo "installiert nach $GMOD (lua/bin, addons/bgvr)"
