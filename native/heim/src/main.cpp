// „Zuhause“ als native Quest-App. Die Regeln der Welt stehen in src/heim/kern.ts und laufen hier in QuickJS;
// diese Datei zeichnet nur (OpenXR, GLES 3.2 mit Multiview) und reicht Eingabe, Ton, Kamera und Netz durch.
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl32.h>
#include <GLES2/gl2ext.h>
#include <aaudio/AAudio.h>
#include <android/log.h>
#include <android_native_app_glue.h>
#include <arpa/inet.h>
#include <camera/NdkCameraDevice.h>
#include <camera/NdkCameraManager.h>
#include <camera/NdkCameraMetadata.h>
#include <fcntl.h>
#include <jni.h>
#include <media/NdkImageReader.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <unistd.h>

#define XR_USE_PLATFORM_ANDROID
#define XR_USE_GRAPHICS_API_OPENGL_ES
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstring>
#include <deque>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "android.h"
#include "quickjs.h"

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "HEIM", __VA_ARGS__)
#define CHECK(x) do { XrResult r_ = (x); if (XR_FAILED(r_)) LOG("%s: %d", #x, r_); } while (0)

static android_app* A;
static std::string ordner;
static double jetzt() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
static std::string lies(const std::string& n) { FILE* f = fopen((ordner + n).c_str(), "rb"); if (!f) return ""; std::string s; char b[65536]; size_t k; while ((k = fread(b, 1, sizeof b, f)) > 0) s.append(b, k); fclose(f); return s; }
static void schreibe(const std::string& n, const std::string& s) { std::string p = ordner + n; FILE* f = fopen((p + ".neu").c_str(), "wb"); if (!f) return; bool ok = fwrite(s.data(), 1, s.size(), f) == s.size(); fclose(f); if (ok) rename((p + ".neu").c_str(), p.c_str()); }
static const char* B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
static std::string b64(const uint8_t* d, size_t n) { std::string o; o.reserve(n * 4 / 3 + 4); for (size_t i = 0; i < n; i += 3) { uint32_t w = d[i] << 16 | (i + 1 < n ? d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0); o += B64[w >> 18]; o += B64[w >> 12 & 63]; o += i + 1 < n ? B64[w >> 6 & 63] : '='; o += i + 2 < n ? B64[w & 63] : '='; } return o; }
static std::vector<uint8_t> vonB64(const char* s, size_t n) { static int8_t T[256]; static bool da = false; if (!da) { memset(T, -1, 256); for (int i = 0; i < 64; i++) T[(uint8_t)B64[i]] = i; da = true; } std::vector<uint8_t> o; o.reserve(n * 3 / 4); uint32_t w = 0; int k = 0; for (size_t i = 0; i < n; i++) { int v = T[(uint8_t)s[i]]; if (v < 0) continue; w = w << 6 | v; if (++k == 4) { o.push_back(w >> 16); o.push_back(w >> 8); o.push_back(w); k = 0; w = 0; } } if (k == 3) { o.push_back(w >> 10); o.push_back(w >> 2); } else if (k == 2) o.push_back(w >> 4); return o; }

// --- Netz ------------------------------------------------------------------------------------------
// Eine TCP-Leitung zum Mac, eine JSON-Zeile je Nachricht (tools/heim/server.mjs).
static std::string macOrt, macSchluessel, kernHash;
static std::mutex nm; static std::deque<std::string> rein; static std::string raus; static std::atomic<bool> leitung{false}, ende{false};
static void sende(const std::string& s) { std::lock_guard<std::mutex> l(nm); if (leitung && raus.size() < 40000000) raus += s + "\n"; }
static void netz() {
  while (!ende) {
    int s = -1; auto c = macOrt.find(':');
    if (c != std::string::npos) {
      sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(atoi(macOrt.c_str() + c + 1)); inet_pton(AF_INET, macOrt.substr(0, c).c_str(), &a.sin_addr);
      s = socket(AF_INET, SOCK_STREAM, 0); fcntl(s, F_SETFL, O_NONBLOCK); connect(s, (sockaddr*)&a, sizeof a);
      pollfd p{s, POLLOUT, 0}; int e = 1; socklen_t l = sizeof e; if (poll(&p, 1, 3000) == 1) getsockopt(s, SOL_SOCKET, SO_ERROR, &e, &l);
      if (e) { close(s); s = -1; }
    }
    if (s < 0) { for (int i = 0; i < 30 && !ende; i++) usleep(100000); continue; }
    int an = 1; setsockopt(s, IPPROTO_TCP, TCP_NODELAY, &an, sizeof an); setsockopt(s, SOL_SOCKET, SO_KEEPALIVE, &an, sizeof an);
    { std::lock_guard<std::mutex> l(nm); raus = "{\"typ\":\"app\",\"k\":\"" + macSchluessel + "\",\"kern\":\"" + kernHash + "\"}\n"; leitung = true; }
    LOG("Mac verbunden"); std::string r; std::vector<char> b(262144); double seit = jetzt();
    while (!ende) {
      bool will; { std::lock_guard<std::mutex> l(nm); will = !raus.empty(); }
      pollfd p{s, short(POLLIN | (will ? POLLOUT : 0)), 0}; poll(&p, 1, 15);
      if (p.revents & (POLLERR | POLLHUP)) break;
      if (p.revents & POLLOUT) { std::lock_guard<std::mutex> l(nm); ssize_t k = send(s, raus.data(), std::min<size_t>(raus.size(), 262144), MSG_NOSIGNAL); if (k > 0) raus.erase(0, k); else if (errno != EAGAIN) break; }
      if (p.revents & POLLIN) { ssize_t k = recv(s, b.data(), b.size(), 0); if (k <= 0) break; size_t ab = r.size(); r.append(b.data(), k); size_t e, von = 0; while ((e = r.find('\n', std::max(von, ab))) != std::string::npos) { std::lock_guard<std::mutex> l(nm); rein.push_back(r.substr(von, e - von)); von = e + 1; ab = von; } r.erase(0, von); }
    }
    close(s); { std::lock_guard<std::mutex> l(nm); leitung = false; raus.clear(); } LOG("Mac weg"); if (jetzt() - seit < 2) usleep(2000000);
  }
}

// Große Dateien (Foto-Welten): eigene Leitung, wird im Gerät behalten und nur geladen, wenn der Mac eine andere hat.
static std::atomic<int> dateiStand{0}; static std::string dateiName; static std::atomic<int> dateiProzent{0};
static void holeDatei(std::string name) {
  std::string pfad = "/foto-" + name; auto c = macOrt.find(':'); int s = -1; bool da = false;
  if (c != std::string::npos) { sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(atoi(macOrt.c_str() + c + 1)); inet_pton(AF_INET, macOrt.substr(0, c).c_str(), &a.sin_addr); s = socket(AF_INET, SOCK_STREAM, 0); timeval t{5, 0}; setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &t, sizeof t); setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &t, sizeof t); if (connect(s, (sockaddr*)&a, sizeof a)) { close(s); s = -1; } }
  if (s >= 0) {
    std::string f = "{\"typ\":\"datei\",\"k\":\"" + macSchluessel + "\",\"name\":\"" + name + "\",\"stand\":\"" + (access((ordner + pfad).c_str(), R_OK) ? "" : lies(pfad + ".stand")) + "\"}\n"; send(s, f.data(), f.size(), MSG_NOSIGNAL); std::string z; char b; while (recv(s, &b, 1, 0) == 1 && b != '\n') z += b;
    auto g = z.find("\"groesse\":"), q = z.find("\"stand\":\""); size_t gr = g == std::string::npos ? 0 : strtoull(z.c_str() + g + 10, nullptr, 10);
    if (gr && q != std::string::npos) { std::string st = z.substr(q + 9, z.find('"', q + 9) - q - 9), neu = ordner + pfad + ".neu"; FILE* o = fopen(neu.c_str(), "wb"); std::vector<char> P(1 << 18); size_t n = 0; ssize_t k; while (n < gr && (k = recv(s, P.data(), P.size(), 0)) > 0) { fwrite(P.data(), 1, k, o); n += k; dateiProzent = int(n * 100 / gr); } fclose(o); if (n == gr) { rename(neu.c_str(), (ordner + pfad).c_str()); schreibe(pfad + ".stand", st); } LOG("Datei %s: %zu von %zu", name.c_str(), n, gr); }
    close(s);
  }
  da = !access((ordner + pfad).c_str(), R_OK); dateiName = pfad; dateiStand = da ? 2 : -1;
}

// --- Ton ---------------------------------------------------------------------------------------------
struct Klang { std::vector<float> d; float rate; double p = 0; float x, y, z; };
static std::mutex tm_; static std::vector<Klang> klaenge; static float ohr[3], ohrR[3]; static AAudioStream *aus = nullptr, *ein = nullptr;
static std::vector<int16_t> aufnahme; static std::atomic<bool> hoert{false};
static aaudio_data_callback_result_t spiele(AAudioStream*, void*, void* o, int32_t n) {
  float* f = (float*)o; memset(f, 0, n * 8); std::lock_guard<std::mutex> l(tm_);
  for (auto& k : klaenge) {
    float dx = k.x - ohr[0], dy = k.y - ohr[1], dz = k.z - ohr[2], w = std::max(.3f, sqrtf(dx * dx + dy * dy + dz * dz)), s = (dx * ohrR[0] + dy * ohrR[1] + dz * ohrR[2]) / w, g = std::min(1.f, 1.6f / (w + .4f)), li = g * sqrtf(.5f - .4f * s), re = g * sqrtf(.5f + .4f * s);
    for (int i = 0; i < n; i++) { size_t j = size_t(k.p); if (j + 1 >= k.d.size()) break; float t = float(k.p - j), v = k.d[j] * (1 - t) + k.d[j + 1] * t; f[i * 2] += v * li * 1.3f; f[i * 2 + 1] += v * re * 1.3f; k.p += k.rate / 48000.; }
  }
  klaenge.erase(std::remove_if(klaenge.begin(), klaenge.end(), [](Klang& k) { return size_t(k.p) + 1 >= k.d.size(); }), klaenge.end());
  return AAUDIO_CALLBACK_RESULT_CONTINUE;
}
static std::atomic<float> laut{0}; static bool lauscht = false;
static aaudio_data_callback_result_t hoere(AAudioStream*, void*, void* d, int32_t n) { double q = 0; for (int i = 0; i < n; i++) { double x = ((int16_t*)d)[i] / 32768.; q += x * x; } laut = std::max(laut.load(), float(sqrt(q / std::max(1, n)))); if (hoert) { std::lock_guard<std::mutex> l(tm_); if (aufnahme.size() < 48000 * 60) aufnahme.insert(aufnahme.end(), (int16_t*)d, (int16_t*)d + n); } return AAUDIO_CALLBACK_RESULT_CONTINUE; }
static AAudioStream* strom(bool rein_) {
  AAudioStreamBuilder* b; AAudio_createStreamBuilder(&b); AAudioStreamBuilder_setSampleRate(b, 48000); AAudioStreamBuilder_setDirection(b, rein_ ? AAUDIO_DIRECTION_INPUT : AAUDIO_DIRECTION_OUTPUT); AAudioStreamBuilder_setChannelCount(b, rein_ ? 1 : 2); AAudioStreamBuilder_setFormat(b, rein_ ? AAUDIO_FORMAT_PCM_I16 : AAUDIO_FORMAT_PCM_FLOAT); AAudioStreamBuilder_setDataCallback(b, rein_ ? hoere : spiele, nullptr);
  AAudioStream* s = nullptr; auto r = AAudioStreamBuilder_openStream(b, &s); AAudioStreamBuilder_delete(b); if (r != AAUDIO_OK) { LOG("Ton: %s", AAudio_convertResultToText(r)); return nullptr; } AAudioStream_requestStart(s); return s;
}
static void ton(const char* s, size_t n, float x, float y, float z) {
  auto d = vonB64(s, n); if (d.size() < 44) return; size_t i = 12; uint32_t rate = 22050;
  while (i + 8 <= d.size()) { uint32_t g; memcpy(&g, &d[i + 4], 4); if (!memcmp(&d[i], "fmt ", 4)) memcpy(&rate, &d[i + 12], 4); if (!memcmp(&d[i], "data", 4)) { i += 8; break; } i += 8 + g; }
  Klang k; k.rate = rate; k.x = x; k.y = y; k.z = z; for (; i + 1 < d.size(); i += 2) k.d.push_back(int16_t(d[i] | d[i + 1] << 8) / 32768.f);
  std::lock_guard<std::mutex> l(tm_); klaenge.clear(); klaenge.push_back(std::move(k));
}
static void mikrofon(bool an) {
  if (an) { if (!darf(A, "android.permission.RECORD_AUDIO")) { frage(A, {"android.permission.RECORD_AUDIO"}); return; } { std::lock_guard<std::mutex> l(tm_); aufnahme.clear(); } hoert = true; if (!ein) ein = strom(true); return; }
  if (!hoert) return; hoert = false; if (ein && !lauscht) { AAudioStream_requestStop(ein); AAudioStream_close(ein); ein = nullptr; }
  std::lock_guard<std::mutex> l(tm_); sende("{\"typ\":\"audio\",\"rate\":48000,\"pcm\":\"" + b64((uint8_t*)aufnahme.data(), aufnahme.size() * 2) + "\"}");
}

