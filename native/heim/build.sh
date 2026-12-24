#!/bin/sh
# Baut die native Quest-App „Zuhause“: OpenXR + GLES + QuickJS, Inhalt ist der gemeinsame Kern aus src/heim/.
#   native/heim/build.sh            # → native/heim/build/heim.apk
#   native/heim/build.sh install    # … und per adb installieren (ANDROID_SERIAL setzen)
# Werkzeuge wie bei native/quest-client. Den Kern holt sich die App später vom Mac (npm run heim), neu gebaut
# werden muss sie nur, wenn sich src/*.cpp ändert.
set -eu
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"; NDK="${ANDROID_NDK_HOME:-$SDK/ndk/27.2.12479018}"; BT="$SDK/build-tools/34.0.0"
OPENXR=1.1.49; QJS=0.19.0
if [ -z "${JAVA_HOME:-}" ]; then JAVA_HOME="$(/usr/libexec/java_home -v 17 2>/dev/null || /usr/libexec/java_home)"; export JAVA_HOME; fi
mkdir -p build/lib/arm64-v8a build/obj build/openxr build/quickjs build/assets
AAR="build/openxr/l-$OPENXR.aar"
if [ ! -f "$AAR" ]; then
  curl -sfL -o "$AAR" "https://repo1.maven.org/maven2/org/khronos/openxr/openxr_loader_for_android/$OPENXR/openxr_loader_for_android-$OPENXR.aar"
  (cd build/openxr && unzip -oq "l-$OPENXR.aar")
fi
if [ ! -f build/quickjs/$QJS.zip ]; then
  curl -sfL -o build/quickjs/$QJS.zip "https://github.com/quickjs-ng/quickjs/releases/download/v$QJS/quickjs-amalgam.zip"
  (cd build/quickjs && unzip -oq $QJS.zip)
fi
XI=build/openxr/prefab/modules/headers/include; XL=build/openxr/prefab/modules/openxr_loader/libs/android.arm64-v8a
T="$NDK/toolchains/llvm/prebuilt/darwin-x86_64/bin/aarch64-linux-android29"; G="$NDK/sources/android/native_app_glue"
F="-O2 -fPIC -I$XI -I$G -Ibuild/quickjs -DANDROID"
[ -f build/obj/quickjs.o ] || "$T-clang" $F -w -D_GNU_SOURCE -c build/quickjs/quickjs-amalgam.c -o build/obj/quickjs.o
"$T-clang" $F -c "$G/android_native_app_glue.c" -o build/obj/glue.o
for f in main android; do "$T-clang++" $F -Wall -Wno-missing-field-initializers -std=c++17 -c src/$f.cpp -o build/obj/$f.o; done
"$T-clang++" -shared -o build/lib/arm64-v8a/libheim.so build/obj/*.o -L"$XL" -lopenxr_loader -landroid -llog -lEGL -lGLESv3 -lmediandk -lcamera2ndk -laaudio -ljnigraphics -lm -static-libstdc++ -Wl,-u,ANativeActivity_onCreate -Wl,--no-undefined
cp "$XL/libopenxr_loader.so" build/lib/arm64-v8a/
(cd ../.. && npx esbuild src/heim/nativ.ts --bundle --format=iife --target=es2020 --minify --log-level=warning --outfile=native/heim/build/assets/kern.js)
rm -f build/u.apk build/a.apk
"$BT/aapt2" link -o build/u.apk --manifest AndroidManifest.xml -I "$SDK/platforms/android-34/android.jar" -A build/assets
(cd build && zip -qr u.apk lib)
"$BT/zipalign" -f -p 4 build/u.apk build/a.apk
K="$HOME/.android/debug.keystore"
if [ ! -f "$K" ]; then mkdir -p "$HOME/.android"; "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$K" -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"; fi
"$BT/apksigner" sign --ks "$K" --ks-pass pass:android --key-pass pass:android --out build/heim.apk build/a.apk
echo "fertig: $(pwd)/build/heim.apk"
if [ "${1:-}" = install ]; then adb install -r build/heim.apk; fi
