#include "android.h"
#include <android/bitmap.h>
#include <android/log.h>
#include <jni.h>
#include <cstring>
namespace {
struct Env {
  JNIEnv* env = nullptr;
  explicit Env(android_app* a) { a->activity->vm->AttachCurrentThread(&env, nullptr); env->PushLocalFrame(64); }
  ~Env() { schief(); env->PopLocalFrame(nullptr); }
  bool schief() { if (!env->ExceptionCheck()) return false; env->ExceptionDescribe(); env->ExceptionClear(); return true; }
  // NewStringUTF erwartet Javas eigenes UTF-8 und bricht bei Emojis ab, darum über UTF-16.
  jstring text(const std::string& s) {
    std::vector<jchar> o;
    for (size_t i = 0; i < s.size();) {
      unsigned char c = s[i]; int n = c < 0x80 ? 1 : c < 0xE0 ? 2 : c < 0xF0 ? 3 : 4; uint32_t u = n == 1 ? c : c & (0xFF >> (n + 1));
      for (int k = 1; k < n && i + k < s.size(); k++) u = (u << 6) | (s[i + k] & 63);
      i += n;
      if (u >= 0x10000) { u -= 0x10000; o.push_back(0xD800 + (u >> 10)); o.push_back(0xDC00 + (u & 1023)); } else o.push_back(u);
    }
    return env->NewString(o.data(), o.size());
  }
};
}  // namespace
std::string intentText(android_app* app, const char* key) {
  Env e(app); JNIEnv* env = e.env; jobject a = app->activity->clazz;
  jobject in = env->CallObjectMethod(a, env->GetMethodID(env->GetObjectClass(a), "getIntent", "()Landroid/content/Intent;"));
  if (!in) return "";
  auto v = (jstring)env->CallObjectMethod(in, env->GetMethodID(env->GetObjectClass(in), "getStringExtra", "(Ljava/lang/String;)Ljava/lang/String;"), e.text(key));
  if (e.schief() || !v) return "";
  const char* c = env->GetStringUTFChars(v, nullptr); std::string o = c; env->ReleaseStringUTFChars(v, c); return o;
}
bool male(android_app* app, int w, int h, const std::vector<Kasten>& K, const std::vector<Zeile>& Z, std::vector<uint8_t>& rgba) {
  Env e(app); JNIEnv* env = e.env;
  jclass bc = env->FindClass("android/graphics/Bitmap"), cc = env->FindClass("android/graphics/Bitmap$Config"), vc = env->FindClass("android/graphics/Canvas"), pc = env->FindClass("android/graphics/Paint"), tc = env->FindClass("android/graphics/Typeface");
  jobject art = env->GetStaticObjectField(cc, env->GetStaticFieldID(cc, "ARGB_8888", "Landroid/graphics/Bitmap$Config;"));
  jobject bmp = env->CallStaticObjectMethod(bc, env->GetStaticMethodID(bc, "createBitmap", "(IILandroid/graphics/Bitmap$Config;)Landroid/graphics/Bitmap;"), w, h, art);
  if (e.schief() || !bmp) return false;
  jobject cv = env->NewObject(vc, env->GetMethodID(vc, "<init>", "(Landroid/graphics/Bitmap;)V"), bmp), p = env->NewObject(pc, env->GetMethodID(pc, "<init>", "(I)V"), 1);
  jmethodID farbe = env->GetMethodID(pc, "setColor", "(I)V"), groesse = env->GetMethodID(pc, "setTextSize", "(F)V"), schrift = env->GetMethodID(pc, "setTypeface", "(Landroid/graphics/Typeface;)Landroid/graphics/Typeface;"), eck = env->GetMethodID(vc, "drawRoundRect", "(FFFFFFLandroid/graphics/Paint;)V"), text = env->GetMethodID(vc, "drawText", "(Ljava/lang/String;FFLandroid/graphics/Paint;)V");
  jobject fett = env->GetStaticObjectField(tc, env->GetStaticFieldID(tc, "DEFAULT_BOLD", "Landroid/graphics/Typeface;")), normal = env->GetStaticObjectField(tc, env->GetStaticFieldID(tc, "DEFAULT", "Landroid/graphics/Typeface;"));
  for (auto& k : K) { env->CallVoidMethod(p, farbe, (jint)k.f); env->CallVoidMethod(cv, eck, k.x, k.y, k.x + k.b, k.y + k.h, k.rund, k.rund, p); }
  for (auto& z : Z) {
    env->CallVoidMethod(p, farbe, (jint)z.f); env->CallVoidMethod(p, groesse, z.s); env->DeleteLocalRef(env->CallObjectMethod(p, schrift, z.dick ? fett : normal));
    jstring s = e.text(z.t); env->CallVoidMethod(cv, text, s, z.x, z.y, p); env->DeleteLocalRef(s);
  }
  if (e.schief()) return false;
  void* px = nullptr; AndroidBitmapInfo info; AndroidBitmap_getInfo(env, bmp, &info);
  if (AndroidBitmap_lockPixels(env, bmp, &px) != ANDROID_BITMAP_RESULT_SUCCESS) return false;
  rgba.resize(size_t(w) * h * 4);
  for (int y = 0; y < h; y++) memcpy(rgba.data() + size_t(y) * w * 4, (uint8_t*)px + size_t(y) * info.stride, size_t(w) * 4);
  AndroidBitmap_unlockPixels(env, bmp); env->CallVoidMethod(bmp, env->GetMethodID(bc, "recycle", "()V")); return true;
}
bool darf(android_app* app, const char* r) {
  Env e(app); jobject a = app->activity->clazz;
  return e.env->CallIntMethod(a, e.env->GetMethodID(e.env->GetObjectClass(a), "checkSelfPermission", "(Ljava/lang/String;)I"), e.text(r)) == 0;
}
void frage(android_app* app, const std::vector<const char*>& R) {
  Env e(app); JNIEnv* env = e.env; jobject a = app->activity->clazz;
  jobjectArray o = env->NewObjectArray(R.size(), env->FindClass("java/lang/String"), nullptr);
  for (size_t i = 0; i < R.size(); i++) env->SetObjectArrayElement(o, i, e.text(R[i]));
  env->CallVoidMethod(a, env->GetMethodID(env->GetObjectClass(a), "requestPermissions", "([Ljava/lang/String;I)V"), o, 1);
}
std::vector<uint8_t> jpeg(android_app* app, const std::vector<uint8_t>& nv, int w, int h) {
  Env e(app); JNIEnv* env = e.env; std::vector<uint8_t> o;
  jbyteArray d = env->NewByteArray(nv.size()); env->SetByteArrayRegion(d, 0, nv.size(), (const jbyte*)nv.data());
  jclass yc = env->FindClass("android/graphics/YuvImage"), rc = env->FindClass("android/graphics/Rect"), oc = env->FindClass("java/io/ByteArrayOutputStream");
  jobject y = env->NewObject(yc, env->GetMethodID(yc, "<init>", "([BIII[I)V"), d, 17, w, h, nullptr), r = env->NewObject(rc, env->GetMethodID(rc, "<init>", "(IIII)V"), 0, 0, w, h), s = env->NewObject(oc, env->GetMethodID(oc, "<init>", "()V"));
  if (e.schief()) return o;
  env->CallBooleanMethod(y, env->GetMethodID(yc, "compressToJpeg", "(Landroid/graphics/Rect;ILjava/io/OutputStream;)Z"), r, 85, s);
  auto b = (jbyteArray)env->CallObjectMethod(s, env->GetMethodID(oc, "toByteArray", "()[B"));
  if (e.schief() || !b) return o;
  o.resize(env->GetArrayLength(b)); env->GetByteArrayRegion(b, 0, o.size(), (jbyte*)o.data()); return o;
}
void oeffne(android_app* app, const std::string& adresse) {
  Env e(app); JNIEnv* env = e.env; jobject a = app->activity->clazz;
  jclass uc = env->FindClass("android/net/Uri"), ic = env->FindClass("android/content/Intent");
  jobject u = env->CallStaticObjectMethod(uc, env->GetStaticMethodID(uc, "parse", "(Ljava/lang/String;)Landroid/net/Uri;"), e.text(adresse));
  jobject i = env->NewObject(ic, env->GetMethodID(ic, "<init>", "(Ljava/lang/String;Landroid/net/Uri;)V"), e.text("android.intent.action.VIEW"), u);
  env->CallVoidMethod(a, env->GetMethodID(env->GetObjectClass(a), "startActivity", "(Landroid/content/Intent;)V"), i);
}
