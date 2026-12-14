#include "android_util.h"

#include <android/bitmap.h>
#include <android/log.h>
#include <jni.h>

#include <algorithm>
#include <cstring>

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "BGVR", __VA_ARGS__)

namespace {
struct Env {
  android_app* app;
  JNIEnv* env = nullptr;
  explicit Env(android_app* a) : app(a) { app->activity->vm->AttachCurrentThread(&env, nullptr); }
  ~Env() {
    if (env->ExceptionCheck()) {
      env->ExceptionDescribe();
      env->ExceptionClear();
    }
    // Der Thread bleibt angehängt — er ruft öfter, und Ablösen kostet jedes Mal.
  }
  bool failed() {
    if (!env->ExceptionCheck()) return false;
    env->ExceptionDescribe();
    env->ExceptionClear();
    return true;
  }
};
}  // namespace

std::string intentString(android_app* app, const char* key) {
  Env e(app);
  JNIEnv* env = e.env;
  jobject activity = app->activity->clazz;
  jclass acl = env->GetObjectClass(activity);
  jobject intent = env->CallObjectMethod(activity, env->GetMethodID(acl, "getIntent", "()Landroid/content/Intent;"));
  std::string out;
  if (intent) {
    jclass icl = env->GetObjectClass(intent);
    jstring k = env->NewStringUTF(key);
    auto v = (jstring)env->CallObjectMethod(
        intent, env->GetMethodID(icl, "getStringExtra", "(Ljava/lang/String;)Ljava/lang/String;"), k);
    if (v) {
      const char* c = env->GetStringUTFChars(v, nullptr);
      out = c;
      env->ReleaseStringUTFChars(v, c);
    }
  }
  return out;
}

bool acquireLowLatencyWifi(android_app* app) {
  Env e(app);
  JNIEnv* env = e.env;
  jobject activity = app->activity->clazz;
  jclass ctx = env->FindClass("android/content/Context");
  jobject wm = env->CallObjectMethod(
      activity, env->GetMethodID(ctx, "getSystemService", "(Ljava/lang/String;)Ljava/lang/Object;"),
      env->NewStringUTF("wifi"));
  if (e.failed() || !wm) return false;
  jclass wmc = env->GetObjectClass(wm);
  jobject lock = env->CallObjectMethod(
      wm, env->GetMethodID(wmc, "createWifiLock", "(ILjava/lang/String;)Landroid/net/wifi/WifiManager$WifiLock;"),
      4 /* WIFI_MODE_FULL_LOW_LATENCY */, env->NewStringUTF("bgvr-remote"));
  if (e.failed() || !lock) return false;
  jclass lc = env->GetObjectClass(lock);
  env->CallVoidMethod(lock, env->GetMethodID(lc, "acquire", "()V"));
  if (e.failed()) return false;
  env->NewGlobalRef(lock);  // für die ganze Laufzeit festhalten
  return true;
}