static void lauschen(bool an) { lauscht = an; if (!an) { hoert = false; if (ein) { AAudioStream_requestStop(ein); AAudioStream_close(ein); ein = nullptr; } } }
// --- Kamera der Brille (Passthrough Camera API über Camera2) ----------------------------------------------
static ACameraManager* km; static ACameraDevice* kd; static AImageReader* kr; static ACameraCaptureSession* ks; static std::string fotoWozu; static int fotoAb = 0; static const int EN = 37 + 2 * 83; static float eing[EN], rig[4]; static double fotoSeit, fotoZuletzt; static std::string linse; struct Kopf { int64_t t; float p[7]; }; static std::deque<Kopf> koepfe;
static void kameraZu() { if (ks) ACameraCaptureSession_close(ks); if (kd) ACameraDevice_close(kd); if (kr) AImageReader_delete(kr); ks = nullptr; kd = nullptr; kr = nullptr; }
static void kNix(void*, ACameraDevice*) {} static void kFehl(void*, ACameraDevice*, int e) { LOG("Kamera Fehler %d", e); } static void sNix(void*, ACameraCaptureSession*) {}
static bool kameraAuf() {
  if (!km) km = ACameraManager_create(); ACameraIdList* L = nullptr; if (ACameraManager_getCameraIdList(km, &L) != ACAMERA_OK) return false; std::string id;
  for (int i = 0; i < L->numCameras; i++) {
    ACameraMetadata* m; if (ACameraManager_getCameraCharacteristics(km, L->cameraIds[i], &m) != ACAMERA_OK) continue; ACameraMetadata_const_entry q{}, o{};
    // Metas Herstellerfelder: com.meta.extra_metadata.camera_source (0 = Durchsicht) und .position (0 = links).
    bool hq = ACameraMetadata_getConstEntry(m, 0x80004d00, &q) == ACAMERA_OK && q.count; ACameraMetadata_getConstEntry(m, 0x80004d01, &o);
    LOG("Kamera %s Quelle %d Lage %d", L->cameraIds[i], hq ? q.data.u8[0] : -1, o.count ? o.data.u8[0] : -1);
    if (hq && q.data.u8[0] == 0 && id.empty()) {
      // Brennweite und Sitz der Linse gehen mit, damit der Mac jedes Bild genau in die Wohnung legen kann.
      id = L->cameraIds[i]; linse = ""; struct { const char* n; uint32_t t; } M_[]{{"innen", ACAMERA_LENS_INTRINSIC_CALIBRATION}, {"ort", ACAMERA_LENS_POSE_TRANSLATION}, {"dreh", ACAMERA_LENS_POSE_ROTATION}, {"verzerrung", ACAMERA_LENS_DISTORTION}};
      for (auto& x : M_) { ACameraMetadata_const_entry e{}; if (ACameraMetadata_getConstEntry(m, x.t, &e) != ACAMERA_OK || e.type != ACAMERA_TYPE_FLOAT) continue; linse += std::string(linse.empty() ? "" : ",") + "\"" + x.n + "\":["; for (uint32_t k = 0; k < e.count; k++) linse += (k ? "," : "") + std::to_string(e.data.f[k]); linse += "]"; }
      ACameraMetadata_const_entry e{}; if (ACameraMetadata_getConstEntry(m, ACAMERA_SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE, &e) == ACAMERA_OK && e.count == 4) linse += std::string(linse.empty() ? "" : ",") + "\"feld\":[" + std::to_string(e.data.i32[2]) + "," + std::to_string(e.data.i32[3]) + "]"; LOG("Linse %s", linse.c_str());
    }
    ACameraMetadata_free(m);
  }
  ACameraManager_deleteCameraIdList(L); if (id.empty()) return false;
  static ACameraDevice_StateCallbacks dc{nullptr, kNix, kFehl}; static ACameraCaptureSession_stateCallbacks sc{nullptr, sNix, sNix, sNix};
  auto r = ACameraManager_openCamera(km, id.c_str(), &dc, &kd); if (r != ACAMERA_OK) { LOG("Kamera %s: %d", id.c_str(), r); return false; }
  ANativeWindow* w; AImageReader_new(1280, 960, AIMAGE_FORMAT_YUV_420_888, 3, &kr); AImageReader_getWindow(kr, &w);
  ACaptureSessionOutputContainer* c; ACaptureSessionOutput* so; ACaptureRequest* q; ACameraOutputTarget* z; ACaptureSessionOutputContainer_create(&c); ACaptureSessionOutput_create(w, &so); ACaptureSessionOutputContainer_add(c, so);
  if ((r = ACameraDevice_createCaptureSession(kd, c, &sc, &ks)) != ACAMERA_OK) { LOG("Kamerasitzung %d", r); return false; }
  ACameraDevice_createCaptureRequest(kd, TEMPLATE_PREVIEW, &q); ACameraOutputTarget_create(w, &z); ACaptureRequest_addTarget(q, z); return ACameraCaptureSession_setRepeatingRequest(ks, nullptr, 1, &q, nullptr) == ACAMERA_OK;
}
static void foto(const std::string& w) {
  if (!darf(A, "horizonos.permission.HEADSET_CAMERA")) { frage(A, {"horizonos.permission.HEADSET_CAMERA", "android.permission.CAMERA"}); LOG("Kamera: Erlaubnis angefragt"); return; }
  fotoWozu = w; fotoSeit = jetzt(); fotoAb = kd ? 1 : 12; if (!kd && !kameraAuf()) { kameraZu(); fotoAb = 0; }
}
static void fotoBild() {
  // Beim Rundgang folgt oft gleich das nächste Bild, darum bleibt die Kamera kurz offen und bekommt ihre Bilder abgenommen.
  if (!kr) return; if (!fotoAb) { if (jetzt() - fotoZuletzt > (fotoWozu == "rundgang" || fotoWozu == "scan" ? 15 : 0)) kameraZu(); else { AImage* i = nullptr; if (AImageReader_acquireLatestImage(kr, &i) == AMEDIA_OK && i) AImage_delete(i); } return; }
  if (jetzt() - fotoSeit > 6) { LOG("Kamera liefert nichts"); fotoAb = 0; kameraZu(); return; }
  AImage* i = nullptr; if (AImageReader_acquireLatestImage(kr, &i) != AMEDIA_OK || !i) return;
  if (--fotoAb) { AImage_delete(i); return; }  // die ersten Bilder sind noch falsch belichtet
  int w, h, ys, us, up; uint8_t *y, *u, *v; int yl, ul, vl; AImage_getWidth(i, &w); AImage_getHeight(i, &h); AImage_getPlaneRowStride(i, 0, &ys); AImage_getPlaneRowStride(i, 1, &us); AImage_getPlanePixelStride(i, 1, &up); AImage_getPlaneData(i, 0, &y, &yl); AImage_getPlaneData(i, 1, &u, &ul); AImage_getPlaneData(i, 2, &v, &vl);
  std::vector<uint8_t> n(w * h * 3 / 2); for (int r = 0; r < h; r++) memcpy(&n[r * w], y + r * ys, w); for (int r = 0; r < h / 2; r++) for (int c = 0; c < w / 2; c++) { n[w * h + r * w + c * 2] = v[r * us + c * up]; n[w * h + r * w + c * 2 + 1] = u[r * us + c * up]; }
  int64_t zeit = 0; AImage_getTimestamp(i, &zeit); AImage_delete(i); fotoZuletzt = jetzt();
  // Die Kopflage zum Zeitpunkt der Aufnahme. Je nach Kamera zählt die Uhr mit oder ohne Schlafzeiten.
  { timespec b, m; clock_gettime(CLOCK_BOOTTIME, &b); clock_gettime(CLOCK_MONOTONIC, &m); int64_t bo = b.tv_sec * 1000000000ll + b.tv_nsec, mo = m.tv_sec * 1000000000ll + m.tv_nsec; if (llabs(bo - zeit) < llabs(mo - zeit)) zeit -= bo - mo; }
  float lage[7]; memcpy(lage, eing, 28); int64_t ab = INT64_MAX; for (auto& k : koepfe) if (llabs(k.t - zeit) < ab) { ab = llabs(k.t - zeit); memcpy(lage, k.p, 28); }
  // Das Packen dauert zu lange für ein Bild der Brille, es läuft nebenher.
  std::thread([n = std::move(n), w, h, wozu = fotoWozu, L = std::vector<float>(lage, lage + 7), R = std::vector<float>(rig, rig + 4), ab] { auto j = jpeg(A, n, w, h); LOG("Foto %dx%d, %zu KB, Lage auf %.0f ms", w, h, j.size() >> 10, ab / 1e6);
  std::string s = "{\"typ\":\"bild\",\"wozu\":\"" + wozu + "\",\"b\":" + std::to_string(w) + ",\"h\":" + std::to_string(h) + ",\"linse\":{" + linse + "},\"kopf\":["; for (int k = 0; k < 7; k++) s += (k ? "," : "") + std::to_string(L[k]); s += "],\"rig\":["; for (int k = 0; k < 4; k++) s += (k ? "," : "") + std::to_string(R[k]); sende(s + "],\"jpeg\":\"" + b64(j.data(), j.size()) + "\"}"); A->activity->vm->DetachCurrentThread(); }).detach();
}

