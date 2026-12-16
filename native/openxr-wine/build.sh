#!/bin/sh
# Baut die BGVR-OpenXR-Laufzeit (Windows-DLL, x64) mit mingw-w64: brew install mingw-w64
set -e
cd "$(dirname "$0")"
mkdir -p build
x86_64-w64-mingw32-g++ -std=c++17 -O2 -shared -Iinclude -o build/bgvr_xr.dll runtime/bgvr_xr.cpp \
  -static -static-libgcc -static-libstdc++ -ld3d11 -ld3dcompiler -ldxgi -lws2_32 -luser32 -Wl,--kill-at
cat > build/bgvr_xr.json <<J
{
  "file_format_version": "1.0.0",
  "runtime": { "name": "BGVR Quest (Wine)", "library_path": "C:\\\\bgvr\\\\bgvr_xr.dll" }
}
J
echo "gebaut: build/bgvr_xr.dll"
