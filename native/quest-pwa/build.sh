#!/bin/sh
# Baut die Web-App als Quest-App: eine Trusted Web Activity (Meta-Bubblewrap), die
# https://baumgartner-games.github.io/vr/ in der Engine des Quest Browsers öffnet.
# Kein eigener Code: die App lädt immer die veröffentlichte Seite, ein Deploy auf
# GitHub Pages ist also zugleich das Update der App.
#
#   native/quest-pwa/build.sh            # → native/quest-pwa/build/bgvr-app.apk
#   native/quest-pwa/build.sh install    # … und per adb installieren (ANDROID_SERIAL setzen)
#
# Braucht: Node 18+, Java 17, Android-SDK (wie native/quest-client). Gradle kommt über den
# Wrapper. Signiert wird mit dem Debug-Schlüssel in ~/.android/debug.keystore (nie ins Repo).
# Umgebung: PWA_MANIFEST, PWA_PACKAGE, PWA_MODE (2D|immersive), PWA_VERSION_CODE, PWA_VERSION_NAME
set -eu
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT="$SDK/build-tools/34.0.0"
BUBBLEWRAP=1.24.1
if [ -z "${JAVA_HOME:-}" ] && [ -x /usr/libexec/java_home ]; then
  JAVA_HOME="$(/usr/libexec/java_home -v 17 2>/dev/null || /usr/libexec/java_home)"
fi
ANDROID_HOME="$SDK"
export JAVA_HOME ANDROID_HOME

OUT="$(pwd)/build"
mkdir -p "$OUT/tools"
CORE="$OUT/tools/node_modules/@meta-quest/bubblewrap-core"
if [ ! -d "$CORE" ]; then
  (cd "$OUT/tools" && npm init -y >/dev/null && npm install --no-audit --no-fund "@meta-quest/bubblewrap-core@$BUBBLEWRAP")
fi

KEYSTORE="$HOME/.android/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$HOME/.android"
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KEYSTORE" -storepass android -alias androiddebugkey \
    -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
fi

rm -rf "$OUT/project"
mkdir -p "$OUT/project"
node generate.mjs "$OUT/project" "$CORE"
echo "sdk.dir=$SDK" > "$OUT/project/local.properties"
(cd "$OUT/project" && chmod +x gradlew && ./gradlew --quiet assembleRelease)

UNSIGNED="$OUT/project/app/build/outputs/apk/release/app-release-unsigned.apk"
"$BT/zipalign" -f -p 4 "$UNSIGNED" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
  --out "$OUT/bgvr-app.apk" "$OUT/aligned.apk"
echo "fertig: $OUT/bgvr-app.apk"
echo "SHA-256 des Schlüssels (für .well-known/assetlinks.json):"
"$BT/apksigner" verify --print-certs "$OUT/bgvr-app.apk" | grep SHA-256

if [ "${1:-}" = "install" ]; then
  adb install -r "$OUT/bgvr-app.apk"
fi