// --- Zeichnen -------------------------------------------------------------------------------------------
struct Netz { GLuint vao, vb, ib; GLsizei n; };
struct Ding { int netz = 0; GLuint tex = 0; float b = 0, h = 0, m[16]{}, t[4]{1, 1, 1, 1}; bool lage = false; };
static std::map<int, Netz> netze; static std::map<int, Ding> dinge; static GLuint prog, progS, leer; static GLint uVP, uM, uT, sVP, sM, sT, sG; static bool durchsicht = false;
static PFNGLFRAMEBUFFERTEXTUREMULTISAMPLEMULTIVIEWOVRPROC fbMsMv; static PFNGLFRAMEBUFFERTEXTUREMULTIVIEWOVRPROC fbMv;
static GLuint schatten(GLenum t, const char* s) { GLuint o = glCreateShader(t); glShaderSource(o, 1, &s, nullptr); glCompileShader(o); GLint k; glGetShaderiv(o, GL_COMPILE_STATUS, &k); if (!k) { char l[1024]; glGetShaderInfoLog(o, 1024, nullptr, l); LOG("Shader %s", l); } return o; }
static GLuint baue(const char* v, const char* f) { GLuint p = glCreateProgram(); glAttachShader(p, schatten(GL_VERTEX_SHADER, v)); glAttachShader(p, schatten(GL_FRAGMENT_SHADER, f)); glLinkProgram(p); return p; }
static void initGl() {
  fbMsMv = (PFNGLFRAMEBUFFERTEXTUREMULTISAMPLEMULTIVIEWOVRPROC)eglGetProcAddress("glFramebufferTextureMultisampleMultiviewOVR"); fbMv = (PFNGLFRAMEBUFFERTEXTUREMULTIVIEWOVRPROC)eglGetProcAddress("glFramebufferTextureMultiviewOVR");
  prog = baue("#version 320 es\n#extension GL_OVR_multiview2:require\nlayout(num_views=2)in;layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 f;uniform mat4 vp[2];uniform mat4 m;out vec3 c;void main(){vec3 q=normalize(mat3(m)*n);c=f*(.74+.1*q.y+.22*max(0.,dot(q,normalize(vec3(.45,.75,.5)))));gl_Position=vp[gl_ViewID_OVR]*(m*vec4(p,1.));}", "#version 320 es\nprecision mediump float;in vec3 c;uniform vec4 t;out vec4 o;void main(){o=vec4(c*t.rgb,1.)*t.a;}");
  progS = baue("#version 320 es\n#extension GL_OVR_multiview2:require\nlayout(num_views=2)in;uniform mat4 vp[2];uniform mat4 m;uniform vec2 g;out vec2 u;void main(){vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(e.x,1.-e.y);gl_Position=vp[gl_ViewID_OVR]*(m*vec4((e-.5)*g,0.,1.));}", "#version 320 es\nprecision mediump float;in vec2 u;uniform sampler2D b;uniform vec4 t;out vec4 o;void main(){o=texture(b,u)*t.a;}");
  uVP = glGetUniformLocation(prog, "vp"); uM = glGetUniformLocation(prog, "m"); uT = glGetUniformLocation(prog, "t"); sVP = glGetUniformLocation(progS, "vp"); sM = glGetUniformLocation(progS, "m"); sT = glGetUniformLocation(progS, "t"); sG = glGetUniformLocation(progS, "g"); glGenVertexArrays(1, &leer);
}
static void mal(float* o, const float* a, const float* b) { for (int c = 0; c < 4; c++) for (int r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; }
static void blick(float* o, const XrPosef& p, const XrFovf& f) {
  float n = .04f, w = 80, l = tanf(f.angleLeft), r = tanf(f.angleRight), u = tanf(f.angleUp), d = tanf(f.angleDown); float P[16]{2 / (r - l), 0, 0, 0, 0, 2 / (u - d), 0, 0, (r + l) / (r - l), (u + d) / (u - d), -(w + n) / (w - n), -1, 0, 0, -2 * w * n / (w - n), 0};
  // Rig ⋅ Augenlage, davon die Umkehrung.
  float s = sinf(rig[3] / 2), c = cosf(rig[3] / 2), S = sinf(rig[3]), C = cosf(rig[3]); auto& q = p.orientation; float x = c * q.x + s * q.z, y = c * q.y + s * q.w, z = c * q.z - s * q.x, W = c * q.w - s * q.y; auto& t = p.position; float T[3]{t.x * C + t.z * S + rig[0], t.y + rig[1], -t.x * S + t.z * C + rig[2]};
  float R[9]{1 - 2 * (y * y + z * z), 2 * (x * y + z * W), 2 * (x * z - y * W), 2 * (x * y - z * W), 1 - 2 * (x * x + z * z), 2 * (y * z + x * W), 2 * (x * z + y * W), 2 * (y * z - x * W), 1 - 2 * (x * x + y * y)};
  float V[16]{R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, -(R[0] * T[0] + R[1] * T[1] + R[2] * T[2]), -(R[3] * T[0] + R[4] * T[1] + R[5] * T[2]), -(R[6] * T[0] + R[7] * T[1] + R[8] * T[2]), 1}; mal(o, P, V);
}
// --- Foto-Welt: Puffer, Bilder und Spiegelungen; Shader, Licht und Türen kommen aus src/heim/foto.ts -------------
struct Stoff { float ton[4], art[4], art2[4], leucht[3], mn[3], mx[3], ort[3]; GLuint bild, norm, k[3]; int raum; };
struct Teil { int s, ab, n; bool an = false, sonde, himmel; float m[16], box[6]; bool frei; };
static struct { bool da = false; GLuint vao = 0, vb = 0, ib = 0, p[2]{}; GLint u[2][16]; std::vector<GLuint> tex; std::vector<Stoff> s; std::vector<Teil> t; std::vector<int> reihe; std::vector<GLuint> sonde; std::vector<std::array<float, 3>> ort; std::vector<bool> fertig; std::vector<int> offen; int seite = 0; float w[36]{}; std::string vs, fs, name; GLuint weiss = 0, dunkel = 0, sfb = 0, srb = 0; } FO;
static const char* UN[]{"W", "ton", "art", "art2", "modelMatrix", "auge", "leucht", "bMin", "bMax", "bPos", "vp"};
static void fotoWeg() { FO.da = false; if (FO.vao) { glDeleteVertexArrays(1, &FO.vao); glDeleteBuffers(1, &FO.vb); glDeleteBuffers(1, &FO.ib); } FO.vao = 0; if (!FO.tex.empty()) glDeleteTextures(FO.tex.size(), FO.tex.data()); if (!FO.sonde.empty()) glDeleteTextures(FO.sonde.size(), FO.sonde.data()); FO.tex.clear(); FO.sonde.clear(); FO.s.clear(); FO.t.clear(); FO.offen.clear(); FO.fertig.clear(); FO.ort.clear(); }
static GLuint wuerfel(int n) { GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_CUBE_MAP, t); int s = 1; while (n >> s) s++; glTexStorage2D(GL_TEXTURE_CUBE_MAP, s, GL_RGBA16F, n, n); glTexParameteri(GL_TEXTURE_CUBE_MAP, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR); return t; }
static void fotoShader() {
  std::string f = "#version 320 es\n" + FO.fs; const char* v[]{"#version 320 es\n#extension GL_OVR_multiview2:require\nlayout(num_views=2)in;precision highp float;uniform mat4 vp[2];\n#define VP vp[gl_ViewID_OVR]\n", "#version 320 es\nprecision highp float;uniform mat4 vp[1];\n#define VP vp[0]\n"};
  for (int i = 0; i < 2; i++) {
    if (FO.p[i]) glDeleteProgram(FO.p[i]); std::string q = v[i] + FO.vs; GLuint p = FO.p[i] = glCreateProgram(); glAttachShader(p, schatten(GL_VERTEX_SHADER, q.c_str())); glAttachShader(p, schatten(GL_FRAGMENT_SHADER, f.c_str())); const char* A_[]{"position", "normal", "uv", "uv1"}; for (int k = 0; k < 4; k++) glBindAttribLocation(p, k, A_[k]); glLinkProgram(p); GLint ok; glGetProgramiv(p, GL_LINK_STATUS, &ok); if (!ok) { char l[1024]; glGetProgramInfoLog(p, 1024, nullptr, l); LOG("Foto-Shader: %s", l); }
    glUseProgram(p); for (int k = 0; k < 11; k++) FO.u[i][k] = glGetUniformLocation(p, UN[k]); const char* T[]{"bild", "norm", "kTag", "kLampe", "kStimm", "sonde"}; for (int k = 0; k < 6; k++) glUniform1i(glGetUniformLocation(p, T[k]), k);
  }
}
/// Nur sichtbare Kästen malen: weg, wenn alle acht Ecken in jedem Auge auf derselben Seite draußen liegen.
static bool draussen(const Teil& t, const float* vp, int augen, const float* v) {
  for (int a = 0; a < augen; a++, vp += 16) { int alle = 63; for (int e = 0; e < 8 && alle; e++) { float x = t.box[e & 1 ? 3 : 0] + v[0], y = t.box[e & 2 ? 4 : 1] + v[1], z = t.box[e & 4 ? 5 : 2] + v[2], c[4]; for (int r = 0; r < 4; r++) c[r] = vp[r] * x + vp[4 + r] * y + vp[8 + r] * z + vp[12 + r]; alle &= (c[0] < -c[3]) | (c[0] > c[3]) << 1 | (c[1] < -c[3]) << 2 | (c[1] > c[3]) << 3 | (c[3] < 0) << 4 | (c[2] > c[3]) << 5; } if (!alle) return false; }
  return true;
}
static int fotoTeile = 0;
static void fotoMale(bool sonde, const float* vp, const float* auge, const float* W, bool durchsichtig) {
  int q = sonde ? 1 : 0; auto& u = FO.u[q]; glUseProgram(FO.p[q]); glUniform4fv(u[0], 9, W); glUniform3fv(u[5], 1, auge); glUniformMatrix4fv(u[10], sonde ? 1 : 2, 0, vp); glBindVertexArray(FO.vao); int vor = -1; bool klar = W[33] < 1;
  // Von vorn nach hinten: was verdeckt ist, wird gar nicht erst gerechnet. Glas umgekehrt.
  static std::vector<std::pair<float, int>> R; R.clear();
  for (int i : FO.reihe) {
    auto& t = FO.t[i]; if (sonde ? !t.sonde : !t.an) continue; if (!sonde && (klar || FO.s[t.s].ton[3] < 1) != durchsichtig) continue; if (!t.frei && !t.himmel && draussen(t, vp, sonde ? 1 : 2, W + 28)) continue;
    float w = 0; if (t.himmel) w = 1e9; else for (int k = 0; k < 3; k++) { float e = std::max(std::max(t.box[k] - auge[k], auge[k] - t.box[k + 3]), 0.f), m_ = (t.box[k] + t.box[k + 3]) / 2 - auge[k]; w += e * e + m_ * m_ * .15f; } R.push_back({durchsichtig ? -w : w, i});
  }
  std::sort(R.begin(), R.end());
  for (auto& [w_, i] : R) {
    auto& t = FO.t[i]; auto& s = FO.s[t.s];
    if (t.s != vor) { vor = t.s; glUniform4fv(u[1], 1, s.ton); glUniform4fv(u[2], 1, s.art); glUniform4fv(u[3], 1, s.art2); glUniform3fv(u[6], 1, s.leucht); glUniform3fv(u[7], 1, s.mn); glUniform3fv(u[8], 1, s.mx); glUniform3fv(u[9], 1, s.ort); GLuint b[]{s.bild, s.norm, s.k[0], s.k[1], s.k[2]}; for (int k = 0; k < 5; k++) { glActiveTexture(GL_TEXTURE0 + k); glBindTexture(GL_TEXTURE_2D, b[k]); } glActiveTexture(GL_TEXTURE5); glBindTexture(GL_TEXTURE_CUBE_MAP, !sonde && FO.fertig[s.raum] ? FO.sonde[s.raum] : FO.dunkel); }
    glUniformMatrix4fv(u[4], 1, 0, t.m); glDrawElements(GL_TRIANGLES, t.n, GL_UNSIGNED_INT, (void*)(size_t(t.ab) * 4)); fotoTeile++;
  }
  glActiveTexture(GL_TEXTURE0); glBindVertexArray(0);
}
/// Eine Würfelseite je Bild, damit nichts ruckelt.
static void fotoSonde() {
  if (!FO.da || FO.offen.empty()) return; int r = FO.offen.front(); static const float V_[6][3]{{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}}, O_[6][3]{{0, -1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}, {0, -1, 0}, {0, -1, 0}}; const float *f = V_[FO.seite], *o = O_[FO.seite], *a = FO.ort[r].data(); float s[3]{f[1] * o[2] - f[2] * o[1], f[2] * o[0] - f[0] * o[2], f[0] * o[1] - f[1] * o[0]};
  float V[16]{s[0], o[0], -f[0], 0, s[1], o[1], -f[1], 0, s[2], o[2], -f[2], 0, -(s[0] * a[0] + s[1] * a[1] + s[2] * a[2]), -(o[0] * a[0] + o[1] * a[1] + o[2] * a[2]), f[0] * a[0] + f[1] * a[1] + f[2] * a[2], 1}, n = .05f, w = 120, P[16]{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -(w + n) / (w - n), -1, 0, 0, -2 * w * n / (w - n), 0}, vp[16], W[36]; mal(vp, P, V); memcpy(W, FO.w, sizeof W); W[28] = W[29] = W[30] = 0; W[32] = W[33] = W[34] = 1;
  if (!FO.sfb) { glGenFramebuffers(1, &FO.sfb); glGenRenderbuffers(1, &FO.srb); glBindRenderbuffer(GL_RENDERBUFFER, FO.srb); glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, 128, 128); }
  glBindFramebuffer(GL_DRAW_FRAMEBUFFER, FO.sfb); glFramebufferTexture2D(GL_DRAW_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_CUBE_MAP_POSITIVE_X + FO.seite, FO.sonde[r], 0); glFramebufferRenderbuffer(GL_DRAW_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, FO.srb); if (glCheckFramebufferStatus(GL_DRAW_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) { LOG("Spiegelung geht nicht"); FO.offen.clear(); return; }
  glViewport(0, 0, 128, 128); glClearColor(0, 0, 0, 1); glDepthMask(1); glColorMask(1, 1, 1, 1); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT); glEnable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE); glDisable(GL_BLEND); fotoMale(true, vp, a, W, false);
  if (++FO.seite == 6) { FO.seite = 0; glBindTexture(GL_TEXTURE_CUBE_MAP, FO.sonde[r]); glGenerateMipmap(GL_TEXTURE_CUBE_MAP); FO.fertig[r] = true; FO.offen.erase(FO.offen.begin()); }
}