bool drawText(android_app* app, const std::vector<std::string>& lines, int w, int h, std::vector<uint8_t>& rgba) {
  Env e(app);
  JNIEnv* env = e.env;
  jclass bmc = env->FindClass("android/graphics/Bitmap");
  jclass cfc = env->FindClass("android/graphics/Bitmap$Config");
  jobject argb = env->GetStaticObjectField(cfc, env->GetStaticFieldID(cfc, "ARGB_8888", "Landroid/graphics/Bitmap$Config;"));
  jobject bmp = env->CallStaticObjectMethod(
      bmc, env->GetStaticMethodID(bmc, "createBitmap", "(IILandroid/graphics/Bitmap$Config;)Landroid/graphics/Bitmap;"),
      w, h, argb);
  if (e.failed() || !bmp) return false;
  env->CallVoidMethod(bmp, env->GetMethodID(bmc, "eraseColor", "(I)V"), (jint)0xD0101418);
  jclass cvc = env->FindClass("android/graphics/Canvas");
  jobject canvas = env->NewObject(cvc, env->GetMethodID(cvc, "<init>", "(Landroid/graphics/Bitmap;)V"), bmp);
  jclass pc = env->FindClass("android/graphics/Paint");
  jobject paint = env->NewObject(pc, env->GetMethodID(pc, "<init>", "(I)V"), 1 /* ANTI_ALIAS_FLAG */);
  env->CallVoidMethod(paint, env->GetMethodID(pc, "setColor", "(I)V"), (jint)0xFFFFFFFF);
  size_t longest = 1;
  for (auto& l : lines) longest = std::max(longest, l.size());
  // Monospace: ein Zeichen ist etwa 0,6 × Schriftgröße breit — die längste Zeile muss passen.
  float size = std::min(float(h) / (lines.size() + 0.6f) * 0.78f, float(w) * 0.95f / (longest * 0.6f));
  env->CallVoidMethod(paint, env->GetMethodID(pc, "setTextSize", "(F)V"), size);
  jclass tfc = env->FindClass("android/graphics/Typeface");
  jobject mono = env->GetStaticObjectField(tfc, env->GetStaticFieldID(tfc, "MONOSPACE", "Landroid/graphics/Typeface;"));
  env->CallObjectMethod(paint, env->GetMethodID(pc, "setTypeface", "(Landroid/graphics/Typeface;)Landroid/graphics/Typeface;"), mono);
  jmethodID drawTextM = env->GetMethodID(cvc, "drawText", "(Ljava/lang/String;FFLandroid/graphics/Paint;)V");
  float lineH = float(h) / (lines.size() + 0.6f);
  for (size_t i = 0; i < lines.size(); i++) {
    jstring s = env->NewStringUTF(lines[i].c_str());
    env->CallVoidMethod(canvas, drawTextM, s, size * 0.4f, lineH * (i + 1), paint);
    env->DeleteLocalRef(s);
  }
  if (e.failed()) return false;
  void* px = nullptr;
  if (AndroidBitmap_lockPixels(env, bmp, &px) != ANDROID_BITMAP_RESULT_SUCCESS) return false;
  AndroidBitmapInfo info;
  AndroidBitmap_getInfo(env, bmp, &info);
  rgba.resize(size_t(w) * h * 4);
  for (int y = 0; y < h; y++) memcpy(rgba.data() + size_t(y) * w * 4, (uint8_t*)px + size_t(y) * info.stride, size_t(w) * 4);
  AndroidBitmap_unlockPixels(env, bmp);
  env->CallVoidMethod(bmp, env->GetMethodID(bmc, "recycle", "()V"));
  env->DeleteLocalRef(canvas);
  env->DeleteLocalRef(paint);
  env->DeleteLocalRef(bmp);
  return true;
}

