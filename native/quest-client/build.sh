#!/bin/sh
# Baut die Quest-App ohne Gradle: NDK-clang → libbgvrremote.so, aapt2 → APK, zipalign, apksigner.
# Braucht: Android-SDK (platforms;android-34, build-tools;34.0.0, ndk;27.2.12479018), Java 17.
#
#   native/quest-client/build.sh            # baut build/bgvr-remote.apk
#   native/quest-client/build.sh install    # … und installiert per adb
#
# Der OpenXR-Loader (Khronos, Apache-2.0) wird beim ersten Bau von Maven Central geholt.
# Signiert wird mit einem Debug-Schlüssel in ~/.android/debug.keystore (wird angelegt, nie ins Repo).
set -eu
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
NDK="${ANDROID_NDK_HOME:-$SDK/ndk/27.2.12479018}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
API=29
OPENXR_VERSION=1.1.49
if [ -z "${JAVA_HOME:-}" ] && [ -x /usr/libexec/java_home ]; then
  JAVA_HOME="$(/usr/libexec/java_home -v 17 2>/dev/null || /usr/libexec/java_home)"
  export JAVA_HOME
fi

OUT=build
mkdir -p "$OUT/lib/arm64-v8a" "$OUT/obj" "$OUT/openxr"

# OpenXR-Loader + Header
AAR="$OUT/openxr/openxr_loader_for_android-$OPENXR_VERSION.aar"
if [ ! -f "$AAR" ]; then
  curl -sfL -o "$AAR" "https://repo1.maven.org/maven2/org/khronos/openxr/openxr_loader_for_android/$OPENXR_VERSION/openxr_loader_for_android-$OPENXR_VERSION.aar"
  (cd "$OUT/openxr" && unzip -oq "openxr_loader_for_android-$OPENXR_VERSION.aar")
fi
XR_INC="$OUT/openxr/prefab/modules/headers/include"
XR_LIB="$OUT/openxr/prefab/modules/openxr_loader/libs/android.arm64-v8a"

HOST_TAG=darwin-x86_64
CXX="$NDK/toolchains/llvm/prebuilt/$HOST_TAG/bin/aarch64-linux-android$API-clang++"
CC="$NDK/toolchains/llvm/prebuilt/$HOST_TAG/bin/aarch64-linux-android$API-clang"
GLUE="$NDK/sources/android/native_app_glue"

FLAGS="-O2 -fPIC -Wall -Wno-unused-function -I$XR_INC -I$GLUE -DANDROID"
"$CC" $FLAGS -c "$GLUE/android_native_app_glue.c" -o "$OUT/obj/glue.o"
for f in main decoder net audio android_util; do
  "$CXX" $FLAGS -std=c++17 -c "src/$f.cpp" -o "$OUT/obj/$f.o"
done
"$CXX" -shared -o "$OUT/lib/arm64-v8a/libbgvrremote.so" "$OUT"/obj/*.o \
  -L"$XR_LIB" -lopenxr_loader -landroid -llog -lEGL -lGLESv3 -lmediandk -laaudio -lnativewindow -ljnigraphics \
  -static-libstdc++ -Wl,-u,ANativeActivity_onCreate -Wl,--no-undefined
cp "$XR_LIB/libopenxr_loader.so" "$OUT/lib/arm64-v8a/"

# APK
rm -f "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/aapt2" link -o "$OUT/unsigned.apk" --manifest AndroidManifest.xml -I "$PLATFORM"
(cd "$OUT" && zip -qr unsigned.apk lib)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

KEYSTORE="$HOME/.android/debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$HOME/.android"
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KEYSTORE" -storepass android -alias androiddebugkey \
    -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
fi
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
  --out "$OUT/bgvr-remote.apk" "$OUT/aligned.apk"
echo "fertig: $(pwd)/$OUT/bgvr-remote.apk"

if [ "${1:-}" = "install" ]; then
  adb install -r "$OUT/bgvr-remote.apk"
fi