static void zeichne(const float* vp) {
  if (durchsicht) glClearColor(0, 0, 0, 0); else glClearColor(.749f, .851f, .918f, 1); glDepthMask(1); glColorMask(1, 1, 1, 1); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT); glEnable(GL_DEPTH_TEST); glEnable(GL_CULL_FACE); glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
  bool fo = FO.da && FO.w[32] > .5f; float fa[3]{ohr[0] - FO.w[28], ohr[1] - FO.w[29], ohr[2] - FO.w[30]};
  if (fo && FO.w[33] >= 1) { glDisable(GL_BLEND); glDisable(GL_CULL_FACE); fotoMale(false, vp, fa, FO.w, false); glEnable(GL_CULL_FACE); }
  float k[3]{ohr[0], ohr[1], ohr[2]}; std::vector<std::pair<float, Ding*>> O;
  for (auto& [id, d] : dinge) { if (!d.lage || d.t[3] == 0) continue; float a = d.t[3], w = hypotf(hypotf(d.m[12] - k[0], d.m[13] - k[1]), d.m[14] - k[2]); O.push_back({d.tex ? 3000 - w : a < 0 ? -1 : a < 1 ? 1000 - w : w * .001f, &d}); }
  std::sort(O.begin(), O.end(), [](auto& a, auto& b) { return a.first < b.first; }); int an = -1; bool glas = !fo;
  // Durchsichtiges der Foto-Welt nach allem Festen, vor den Schildern.
  auto scheiben = [&] { glas = true; glEnable(GL_BLEND); glDepthMask(0); glColorMask(1, 1, 1, 1); glDisable(GL_CULL_FACE); fotoMale(false, vp, fa, FO.w, true); glEnable(GL_CULL_FACE); an = -1; };
  for (auto& [s, d] : O) {
    if (!glas && s > 500) scheiben();
    float a = d->t[3]; int art = d->tex ? 1 : 0;
    if (art != an) { glUseProgram(art ? progS : prog); glUniformMatrix4fv(art ? sVP : uVP, 2, 0, vp); an = art; }
    glColorMask(a > 0, a > 0, a > 0, a > 0); glDepthMask(a < 0 || a >= 1); if (art || (a > 0 && a < 1)) glEnable(GL_BLEND); else glDisable(GL_BLEND);
    float* m = d->m; float det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]); glFrontFace(det < 0 ? GL_CW : GL_CCW);
    if (art) { glUniformMatrix4fv(sM, 1, 0, m); glUniform4f(sT, 1, 1, 1, fabsf(a)); glUniform2f(sG, d->b, d->h); glBindTexture(GL_TEXTURE_2D, d->tex); glBindVertexArray(leer); glDrawArrays(GL_TRIANGLE_STRIP, 0, 4); }
    else { auto& n = netze[d->netz]; glUniformMatrix4fv(uM, 1, 0, m); glUniform4f(uT, d->t[0], d->t[1], d->t[2], fabsf(a)); glBindVertexArray(n.vao); glDrawElements(GL_TRIANGLES, n.n, GL_UNSIGNED_INT, nullptr); }
  }
  if (!glas) scheiben();
  glBindVertexArray(0); glDepthMask(1); glColorMask(1, 1, 1, 1);
}