bool drawMenu(android_app* app, const std::string& title, const std::vector<MenuRow>& rows, int hover,
              const std::string& status, int w, int h, int rowTop, int rowH, std::vector<uint8_t>& rgba) {
  Env e(app);
  JNIEnv* env = e.env;
  jclass bmc = env->FindClass("android/graphics/Bitmap");
  jclass cfc = env->FindClass("android/graphics/Bitmap$Config");
  jobject argb = env->GetStaticObjectField(cfc, env->GetStaticFieldID(cfc, "ARGB_8888", "Landroid/graphics/Bitmap$Config;"));
  jobject bmp = env->CallStaticObjectMethod(
      bmc, env->GetStaticMethodID(bmc, "createBitmap", "(IILandroid/graphics/Bitmap$Config;)Landroid/graphics/Bitmap;"),
      w, h, argb);
  if (e.failed() || !bmp) return false;
  env->CallVoidMethod(bmp, env->GetMethodID(bmc, "eraseColor", "(I)V"), (jint)0xF01A1F2A);
  jclass cvc = env->FindClass("android/graphics/Canvas");
  jobject canvas = env->NewObject(cvc, env->GetMethodID(cvc, "<init>", "(Landroid/graphics/Bitmap;)V"), bmp);
  jclass pc = env->FindClass("android/graphics/Paint");
  jobject paint = env->NewObject(pc, env->GetMethodID(pc, "<init>", "(I)V"), 1 /* ANTI_ALIAS_FLAG */);
  jmethodID setColor = env->GetMethodID(pc, "setColor", "(I)V");
  jmethodID setSize = env->GetMethodID(pc, "setTextSize", "(F)V");
  jmethodID drawTextM = env->GetMethodID(cvc, "drawText", "(Ljava/lang/String;FFLandroid/graphics/Paint;)V");
  jmethodID drawRect = env->GetMethodID(cvc, "drawRect", "(FFFFLandroid/graphics/Paint;)V");
  jclass tfc = env->FindClass("android/graphics/Typeface");
  jobject bold = env->GetStaticObjectField(tfc, env->GetStaticFieldID(tfc, "DEFAULT_BOLD", "Landroid/graphics/Typeface;"));
  jobject normal = env->GetStaticObjectField(tfc, env->GetStaticFieldID(tfc, "DEFAULT", "Landroid/graphics/Typeface;"));
  jmethodID setTypeface =
      env->GetMethodID(pc, "setTypeface", "(Landroid/graphics/Typeface;)Landroid/graphics/Typeface;");
  auto text = [&](const std::string& t, float x, float y, float size, jint color, bool b) {
    env->CallVoidMethod(paint, setColor, color);
    env->CallVoidMethod(paint, setSize, size);
    env->CallObjectMethod(paint, setTypeface, b ? bold : normal);
    jstring s = env->NewStringUTF(t.c_str());
    env->CallVoidMethod(canvas, drawTextM, s, x, y, paint);
    env->DeleteLocalRef(s);
  };
  auto rect = [&](float x0, float y0, float x1, float y1, jint color) {
    env->CallVoidMethod(paint, setColor, color);
    env->CallVoidMethod(canvas, drawRect, x0, y0, x1, y1, paint);
  };
  float pad = w * 0.04f;
  text(title, pad, rowTop * 0.62f, rowTop * 0.42f, (jint)0xFFFFFFFF, true);
  rect(pad, rowTop - 6.f, w - pad, rowTop - 4.f, (jint)0xFF3A4560);
  // Viele Zeilen: zwei Spalten (menuColumns), die zweite beginnt bei der Hälfte.
  int cols = menuColumns(rows.size()), perCol = (int(rows.size()) + cols - 1) / cols;
  float colW = (w - pad) / cols;
  for (size_t i = 0; i < rows.size(); i++) {
    int c = int(i) / perCol;
    float y0 = rowTop + rowH * float(int(i) % perCol);
    float x0 = pad * 0.5f + c * colW, x1 = x0 + colW - pad * 0.5f, tx = x0 + pad * 0.5f;
    if (int(i) == hover) rect(x0, y0 + 3, x1, y0 + rowH - 3, (jint)0xFF2F6FDE);
    else if (rows[i].active) rect(x0, y0 + 3, x1, y0 + rowH - 3, (jint)0xFF2A3A30);
    bool hasHint = !rows[i].hint.empty() && cols == 1;
    text(rows[i].title + (rows[i].active ? "   (läuft)" : ""), tx, y0 + rowH * (hasHint ? 0.5f : 0.64f),
         rowH * 0.38f, (jint)0xFFFFFFFF, true);
    if (hasHint) text(rows[i].hint, tx, y0 + rowH * 0.85f, rowH * 0.25f, (jint)(int(i) == hover ? 0xFFDDE6FF : 0xFF9AA4B8), false);
  }
  text(status, pad, h - rowTop * 0.35f, rowTop * 0.3f, (jint)0xFFFFD27A, false);
  if (e.failed()) return false;
  void* px = nullptr;
  if (AndroidBitmap_lockPixels(env, bmp, &px) != ANDROID_BITMAP_RESULT_SUCCESS) return false;
  AndroidBitmapInfo info;
  AndroidBitmap_getInfo(env, bmp, &info);
  rgba.resize(size_t(w) * h * 4);
  for (int y = 0; y < h; y++) memcpy(rgba.data() + size_t(y) * w * 4, (uint8_t*)px + size_t(y) * info.stride, size_t(w) * 4);
  AndroidBitmap_unlockPixels(env, bmp);
  env->CallVoidMethod(bmp, env->GetMethodID(bmc, "recycle", "()V"));
  env->DeleteLocalRef(canvas);
  env->DeleteLocalRef(paint);
  env->DeleteLocalRef(bmp);
  return true;
}