// --- Kern in QuickJS ---------------------------------------------------------------------------------------
static JSRuntime* rt; static JSContext* cx; static JSValue heim, fBild, fNachricht, fVerbindung, eingabe;
static bool schief(JSValue v, const char* wo) { if (!JS_IsException(v)) return false; JSValue e = JS_GetException(cx); const char* s = JS_ToCString(cx, e); JSValue st = JS_GetPropertyStr(cx, e, "stack"); const char* q = JS_ToCString(cx, st); LOG("Kern %s: %s\n%s", wo, s ? s : "?", q ? q : ""); JS_FreeCString(cx, s); JS_FreeCString(cx, q); JS_FreeValue(cx, st); JS_FreeValue(cx, e); return true; }
static double zahl(JSValueConst v) { double d = 0; JS_ToFloat64(cx, &d, v); return d; }
static int ganz(JSValueConst v) { int32_t d = 0; JS_ToInt32(cx, &d, v); return d; }
static std::string text(JSValueConst v) { size_t n; const char* s = JS_ToCStringLen(cx, &n, v); std::string o(s ? s : "", s ? n : 0); JS_FreeCString(cx, s); return o; }
static uint8_t* feld(JSValueConst v, size_t* n) { size_t o = 0, l = 0, b = 0, g = 0; JSValue p = JS_GetTypedArrayBuffer(cx, v, &o, &l, &b); if (schief(p, "Feld")) { *n = 0; return nullptr; } uint8_t* d = JS_GetArrayBuffer(cx, &g, p); JS_FreeValue(cx, p); *n = l; return d ? d + o : nullptr; }
static uint32_t css(const std::string& s) { uint32_t v = strtoul(s.c_str() + (s.empty() ? 0 : 1), nullptr, 16); return s.size() >= 9 ? (v >> 8) | (v & 255) << 24 : v | 0xFF000000u; }
#define F(n) static JSValue n(JSContext*, JSValueConst, int c, JSValueConst* a)
F(jNetz) { size_t vn, in; uint8_t *v = feld(a[1], &vn), *i = feld(a[2], &in); if (!v || !i) return JS_UNDEFINED; Netz n; n.n = in / 4; glGenVertexArrays(1, &n.vao); glBindVertexArray(n.vao); glGenBuffers(1, &n.vb); glBindBuffer(GL_ARRAY_BUFFER, n.vb); glBufferData(GL_ARRAY_BUFFER, vn, v, GL_STATIC_DRAW); glGenBuffers(1, &n.ib); glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, n.ib); glBufferData(GL_ELEMENT_ARRAY_BUFFER, in, i, GL_STATIC_DRAW); for (int k = 0; k < 3; k++) { glEnableVertexAttribArray(k); glVertexAttribPointer(k, 3, GL_FLOAT, 0, 36, (void*)(size_t)(k * 12)); } glBindVertexArray(0); netze[ganz(a[0])] = n; return JS_UNDEFINED; }
F(jKnoten) { Ding d; d.netz = ganz(a[1]); dinge[ganz(a[0])] = d; return JS_UNDEFINED; }
static JSValue holen(JSValueConst o, const char* n) { return JS_GetPropertyStr(cx, o, n); }
static double hz(JSValueConst o, const char* n) { JSValue v = holen(o, n); double d = JS_IsUndefined(v) ? 0 : zahl(v); JS_FreeValue(cx, v); return d; }
static std::string ht(JSValueConst o, const char* n) { JSValue v = holen(o, n); std::string s = JS_IsUndefined(v) ? "" : text(v); JS_FreeValue(cx, v); return s; }
F(jSchild) {
  std::string t = text(a[3]); JSValue w = JS_ParseJSON(cx, t.c_str(), t.size(), "schild"); if (schief(w, "Schild")) return JS_UNDEFINED; int px = hz(w, "px"), py = hz(w, "py"); std::vector<Kasten> K{{0, 0, float(px), float(py), css(ht(w, "grund")), 22}}; std::vector<Zeile> Z; JSValue k = holen(w, "k"), z = holen(w, "z");
  for (int i = 0, n = JS_IsUndefined(k) ? 0 : int(hz(k, "length")); i < n; i++) { JSValue q = JS_GetPropertyUint32(cx, k, i); K.push_back({float(hz(q, "x")), float(hz(q, "y")), float(hz(q, "b")), float(hz(q, "h")), css(ht(q, "f")), 12}); JS_FreeValue(cx, q); }
  for (int i = 0, n = hz(z, "length"); i < n; i++) { JSValue q = JS_GetPropertyUint32(cx, z, i); JSValue d = holen(q, "dick"); Z.push_back({ht(q, "t"), float(hz(q, "x")), float(hz(q, "y")), float(hz(q, "s")), css(ht(q, "f")), JS_ToBool(cx, d) > 0}); JS_FreeValue(cx, d); JS_FreeValue(cx, q); }
  JS_FreeValue(cx, k); JS_FreeValue(cx, z); JS_FreeValue(cx, w); std::vector<uint8_t> P; if (!male(A, px, py, K, Z, P)) return JS_UNDEFINED; auto& d = dinge[ganz(a[0])]; if (d.tex) glDeleteTextures(1, &d.tex); glGenTextures(1, &d.tex); glBindTexture(GL_TEXTURE_2D, d.tex); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, px, py, 0, GL_RGBA, GL_UNSIGNED_BYTE, P.data()); glGenerateMipmap(GL_TEXTURE_2D);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE); glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, 4); d.b = zahl(a[1]); d.h = zahl(a[2]); return JS_UNDEFINED;
}
F(jMatrix) { auto i = dinge.find(ganz(a[0])); size_t n; uint8_t* m = feld(a[1], &n); if (i != dinge.end() && m && n >= 64) { memcpy(i->second.m, m, 64); i->second.lage = true; } return JS_UNDEFINED; }
F(jFarbe) { auto i = dinge.find(ganz(a[0])); if (i != dinge.end()) for (int k = 0; k < 4; k++) i->second.t[k] = zahl(a[k + 1]); return JS_UNDEFINED; }
F(jWeg) { auto i = dinge.find(ganz(a[0])); if (i != dinge.end()) { if (i->second.tex) glDeleteTextures(1, &i->second.tex); dinge.erase(i); } return JS_UNDEFINED; }
F(jSende) { sende(text(a[0])); return JS_UNDEFINED; }
static XrPassthroughFB pt = XR_NULL_HANDLE; static XrPassthroughLayerFB ptl = XR_NULL_HANDLE; static void durchsichtAn(bool);
F(jDurch) { durchsichtAn(JS_ToBool(cx, a[0]) > 0); return JS_UNDEFINED; }
F(jLausch) { lauschen(JS_ToBool(cx, a[0]) > 0); return JS_UNDEFINED; }
F(jPegel) { return JS_NewFloat64(cx, laut.exchange(0)); }
F(jMikro) { mikrofon(JS_ToBool(cx, a[0]) > 0); return JS_UNDEFINED; }
static float tiefeHz = 0; F(jTiefe) { tiefeHz = zahl(a[0]); return JS_UNDEFINED; }
F(jFoto) { foto(text(a[0])); return JS_UNDEFINED; }
F(jTon) { size_t n; const char* s = JS_ToCStringLen(cx, &n, a[0]); if (s) ton(s, n, zahl(a[1]), zahl(a[2]), zahl(a[3])); JS_FreeCString(cx, s); return JS_UNDEFINED; }
F(jOeffne) { oeffne(A, text(a[0])); return JS_UNDEFINED; }
static void ruf(JSValue f, JSValue a, const char* n) { JSValue r = JS_Call(cx, f, heim, 1, &a); schief(r, n); JS_FreeValue(cx, r); JS_FreeValue(cx, a); }
static JSValue vonJson(const char* s, size_t n) { std::string t(s, n); return JS_ParseJSON(cx, t.c_str(), t.size(), "foto"); }
template <class T> static void jede(JSValueConst o, const char* n, T f) { JSValue l = holen(o, n); int k = hz(l, "length"); for (int i = 0; i < k; i++) { JSValue q = JS_GetPropertyUint32(cx, l, i); f(q, i); JS_FreeValue(cx, q); } JS_FreeValue(cx, l); }
static std::vector<float> reihe(JSValueConst o, const char* n) { std::vector<float> r; JSValue l = holen(o, n); if (JS_IsObject(l)) { int k = hz(l, "length"); for (int i = 0; i < k; i++) { JSValue q = JS_GetPropertyUint32(cx, l, i); r.push_back(zahl(q)); JS_FreeValue(cx, q); } } JS_FreeValue(cx, l); return r; }
/// Datei liegt da: alles auf die Grafikkarte, dann erfährt der Kern den Kopf.
static void fotoLaden() {
  double t0 = jetzt(); int fd = open((ordner + dateiName).c_str(), O_RDONLY); struct stat st; if (fd < 0 || fstat(fd, &st) || st.st_size < 16) { if (fd >= 0) close(fd); return; } auto* b = (const char*)mmap(nullptr, st.st_size, PROT_READ, MAP_PRIVATE, fd, 0); close(fd); if (b == MAP_FAILED) return; uint32_t n; memcpy(&n, b + 4, 4); JSValue k = memcmp(b, "RAUM", 4) || n + 8 > st.st_size ? JS_NULL : vonJson(b + 8, n); if (!JS_IsObject(k)) { schief(k, "Foto-Kopf"); munmap((void*)b, st.st_size); return; }
  fotoWeg(); const char* d = b + 8 + n; size_t platz = st.st_size - 8 - n; auto v = reihe(k, "v"), ix = reihe(k, "i"); auto passt = [&](double o, double g) { return o >= 0 && g >= 0 && o + g <= platz; }; if (!passt(v[0], v[1] * 28.) || !passt(ix[0], ix[1] * 4.)) { JS_FreeValue(cx, k); munmap((void*)b, st.st_size); return; }
  JSValue vq = holen(k, "v"), iq = holen(k, "i"); auto genau = [&](JSValue l, int i) { JSValue q = JS_GetPropertyUint32(cx, l, i); double z = zahl(q); JS_FreeValue(cx, q); return size_t(z); }; size_t vo = genau(vq, 0), vn = genau(vq, 1), io = genau(iq, 0), in_ = genau(iq, 1); JS_FreeValue(cx, vq); JS_FreeValue(cx, iq);
  glGenVertexArrays(1, &FO.vao); glBindVertexArray(FO.vao); glGenBuffers(1, &FO.vb); glBindBuffer(GL_ARRAY_BUFFER, FO.vb); glBufferData(GL_ARRAY_BUFFER, vn * 28, d + vo, GL_STATIC_DRAW); glGenBuffers(1, &FO.ib); glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, FO.ib); glBufferData(GL_ELEMENT_ARRAY_BUFFER, in_ * 4, d + io, GL_STATIC_DRAW); for (int i = 0; i < 4; i++) glEnableVertexAttribArray(i); glVertexAttribPointer(0, 3, GL_FLOAT, 0, 28, nullptr); glVertexAttribPointer(1, 3, GL_BYTE, 1, 28, (void*)12); glVertexAttribPointer(2, 2, GL_FLOAT, 0, 28, (void*)16); glVertexAttribPointer(3, 2, GL_UNSIGNED_SHORT, 1, 28, (void*)24); glBindVertexArray(0);
  if (!FO.weiss) { uint32_t w = ~0u; glGenTextures(1, &FO.weiss); glBindTexture(GL_TEXTURE_2D, FO.weiss); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, &w); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST); FO.dunkel = wuerfel(1); }
  jede(k, "bilder", [&](JSValue x, int) { GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t); int w = hz(x, "b"), h = hz(x, "h"), bl = hz(x, "block"), N = 0; GLenum f = (hz(x, "srgb") ? 0x93D0 : 0x93B0) + (bl == 4 ? 0 : bl == 5 ? 2 : bl == 6 ? 4 : 7); jede(x, "stufen", [&](JSValue s, int i) { size_t o = genau(s, 0), g = genau(s, 1); if (passt(o, g)) glCompressedTexImage2D(GL_TEXTURE_2D, i, f, std::max(1, w >> i), std::max(1, h >> i), 0, g, d + o); N = i + 1; }); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAX_LEVEL, N - 1); glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, N > 1 ? GL_LINEAR_MIPMAP_LINEAR : GL_LINEAR); glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, N > 1 && hz(x, "srgb") ? 4 : 1); FO.tex.push_back(t); });
  std::vector<std::vector<float>> karten, kasten; jede(k, "karten", [&](JSValue x, int) { karten.push_back({float(genau(x, 0)), float(hz(x, "1")), float(hz(x, "2"))}); }); std::vector<float> y0, y1;
  jede(k, "raeume", [&](JSValue x, int) { auto o = reihe(x, "sonde"); FO.ort.push_back({o[0], o[1], o[2]}); std::vector<float> q{300, -300, 300, -300}; jede(x, "kaesten", [&](JSValue a, int) { q[0] = std::min<float>(q[0], hz(a, "0")); q[1] = std::max<float>(q[1], hz(a, "1")); q[2] = std::min<float>(q[2], hz(a, "2")); q[3] = std::max<float>(q[3], hz(a, "3")); }); bool leer = q[0] > q[1]; if (leer) q = {-300, 300, -300, 300}; kasten.push_back(q); y0.push_back(leer ? -300 : hz(x, "y0")); y1.push_back(leer ? 300 : hz(x, "y1")); FO.sonde.push_back(wuerfel(128)); FO.fertig.push_back(false); });
  auto tex = [&](double i) { return i < 0 || i >= FO.tex.size() ? FO.weiss : FO.tex[int(i)]; };
  jede(k, "stoffe", [&](JSValue x, int) { Stoff s{}; auto t = reihe(x, "ton"); std::copy_n(t.begin(), 4, s.ton); int kt = hz(x, "karte"); s.raum = hz(x, "raum"); s.art[0] = hz(x, "rau"); s.art[1] = hz(x, "met"); s.art[2] = hz(x, "umg"); s.art[3] = hz(x, "norm") < 0 ? 0 : hz(x, "ns"); s.art2[0] = kt < 0 ? 0 : karten[kt][1] < 0 ? 1 : 2; s.art2[1] = hz(x, "og"); s.art2[2] = ht(x, "n") == "himmel"; s.art2[3] = hz(x, "schnitt"); s.bild = tex(hz(x, "bild")); s.norm = tex(hz(x, "norm")); for (int i = 0; i < 3; i++) s.k[i] = tex(kt < 0 ? -1 : karten[kt][i]); auto& q = kasten[s.raum]; float mn[]{q[0], y0[s.raum], q[2]}, mx[]{q[1], y1[s.raum], q[3]}; std::copy_n(mn, 3, s.mn); std::copy_n(mx, 3, s.mx); std::copy_n(FO.ort[s.raum].begin(), 3, s.ort); FO.s.push_back(s); });
  jede(k, "teile", [&](JSValue x, int i) { Teil t{}; t.s = hz(x, "s"); t.ab = hz(x, "ab"); t.n = hz(x, "n"); std::string a = ht(x, "art"); t.himmel = a == "himmel"; t.sonde = t.himmel || a[0] == 'e' || a[0] == 'o' || a == "gnd"; JSValue tu = holen(x, "tuer"); t.frei = !JS_IsUndefined(tu); JS_FreeValue(cx, tu); auto m = reihe(x, "m"), bx = reihe(x, "box"); if (m.size() == 16) std::copy_n(m.begin(), 16, t.m); else for (int j = 0; j < 16; j += 5) t.m[j] = 1; std::copy_n(bx.begin(), 6, t.box); FO.t.push_back(t); FO.reihe.push_back(i); });
  FO.reihe.resize(FO.t.size()); for (size_t i = 0; i < FO.reihe.size(); i++) FO.reihe[i] = i; std::stable_sort(FO.reihe.begin(), FO.reihe.end(), [](int a, int b) { auto &x = FO.t[a], &y = FO.t[b]; auto &s = FO.s[x.s], &t = FO.s[y.s]; return std::make_tuple(x.himmel, s.k[0], s.bild, x.s) < std::make_tuple(y.himmel, t.k[0], t.bild, y.s); });
  munmap((void*)b, st.st_size); FO.da = true; GLenum e = glGetError(); LOG("Foto-Welt: %zu Teile, %zu Bilder, %.0f ms, GL %x", FO.t.size(), FO.tex.size(), (jetzt() - t0) * 1e3, e); JSValue f = holen(heim, "fotoDa"); ruf(f, k, "fotoDa"); JS_FreeValue(cx, f);
}
F(jFotoLade) { std::string n = text(a[0]) + ".raum"; if (n.find('/') != std::string::npos) return JS_UNDEFINED; FO.vs = text(a[1]); FO.fs = text(a[2]); fotoShader(); if (dateiStand == 1) return JS_UNDEFINED; dateiStand = 1; std::thread(holeDatei, n).detach(); return JS_UNDEFINED; }
F(jFotoWerte) { size_t n; uint8_t* w = feld(a[0], &n); if (w && n >= sizeof FO.w) memcpy(FO.w, w, sizeof FO.w); return JS_UNDEFINED; }
F(jFotoTeil) { size_t i = ganz(a[0]), n; if (i >= FO.t.size()) return JS_UNDEFINED; FO.t[i].an = JS_ToBool(cx, a[1]) > 0; if (JS_IsObject(a[2])) if (uint8_t* m = feld(a[2], &n)) if (n >= 64) memcpy(FO.t[i].m, m, 64); return JS_UNDEFINED; }
F(jFotoLeucht) { size_t i = ganz(a[0]); if (i < FO.s.size()) for (int k = 0; k < 3; k++) FO.s[i].leucht[k] = zahl(a[k + 1]); return JS_UNDEFINED; }
F(jFotoSonden) { FO.offen.clear(); FO.seite = 0; for (size_t i = 0; i < FO.sonde.size(); i++) FO.offen.push_back(i); return JS_UNDEFINED; }
F(jLog) { LOG("Kern: %s", c ? text(a[0]).c_str() : ""); return JS_UNDEFINED; }
static void kernWeg() { if (!rt) return; fotoWeg(); for (JSValue v : {heim, fBild, fNachricht, fVerbindung, eingabe}) JS_FreeValue(cx, v); JS_FreeContext(cx); JS_FreeRuntime(rt); rt = nullptr; for (auto& [i, d] : dinge) if (d.tex) glDeleteTextures(1, &d.tex); dinge.clear(); for (auto& [i, n] : netze) { glDeleteVertexArrays(1, &n.vao); glDeleteBuffers(1, &n.vb); glDeleteBuffers(1, &n.ib); } netze.clear(); }
static bool kernAn(const std::string& code) {
  kernWeg(); double t0 = jetzt(); rt = JS_NewRuntime(); JS_SetMaxStackSize(rt, 400000); JS_SetMemoryLimit(rt, 256 << 20); cx = JS_NewContext(rt); JSValue g = JS_GetGlobalObject(cx), b = JS_NewObject(cx);
  struct { const char* n; JSCFunction* f; int l; } L[]{{"netz", jNetz, 3}, {"knoten", jKnoten, 2}, {"schild", jSchild, 4}, {"matrix", jMatrix, 2}, {"farbe", jFarbe, 5}, {"weg", jWeg, 1}, {"sende", jSende, 1}, {"durchsicht", jDurch, 1}, {"mikrofon", jMikro, 1}, {"lauschen", jLausch, 1}, {"pegel", jPegel, 0}, {"tiefe", jTiefe, 1}, {"foto", jFoto, 1}, {"ton", jTon, 4}, {"oeffne", jOeffne, 1}, {"fotoLade", jFotoLade, 3}, {"fotoWerte", jFotoWerte, 1}, {"fotoTeil", jFotoTeil, 3}, {"fotoLeucht", jFotoLeucht, 4}, {"fotoSonden", jFotoSonden, 0}, {"log", jLog, 1}};
  for (auto& f : L) JS_SetPropertyStr(cx, b, f.n, JS_NewCFunction(cx, f.f, f.n, f.l));
  JS_SetPropertyStr(cx, g, "buehne", b); JSValue r = JS_Eval(cx, code.c_str(), code.size(), "kern.js", JS_EVAL_TYPE_GLOBAL); bool ok = !schief(r, "Start"); JS_FreeValue(cx, r); heim = holen(g, "heim"); fBild = fNachricht = fVerbindung = eingabe = JS_UNDEFINED;
  if (ok && JS_IsObject(heim)) { fBild = holen(heim, "bild"); fNachricht = holen(heim, "nachricht"); fVerbindung = holen(heim, "verbindung"); JSValue n = JS_NewInt32(cx, EN); eingabe = JS_NewTypedArray(cx, 1, &n, JS_TYPED_ARRAY_FLOAT32); } else ok = false;
  JS_FreeValue(cx, g); LOG("Kern %s in %.0f ms, %zu Netze, %zu Dinge", ok ? "läuft" : "läuft nicht", (jetzt() - t0) * 1e3, netze.size(), dinge.size()); return ok;
}
static std::string mitgeliefert() { AAsset* a = AAssetManager_open(A->activity->assetManager, "kern.js", AASSET_MODE_BUFFER); std::string s((const char*)AAsset_getBuffer(a), AAsset_getLength(a)); AAsset_close(a); return s; }
/// Neuer Kern vom Mac: erst starten, dann behalten. Geht er nicht, bleibt der mitgelieferte.
static void kernNeu(const std::string& zeile) {
  JSValue m = JS_ParseJSON(cx, zeile.c_str(), zeile.size(), "neu"); if (schief(m, "OTA")) return; std::string h = ht(m, "hash"), code = ht(m, "code"); JS_FreeValue(cx, m); if (h.empty() || h == kernHash) return;
  if (kernAn(code)) { schreibe("/kern.js", code); schreibe("/kern.hash", h); kernHash = h; LOG("Kern aktualisiert: %s", h.c_str()); } else { unlink((ordner + "/kern.js").c_str()); unlink((ordner + "/kern.hash").c_str()); kernHash = h; kernAn(mitgeliefert()); }
}

// --- OpenXR ------------------------------------------------------------------------------------------------
static EGLDisplay ed; static EGLConfig ec; static EGLContext ek; static XrInstance in; static XrSystemId sy; static XrSession se; static XrSpace welt, zielR[2]; static XrActionSet as; static XrPath hd[2]; static XrAction aZiel, aAb, aGr, aSt, aA, aB, aSk; static bool laeuft = false, hatPt = false, hatTiefe = false, hatMs, hatHand = false, hatZiel = false, hatQuelle = false; static XrSwapchain kette; static std::vector<GLuint> fbo; static int W, H; static float hz_ = 90;
template <class T> static T xf(const char* n) { T f = nullptr; xrGetInstanceProcAddr(in, n, (PFN_xrVoidFunction*)&f); return f; }
static void durchsichtAn(bool an) {
  if (!hatPt) { LOG("keine Durchsicht"); return; } durchsicht = an;
  if (an && !pt) { XrPassthroughCreateInfoFB c{XR_TYPE_PASSTHROUGH_CREATE_INFO_FB}; c.flags = XR_PASSTHROUGH_IS_RUNNING_AT_CREATION_BIT_FB; CHECK(xf<PFN_xrCreatePassthroughFB>("xrCreatePassthroughFB")(se, &c, &pt)); XrPassthroughLayerCreateInfoFB l{XR_TYPE_PASSTHROUGH_LAYER_CREATE_INFO_FB}; l.passthrough = pt; l.flags = XR_PASSTHROUGH_IS_RUNNING_AT_CREATION_BIT_FB; l.purpose = XR_PASSTHROUGH_LAYER_PURPOSE_RECONSTRUCTION_FB; CHECK(xf<PFN_xrCreatePassthroughLayerFB>("xrCreatePassthroughLayerFB")(se, &l, &ptl)); return; }
  if (pt) { if (an) xf<PFN_xrPassthroughStartFB>("xrPassthroughStartFB")(pt); else xf<PFN_xrPassthroughPauseFB>("xrPassthroughPauseFB")(pt); }
}
static XrPath pf(const char* s) { XrPath p; xrStringToPath(in, s, &p); return p; }
static bool initXr() {
  ed = eglGetDisplay(EGL_DEFAULT_DISPLAY); eglInitialize(ed, nullptr, nullptr); const EGLint at[]{EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT_KHR, EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_NONE}, ca[]{EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE}, pa[]{EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE}; EGLint n; eglChooseConfig(ed, at, &ec, 1, &n); ek = eglCreateContext(ed, ec, EGL_NO_CONTEXT, ca); EGLSurface s = eglCreatePbufferSurface(ed, ec, pa); eglMakeCurrent(ed, s, s, ek);
  PFN_xrInitializeLoaderKHR il; xrGetInstanceProcAddr(XR_NULL_HANDLE, "xrInitializeLoaderKHR", (PFN_xrVoidFunction*)&il); XrLoaderInitInfoAndroidKHR li{XR_TYPE_LOADER_INIT_INFO_ANDROID_KHR}; li.applicationVM = A->activity->vm; li.applicationContext = A->activity->clazz; il((XrLoaderInitInfoBaseHeaderKHR*)&li);
  uint32_t k = 0; xrEnumerateInstanceExtensionProperties(nullptr, 0, &k, nullptr); std::vector<XrExtensionProperties> E(k, {XR_TYPE_EXTENSION_PROPERTIES}); xrEnumerateInstanceExtensionProperties(nullptr, k, &k, E.data()); auto hat = [&](const char* q) { for (auto& e : E) if (!strcmp(e.extensionName, q)) return true; return false; };
  std::vector<const char*> w{XR_KHR_ANDROID_CREATE_INSTANCE_EXTENSION_NAME, XR_KHR_OPENGL_ES_ENABLE_EXTENSION_NAME}; bool lf = hat(XR_EXT_LOCAL_FLOOR_EXTENSION_NAME), rr = hat(XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME); hatPt = hat(XR_FB_PASSTHROUGH_EXTENSION_NAME); if (lf) w.push_back(XR_EXT_LOCAL_FLOOR_EXTENSION_NAME); if (rr) w.push_back(XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME); if (hatPt) w.push_back(XR_FB_PASSTHROUGH_EXTENSION_NAME); hatTiefe = hatPt && hat(XR_META_ENVIRONMENT_DEPTH_EXTENSION_NAME); if (hatTiefe) w.push_back(XR_META_ENVIRONMENT_DEPTH_EXTENSION_NAME);
  // Am Rand des Sichtfelds reicht weniger Auflösung (die Linse verwischt dort ohnehin).
  bool fov = hat(XR_FB_FOVEATION_EXTENSION_NAME) && hat(XR_FB_FOVEATION_CONFIGURATION_EXTENSION_NAME) && hat(XR_FB_SWAPCHAIN_UPDATE_STATE_EXTENSION_NAME) && intentText(A, "fov") != "0"; if (fov) for (auto q : {XR_FB_FOVEATION_EXTENSION_NAME, XR_FB_FOVEATION_CONFIGURATION_EXTENSION_NAME, XR_FB_SWAPCHAIN_UPDATE_STATE_EXTENSION_NAME}) w.push_back(q);
  hatHand = hat(XR_EXT_HAND_TRACKING_EXTENSION_NAME); hatZiel = hatHand && hat(XR_FB_HAND_TRACKING_AIM_EXTENSION_NAME); hatQuelle = hatHand && hat(XR_EXT_HAND_TRACKING_DATA_SOURCE_EXTENSION_NAME); if (hatHand) w.push_back(XR_EXT_HAND_TRACKING_EXTENSION_NAME); if (hatZiel) w.push_back(XR_FB_HAND_TRACKING_AIM_EXTENSION_NAME); if (hatQuelle) w.push_back(XR_EXT_HAND_TRACKING_DATA_SOURCE_EXTENSION_NAME);
  XrInstanceCreateInfoAndroidKHR ai{XR_TYPE_INSTANCE_CREATE_INFO_ANDROID_KHR}; ai.applicationVM = A->activity->vm; ai.applicationActivity = A->activity->clazz; XrInstanceCreateInfo ci{XR_TYPE_INSTANCE_CREATE_INFO}; ci.next = &ai; strcpy(ci.applicationInfo.applicationName, "Zuhause"); ci.applicationInfo.apiVersion = XR_MAKE_VERSION(1, 0, 34); ci.enabledExtensionCount = w.size(); ci.enabledExtensionNames = w.data(); XrResult r = xrCreateInstance(&ci, &in); if (XR_FAILED(r)) { LOG("Instanz %d", r); return false; }
  XrSystemGetInfo si{XR_TYPE_SYSTEM_GET_INFO}; si.formFactor = XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY; CHECK(xrGetSystem(in, &si, &sy)); XrGraphicsRequirementsOpenGLESKHR gr{XR_TYPE_GRAPHICS_REQUIREMENTS_OPENGL_ES_KHR}; xf<PFN_xrGetOpenGLESGraphicsRequirementsKHR>("xrGetOpenGLESGraphicsRequirementsKHR")(in, sy, &gr);
  XrGraphicsBindingOpenGLESAndroidKHR gb{XR_TYPE_GRAPHICS_BINDING_OPENGL_ES_ANDROID_KHR}; gb.display = ed; gb.config = ec; gb.context = ek; XrSessionCreateInfo sc{XR_TYPE_SESSION_CREATE_INFO}; sc.next = &gb; sc.systemId = sy; r = xrCreateSession(in, &sc, &se); if (XR_FAILED(r)) { LOG("Sitzung %d", r); return false; }
  XrReferenceSpaceCreateInfo rs{XR_TYPE_REFERENCE_SPACE_CREATE_INFO}; rs.poseInReferenceSpace.orientation.w = 1; rs.referenceSpaceType = lf ? XR_REFERENCE_SPACE_TYPE_LOCAL_FLOOR_EXT : XR_REFERENCE_SPACE_TYPE_STAGE; if (XR_FAILED(xrCreateReferenceSpace(se, &rs, &welt))) { rs.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_LOCAL; rs.poseInReferenceSpace.position.y = -1.6f; CHECK(xrCreateReferenceSpace(se, &rs, &welt)); }
  XrActionSetCreateInfo ac{XR_TYPE_ACTION_SET_CREATE_INFO}; strcpy(ac.actionSetName, "heim"); strcpy(ac.localizedActionSetName, "Heim"); CHECK(xrCreateActionSet(in, &ac, &as)); hd[0] = pf("/user/hand/left"); hd[1] = pf("/user/hand/right"); auto akt = [&](XrAction* a, const char* nm, XrActionType t) { XrActionCreateInfo c{XR_TYPE_ACTION_CREATE_INFO}; strcpy(c.actionName, nm); strcpy(c.localizedActionName, nm); c.actionType = t; c.countSubactionPaths = 2; c.subactionPaths = hd; CHECK(xrCreateAction(as, &c, a)); };
  akt(&aZiel, "ziel", XR_ACTION_TYPE_POSE_INPUT); akt(&aAb, "abzug", XR_ACTION_TYPE_FLOAT_INPUT); akt(&aGr, "griff", XR_ACTION_TYPE_FLOAT_INPUT); akt(&aSt, "stick", XR_ACTION_TYPE_VECTOR2F_INPUT); akt(&aA, "a", XR_ACTION_TYPE_BOOLEAN_INPUT); akt(&aB, "b", XR_ACTION_TYPE_BOOLEAN_INPUT); akt(&aSk, "stickklick", XR_ACTION_TYPE_BOOLEAN_INPUT);
#define L_ "/user/hand/left/input/"
#define R_ "/user/hand/right/input/"
  std::vector<XrActionSuggestedBinding> b{{aZiel, pf(L_ "aim/pose")}, {aZiel, pf(R_ "aim/pose")}, {aAb, pf(L_ "trigger/value")}, {aAb, pf(R_ "trigger/value")}, {aGr, pf(L_ "squeeze/value")}, {aGr, pf(R_ "squeeze/value")}, {aSt, pf(L_ "thumbstick")}, {aSt, pf(R_ "thumbstick")}, {aA, pf(L_ "x/click")}, {aA, pf(R_ "a/click")}, {aB, pf(L_ "y/click")}, {aB, pf(R_ "b/click")}, {aSk, pf(L_ "thumbstick/click")}, {aSk, pf(R_ "thumbstick/click")}};
  XrInteractionProfileSuggestedBinding sb{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING}; sb.interactionProfile = pf("/interaction_profiles/oculus/touch_controller"); sb.countSuggestedBindings = b.size(); sb.suggestedBindings = b.data(); CHECK(xrSuggestInteractionProfileBindings(in, &sb)); XrSessionActionSetsAttachInfo ta{XR_TYPE_SESSION_ACTION_SETS_ATTACH_INFO}; ta.countActionSets = 1; ta.actionSets = &as; CHECK(xrAttachSessionActionSets(se, &ta));
  for (int i = 0; i < 2; i++) { XrActionSpaceCreateInfo c{XR_TYPE_ACTION_SPACE_CREATE_INFO}; c.action = aZiel; c.subactionPath = hd[i]; c.poseInActionSpace.orientation.w = 1; CHECK(xrCreateActionSpace(se, &c, &zielR[i])); }
  uint32_t vn = 0; XrViewConfigurationView vv[2]{{XR_TYPE_VIEW_CONFIGURATION_VIEW}, {XR_TYPE_VIEW_CONFIGURATION_VIEW}}; xrEnumerateViewConfigurationViews(in, sy, XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO, 2, &vn, vv); float mass = 1.25f; std::string ms = intentText(A, "mass"); if (!ms.empty()) mass = atof(ms.c_str()); W = int(vv[0].recommendedImageRectWidth * mass) & ~7; H = int(vv[0].recommendedImageRectHeight * mass) & ~7;
  XrSwapchainCreateInfo kc{XR_TYPE_SWAPCHAIN_CREATE_INFO}; kc.usageFlags = XR_SWAPCHAIN_USAGE_COLOR_ATTACHMENT_BIT | XR_SWAPCHAIN_USAGE_SAMPLED_BIT; kc.format = GL_SRGB8_ALPHA8; kc.sampleCount = 1; kc.width = W; kc.height = H; kc.faceCount = 1; kc.arraySize = 2; kc.mipCount = 1; XrSwapchainCreateInfoFoveationFB kf{XR_TYPE_SWAPCHAIN_CREATE_INFO_FOVEATION_FB}; kf.flags = XR_SWAPCHAIN_CREATE_FOVEATION_SCALED_BIN_BIT_FB; if (fov) kc.next = &kf; CHECK(xrCreateSwapchain(se, &kc, &kette));
  if (fov) { XrFoveationLevelProfileCreateInfoFB l{XR_TYPE_FOVEATION_LEVEL_PROFILE_CREATE_INFO_FB}; l.level = XR_FOVEATION_LEVEL_MEDIUM_FB; l.dynamic = XR_FOVEATION_DYNAMIC_DISABLED_FB; XrFoveationProfileCreateInfoFB c{XR_TYPE_FOVEATION_PROFILE_CREATE_INFO_FB}; c.next = &l; XrFoveationProfileFB p; CHECK(xf<PFN_xrCreateFoveationProfileFB>("xrCreateFoveationProfileFB")(se, &c, &p)); XrSwapchainStateFoveationFB st{XR_TYPE_SWAPCHAIN_STATE_FOVEATION_FB}; st.profile = p; CHECK(xf<PFN_xrUpdateSwapchainFB>("xrUpdateSwapchainFB")(kette, (XrSwapchainStateBaseHeaderFB*)&st)); }
  xrEnumerateSwapchainImages(kette, 0, &k, nullptr); std::vector<XrSwapchainImageOpenGLESKHR> B(k, {XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_ES_KHR}); xrEnumerateSwapchainImages(kette, k, &k, (XrSwapchainImageBaseHeader*)B.data()); initGl(); const char* gx = (const char*)glGetString(GL_EXTENSIONS); hatMs = gx && strstr(gx, "GL_OVR_multiview_multisampled_render_to_texture") && fbMsMv; bool sr = gx && strstr(gx, "GL_EXT_sRGB_write_control");
  // Farben sind schon in sRGB gerechnet, wie auf der Webseite: beim Schreiben nicht noch einmal wandeln.
  if (sr) glDisable(GL_FRAMEBUFFER_SRGB_EXT); GLuint tz; glGenTextures(1, &tz); glBindTexture(GL_TEXTURE_2D_ARRAY, tz); glTexStorage3D(GL_TEXTURE_2D_ARRAY, 1, GL_DEPTH_COMPONENT24, W, H, 2); fbo.resize(k); glGenFramebuffers(k, fbo.data());
  for (uint32_t i = 0; i < k; i++) { glBindFramebuffer(GL_DRAW_FRAMEBUFFER, fbo[i]); if (hatMs) { fbMsMv(GL_DRAW_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, B[i].image, 0, 4, 0, 2); fbMsMv(GL_DRAW_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, tz, 0, 4, 0, 2); } else { fbMv(GL_DRAW_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, B[i].image, 0, 0, 2); fbMv(GL_DRAW_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, tz, 0, 0, 2); } GLenum q = glCheckFramebufferStatus(GL_DRAW_FRAMEBUFFER); if (q != GL_FRAMEBUFFER_COMPLETE) LOG("Bildspeicher %x", q); }
  LOG("%dx%d je Auge, 4x MSAA %d, sRGB aus %d, Durchsicht %d, %s", W, H, hatMs, sr, hatPt, glGetString(GL_RENDERER)); return true;
}
// --- Tiefensensor: ein grobes Raster je Messung, daraus erkennt der Mac an den Wänden, in welchem Raum wir sind ------
static struct { XrEnvironmentDepthProviderMETA quelle = XR_NULL_HANDLE; XrEnvironmentDepthSwapchainMETA kette = XR_NULL_HANDLE; std::vector<GLuint> bild; GLuint p = 0, fb = 0, ziel = 0, pbo = 0; GLsync warte = nullptr; double letzte = 0; bool an = false, kaputt = false; float n, f; XrFovf fov; XrPosef pose; Kopf kopf; } T;
static const int TN = 64;
static bool tiefeAuf() {
  if (!darf(A, "com.oculus.permission.USE_SCENE")) { static bool einmal = false; if (!einmal) { einmal = true; frage(A, {"com.oculus.permission.USE_SCENE", "horizonos.permission.HEADSET_CAMERA", "android.permission.CAMERA"}); } return false; }
  XrEnvironmentDepthProviderCreateInfoMETA c{XR_TYPE_ENVIRONMENT_DEPTH_PROVIDER_CREATE_INFO_META}; XrResult r = xf<PFN_xrCreateEnvironmentDepthProviderMETA>("xrCreateEnvironmentDepthProviderMETA")(se, &c, &T.quelle); if (XR_FAILED(r)) { LOG("Tiefe: %d", r); T.kaputt = true; return false; }
  XrEnvironmentDepthSwapchainCreateInfoMETA k{XR_TYPE_ENVIRONMENT_DEPTH_SWAPCHAIN_CREATE_INFO_META}; r = xf<PFN_xrCreateEnvironmentDepthSwapchainMETA>("xrCreateEnvironmentDepthSwapchainMETA")(T.quelle, &k, &T.kette); if (XR_FAILED(r)) { LOG("Tiefenkette: %d", r); T.kaputt = true; return false; }
  auto e = xf<PFN_xrEnumerateEnvironmentDepthSwapchainImagesMETA>("xrEnumerateEnvironmentDepthSwapchainImagesMETA"); uint32_t n = 0; e(T.kette, 0, &n, nullptr); std::vector<XrSwapchainImageOpenGLESKHR> B(n, {XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_ES_KHR}); e(T.kette, n, &n, (XrSwapchainImageBaseHeader*)B.data()); for (auto& b : B) T.bild.push_back(b.image);
  T.p = baue("#version 320 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}", "#version 320 es\nprecision highp float;precision highp int;precision highp sampler2DArray;uniform highp sampler2DArray d;out highp uvec4 o;void main(){vec2 u=gl_FragCoord.xy/64.;o=uvec4(floatBitsToUint(texture(d,vec3(u,0.)).r),0u,0u,0u);}");
  glGenTextures(1, &T.ziel); glBindTexture(GL_TEXTURE_2D, T.ziel); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA32UI, TN, TN); glGenFramebuffers(1, &T.fb); glBindFramebuffer(GL_FRAMEBUFFER, T.fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, T.ziel, 0); glGenBuffers(1, &T.pbo); glBindBuffer(GL_PIXEL_PACK_BUFFER, T.pbo); glBufferData(GL_PIXEL_PACK_BUFFER, TN * TN * 16, nullptr, GL_STREAM_READ); glBindBuffer(GL_PIXEL_PACK_BUFFER, 0); glBindFramebuffer(GL_FRAMEBUFFER, 0); LOG("Tiefensensor bereit, %u Bilder", n); return true;
}
static void tiefe(XrTime zeit) {
  if (T.warte) {  // Ergebnis der letzten Messung abholen, ohne auf die Grafik zu warten
    if (glClientWaitSync(T.warte, 0, 0) == GL_TIMEOUT_EXPIRED) return; glDeleteSync(T.warte); T.warte = nullptr; glBindBuffer(GL_PIXEL_PACK_BUFFER, T.pbo); auto* q = (const uint32_t*)glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0, TN * TN * 16, GL_MAP_READ_BIT); std::string s; int zahl = 0; float tief[2]{9, -9};
    if (q) for (int j = 0; j < TN; j++) for (int i = 0; i < TN; i++) {
      float d; memcpy(&d, &q[(j * TN + i) * 4], 4);
      tief[0] = std::min(tief[0], d); tief[1] = std::max(tief[1], d); float ndc = d * 2 - 1, z = std::isinf(T.f) || T.f < T.n ? 2 * T.n / (1 - ndc) : 2 * T.f * T.n / (T.f + T.n - ndc * (T.f - T.n)); if (!(z > .3f && z < 7)) continue;
      float u = (i + .5f) / TN, v = (j + .5f) / TN, l = tanf(T.fov.angleLeft), r = tanf(T.fov.angleRight), o = tanf(T.fov.angleUp), b = tanf(T.fov.angleDown), x = (l + (r - l) * u) * z, y = (b + (o - b) * v) * z, zz = -z; auto& Q = T.pose.orientation;
      float tx = 2 * (Q.y * zz - Q.z * y), ty = 2 * (Q.z * x - Q.x * zz), tz = 2 * (Q.x * y - Q.y * x); float w[3]{x + Q.w * tx + Q.y * tz - Q.z * ty + T.pose.position.x, y + Q.w * ty + Q.z * tx - Q.x * tz + T.pose.position.y, zz + Q.w * tz + Q.x * ty - Q.y * tx + T.pose.position.z};
      char t[48]; snprintf(t, sizeof t, "%s%d,%d,%d", s.empty() ? "" : ",", int(lroundf(w[0] * 100)), int(lroundf(w[1] * 100)), int(lroundf(w[2] * 100))); s += t; zahl++;
    }
    if (q) glUnmapBuffer(GL_PIXEL_PACK_BUFFER); glBindBuffer(GL_PIXEL_PACK_BUFFER, 0); static int nr = 0; if (nr++ % 20 == 0) LOG("Tiefe: %d Punkte, roh %.4f bis %.4f, nah %.2f fern %.2f, Winkel %.2f %.2f %.2f %.2f", zahl, tief[0], tief[1], T.n, T.f, T.fov.angleLeft, T.fov.angleRight, T.fov.angleDown, T.fov.angleUp);
    if (zahl > 40) { std::string k; for (int i = 0; i < 7; i++) k += (i ? "," : "") + std::to_string(T.kopf.p[i]); sende("{\"typ\":\"tiefe\",\"kopf\":[" + k + "],\"p\":[" + s + "]}"); } return;
  }
  if (!hatTiefe || T.kaputt) return; bool soll = tiefeHz > 0;
  if (soll && !T.quelle && !tiefeAuf()) return;
  if (soll != T.an) { XrResult r = soll ? xf<PFN_xrStartEnvironmentDepthProviderMETA>("xrStartEnvironmentDepthProviderMETA")(T.quelle) : xf<PFN_xrStopEnvironmentDepthProviderMETA>("xrStopEnvironmentDepthProviderMETA")(T.quelle); LOG("Tiefe %s: %d", soll ? "an" : "aus", r); T.an = soll; }
  if (!soll || jetzt() - T.letzte < 1 / tiefeHz) return; T.letzte = jetzt();
  XrEnvironmentDepthImageAcquireInfoMETA ai{XR_TYPE_ENVIRONMENT_DEPTH_IMAGE_ACQUIRE_INFO_META}; ai.space = welt; ai.displayTime = zeit; XrEnvironmentDepthImageMETA im{XR_TYPE_ENVIRONMENT_DEPTH_IMAGE_META}; for (auto& v : im.views) v.type = XR_TYPE_ENVIRONMENT_DEPTH_IMAGE_VIEW_META; static auto hol = xf<PFN_xrAcquireEnvironmentDepthImageMETA>("xrAcquireEnvironmentDepthImageMETA"); XrResult r = hol(T.quelle, &ai, &im); if (r != XR_SUCCESS) { static int z = 0; if (z++ % 30 == 0) LOG("Tiefenbild: %d", r); return; }
  T.n = im.nearZ; T.f = im.farZ; T.fov = im.views[0].fov; T.pose = im.views[0].pose; if (!koepfe.empty()) T.kopf = koepfe.back();
  glBindFramebuffer(GL_FRAMEBUFFER, T.fb); glViewport(0, 0, TN, TN); glDisable(GL_DEPTH_TEST); glDisable(GL_BLEND); glDisable(GL_CULL_FACE); glColorMask(1, 1, 1, 1); glUseProgram(T.p); glActiveTexture(GL_TEXTURE0); glBindTexture(GL_TEXTURE_2D_ARRAY, T.bild[im.swapchainIndex]); glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MIN_FILTER, GL_NEAREST); glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAG_FILTER, GL_NEAREST); glBindVertexArray(leer); glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindBuffer(GL_PIXEL_PACK_BUFFER, T.pbo); glReadPixels(0, 0, TN, TN, GL_RGBA_INTEGER, GL_UNSIGNED_INT, nullptr); glBindBuffer(GL_PIXEL_PACK_BUFFER, 0); T.warte = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0); glBindTexture(GL_TEXTURE_2D_ARRAY, 0); glBindVertexArray(0); glEnable(GL_DEPTH_TEST); glEnable(GL_CULL_FACE); glBindFramebuffer(GL_FRAMEBUFFER, 0);
}
// --- Bloße Hände: Gelenke für den Kern, Zeigestrahl und Zwicken wie beim Controller ------------------------------
static void haende(XrTime t) {
  static XrHandTrackerEXT H[2]{}; static bool aus = false; if (!hatHand || aus) return;
  static auto orte = xf<PFN_xrLocateHandJointsEXT>("xrLocateHandJointsEXT"); static bool sah[2]{};
  for (int i = 0; i < 2; i++) {
    if (!H[i]) { XrHandTrackingDataSourceEXT nur = XR_HAND_TRACKING_DATA_SOURCE_UNOBSTRUCTED_EXT; XrHandTrackingDataSourceInfoEXT di{XR_TYPE_HAND_TRACKING_DATA_SOURCE_INFO_EXT}; di.requestedDataSourceCount = 1; di.requestedDataSources = &nur; XrHandTrackerCreateInfoEXT c{XR_TYPE_HAND_TRACKER_CREATE_INFO_EXT}; if (hatQuelle) c.next = &di; c.hand = i ? XR_HAND_RIGHT_EXT : XR_HAND_LEFT_EXT; c.handJointSet = XR_HAND_JOINT_SET_DEFAULT_EXT; XrResult r = xf<PFN_xrCreateHandTrackerEXT>("xrCreateHandTrackerEXT")(se, &c, &H[i]); LOG("Hand %d: %d", i, r); if (XR_FAILED(r)) { aus = true; return; } }
    float *h = eing + 37 + i * 83, *e = eing + 7 + i * 15; memset(h, 0, 83 * 4); XrHandJointLocationEXT J[XR_HAND_JOINT_COUNT_EXT]; XrHandTrackingAimStateFB z{XR_TYPE_HAND_TRACKING_AIM_STATE_FB}; XrHandJointLocationsEXT l{XR_TYPE_HAND_JOINT_LOCATIONS_EXT}; if (hatZiel) l.next = &z; l.jointCount = XR_HAND_JOINT_COUNT_EXT; l.jointLocations = J; XrHandJointsLocateInfoEXT li{XR_TYPE_HAND_JOINTS_LOCATE_INFO_EXT}; li.baseSpace = welt; li.time = t;
    XrResult r = orte(H[i], &li, &l); bool da = XR_SUCCEEDED(r) && l.isActive && (J[0].locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) && (J[0].locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT); if (da != sah[i]) { sah[i] = da; LOG("Hand %d %s", i, da ? "da" : "weg"); } if (!da) continue;
    auto& q = J[0].pose.orientation; float v[]{1, q.x, q.y, q.z, q.w}; memcpy(h, v, 20); for (int j = 0; j < 26; j++) { auto& p = J[j].pose.position; h[5 + j * 3] = p.x; h[6 + j * 3] = p.y; h[7 + j * 3] = p.z; }
    // Der Strahl bleibt bei Händen unsichtbar (0,5), gezwickt wird nur, wenn es nicht die Menügeste der Quest ist.
    memset(e, 0, 60); if (hatZiel && (z.status & XR_HAND_TRACKING_AIM_VALID_BIT_FB)) { auto &p = z.aimPose.position; auto& a = z.aimPose.orientation; float u[]{.5f, p.x, p.y, p.z, a.x, a.y, a.z, a.w, (z.status & XR_HAND_TRACKING_AIM_INDEX_PINCHING_BIT_FB) && !(z.status & XR_HAND_TRACKING_AIM_SYSTEM_GESTURE_BIT_FB) ? 1.f : 0.f}; memcpy(e, u, 36); }
  }
}
static void eingaben(XrTime t) {
  XrActiveActionSet aa{as, XR_NULL_PATH}; XrActionsSyncInfo sy_{XR_TYPE_ACTIONS_SYNC_INFO}; sy_.countActiveActionSets = 1; sy_.activeActionSets = &aa; xrSyncActions(se, &sy_);
  for (int i = 0; i < 2; i++) {
    float* e = eing + 7 + i * 15; memset(e, 0, 60); XrSpaceLocation l{XR_TYPE_SPACE_LOCATION}; xrLocateSpace(zielR[i], welt, t, &l); if (!(l.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT)) continue; auto &p = l.pose.position; auto& q = l.pose.orientation; float v[]{1, p.x, p.y, p.z, q.x, q.y, q.z, q.w}; memcpy(e, v, 32);
    auto fl = [&](XrAction a) { XrActionStateGetInfo g{XR_TYPE_ACTION_STATE_GET_INFO}; g.action = a; g.subactionPath = hd[i]; XrActionStateFloat s{XR_TYPE_ACTION_STATE_FLOAT}; xrGetActionStateFloat(se, &g, &s); return s.isActive ? s.currentState : 0.f; }; auto bo = [&](XrAction a) { XrActionStateGetInfo g{XR_TYPE_ACTION_STATE_GET_INFO}; g.action = a; g.subactionPath = hd[i]; XrActionStateBoolean s{XR_TYPE_ACTION_STATE_BOOLEAN}; xrGetActionStateBoolean(se, &g, &s); return s.isActive && s.currentState ? 1.f : 0.f; };
    XrActionStateGetInfo g{XR_TYPE_ACTION_STATE_GET_INFO}; g.action = aSt; g.subactionPath = hd[i]; XrActionStateVector2f s{XR_TYPE_ACTION_STATE_VECTOR2F}; xrGetActionStateVector2f(se, &g, &s); e[8] = fl(aAb); e[9] = fl(aGr); if (s.isActive) { e[10] = s.currentState.x; e[11] = -s.currentState.y; } e[12] = bo(aA); e[13] = bo(aB); e[14] = bo(aSk);
  }
}
static void bild() {
  static double zuletzt = 0, stand = 0, kernMs = 0, glMs = 0; static int bilder = 0; static bool war = false;
  XrFrameState fs{XR_TYPE_FRAME_STATE}; if (XR_FAILED(xrWaitFrame(se, nullptr, &fs))) return; xrBeginFrame(se, nullptr); double t0 = jetzt(); if (!zuletzt) zuletzt = stand = t0;
  std::deque<std::string> N; { std::lock_guard<std::mutex> l(nm); N.swap(rein); }
  for (auto& z : N) if (z.compare(0, 14, "{\"typ\":\"kern\",") == 0) { kernNeu(z); war = false; } else ruf(fNachricht, JS_NewStringLen(cx, z.data(), z.size()), "Nachricht");
  if (leitung != war) { war = leitung; ruf(fVerbindung, JS_NewBool(cx, war), "Verbindung"); }
  XrViewLocateInfo vl{XR_TYPE_VIEW_LOCATE_INFO}; vl.viewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO; vl.displayTime = fs.predictedDisplayTime; vl.space = welt; XrViewState vs{XR_TYPE_VIEW_STATE}; XrView v[2]{{XR_TYPE_VIEW}, {XR_TYPE_VIEW}}; uint32_t n; xrLocateViews(se, &vl, &vs, 2, &n, v);
  auto &p = v[0].pose.position, &q = v[1].pose.position; auto& o = v[0].pose.orientation; float k[]{(p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, o.x, o.y, o.z, o.w}; if (hypotf(hypotf(o.x, o.y), hypotf(o.z, o.w)) < .5f) k[6] = 1; memcpy(eing, k, 28); { Kopf q{fs.predictedDisplayTime, {}}; memcpy(q.p, k, 28); koepfe.push_back(q); if (koepfe.size() > 90) koepfe.pop_front(); } eingaben(fs.predictedDisplayTime); haende(fs.predictedDisplayTime);
  size_t fl; if (uint8_t* e = feld(eingabe, &fl)) memcpy(e, eing, std::min(fl, sizeof eing)); JSValue a[2]{JS_NewFloat64(cx, t0 - zuletzt), eingabe}; zuletzt = t0; JSValue r = JS_Call(cx, fBild, heim, 2, a); if (!schief(r, "Bild")) { uint8_t* g = feld(r, &fl); if (g && fl >= 16) memcpy(rig, g, 16); } JS_FreeValue(cx, r); JSContext* jc; while (JS_ExecutePendingJob(rt, &jc) > 0) {}
  { std::lock_guard<std::mutex> l(tm_); float C = cosf(rig[3]), S = sinf(rig[3]); ohr[0] = k[0] * C + k[2] * S + rig[0]; ohr[1] = k[1] + rig[1]; ohr[2] = -k[0] * S + k[2] * C + rig[2]; float rx = 1 - 2 * (k[4] * k[4] + k[5] * k[5]), ry = 2 * (k[3] * k[4] + k[5] * k[6]), rz = 2 * (k[3] * k[5] - k[4] * k[6]); ohrR[0] = rx * C + rz * S; ohrR[1] = ry; ohrR[2] = -rx * S + rz * C; }
  if (dateiStand == 2) { dateiStand = 0; fotoLaden(); } else if (dateiStand == -1) { dateiStand = 0; LOG("Foto-Welt nicht zu holen"); }
  fotoBild(); fotoSonde(); tiefe(fs.predictedDisplayTime); double t1 = jetzt(); std::vector<XrCompositionLayerBaseHeader*> L; XrCompositionLayerPassthroughFB pl{XR_TYPE_COMPOSITION_LAYER_PASSTHROUGH_FB}; XrCompositionLayerProjection pr{XR_TYPE_COMPOSITION_LAYER_PROJECTION}; XrCompositionLayerProjectionView pv[2]{{XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW}, {XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW}};
  if (fs.shouldRender && (vs.viewStateFlags & XR_VIEW_STATE_ORIENTATION_VALID_BIT)) {
    uint32_t i; xrAcquireSwapchainImage(kette, nullptr, &i); XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO}; wi.timeout = XR_INFINITE_DURATION; xrWaitSwapchainImage(kette, &wi); float vp[32]; for (int e = 0; e < 2; e++) { blick(vp + e * 16, v[e].pose, v[e].fov); pv[e].pose = v[e].pose; pv[e].fov = v[e].fov; pv[e].subImage = {kette, {{0, 0}, {W, H}}, uint32_t(e)}; }
    glBindFramebuffer(GL_DRAW_FRAMEBUFFER, fbo[i]); glViewport(0, 0, W, H); glDisable(GL_SCISSOR_TEST); zeichne(vp); GLenum weg = GL_DEPTH_ATTACHMENT; glInvalidateFramebuffer(GL_DRAW_FRAMEBUFFER, 1, &weg); glFlush(); xrReleaseSwapchainImage(kette, nullptr);
    if (durchsicht && ptl) { pl.layerHandle = ptl; pl.flags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT; L.push_back((XrCompositionLayerBaseHeader*)&pl); pr.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT; } pr.space = welt; pr.viewCount = 2; pr.views = pv; L.push_back((XrCompositionLayerBaseHeader*)&pr);
  }
  XrFrameEndInfo fe{XR_TYPE_FRAME_END_INFO}; fe.displayTime = fs.predictedDisplayTime; fe.environmentBlendMode = XR_ENVIRONMENT_BLEND_MODE_OPAQUE; fe.layerCount = L.size(); fe.layers = L.data(); XrResult er = xrEndFrame(se, &fe); static int fz = 0; if (XR_FAILED(er) && fz++ < 5) LOG("xrEndFrame %d", er);
  double t2 = jetzt(); kernMs += t1 - t0; glMs += t2 - t1; bilder++; if (t2 - stand > 5) { LOG("%.1f fps, Kern %.2f ms, Zeichnen %.2f ms, %zu Dinge, %d Foto-Teile, Kopf %.2f %.2f %.2f", bilder / (t2 - stand), kernMs / bilder * 1e3, glMs / bilder * 1e3, dinge.size(), fotoTeile / bilder, eing[0], eing[1], eing[2]); stand = t2; kernMs = glMs = 0; bilder = fotoTeile = 0; }
}
static void ereignisse() {
  XrEventDataBuffer e{XR_TYPE_EVENT_DATA_BUFFER};
  while (xrPollEvent(in, &e) == XR_SUCCESS) {
    if (e.type == XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED) { auto s = ((XrEventDataSessionStateChanged*)&e)->state; LOG("Sitzung %d", s);
      if (s == XR_SESSION_STATE_READY) { XrSessionBeginInfo b{XR_TYPE_SESSION_BEGIN_INFO}; b.primaryViewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO; CHECK(xrBeginSession(se, &b)); laeuft = true; if (auto f = xf<PFN_xrRequestDisplayRefreshRateFB>("xrRequestDisplayRefreshRateFB")) CHECK(f(se, hz_)); }
      else if (s == XR_SESSION_STATE_STOPPING) { xrEndSession(se); laeuft = false; } else if (s == XR_SESSION_STATE_EXITING || s == XR_SESSION_STATE_LOSS_PENDING) { laeuft = false; ANativeActivity_finish(A->activity); } }
    if (e.type == XR_TYPE_EVENT_DATA_REFERENCE_SPACE_CHANGE_PENDING) { LOG("neuer Nullpunkt"); koepfe.clear(); std::lock_guard<std::mutex> l(nm); rein.push_back("{\"typ\":\"neuerRaum\"}"); }
    e = {XR_TYPE_EVENT_DATA_BUFFER};
  }
}
void android_main(android_app* app) {
  A = app; ordner = app->activity->internalDataPath; macOrt = intentText(app, "mac"); macSchluessel = intentText(app, "k");
  // Einmal per adb mitgegeben (native/heim/README.md), danach gemerkt.
  if (!macOrt.empty() && !macSchluessel.empty()) schreibe("/mac", macOrt + " " + macSchluessel); else { std::string m = lies("/mac"); auto c = m.find(' '); if (c != std::string::npos) { macOrt = m.substr(0, c); macSchluessel = m.substr(c + 1); } }
  std::string hz = intentText(app, "hz"); if (!hz.empty()) hz_ = atof(hz.c_str());
  if (!initXr()) { ANativeActivity_finish(app->activity); return; }
  std::string code = lies("/kern.js"); kernHash = code.empty() ? "" : lies("/kern.hash"); if (code.empty() || intentText(app, "frisch") == "1" || !kernAn(code)) { kernHash = ""; kernAn(mitgeliefert()); }
  aus = strom(false); std::thread nt(netz); LOG("bereit, Mac %s", macOrt.empty() ? "unbekannt" : macOrt.c_str());
  while (!app->destroyRequested) { int ev; android_poll_source* s; int w = laeuft ? 0 : 100; while (ALooper_pollOnce(w, nullptr, &ev, (void**)&s) >= 0) { if (s) s->process(app, s); if (app->destroyRequested) break; w = 0; } ereignisse(); if (laeuft) bild(); }
  ende = true; nt.join(); kameraZu(); if (aus) AAudioStream_close(aus); if (ein) AAudioStream_close(ein); kernWeg(); xrDestroySession(se); xrDestroyInstance(in); app->activity->vm->DetachCurrentThread();
}
