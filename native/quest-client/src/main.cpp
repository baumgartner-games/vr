// bgvr-remote — die Quest zeigt, was der Mac rendert (docs/agents/fernrendern.md, „Native App“).
//
// Je Bild der Brille: Pose (Augen, Kopf, Controller, vorhergesagte Anzeigezeit) per UDP zum Mac.
// Zurück kommt H.264/HEVC in UDP-Stücken; MediaCodec dekodiert im Niedrig-Latenz-Modus in einen
// AImageReader, das neueste Bild wird in die Swapchains gezeichnet und als Projektionsebene **mit
// genau der Pose, mit der der Mac gerendert hat** eingereicht — die Laufzeit reprojiziert selbst.
// Flache Quellen (ein Mac-Fenster) kommen als Leinwand (leicht gebogen, Zylinder-Ebene) vor dem Startpunkt.
//
// Spiele-Menü (docs/agents/spielemenue.md): Läuft der Mac-Host mit `--menue`, schickt er eine Liste
// der installierten Spiele; die App zeigt sie als Tafel, man zeigt mit einem Controller darauf und
// drückt den Abzug. Linker Menü-Knopf lang gedrückt: Spiel beenden, zurück zur Liste. Beide Sticks
// drücken: die Tafel erscheint über dem laufenden Spiel, vor dem Blick (Spiel wechseln, weiterspielen,
// beenden, Messtafel); das Spiel bekommt solange keine Knöpfe.
//
// Start mit festem Mac: adb shell am start -n de.baumgartner.vr.remote/android.app.NativeActivity --es host <IP>
#define EGL_EGLEXT_PROTOTYPES
#define GL_GLEXT_PROTOTYPES
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <GLES2/gl2ext.h>
#include <android/hardware_buffer.h>
#include <android/log.h>
#include <android_native_app_glue.h>
#include <jni.h>
#include <media/NdkImage.h>

#define XR_USE_PLATFORM_ANDROID
#define XR_USE_GRAPHICS_API_OPENGL_ES
#define XR_USE_TIMESPEC
#include <ctime>
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>

#include <algorithm>
#include <cmath>
#include <cstring>
#include <deque>
#include <mutex>
#include <string>
#include <vector>

#include "android_util.h"
#include "decoder.h"
#include "net.h"
#include "protocol.h"

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "BGVR", __VA_ARGS__)
#define CHECK(x)                                                         \
  do {                                                                   \
    XrResult r_ = (x);                                                   \
    if (XR_FAILED(r_)) LOG("%s fehlgeschlagen: %d (%s:%d)", #x, r_, __FILE__, __LINE__); \
  } while (0)

// ---------------------------------------------------------------------------------------------
// Kleine Helfer

/// Median über ein Fenster der letzten Werte.
struct Med {
  std::deque<double> v;
  void add(double x) {
    v.push_back(x);
    if (v.size() > 300) v.pop_front();
  }
  double get() const {
    if (v.empty()) return 0;
    std::vector<double> s(v.begin(), v.end());
    std::nth_element(s.begin(), s.begin() + s.size() / 2, s.end());
    return s[s.size() / 2];
  }
  double avg() const {
    double sum = 0;
    for (double x : v) sum += x;
    return v.empty() ? 0 : sum / v.size();
  }
  void clear() { v.clear(); }
};

// ---------------------------------------------------------------------------------------------
// Zustand

struct FrameRecord {
  bool valid = false;
  wire::VideoHeader head{};
  int64_t firstRxNs = 0, lastRxNs = 0, fedNs = 0, decodedNs = 0;
  int bytes = 0;
};

struct App {
  android_app* android = nullptr;
  bool resumed = false;

  EGLDisplay display = EGL_NO_DISPLAY;
  EGLConfig config = nullptr;
  EGLContext context = EGL_NO_CONTEXT;
  EGLSurface surface = EGL_NO_SURFACE;

  XrInstance instance = XR_NULL_HANDLE;
  XrSystemId system = XR_NULL_SYSTEM_ID;
  XrSession session = XR_NULL_HANDLE;
  XrSessionState state = XR_SESSION_STATE_UNKNOWN;
  bool running = false;
  XrSpace world = XR_NULL_HANDLE, view = XR_NULL_HANDLE, local = XR_NULL_HANDLE;
  bool hasLocalFloor = false, hasRefresh = false, hasCylinder = false;
  PFN_xrConvertTimeToTimespecTimeKHR toTimespec = nullptr;
  PFN_xrConvertTimespecTimeToTimeKHR fromTimespec = nullptr;
  PFN_xrRequestDisplayRefreshRateFB requestRefresh = nullptr;
  float refreshHz = 0;

  // Eingabe
  XrActionSet actionSet = XR_NULL_HANDLE;
  XrAction aim, grip, trigger, squeeze, stick, stickClick, lower, upper, thumbrest, menuBtn;
  XrPath hands[2];
  XrSpace aimSpace[2], gripSpace[2];
  AudioOut* audio = nullptr;

  // Ausgabe
  struct Chain {
    XrSwapchain handle = XR_NULL_HANDLE;
    int w = 0, h = 0;
    std::vector<XrSwapchainImageOpenGLESKHR> images;
    std::vector<GLuint> fbos;
  };
  Chain eyes[2], quad, stats, menuChain, cursorChain;
  bool showStats = true, statsReady = false, toggleHeld = false;
  std::vector<std::string> statsLines;
  int64_t swapFormat = 0;
  GLuint program = 0, vao = 0;
  GLint uRect = -1, uFlip = -1, uTex = -1;
  GLuint tex = 0;

  // Video
  std::mutex decMutex;
  Decoder* decoder = nullptr;
  Net* net = nullptr;
  FrameRecord records[256];
  std::mutex recMutex;
  AImage* current = nullptr;   // gerade gezeigtes Bild
  AImage* previous = nullptr;  // vorheriges, noch nicht freigegeben (GPU könnte es lesen)
  EGLImageKHR currentEgl = EGL_NO_IMAGE_KHR, previousEgl = EGL_NO_IMAGE_KHR;
  FrameRecord shown{};
  bool haveImage = false;
  float cropU = 1, cropV = 1;

  // Posen
  uint32_t poseSeq = 0;
  struct Sent {
    int64_t sendNs;
    XrTime displayXr;  // vorhergesagte Anzeigezeit des Bildes, zu dem die Pose gehört
    int64_t leadNs;    // Senden → diese Anzeigezeit (im Zeitbereich von OpenXR gemessen)
  };
  Sent sent[1024];
  float predictMs = 30;
  /// „Spät zugreifen“: so viele ms nach Bildbeginn erst das neueste Videobild holen (0 = sofort).
  float latchMs = 0;

  // Zahlen
  Med lead, up, wait, render, encode, macTotal, down, transfer, decode, toDecoded, toShown, toSubmit, ahead, rtt;
  int xrFrames = 0, newImages = 0;
  int64_t statsAt = 0;
  int64_t lastDisplayNs = 0;

  // Spiele-Menü
  struct Entry {
    std::string id, title, hint;
  };
  int menuVersion = 0;
  bool menuKnown = false;  // der Mac kann das Menü (läuft mit --menue)
  std::vector<Entry> entries;
  std::vector<Entry> tafel;          // was die Tafel gerade zeigt: Spiele, über dem Spiel dazu die Befehle
  bool overlay = false;              // Tafel über dem laufenden Spiel (beide Sticks)
  bool overlayTest = false;          // Prüfen ohne Hände: --es menuetest 1 öffnet sie einmal, sobald ein Spiel zu sehen ist
  float menuYaw = 0, menuX = 0, menuZ = 0;  // wo die Tafel steht (LOCAL): Drehung um y, Mitte darunter
  std::string activeId, activeStatus;
  float canvasW = 3.6f, canvasDist = 2.2f, canvasRadius = 0, canvasHeight = 0;
  bool rightScreen = true, rightInput = true;
  std::string choiceId;  // eben gewählt; gilt, bis der Mac es bestätigt (oder 2,5 s vergangen sind)
  int64_t choiceAt = 0, choiceSentAt = 0;
  bool choicePending = false;
  int hover = -1, nav = 0;
  bool triggerHeld[2] = {false, false}, selectHeld = false, navHeld = false;
  int64_t menuDownAt = 0, menuTapUntil = 0;
  bool menuDown = false, menuLongDone = false;
  std::string menuDrawn;
  bool menuReady = false;
  bool cursorVisible = false;
  XrPosef cursorPose{};
  // Zeiger auf der Leinwand eines Spiels (u, v je Hand, −1 = daneben) und der Punkt dazu.
  float pointer[4] = {-1, -1, -1, -1};
  bool pointerVisible = false;
  XrPosef pointerPose{};
  float videoAspect = 16.f / 9;
  float videoAspectEye = 16.f / 9;  // Seitenverhältnis eines Auges bzw. des flachen Bildes (Vorschau)
  bool videoFlat = false;
  // Warte-Lounge: vom Wählen eines Spiels, bis es wirklich Bild liefert.
  std::string readyId;  // in dieses Spiel ist man eingestiegen (Tafel angeklickt)
  bool inLounge = false;
  bool loungeHover = false, loungeTrigger = false, loungePress = false;
  bool blockUntilRelease = false;  // nach dem Einsteigen: Abzug erst loslassen, bevor das Spiel Knöpfe bekommt
  Chain loungePreview;              // Vorschau: das Bild des Spiels auf der Tafel
  float loungeYaw = 0, loungeX = 0, loungeZ = 0;  // Tafel (LOCAL), beim Betreten vor den Blick gestellt
  float loungeCx = 0, loungeCz = 0;               // Mitte des Leuchtrings (WORLD), unter dem Kopf
  int64_t loungeSince = 0;
  Chain loungeEyes[2], loungeBoard;
  std::string loungeDrawn;
  bool loungeBoardReady = false;
  GLuint loungeProg = 0;
  GLint lRot = -1, lTan = -1, lEye = -1, lTime = -1, lCenter = -1;
};

// Tafel der Warte-Lounge: kleiner, etwas weiter weg.
constexpr int kLoungeW = 1024, kLoungeH = 380, kLoungeTop = 120;
constexpr float kLoungeDist = 1.8f, kLoungeWidthM = 1.1f;
constexpr float kLoungeBoardY = -0.05f - 0.32f;  // Mitte der Texttafel (LOCAL), darüber die Vorschau
constexpr float kPreviewWidthM = 1.1f;
constexpr int kLoungeEye = 1280;

// Die Tafel des Menüs: im LOCAL-Raum (Kopf beim Start bzw. nach dem Neu-Ausrichten), 1,4 m vor einem.
constexpr int kMenuW = 1024, kMenuH = 1100, kMenuTop = 110;
constexpr float kMenuDist = 1.4f, kMenuY = -0.05f, kMenuWidthM = 1.2f;
constexpr float kMenuHeightM = kMenuWidthM * kMenuH / kMenuW;

static App g;

// ---------------------------------------------------------------------------------------------
// EGL + GL

static void initEgl() {
  g.display = eglGetDisplay(EGL_DEFAULT_DISPLAY);
  eglInitialize(g.display, nullptr, nullptr);
  const EGLint attribs[] = {EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
                            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT_KHR, EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_NONE};
  EGLint n = 0;
  eglChooseConfig(g.display, attribs, &g.config, 1, &n);
  const EGLint ctx[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
  g.context = eglCreateContext(g.display, g.config, EGL_NO_CONTEXT, ctx);
  const EGLint pb[] = {EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE};
  g.surface = eglCreatePbufferSurface(g.display, g.config, pb);
  eglMakeCurrent(g.display, g.surface, g.surface, g.context);
  LOG("GL %s", glGetString(GL_RENDERER));
}

static GLuint compile(GLenum type, const char* src) {
  GLuint s = glCreateShader(type);
  glShaderSource(s, 1, &src, nullptr);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[1024];
    glGetShaderInfoLog(s, sizeof(log), nullptr, log);
    LOG("Shader: %s", log);
  }
  return s;
}

static void initGl() {
  // Volles Dreieck; uRect = (u0, v0, du, dv) Ausschnitt der Videotextur.
  const char* vs = R"(#version 300 es
    uniform vec4 uRect;
    uniform float uFlip;
    out vec2 vUv;
    void main() {
      vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
      vec2 t = p * 0.5 + 0.5;            // 0 unten, 1 oben (wie die Swapchain)
      float y = uFlip > 0.5 ? t.y : 1.0 - t.y;  // Zeile 0 des Videos ist oben
      vUv = vec2(uRect.x + t.x * uRect.z, uRect.y + y * uRect.w);
      gl_Position = vec4(p, 0.0, 1.0);
    })";
  // Das Video ist sRGB-kodiert, die Swapchain ist sRGB: hier nach linear, die Hardware kodiert zurück.
  const char* fs = R"(#version 300 es
    #extension GL_OES_EGL_image_external_essl3 : require
    precision mediump float;
    uniform samplerExternalOES uTex;
    in vec2 vUv;
    out vec4 color;
    void main() {
      vec3 c = texture(uTex, vUv).rgb;
      vec3 lin = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
      color = vec4(lin, 1.0);
    })";
  // Warte-Lounge: Himmel mit Sternen, Boden mit Raster und einem umlaufenden Leuchtring. Je Pixel
  // ein Strahl aus Blickrichtung und Sichtfeld des Auges, alles prozedural (keine Texturen).
  const char* lvs = R"(#version 300 es
    out vec2 vT;
    void main() {
      vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
      vT = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.0, 1.0);
    })";
  const char* lfs = R"(#version 300 es
    precision highp float;
    uniform mat3 uRot;
    uniform vec4 uTan;     // links, rechts, unten, oben (tan)
    uniform vec3 uEye;     // Auge im Raum, Boden bei y = 0
    uniform vec2 uCenter;  // Mitte des Raums
    uniform float uTime;
    in vec2 vT;
    out vec4 color;
    float hash(float n) { return fract(sin(n) * 43758.5453); }
    void main() {
      vec3 d = normalize(uRot * vec3(mix(uTan.x, uTan.y, vT.x), mix(uTan.z, uTan.w, vT.y), -1.0));
      // Raum 9 x 9 m, 3,2 m hoch, um die Stelle, an der man beim Betreten stand.
      vec3 lo = vec3(uCenter.x - 4.5, 0.0, uCenter.y - 4.5), hi = vec3(uCenter.x + 4.5, 3.2, uCenter.y + 4.5);
      vec3 e = clamp(uEye, lo + 0.05, hi - 0.05);
      vec3 sd = sign(d) + vec3(equal(d, vec3(0.0)));
      vec3 inv = 1.0 / (d + sd * 1e-6);
      vec3 tf = max((lo - e) * inv, (hi - e) * inv);
      float t = min(min(tf.x, tf.y), tf.z);
      vec3 p = e + d * t;
      vec3 n;
      vec3 base;
      vec2 uv;
      float edge;  // Abstand zur nächsten Kante der Fläche (für dunklere Ecken)
      if (t == tf.y && d.y < 0.0) {
        // Boden: Holzdielen, 18 cm breit, versetzte Stöße
        n = vec3(0, 1, 0);
        vec2 q = p.xz - lo.xz;
        float row = floor(q.y / 0.18);
        float len = 1.6 + hash(row * 7.1) * 0.8;
        float col = floor((q.x + hash(row) * 2.0) / len);
        float v = hash(row * 13.0 + col * 3.7);
        base = mix(vec3(0.20, 0.10, 0.045), vec3(0.32, 0.17, 0.08), v);
        base *= 0.92 + 0.08 * sin(q.x * 40.0 + v * 20.0) * sin(q.x * 7.0);
        vec2 f = vec2(fract((q.x + hash(row) * 2.0) / len) * len, fract(q.y / 0.18) * 0.18);
        vec2 w = max(fwidth(q), vec2(1e-4));
        float seam = min(min(f.x, len - f.x) / w.x, min(f.y, 0.18 - f.y) / w.y);
        base *= mix(0.45, 1.0, clamp(seam * 0.7, 0.0, 1.0));
        edge = min(min(p.x - lo.x, hi.x - p.x), min(p.z - lo.z, hi.z - p.z));
      } else if (t == tf.y) {
        // Decke mit Lichtfeld in der Mitte
        n = vec3(0, -1, 0);
        base = vec3(0.55, 0.55, 0.57);
        vec2 c = abs(p.xz - uCenter);
        if (c.x < 1.2 && c.y < 1.2) base = vec3(3.0, 2.85, 2.6);
        edge = min(min(p.x - lo.x, hi.x - p.x), min(p.z - lo.z, hi.z - p.z));
      } else {
        // Wände: ruhiges Blaugrau, dunkle Sockelleiste, helle Zierleiste auf 1 m
        n = t == tf.x ? vec3(-sd.x, 0, 0) : vec3(0, 0, -sd.z);
        base = vec3(0.30, 0.33, 0.38);
        if (p.y < 0.12) base = vec3(0.06, 0.06, 0.07);
        else if (abs(p.y - 1.0) < 0.025) base = vec3(0.55, 0.56, 0.58);
        else if (p.y < 1.0) base = vec3(0.22, 0.25, 0.30);
        float along = t == tf.x ? min(p.z - lo.z, hi.z - p.z) : min(p.x - lo.x, hi.x - p.x);
        edge = min(min(along, p.y), hi.y - p.y);
      }
      // Licht: Deckenfeld + etwas Umgebungslicht, Ecken dunkler
      vec3 lp = vec3(uCenter.x, 3.15, uCenter.y);
      vec3 l = lp - p;
      float dist = length(l);
      float diff = max(dot(n, l / dist), 0.0) * 6.0 / (1.0 + dist * dist);
      float ao = mix(0.55, 1.0, smoothstep(0.0, 0.6, edge));
      vec3 c = n.y < -0.5 && base.r > 1.0 ? base : base * (0.18 + diff) * ao;
      color = vec4(c, 1.0);
    })";
  g.loungeProg = glCreateProgram();
  glAttachShader(g.loungeProg, compile(GL_VERTEX_SHADER, lvs));
  glAttachShader(g.loungeProg, compile(GL_FRAGMENT_SHADER, lfs));
  glLinkProgram(g.loungeProg);
  g.lRot = glGetUniformLocation(g.loungeProg, "uRot");
  g.lTan = glGetUniformLocation(g.loungeProg, "uTan");
  g.lEye = glGetUniformLocation(g.loungeProg, "uEye");
  g.lTime = glGetUniformLocation(g.loungeProg, "uTime");
  g.lCenter = glGetUniformLocation(g.loungeProg, "uCenter");
  g.program = glCreateProgram();
  glAttachShader(g.program, compile(GL_VERTEX_SHADER, vs));
  glAttachShader(g.program, compile(GL_FRAGMENT_SHADER, fs));
  glLinkProgram(g.program);
  g.uRect = glGetUniformLocation(g.program, "uRect");
  g.uFlip = glGetUniformLocation(g.program, "uFlip");
  g.uTex = glGetUniformLocation(g.program, "uTex");
  glGenVertexArrays(1, &g.vao);
  glGenTextures(1, &g.tex);
  glBindTexture(GL_TEXTURE_EXTERNAL_OES, g.tex);
  glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
}

// ---------------------------------------------------------------------------------------------
// OpenXR

static bool hasExtension(const std::vector<XrExtensionProperties>& list, const char* name) {
  for (auto& e : list)
    if (!strcmp(e.extensionName, name)) return true;
  return false;
}

static XrPath path(const char* s) {
  XrPath p;
  xrStringToPath(g.instance, s, &p);
  return p;
}

static bool initXr() {
  PFN_xrInitializeLoaderKHR initLoader;
  xrGetInstanceProcAddr(XR_NULL_HANDLE, "xrInitializeLoaderKHR", (PFN_xrVoidFunction*)&initLoader);
  XrLoaderInitInfoAndroidKHR li{XR_TYPE_LOADER_INIT_INFO_ANDROID_KHR};
  li.applicationVM = g.android->activity->vm;
  li.applicationContext = g.android->activity->clazz;
  initLoader((XrLoaderInitInfoBaseHeaderKHR*)&li);

  uint32_t n = 0;
  xrEnumerateInstanceExtensionProperties(nullptr, 0, &n, nullptr);
  std::vector<XrExtensionProperties> exts(n, {XR_TYPE_EXTENSION_PROPERTIES});
  xrEnumerateInstanceExtensionProperties(nullptr, n, &n, exts.data());
  std::vector<const char*> want = {XR_KHR_ANDROID_CREATE_INSTANCE_EXTENSION_NAME, XR_KHR_OPENGL_ES_ENABLE_EXTENSION_NAME,
                                   XR_KHR_CONVERT_TIMESPEC_TIME_EXTENSION_NAME};
  g.hasLocalFloor = hasExtension(exts, XR_EXT_LOCAL_FLOOR_EXTENSION_NAME);
  if (g.hasLocalFloor) want.push_back(XR_EXT_LOCAL_FLOOR_EXTENSION_NAME);
  g.hasCylinder = hasExtension(exts, XR_KHR_COMPOSITION_LAYER_CYLINDER_EXTENSION_NAME);
  if (g.hasCylinder) want.push_back(XR_KHR_COMPOSITION_LAYER_CYLINDER_EXTENSION_NAME);
  g.hasRefresh = hasExtension(exts, XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME);
  if (g.hasRefresh) want.push_back(XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME);

  XrInstanceCreateInfoAndroidKHR ai{XR_TYPE_INSTANCE_CREATE_INFO_ANDROID_KHR};
  ai.applicationVM = g.android->activity->vm;
  ai.applicationActivity = g.android->activity->clazz;
  XrInstanceCreateInfo ci{XR_TYPE_INSTANCE_CREATE_INFO};
  ci.next = &ai;
  strcpy(ci.applicationInfo.applicationName, "bgvr-remote");
  ci.applicationInfo.apiVersion = XR_MAKE_VERSION(1, 0, 34);
  ci.enabledExtensionCount = want.size();
  ci.enabledExtensionNames = want.data();
  XrResult r = xrCreateInstance(&ci, &g.instance);
  if (XR_FAILED(r)) {
    LOG("xrCreateInstance: %d", r);
    return false;
  }
  xrGetInstanceProcAddr(g.instance, "xrConvertTimeToTimespecTimeKHR", (PFN_xrVoidFunction*)&g.toTimespec);
  xrGetInstanceProcAddr(g.instance, "xrConvertTimespecTimeToTimeKHR", (PFN_xrVoidFunction*)&g.fromTimespec);
  if (g.hasRefresh)
    xrGetInstanceProcAddr(g.instance, "xrRequestDisplayRefreshRateFB", (PFN_xrVoidFunction*)&g.requestRefresh);

  XrSystemGetInfo si{XR_TYPE_SYSTEM_GET_INFO};
  si.formFactor = XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY;
  CHECK(xrGetSystem(g.instance, &si, &g.system));

  PFN_xrGetOpenGLESGraphicsRequirementsKHR req;
  xrGetInstanceProcAddr(g.instance, "xrGetOpenGLESGraphicsRequirementsKHR", (PFN_xrVoidFunction*)&req);
  XrGraphicsRequirementsOpenGLESKHR gr{XR_TYPE_GRAPHICS_REQUIREMENTS_OPENGL_ES_KHR};
  req(g.instance, g.system, &gr);

  XrGraphicsBindingOpenGLESAndroidKHR gb{XR_TYPE_GRAPHICS_BINDING_OPENGL_ES_ANDROID_KHR};
  gb.display = g.display;
  gb.config = g.config;
  gb.context = g.context;
  XrSessionCreateInfo sci{XR_TYPE_SESSION_CREATE_INFO};
  sci.next = &gb;
  sci.systemId = g.system;
  r = xrCreateSession(g.instance, &sci, &g.session);
  if (XR_FAILED(r)) {
    LOG("xrCreateSession: %d", r);
    return false;
  }

  XrReferenceSpaceCreateInfo rs{XR_TYPE_REFERENCE_SPACE_CREATE_INFO};
  rs.poseInReferenceSpace.orientation.w = 1;
  rs.referenceSpaceType = g.hasLocalFloor ? XR_REFERENCE_SPACE_TYPE_LOCAL_FLOOR_EXT : XR_REFERENCE_SPACE_TYPE_STAGE;
  if (XR_FAILED(xrCreateReferenceSpace(g.session, &rs, &g.world))) {
    rs.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_LOCAL;
    rs.poseInReferenceSpace.position.y = -1.6f;
    CHECK(xrCreateReferenceSpace(g.session, &rs, &g.world));
  }
  LOG("Raum: %s", rs.referenceSpaceType == XR_REFERENCE_SPACE_TYPE_LOCAL_FLOOR_EXT ? "local-floor"
                   : rs.referenceSpaceType == XR_REFERENCE_SPACE_TYPE_STAGE      ? "stage"
                                                                                  : "local+1,6 m");
  rs.poseInReferenceSpace.position.y = 0;
  rs.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_VIEW;
  CHECK(xrCreateReferenceSpace(g.session, &rs, &g.view));
  rs.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_LOCAL;
  CHECK(xrCreateReferenceSpace(g.session, &rs, &g.local));

  uint32_t fc = 0;
  xrEnumerateSwapchainFormats(g.session, 0, &fc, nullptr);
  std::vector<int64_t> formats(fc);
  xrEnumerateSwapchainFormats(g.session, fc, &fc, formats.data());
  g.swapFormat = formats.empty() ? GL_SRGB8_ALPHA8 : formats[0];
  for (auto f : formats)
    if (f == GL_SRGB8_ALPHA8) g.swapFormat = f;

  // Eingabe: Zielstrahl + Knöpfe der Touch-Controller, Reihenfolge wie xr-standard im Browser.
  XrActionSetCreateInfo asci{XR_TYPE_ACTION_SET_CREATE_INFO};
  strcpy(asci.actionSetName, "main");
  strcpy(asci.localizedActionSetName, "Main");
  CHECK(xrCreateActionSet(g.instance, &asci, &g.actionSet));
  g.hands[0] = path("/user/hand/left");
  g.hands[1] = path("/user/hand/right");
  auto action = [](XrAction* a, const char* name, XrActionType type) {
    XrActionCreateInfo c{XR_TYPE_ACTION_CREATE_INFO};
    strcpy(c.actionName, name);
    strcpy(c.localizedActionName, name);
    c.actionType = type;
    c.countSubactionPaths = 2;
    c.subactionPaths = g.hands;
    CHECK(xrCreateAction(g.actionSet, &c, a));
  };
  action(&g.aim, "aim", XR_ACTION_TYPE_POSE_INPUT);
  action(&g.grip, "grip", XR_ACTION_TYPE_POSE_INPUT);
  action(&g.trigger, "trigger", XR_ACTION_TYPE_FLOAT_INPUT);
  action(&g.squeeze, "squeeze", XR_ACTION_TYPE_FLOAT_INPUT);
  action(&g.stick, "stick", XR_ACTION_TYPE_VECTOR2F_INPUT);
  action(&g.stickClick, "stickclick", XR_ACTION_TYPE_BOOLEAN_INPUT);
  action(&g.lower, "lower", XR_ACTION_TYPE_BOOLEAN_INPUT);
  action(&g.upper, "upper", XR_ACTION_TYPE_BOOLEAN_INPUT);
  action(&g.thumbrest, "thumbrest", XR_ACTION_TYPE_BOOLEAN_INPUT);
  action(&g.menuBtn, "menu", XR_ACTION_TYPE_BOOLEAN_INPUT);
  std::vector<XrActionSuggestedBinding> b = {
      {g.aim, path("/user/hand/left/input/aim/pose")},
      {g.aim, path("/user/hand/right/input/aim/pose")},
      {g.grip, path("/user/hand/left/input/grip/pose")},
      {g.grip, path("/user/hand/right/input/grip/pose")},
      {g.trigger, path("/user/hand/left/input/trigger/value")},
      {g.trigger, path("/user/hand/right/input/trigger/value")},
      {g.squeeze, path("/user/hand/left/input/squeeze/value")},
      {g.squeeze, path("/user/hand/right/input/squeeze/value")},
      {g.stick, path("/user/hand/left/input/thumbstick")},
      {g.stick, path("/user/hand/right/input/thumbstick")},
      {g.stickClick, path("/user/hand/left/input/thumbstick/click")},
      {g.stickClick, path("/user/hand/right/input/thumbstick/click")},
      {g.lower, path("/user/hand/left/input/x/click")},
      {g.lower, path("/user/hand/right/input/a/click")},
      {g.upper, path("/user/hand/left/input/y/click")},
      {g.upper, path("/user/hand/right/input/b/click")},
      {g.thumbrest, path("/user/hand/left/input/thumbrest/touch")},
      {g.thumbrest, path("/user/hand/right/input/thumbrest/touch")},
      {g.menuBtn, path("/user/hand/left/input/menu/click")},
  };
  XrInteractionProfileSuggestedBinding sb{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
  sb.interactionProfile = path("/interaction_profiles/oculus/touch_controller");
  sb.countSuggestedBindings = b.size();
  sb.suggestedBindings = b.data();
  CHECK(xrSuggestInteractionProfileBindings(g.instance, &sb));
  XrSessionActionSetsAttachInfo at{XR_TYPE_SESSION_ACTION_SETS_ATTACH_INFO};
  at.countActionSets = 1;
  at.actionSets = &g.actionSet;
  CHECK(xrAttachSessionActionSets(g.session, &at));
  for (int i = 0; i < 2; i++) {
    XrActionSpaceCreateInfo sc{XR_TYPE_ACTION_SPACE_CREATE_INFO};
    sc.action = g.aim;
    sc.subactionPath = g.hands[i];
    sc.poseInActionSpace.orientation.w = 1;
    CHECK(xrCreateActionSpace(g.session, &sc, &g.aimSpace[i]));
    sc.action = g.grip;
    CHECK(xrCreateActionSpace(g.session, &sc, &g.gripSpace[i]));
  }
  return true;
}

static void makeChain(App::Chain& c, int w, int h) {
  if (c.handle && c.w == w && c.h == h) return;
  if (c.handle) {
    glDeleteFramebuffers(c.fbos.size(), c.fbos.data());
    xrDestroySwapchain(c.handle);
  }
  XrSwapchainCreateInfo ci{XR_TYPE_SWAPCHAIN_CREATE_INFO};
  ci.usageFlags = XR_SWAPCHAIN_USAGE_COLOR_ATTACHMENT_BIT | XR_SWAPCHAIN_USAGE_SAMPLED_BIT;
  ci.format = g.swapFormat;
  ci.sampleCount = 1;
  ci.width = w;
  ci.height = h;
  ci.faceCount = 1;
  ci.arraySize = 1;
  ci.mipCount = 1;
  CHECK(xrCreateSwapchain(g.session, &ci, &c.handle));
  uint32_t n = 0;
  xrEnumerateSwapchainImages(c.handle, 0, &n, nullptr);
  c.images.assign(n, {XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_ES_KHR});
  xrEnumerateSwapchainImages(c.handle, n, &n, (XrSwapchainImageBaseHeader*)c.images.data());
  c.fbos.assign(n, 0);
  glGenFramebuffers(n, c.fbos.data());
  for (uint32_t i = 0; i < n; i++) {
    glBindFramebuffer(GL_FRAMEBUFFER, c.fbos[i]);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, c.images[i].image, 0);
  }
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  c.w = w;
  c.h = h;
  LOG("Swapchain %dx%d", w, h);
}

/// Das aktuelle Videobild (Ausschnitt `rect`) in eine Swapchain zeichnen.
static void drawInto(App::Chain& c, float u0, float du, bool flip) {
  uint32_t idx;
  XrSwapchainImageAcquireInfo ai{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
  xrAcquireSwapchainImage(c.handle, &ai, &idx);
  XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
  wi.timeout = XR_INFINITE_DURATION;
  xrWaitSwapchainImage(c.handle, &wi);
  glBindFramebuffer(GL_FRAMEBUFFER, c.fbos[idx]);
  glViewport(0, 0, c.w, c.h);
  glUseProgram(g.program);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_EXTERNAL_OES, g.tex);
  glUniform1i(g.uTex, 0);
  // Der Decoder liefert u. U. einen größeren Puffer (Ausrichtung) — nur den sichtbaren Teil nehmen.
  glUniform4f(g.uRect, u0 * g.cropU, 0, du * g.cropU, g.cropV);
  glUniform1f(g.uFlip, flip ? 1.f : 0.f);
  glBindVertexArray(g.vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  XrSwapchainImageReleaseInfo ri{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
  xrReleaseSwapchainImage(c.handle, &ri);
}

// ---------------------------------------------------------------------------------------------
// Video: Netz → Decoder → Bild

static void releaseImage(AImage*& img, EGLImageKHR& egl);

static void onFrame(FrameIn& f) {
  bool hevc = f.head.flags & wire::kHevc;
  int64_t fed;
  {
    std::lock_guard<std::mutex> l(g.decMutex);
    if (!g.decoder->running(f.head.width, f.head.height, hevc)) {
      if (!(f.head.flags & wire::kKey)) return;
      // Die Bilder gehören zum alten AImageReader — vorher freigeben.
      releaseImage(g.previous, g.previousEgl);
      releaseImage(g.current, g.currentEgl);
      g.haveImage = false;
      g.decoder->start(f.head.width, f.head.height, hevc);
      LOG("Decoder läuft, Niedrig-Latenz-Modus: %s", g.decoder->lowLatency() ? "ja" : "nein (nicht bestätigt)");
    }
    fed = nowNs();
    {
      std::lock_guard<std::mutex> r(g.recMutex);
      FrameRecord& rec = g.records[f.head.frameId & 255];
      rec.valid = true;
      rec.head = f.head;
      rec.firstRxNs = f.firstRxNs;
      rec.lastRxNs = f.lastRxNs;
      rec.fedNs = fed;
      rec.decodedNs = 0;
      rec.bytes = f.data.size();
    }
  }
  // Ohne Sperre: Neustarts passieren nur hier auf dem Netz-Thread, und das Warten auf einen
  // Eingabepuffer darf die Bildschleife nicht aufhalten.
  if (!g.decoder->feed(f.data.data(), f.data.size(), f.head.frameId)) {
    // Ohne dieses Bild zeigt der Decoder bis zum nächsten Schlüsselbild Matsch (Garry's Mod schickt
    // nur auf Anfrage welche: verschmierte Wände in HL2, 14.12.2026).
    LOG("Bild %u ging nicht in den Decoder, bitte Schlüsselbild", f.head.frameId);
    g.net->lostAfterComplete();
  }
}

static void onDecoded(int64_t pts) {
  std::lock_guard<std::mutex> r(g.recMutex);
  FrameRecord& rec = g.records[uint32_t(pts) & 255];
  if (rec.valid && rec.head.frameId == uint32_t(pts)) rec.decodedNs = nowNs();
}

static void releaseImage(AImage*& img, EGLImageKHR& egl) {
  if (egl != EGL_NO_IMAGE_KHR) eglDestroyImageKHR(g.display, egl);
  egl = EGL_NO_IMAGE_KHR;
  if (img) AImage_delete(img);
  img = nullptr;
}

/// Das neueste dekodierte Bild holen; true, wenn es ein neues gibt.
static bool latestImage() {
  std::lock_guard<std::mutex> l(g.decMutex);
  AImageReader* reader = g.decoder->reader();
  if (!reader) return false;
  AImage* img = nullptr;
  if (AImageReader_acquireLatestImage(reader, &img) != AMEDIA_OK || !img) return false;
  AHardwareBuffer* hb = nullptr;
  AImage_getHardwareBuffer(img, &hb);
  if (!hb) {
    AImage_delete(img);
    return false;
  }
  EGLClientBuffer cb = eglGetNativeClientBufferANDROID(hb);
  const EGLint attrs[] = {EGL_IMAGE_PRESERVED_KHR, EGL_TRUE, EGL_NONE};
  EGLImageKHR egl = eglCreateImageKHR(g.display, EGL_NO_CONTEXT, EGL_NATIVE_BUFFER_ANDROID, cb, attrs);
  if (egl == EGL_NO_IMAGE_KHR) {
    AImage_delete(img);
    return false;
  }
  glBindTexture(GL_TEXTURE_EXTERNAL_OES, g.tex);
  glEGLImageTargetTexture2DOES(GL_TEXTURE_EXTERNAL_OES, egl);
  // Das vorvorige Bild kann jetzt weg; das vorige liest die GPU vielleicht noch.
  releaseImage(g.previous, g.previousEgl);
  g.previous = g.current;
  g.previousEgl = g.currentEgl;
  g.current = img;
  g.currentEgl = egl;
  AHardwareBuffer_Desc desc;
  AHardwareBuffer_describe(hb, &desc);
  AImageCropRect crop;
  if (AImage_getCropRect(img, &crop) == AMEDIA_OK && desc.width > 0 && desc.height > 0) {
    g.cropU = float(crop.right) / desc.width;
    g.cropV = float(crop.bottom) / desc.height;
  }
  int64_t ts = 0;
  AImage_getTimestamp(img, &ts);
  uint32_t frameId = uint32_t(ts / 1000);
  std::lock_guard<std::mutex> r(g.recMutex);
  FrameRecord& rec = g.records[frameId & 255];
  if (rec.valid && rec.head.frameId == frameId) {
    g.shown = rec;
    if (!g.shown.decodedNs) g.shown.decodedNs = nowNs();
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Je Bild der Brille

static int64_t xrToNs(XrTime t) {
  if (!g.toTimespec) return t;
  timespec ts;
  g.toTimespec(g.instance, t, &ts);
  return int64_t(ts.tv_sec) * 1000000000LL + ts.tv_nsec;
}

/// Jetzt als XrTime — Abstände zu Anzeigezeiten nur in diesem Zeitbereich rechnen.
static XrTime xrNow(int64_t ns) {
  if (!g.fromTimespec) return ns;
  timespec ts{time_t(ns / 1000000000LL), long(ns % 1000000000LL)};
  XrTime t = 0;
  g.fromTimespec(g.instance, &ts, &t);
  return t;
}

static wire::Pose7 pose7(const XrPosef& p) {
  return {p.position.x, p.position.y, p.position.z, p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w};
}

static XrPosef xrPose(const wire::Pose7& p) {
  XrPosef o;
  o.position = {p.x, p.y, p.z};
  o.orientation = {p.qx, p.qy, p.qz, p.qw};
  return o;
}

// ---------------------------------------------------------------------------------------------
// Spiele-Menü

static std::vector<std::string> split(const std::string& s, char sep) {
  std::vector<std::string> out;
  size_t at = 0;
  while (true) {
    size_t next = s.find(sep, at);
    out.push_back(s.substr(at, next == std::string::npos ? std::string::npos : next - at));
    if (next == std::string::npos) break;
    at = next + 1;
  }
  return out;
}

/// Eine Wahl an den Mac: sofort so tun, als liefe sie, bis der Mac es bestätigt.
static void choose(const std::string& id) {
  g.overlay = false;
  if (id == "#weiter") return;
  if (id == "#messtafel") {
    g.showStats = !g.showStats;
    return;
  }
  LOG("Menü: gewählt „%s“", id.empty() ? "(zurück ins Menü)" : id.c_str());
  g.choiceId = id;
  g.choiceAt = g.choiceSentAt = nowNs();
  g.choicePending = true;
  g.activeId = id;
  g.activeStatus = id.empty() ? "" : "startet …";
  g.haveImage = false;
  g.readyId.clear();
  g.net->sendSelect(id);
}

/// Eine Zeile der Tafel gewählt: das laufende Spiel noch einmal = weiterspielen.
static void pick(const std::string& id) {
  if (id == g.activeId) {
    g.overlay = false;
    return;
  }
  choose(id);
}

/// Linker Menü-Knopf: lang (0,8 s) = zurück ins Menü, kurz = ein Puls fürs Spiel.
static void menuButton(bool down) {
  int64_t now = nowNs();
  if (down && !g.menuDown) {
    g.menuDownAt = now;
    g.menuLongDone = false;
  }
  if (down && !g.menuLongDone && now - g.menuDownAt > 800000000LL) {
    g.menuLongDone = true;
    if (g.menuKnown && !g.activeId.empty()) choose("");
  }
  if (!down && g.menuDown && !g.menuLongDone) g.menuTapUntil = now + 150000000LL;
  g.menuDown = down;
}

/// Neuer Menü-Text vom Mac (Zeilen: aktiv/leinwand/rechte/spiel, Felder mit Tab).
static void readMenu() {
  std::string text;
  int version = g.net->menu(text);
  int64_t now = nowNs();
  // Eigene Wahl noch nicht bestätigt: nach 1 s noch einmal schicken.
  if (g.choicePending && now - g.choiceSentAt > 1000000000LL && now - g.choiceAt < 2500000000LL) {
    g.choiceSentAt = now;
    g.net->sendSelect(g.choiceId);
  }
  if (version == g.menuVersion) return;
  g.menuVersion = version;
  g.menuKnown = true;
  g.entries.clear();
  for (auto& line : split(text, '\n')) {
    auto f = split(line, '\t');
    if (f[0] == "aktiv" && f.size() >= 3) {
      bool confirmed = f[1] == g.choiceId;
      if (g.choicePending && !confirmed && now - g.choiceAt < 2500000000LL) continue;  // Mac ist noch nicht so weit
      if (confirmed) g.choicePending = false;
      if (f[1] != g.activeId) {
        g.haveImage = false;
        g.readyId.clear();
      }
      g.activeId = f[1];
      g.activeStatus = f[2];
    } else if (f[0] == "leinwand" && f.size() >= 5) {
      g.canvasW = atof(f[1].c_str());
      g.canvasDist = atof(f[2].c_str());
      g.canvasRadius = atof(f[3].c_str());
      g.canvasHeight = atof(f[4].c_str());
    } else if (f[0] == "rechte" && f.size() >= 3) {
      g.rightScreen = f[1] == "1";
      g.rightInput = f[2] == "1";
    } else if (f[0] == "spiel" && f.size() >= 3) {
      g.entries.push_back({f[1], f[2], f.size() > 3 ? f[3] : ""});
    }
  }
}

static float rowHeight() {
  int cols = menuColumns(g.tafel.size());
  int n = std::max<int>(1, (int(g.tafel.size()) + cols - 1) / cols);
  return std::min(78.f, float(kMenuH - kMenuTop - 70) / n);
}

/// Strahl eines Controllers (im LOCAL-Raum) auf die Leinwand eines Spiels (flach oder gebogen,
/// genau wie sie gezeichnet wird): u, v (0…1, links oben 0,0) und der Trefferpunkt; false = daneben.
static bool hitCanvas(const XrPosef& aim, float& u, float& v, XrPosef& at) {
  const auto& q = aim.orientation;
  float vx = 0, vy = 0, vz = -1;
  float tx = 2 * (q.y * vz - q.z * vy), ty = 2 * (q.z * vx - q.x * vz), tz = 2 * (q.x * vy - q.y * vx);
  float dx = vx + q.w * tx + (q.y * tz - q.z * ty);
  float dy = vy + q.w * ty + (q.z * tx - q.x * tz);
  float dz = vz + q.w * tz + (q.x * ty - q.y * tx);
  const auto& o = aim.position;
  float aspect = std::max(0.2f, g.videoAspect);
  if (g.hasCylinder && g.canvasRadius > 0.5f) {
    float R = g.canvasRadius, cz = R - g.canvasDist;
    float a = std::min(3.f, g.canvasW / R), H = R * a / aspect;
    // |(o + t d − c)_xz| = R, vom Inneren aus: die größere Lösung.
    float px = o.x, pz = o.z - cz;
    float A = dx * dx + dz * dz, B = 2 * (px * dx + pz * dz), C = px * px + pz * pz - R * R;
    float disc = B * B - 4 * A * C;
    if (A < 1e-6f || disc < 0) return false;
    float t = (-B + sqrtf(disc)) / (2 * A);
    if (t < 0) return false;
    float x = px + dx * t, z = pz + dz * t, y = o.y + dy * t;
    float ang = atan2f(x, -z);
    u = ang / a + 0.5f;
    v = 0.5f - (y - g.canvasHeight) / H;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    // Punkt etwas vor der Leinwand, zum Kopf gedreht wie die Leinwand an dieser Stelle.
    float k = (R - 0.01f) / R;
    at.position = {x * k, y, z * k + cz};
    float half = -ang / 2;
    at.orientation = {0, sinf(half), 0, cosf(half)};
    return true;
  }
  float w = g.canvasW, H = w / aspect;
  if (dz > -0.05f) return false;
  float t = (-g.canvasDist - o.z) / dz;
  if (t < 0) return false;
  float x = o.x + dx * t, y = o.y + dy * t;
  u = x / w + 0.5f;
  v = 0.5f - (y - g.canvasHeight) / H;
  if (u < 0 || u > 1 || v < 0 || v > 1) return false;
  at.position = {x, y, -g.canvasDist + 0.01f};
  at.orientation = {0, 0, 0, 1};
  return true;
}

/// Strahl eines Controllers (im LOCAL-Raum) auf die Tafel: Zeile, -1 (Tafel, keine Zeile) oder
/// -2 (daneben), und wo er trifft.
static int hitMenu(const XrPosef& aim, XrPosef& at) {
  const auto& q = aim.orientation;
  // Zeigerichtung -z, gedreht: v' = v + w t + q × t mit t = 2 q × v
  float vx = 0, vy = 0, vz = -1;
  float tx = 2 * (q.y * vz - q.z * vy), ty = 2 * (q.z * vx - q.x * vz), tz = 2 * (q.x * vy - q.y * vx);
  float dx = vx + q.w * tx + (q.y * tz - q.z * ty);
  float dy = vy + q.w * ty + (q.z * tx - q.x * tz);
  float dz = vz + q.w * tz + (q.x * ty - q.y * tx);
  // In den Raum der Tafel (um menuYaw gedreht, Mitte bei menuX/menuZ).
  float c = cosf(g.menuYaw), s = sinf(g.menuYaw);
  float ox = aim.position.x - g.menuX, oz = aim.position.z - g.menuZ;
  float px = c * ox - s * oz, pz = s * ox + c * oz;
  float ddx = c * dx - s * dz, ddz = s * dx + c * dz;
  dx = ddx;
  dz = ddz;
  if (dz > -0.05f) return -2;
  float t = (-kMenuDist - pz) / dz;
  if (t < 0) return -2;
  float x = px + dx * t, y = aim.position.y + dy * t;
  float u = x / kMenuWidthM + 0.5f, v = 0.5f - (y - kMenuY) / kMenuHeightM;
  if (u < 0 || u > 1 || v < 0 || v > 1) return -2;
  at.orientation = {0, sinf(g.menuYaw / 2), 0, cosf(g.menuYaw / 2)};
  float lz = -kMenuDist + 0.01f;
  at.position = {g.menuX + c * x + s * lz, y, g.menuZ - s * x + c * lz};
  float py = v * kMenuH;
  if (py < kMenuTop) return -1;
  int row = int((py - kMenuTop) / rowHeight());
  int cols = menuColumns(g.tafel.size()), perCol = (int(g.tafel.size()) + cols - 1) / cols;
  if (row >= perCol) return -1;
  row += std::min(cols - 1, int(u * cols)) * perCol;
  return row < (int)g.tafel.size() ? row : -1;
}

/// Wird die Tafel gezeigt? Ohne Mac, im Menü, oder über dem Spiel (beide Sticks).
/// Solange das gewählte Spiel noch lädt, steht man stattdessen in der Warte-Lounge.
static bool menuVisible() {
  if (!g.net->connected()) return true;
  if (!g.menuKnown) return false;
  return g.overlay || g.activeId.empty();
}

/// Spiel gewählt, aber noch kein echtes Bild davon: Warte-Lounge.
static bool loungeWanted() {
  return g.net->connected() && g.menuKnown && !g.activeId.empty() && g.readyId != g.activeId;
}

/// Je Bild der Brille: Zeigen, Wählen, Tafel neu zeichnen, wenn sich etwas geändert hat.
static void updateMenu(XrTime displayTime) {
  if (g.net->connected()) readMenu();
  g.cursorVisible = false;
  if (!menuVisible()) return;
  g.tafel = g.entries;
  if (g.overlay) {
    g.tafel.insert(g.tafel.begin(), {"#weiter", "Weiterspielen", "beide Sticks"});
    g.tafel.push_back({"#messtafel", g.showStats ? "Messtafel aus" : "Messtafel an", ""});
    g.tafel.push_back({"", "Spiel beenden", "zurück zur Liste"});
  }
  if (!g.net->connected()) {
    // Ohne Mac synchronisiert sendPose nicht — die Knöpfe hier selbst holen.
    XrActiveActionSet active{g.actionSet, XR_NULL_PATH};
    XrActionsSyncInfo sync{XR_TYPE_ACTIONS_SYNC_INFO};
    sync.countActiveActionSets = 1;
    sync.activeActionSets = &active;
    xrSyncActions(g.session, &sync);
  }
  // Zeigen: die Hand, deren Strahl die Tafel trifft (rechts zuerst).
  int hover = -1;
  bool triggerNow[2] = {false, false};
  XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO};
  for (int i = 1; i >= 0; i--) {
    XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.aimSpace[i], g.local, displayTime, &hl);
    gi.subactionPath = g.hands[i];
    gi.action = g.trigger;
    XrActionStateFloat f{XR_TYPE_ACTION_STATE_FLOAT};
    xrGetActionStateFloat(g.session, &gi, &f);
    triggerNow[i] = f.currentState > 0.6f;
    if (!(hl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT) || g.cursorVisible) continue;
    XrPosef at;
    int row = hitMenu(hl.pose, at);
    if (row != -2) {
      g.cursorVisible = true;
      g.cursorPose = at;
      hover = row;
      if (row >= 0 && triggerNow[i] && !g.triggerHeld[i]) pick(g.tafel[row].id);
    }
  }
  for (int i = 0; i < 2; i++) g.triggerHeld[i] = triggerNow[i];
  // Ohne Zeigen: Stick hoch/runter wählt eine Zeile, A/X startet sie.
  XrActionStateVector2f v{XR_TYPE_ACTION_STATE_VECTOR2F};
  XrActionStateBoolean b{XR_TYPE_ACTION_STATE_BOOLEAN};
  float sy = 0;
  bool press = false;
  for (int i = 0; i < 2; i++) {
    gi.subactionPath = g.hands[i];
    gi.action = g.stick;
    xrGetActionStateVector2f(g.session, &gi, &v);
    if (fabsf(v.currentState.y) > fabsf(sy)) sy = v.currentState.y;
    gi.action = g.lower;
    xrGetActionStateBoolean(g.session, &gi, &b);
    press = press || b.currentState;
  }
  int n = g.tafel.size();
  if (fabsf(sy) > 0.6f && !g.navHeld && n > 0) g.nav = (g.nav + (sy > 0 ? n - 1 : 1)) % n;
  g.navHeld = fabsf(sy) > 0.6f;
  if (g.nav >= n) g.nav = 0;
  if (hover < 0 && !g.cursorVisible && n > 0) hover = g.nav;
  if (hover >= 0) g.nav = hover;
  if (press && !g.selectHeld && hover >= 0) pick(g.tafel[hover].id);
  g.selectHeld = press;

  // Tafel zeichnen (nur wenn sich etwas geändert hat).
  std::vector<MenuRow> rows;
  std::string title = g.overlay ? "Spiel wechseln" : "BGVR Spiele", status, activeTitle;
  for (auto& e : g.tafel) {
    rows.push_back({e.title, e.hint, e.id == g.activeId});
    if (e.id == g.activeId) activeTitle = e.title;
  }
  if (!g.net->connected()) {
    title = "Suche den Mac …";
    rows.clear();
    status = "Läuft der Dienst bgvr-host am Mac? Gleiches WLAN?";
  } else if (g.overlay) {
    status = "Zeigen + Abzug wählt   ·   beide Sticks = weiterspielen";
  } else if (!g.activeId.empty()) {
    status = activeTitle + ": " + g.activeStatus + "   ·   Menü-Knopf links lang = zurück";
  } else if (!g.rightScreen) {
    status = "Am Mac fehlt die Freigabe „Bildschirmaufnahme“ für BGVR Host";
  } else if (n == 0) {
    status = "Keine Spiele installiert (spiele.json)";
  } else {
    status = "Zeigen + Abzug wählt   ·   Stick + A/X geht auch";
  }
  std::string key = title + "|" + status + "|" + std::to_string(hover);
  for (auto& r : rows) key += "|" + r.title + r.hint + (r.active ? "*" : "");
  key += g.overlay ? "|o" : "";
  if (key == g.menuDrawn && g.menuReady) return;
  std::vector<uint8_t> px;
  if (!drawMenu(g.android, title, rows, hover, status, kMenuW, kMenuH, kMenuTop, int(rowHeight()), px)) return;
  g.menuDrawn = key;
  makeChain(g.menuChain, kMenuW, kMenuH);
  uint32_t idx;
  XrSwapchainImageAcquireInfo ai{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
  xrAcquireSwapchainImage(g.menuChain.handle, &ai, &idx);
  XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
  wi.timeout = XR_INFINITE_DURATION;
  xrWaitSwapchainImage(g.menuChain.handle, &wi);
  glBindTexture(GL_TEXTURE_2D, g.menuChain.images[idx].image);
  for (int y = 0; y < kMenuH; y++)
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, kMenuH - 1 - y, kMenuW, 1, GL_RGBA, GL_UNSIGNED_BYTE,
                    px.data() + size_t(y) * kMenuW * 4);
  glBindTexture(GL_TEXTURE_2D, 0);
  XrSwapchainImageReleaseInfo ri{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
  xrReleaseSwapchainImage(g.menuChain.handle, &ri);
  if (!g.cursorChain.handle) {
    // Zeiger: ein kleines helles Quadrat, einmal gefüllt.
    makeChain(g.cursorChain, 8, 8);
    xrAcquireSwapchainImage(g.cursorChain.handle, &ai, &idx);
    xrWaitSwapchainImage(g.cursorChain.handle, &wi);
    glBindFramebuffer(GL_FRAMEBUFFER, g.cursorChain.fbos[idx]);
    glViewport(0, 0, 8, 8);
    glClearColor(0.6f, 0.85f, 1.f, 1.f);
    glClear(GL_COLOR_BUFFER_BIT);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    xrReleaseSwapchainImage(g.cursorChain.handle, &ri);
  }
  g.menuReady = true;
}

/// Tafel über dem Spiel öffnen: 1,4 m vor dem Blick (nur Drehung um y), auf Kopfhöhe.
static void openOverlay(XrTime displayTime) {
  XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
  xrLocateSpace(g.view, g.local, displayTime, &hl);
  if (!(hl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT)) return;
  const auto& q = hl.pose.orientation;
  // Blickrichtung (−z gedreht) in der Ebene: Gieren.
  float fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  g.menuYaw = atan2f(-fx, -fz);
  g.menuX = hl.pose.position.x;
  g.menuZ = hl.pose.position.z;
  g.nav = 0;  // „Weiterspielen“
  LOG("Menü über dem Spiel (beide Sticks)");
}

/// Ist das gewählte Spiel bereit zum Einsteigen? Der Mac meldet „läuft“ und ein Bild ist da.
static bool gameReady() {
  return !g.activeId.empty() && !g.choicePending && g.haveImage && g.activeStatus.rfind("läuft", 0) == 0;
}

/// Trifft der Strahl die Tafel (Vorschau + Text, eine Ebene vor dem Blick beim Betreten)?
static bool hitLounge(const XrPosef& aim, XrPosef& at) {
  const auto& q = aim.orientation;
  float dx = -2 * (q.x * q.z + q.w * q.y), dy = -2 * (q.y * q.z - q.w * q.x), dz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  // In den Raum der Tafel drehen: Gieren zurück, Tafel steht bei z = −kLoungeDist.
  float c = cosf(g.loungeYaw), s = sinf(g.loungeYaw);
  float ox = aim.position.x - g.loungeX, oz = aim.position.z - g.loungeZ;
  float px = c * ox - s * oz, pz = s * ox + c * oz;
  float rx = c * dx - s * dz, rz = s * dx + c * dz;
  if (rz >= -1e-4f) return false;
  float t = (-kLoungeDist - pz) / rz;
  if (t <= 0) return false;
  float x = px + rx * t, y = aim.position.y + dy * t;
  float boardH = kLoungeWidthM * kLoungeH / kLoungeW;
  float top = kLoungeBoardY + boardH / 2 + (g.haveImage ? 0.03f + kPreviewWidthM / g.videoAspectEye : 0);
  if (fabsf(x) > kLoungeWidthM / 2 || y < kLoungeBoardY - boardH / 2 || y > top) return false;
  // Zurück in LOCAL, einen Hauch vor der Tafel.
  float lz = -kLoungeDist + 0.01f;
  at.orientation = {0, sinf(g.loungeYaw / 2), 0, cosf(g.loungeYaw / 2)};
  at.position = {g.loungeX + c * x + s * lz, y, g.loungeZ - s * x + c * lz};
  return true;
}

/// Lounge betreten/verlassen, Zeigen und Klicken, Tafel zeichnen (nur wenn sich der Text ändert).
static void updateLounge(XrTime displayTime) {
  bool want = loungeWanted();
  if (want && !g.inLounge) {
    g.loungeSince = nowNs();
    XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.view, g.local, displayTime, &hl);
    if (hl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT) {
      const auto& q = hl.pose.orientation;
      float fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
      g.loungeYaw = atan2f(-fx, -fz);
      g.loungeX = hl.pose.position.x;
      g.loungeZ = hl.pose.position.z;
    }
    XrSpaceLocation wl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.view, g.world, displayTime, &wl);
    g.loungeCx = wl.pose.position.x;
    g.loungeCz = wl.pose.position.z;
    g.loungeTrigger = g.loungePress = true;  // ein noch gehaltener Abzug vom Wählen zählt nicht
    LOG("Warte-Lounge: %s", g.activeId.c_str());
  }
  if (!want && g.inLounge) LOG("Warte-Lounge verlassen nach %.1f s", (nowNs() - g.loungeSince) / 1e9);
  g.inLounge = want;
  g.loungeHover = false;
  if (!want) return;
  bool ready = gameReady();

  // Zeigen + Abzug (oder A/X) auf die Tafel: einsteigen, sobald das Spiel bereit ist.
  if (!g.overlay) {
    XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO};
    bool trig = false, press = false;
    for (int i = 1; i >= 0; i--) {
      gi.subactionPath = g.hands[i];
      gi.action = g.trigger;
      XrActionStateFloat f{XR_TYPE_ACTION_STATE_FLOAT};
      xrGetActionStateFloat(g.session, &gi, &f);
      gi.action = g.lower;
      XrActionStateBoolean b{XR_TYPE_ACTION_STATE_BOOLEAN};
      xrGetActionStateBoolean(g.session, &gi, &b);
      press = press || b.currentState;
      XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
      xrLocateSpace(g.aimSpace[i], g.local, displayTime, &hl);
      if (g.loungeHover || !(hl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT)) continue;
      XrPosef at;
      if (hitLounge(hl.pose, at)) {
        g.loungeHover = true;
        g.cursorPose = at;
        trig = f.currentState > 0.6f;
      }
    }
    if (ready && ((g.loungeHover && trig && !g.loungeTrigger) || (press && !g.loungePress))) {
      LOG("Eingestiegen: %s nach %.1f s", g.activeId.c_str(), (nowNs() - g.loungeSince) / 1e9);
      g.readyId = g.activeId;
      g.blockUntilRelease = true;
      g.inLounge = false;
    }
    g.loungeTrigger = trig;
    g.loungePress = press;
  }
  if (!g.inLounge) return;

  std::string title = g.activeId;
  for (auto& e : g.entries)
    if (e.id == g.activeId) title = e.title;
  const std::string& st = g.activeStatus;
  std::string line, hint;
  if (ready) {
    line = "Bereit  ·  Klicken zum Einsteigen";
    hint = "Auf die Tafel zeigen + Abzug, oder A/X";
  } else if (g.choicePending || st.rfind("startet", 0) == 0 || st.rfind("lädt", 0) == 0 || st.rfind("läuft", 0) == 0) {
    line = "Wird geöffnet …";
    int secs = int((nowNs() - g.loungeSince) / 1000000000LL);
    hint = std::to_string(secs) + " s";
  } else {
    line = st;  // Hinweis vom Mac: Freigabe fehlt, Spiel läuft nicht …
  }
  std::vector<MenuRow> rows = {{line, hint, false}};
  bool lit = ready && g.loungeHover;
  std::string status = "Menü-Knopf links lang = abbrechen   ·   beide Sticks = anderes Spiel";
  std::string key = title + "|" + line + "|" + hint + (lit ? "|h" : "");
  if (key == g.loungeDrawn && g.loungeBoardReady) return;
  std::vector<uint8_t> px;
  if (!drawMenu(g.android, title, rows, lit ? 0 : -1, status, kLoungeW, kLoungeH, kLoungeTop, 150, px)) return;
  g.loungeDrawn = key;
  makeChain(g.loungeBoard, kLoungeW, kLoungeH);
  uint32_t idx;
  XrSwapchainImageAcquireInfo ai{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
  xrAcquireSwapchainImage(g.loungeBoard.handle, &ai, &idx);
  XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
  wi.timeout = XR_INFINITE_DURATION;
  xrWaitSwapchainImage(g.loungeBoard.handle, &wi);
  glBindTexture(GL_TEXTURE_2D, g.loungeBoard.images[idx].image);
  for (int y = 0; y < kLoungeH; y++)
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, kLoungeH - 1 - y, kLoungeW, 1, GL_RGBA, GL_UNSIGNED_BYTE,
                    px.data() + size_t(y) * kLoungeW * 4);
  glBindTexture(GL_TEXTURE_2D, 0);
  XrSwapchainImageReleaseInfo ri{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
  xrReleaseSwapchainImage(g.loungeBoard.handle, &ri);
  g.loungeBoardReady = true;
}

/// Die Umgebung der Lounge für ein Auge zeichnen.
static void drawLoungeEye(int e, const XrView& v) {
  auto& c = g.loungeEyes[e];
  makeChain(c, kLoungeEye, kLoungeEye);
  uint32_t idx;
  XrSwapchainImageAcquireInfo ai{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
  xrAcquireSwapchainImage(c.handle, &ai, &idx);
  XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
  wi.timeout = XR_INFINITE_DURATION;
  xrWaitSwapchainImage(c.handle, &wi);
  glBindFramebuffer(GL_FRAMEBUFFER, c.fbos[idx]);
  glViewport(0, 0, c.w, c.h);
  glUseProgram(g.loungeProg);
  const auto& q = v.pose.orientation;
  float x = q.x, y = q.y, z = q.z, w = q.w;
  // Drehmatrix aus dem Quaternion, spaltenweise.
  float m[9] = {1 - 2 * (y * y + z * z), 2 * (x * y + w * z),     2 * (x * z - w * y),
                2 * (x * y - w * z),     1 - 2 * (x * x + z * z), 2 * (y * z + w * x),
                2 * (x * z + w * y),     2 * (y * z - w * x),     1 - 2 * (x * x + y * y)};
  glUniformMatrix3fv(g.lRot, 1, GL_FALSE, m);
  glUniform4f(g.lTan, tanf(v.fov.angleLeft), tanf(v.fov.angleRight), tanf(v.fov.angleDown), tanf(v.fov.angleUp));
  glUniform3f(g.lEye, v.pose.position.x, std::max(0.3f, v.pose.position.y), v.pose.position.z);
  glUniform2f(g.lCenter, g.loungeCx, g.loungeCz);
  glUniform1f(g.lTime, float(double(nowNs() - g.loungeSince) / 1e9));
  glBindVertexArray(g.vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  XrSwapchainImageReleaseInfo ri{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
  xrReleaseSwapchainImage(c.handle, &ri);
}

static void sendPose(XrTime displayTime, const XrView* views) {
  wire::PosePacket p{};
  p.seq = ++g.poseSeq;
  p.displayNs = xrToNs(displayTime);
  p.predictMs = g.predictMs;
  XrSpaceVelocity vel{XR_TYPE_SPACE_VELOCITY};
  XrSpaceLocation loc{XR_TYPE_SPACE_LOCATION};
  loc.next = &vel;
  xrLocateSpace(g.view, g.world, displayTime, &loc);
  p.head = pose7(loc.pose);
  if (vel.velocityFlags & XR_SPACE_VELOCITY_ANGULAR_VALID_BIT) {
    p.angVel[0] = vel.angularVelocity.x;
    p.angVel[1] = vel.angularVelocity.y;
    p.angVel[2] = vel.angularVelocity.z;
  }
  if (vel.velocityFlags & XR_SPACE_VELOCITY_LINEAR_VALID_BIT) {
    p.linVel[0] = vel.linearVelocity.x;
    p.linVel[1] = vel.linearVelocity.y;
    p.linVel[2] = vel.linearVelocity.z;
  }
  for (int e = 0; e < 2; e++) {
    p.eyes[e].pose = pose7(views[e].pose);
    p.eyes[e].angleLeft = views[e].fov.angleLeft;
    p.eyes[e].angleRight = views[e].fov.angleRight;
    p.eyes[e].angleUp = views[e].fov.angleUp;
    p.eyes[e].angleDown = views[e].fov.angleDown;
  }
  float dx = views[1].pose.position.x - views[0].pose.position.x;
  float dy = views[1].pose.position.y - views[0].pose.position.y;
  float dz = views[1].pose.position.z - views[0].pose.position.z;
  p.ipd = sqrtf(dx * dx + dy * dy + dz * dz);
  // Controller
  XrActiveActionSet active{g.actionSet, XR_NULL_PATH};
  XrActionsSyncInfo sync{XR_TYPE_ACTIONS_SYNC_INFO};
  sync.countActiveActionSets = 1;
  sync.activeActionSets = &active;
  xrSyncActions(g.session, &sync);
  for (int i = 0; i < 2; i++) {
    XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.aimSpace[i], g.world, displayTime, &hl);
    auto& h = p.hands[i];
    h.valid = (hl.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) ? 1 : 0;
    h.aim = pose7(hl.pose);
    XrSpaceLocation gl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.gripSpace[i], g.world, displayTime, &gl);
    p.grip[i] = pose7((gl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT) ? gl.pose : hl.pose);
    XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO};
    gi.subactionPath = g.hands[i];
    XrActionStateFloat f{XR_TYPE_ACTION_STATE_FLOAT};
    XrActionStateBoolean b{XR_TYPE_ACTION_STATE_BOOLEAN};
    XrActionStateVector2f v{XR_TYPE_ACTION_STATE_VECTOR2F};
    gi.action = g.trigger;
    xrGetActionStateFloat(g.session, &gi, &f);
    h.buttons[0] = f.currentState;
    gi.action = g.squeeze;
    xrGetActionStateFloat(g.session, &gi, &f);
    h.buttons[1] = f.currentState;
    gi.action = g.stickClick;
    xrGetActionStateBoolean(g.session, &gi, &b);
    h.buttons[3] = b.currentState;
    gi.action = g.lower;
    xrGetActionStateBoolean(g.session, &gi, &b);
    h.buttons[4] = b.currentState;
    gi.action = g.upper;
    xrGetActionStateBoolean(g.session, &gi, &b);
    h.buttons[5] = b.currentState;
    gi.action = g.thumbrest;
    xrGetActionStateBoolean(g.session, &gi, &b);
    h.buttons[6] = b.currentState;
    gi.action = g.stick;
    xrGetActionStateVector2f(g.session, &gi, &v);
    h.axes[2] = v.currentState.x;
    h.axes[3] = -v.currentState.y;  // Gamepad: oben = negativ
    if (i == 0) {
      gi.action = g.menuBtn;
      xrGetActionStateBoolean(g.session, &gi, &b);
      menuButton(b.currentState);
    }
  }
  // Zeiger auf der Leinwand (nur flache Spiele mit Menü; im LOCAL-Raum, in dem die Leinwand steht).
  g.pointerVisible = false;
  for (int i = 1; i >= 0; i--) {
    p.pointer[i * 2] = p.pointer[i * 2 + 1] = -1;
    if (!g.videoFlat || !g.menuKnown || menuVisible()) continue;
    XrSpaceLocation hl{XR_TYPE_SPACE_LOCATION};
    xrLocateSpace(g.aimSpace[i], g.local, displayTime, &hl);
    if (!(hl.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT)) continue;
    float u, v;
    XrPosef at;
    if (!hitCanvas(hl.pose, u, v, at)) continue;
    p.pointer[i * 2] = u;
    p.pointer[i * 2 + 1] = v;
    if (i == 1 || !g.pointerVisible) {
      if (!g.pointerVisible) g.pointerPose = at;
      g.pointerVisible = true;
    }
  }
  // Menü-Knopf kurz gedrückt: ein kurzer Puls als Knopf 2 der linken Hand (das Spiel bekommt z. B. Esc).
  p.hands[0].buttons[2] = nowNs() < g.menuTapUntil ? 1.f : 0.f;
  bool both = p.hands[0].buttons[3] > 0.5f && p.hands[1].buttons[3] > 0.5f;
  if (g.overlayTest && g.menuKnown && !g.activeId.empty() && g.readyId == g.activeId) {
    g.overlayTest = false;
    g.overlay = true;
    openOverlay(displayTime);
  }
  if (both && !g.toggleHeld) {
    if (g.menuKnown && !g.activeId.empty()) {
      g.overlay = !g.overlay;
      if (g.overlay) openOverlay(displayTime);
    } else if (!g.menuKnown) {
      g.showStats = !g.showStats;  // Mac ohne Menü: wie früher die Messtafel
    }
  }
  g.toggleHeld = both;
  // Solange die Tafel über dem Spiel liegt, bekommt das Spiel keine Knöpfe und Sticks
  // (sonst schießt der Abzug beim Wählen); die Hände bewegen sich weiter.
  if (g.blockUntilRelease) {
    bool held = false;
    for (auto& h : p.hands) held = held || h.buttons[0] > 0.2f || h.buttons[4] > 0.5f;
    if (!held) g.blockUntilRelease = false;
  }
  if (g.overlay || g.inLounge || g.blockUntilRelease || (both && g.menuKnown))
    for (auto& h : p.hands) {
      for (auto& b : h.buttons) b = 0;
      for (auto& a : h.axes) a = 0;
    }
  p.sendNs = nowNs();
  g.sent[p.seq & 1023] = {p.sendNs, displayTime, displayTime - xrNow(p.sendNs)};
  g.net->sendPose(p);
}

/// Die Zeilen der Statistik in die kleine Swapchain (einmal je Sekunde).
static void uploadStats() {
  const int w = 1024, h = 176;
  std::vector<uint8_t> px;
  if (!drawText(g.android, g.statsLines, w, h, px)) return;
  makeChain(g.stats, w, h);
  uint32_t idx;
  XrSwapchainImageAcquireInfo ai{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
  xrAcquireSwapchainImage(g.stats.handle, &ai, &idx);
  XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
  wi.timeout = XR_INFINITE_DURATION;
  xrWaitSwapchainImage(g.stats.handle, &wi);
  glBindTexture(GL_TEXTURE_2D, g.stats.images[idx].image);
  // Bitmap-Zeile 0 ist oben, die Swapchain fängt unten an: zeilenweise umgedreht hochladen.
  for (int y = 0; y < h; y++)
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, h - 1 - y, w, 1, GL_RGBA, GL_UNSIGNED_BYTE, px.data() + size_t(y) * w * 4);
  glBindTexture(GL_TEXTURE_2D, 0);
  XrSwapchainImageReleaseInfo ri{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
  xrReleaseSwapchainImage(g.stats.handle, &ri);
  g.statsReady = true;
}

static void report(int64_t now) {
  if (now - g.statsAt < 1000000000LL) return;
  double secs = (now - g.statsAt) / 1e9;
  g.statsAt = now;
  int complete = g.net->framesComplete.exchange(0), dropped = g.net->framesDropped.exchange(0);
  int keys = g.net->keyRequests.exchange(0);
  double mbps = g.net->bytes.exchange(0) * 8 / 1e6 / secs;
  char line[768];
  snprintf(line, sizeof(line),
           "fps %.0f (VR %.0f Hz) neu %.0f/s komplett %d verworfen %d schluessel %d %.1f Mbit/s | "
           "hinauf %.1f warten %.1f rendern %.1f kodieren %.1f Mac %.1f uebertragen %.1f dekodieren %.1f | "
           "Pose->dekodiert %.1f Pose->eingereicht %.1f Pose->Anzeige %.1f ms (Vorlauf der Brille %.1f, Bild spaeter als lokal %.1f, Mittel %.1f) | rtt %.1f ms | spaet %.0f ms",
           g.xrFrames / secs, g.refreshHz, g.newImages / secs, complete, dropped, keys, mbps,
           g.up.get(), g.wait.get(), g.render.get(), g.encode.get(), g.macTotal.get(), g.transfer.get(), g.decode.get(),
           g.toDecoded.get(), g.toSubmit.get(), g.toShown.get(), g.lead.get(), g.ahead.get(), g.ahead.avg(), g.net->rttNs() / 1e6, g.latchMs);
  if (g.audio) {
    size_t l = strlen(line);
    snprintf(line + l, sizeof(line) - l, " | ton %d/s pegel %d%% puffer %d ms leer %d gekuerzt %d", g.audio->packets.exchange(0), g.audio->peak.exchange(0) * 100 / 32767,
             g.audio->bufferedMs(), g.audio->underruns.exchange(0), g.audio->dropped.exchange(0));
  }
  LOG("%s", line);
  g.net->sendStats(line);
  if (g.showStats) {
    char a[160], b[160], c[160], d[160];
    snprintf(a, sizeof(a), "%s  %.0f fps  %.0f Bilder/s  %.1f Mbit/s  RTT %.1f ms  verworfen %d",
             g.net->connected() ? g.net->host().name.c_str() : "suche Mac ...", g.xrFrames / secs, g.newImages / secs,
             mbps, g.net->rttNs() / 1e6, dropped);
    snprintf(b, sizeof(b), "hinauf %.1f  warten %.1f  rendern %.1f  kodieren %.1f  hinab %.1f  dekodieren %.1f ms",
             g.up.get(), g.wait.get(), g.render.get(), g.encode.get(), g.transfer.get(), g.decode.get());
    snprintf(c, sizeof(c), "Pose -> dekodiert %.1f   -> eingereicht %.1f ms", g.toDecoded.get(), g.toSubmit.get());
    snprintf(d, sizeof(d), "Bild spaeter als lokal gerendert: %.1f ms   (beide Sticks druecken: aus)", g.ahead.get());
    g.statsLines = {a, b, c, d};
    uploadStats();
  }
  g.xrFrames = 0;
  g.newImages = 0;
  if (g.ahead.v.size() > 10) g.predictMs = std::clamp((float)g.ahead.get(), 0.f, 100.f);
}

static void frame() {
  XrFrameWaitInfo fwi{XR_TYPE_FRAME_WAIT_INFO};
  XrFrameState fs{XR_TYPE_FRAME_STATE};
  if (XR_FAILED(xrWaitFrame(g.session, &fwi, &fs))) return;
  XrFrameBeginInfo fbi{XR_TYPE_FRAME_BEGIN_INFO};
  xrBeginFrame(g.session, &fbi);
  g.xrFrames++;

  XrViewLocateInfo vli{XR_TYPE_VIEW_LOCATE_INFO};
  vli.viewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
  vli.displayTime = fs.predictedDisplayTime;
  vli.space = g.world;
  XrViewState vs{XR_TYPE_VIEW_STATE};
  XrView views[2] = {{XR_TYPE_VIEW}, {XR_TYPE_VIEW}};
  uint32_t vc = 0;
  xrLocateViews(g.session, &vli, &vs, 2, &vc, views);
  int64_t frameStart = nowNs();
  if (g.net->connected()) sendPose(fs.predictedDisplayTime, views);
  updateMenu(fs.predictedDisplayTime);
  updateLounge(fs.predictedDisplayTime);
  // Spät zugreifen: Ein Bild, das in den nächsten ms fertig wird, kommt noch in dieses Bild der Brille
  // statt erst ins nächste. Das Zeichnen selbst kostet unter 1 ms GPU.
  if (g.latchMs > 0) {
    int64_t until = frameStart + int64_t(g.latchMs * 1e6);
    while (nowNs() < until) {
      int64_t rest = until - nowNs();
      timespec ts{0, long(std::min<int64_t>(rest, 500000))};
      nanosleep(&ts, nullptr);
    }
  }

  bool fresh = latestImage();
  if (fresh) {
    g.haveImage = true;
    g.newImages++;
    const auto& r = g.shown;
    const auto& h = r.head;
    int64_t off = g.net->clockOffset();
    double up = (h.macRxNs - off - h.poseSendNs) / 1e6;
    double mac = h.macTotalUs / 1000.0;
    g.up.add(up);
    g.wait.add(h.waitUs / 1000.0);
    g.render.add(h.renderUs / 1000.0);
    g.encode.add(h.encodeUs / 1000.0);
    g.macTotal.add(mac);
    g.transfer.add((r.lastRxNs - h.poseSendNs) / 1e6 - up - mac);
    g.decode.add((r.decodedNs - r.lastRxNs) / 1e6);
    g.toDecoded.add((r.decodedNs - h.poseSendNs) / 1e6);
    auto& s = g.sent[h.poseSeq & 1023];
    if (s.sendNs == h.poseSendNs) {
      // Wie viel später das Bild erscheint als ein lokal gerendertes mit derselben Pose.
      double later = (fs.predictedDisplayTime - s.displayXr) / 1e6;
      g.ahead.add(later);
      g.lead.add(s.leadNs / 1e6);
      g.toShown.add(s.leadNs / 1e6 + later);
    }
  }

  std::vector<XrCompositionLayerBaseHeader*> layers;
  XrCompositionLayerProjection proj{XR_TYPE_COMPOSITION_LAYER_PROJECTION};
  XrCompositionLayerProjectionView pv[2] = {{XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW},
                                            {XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW}};
  XrCompositionLayerQuad quad{XR_TYPE_COMPOSITION_LAYER_QUAD};
  XrCompositionLayerCylinderKHR cyl{XR_TYPE_COMPOSITION_LAYER_CYLINDER_KHR};
  // Mit Menü: Bilder nur, solange ein Spiel läuft (nach „zurück“ kommen noch alte an).
  // Erst wenn das gewählte Spiel bereit ist (readyId) — bis dahin die Warte-Lounge.
  bool showVideo = g.haveImage && (!g.menuKnown || (!g.activeId.empty() && g.readyId == g.activeId));
  XrCompositionLayerProjection loungeProj{XR_TYPE_COMPOSITION_LAYER_PROJECTION};
  XrCompositionLayerProjectionView lpv[2] = {{XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW},
                                             {XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW}};
  XrCompositionLayerQuad loungeQuad{XR_TYPE_COMPOSITION_LAYER_QUAD}, previewQuad{XR_TYPE_COMPOSITION_LAYER_QUAD};
  XrCompositionLayerQuad loungeCursor{XR_TYPE_COMPOSITION_LAYER_QUAD};
  if (g.inLounge && fs.shouldRender) {
    for (int e = 0; e < 2; e++) {
      drawLoungeEye(e, views[e]);
      lpv[e].pose = views[e].pose;
      lpv[e].fov = views[e].fov;
      lpv[e].subImage.swapchain = g.loungeEyes[e].handle;
      lpv[e].subImage.imageRect = {{0, 0}, {kLoungeEye, kLoungeEye}};
    }
    loungeProj.space = g.world;
    loungeProj.viewCount = 2;
    loungeProj.views = lpv;
    layers.push_back((XrCompositionLayerBaseHeader*)&loungeProj);
    float boardH = kLoungeWidthM * kLoungeH / kLoungeW;
    XrQuaternionf facing = {0, sinf(g.loungeYaw / 2), 0, cosf(g.loungeYaw / 2)};
    auto onBoard = [&](float y) {
      return XrVector3f{g.loungeX - sinf(g.loungeYaw) * kLoungeDist, y, g.loungeZ - cosf(g.loungeYaw) * kLoungeDist};
    };
    if (g.loungeBoardReady && !g.overlay) {
      loungeQuad.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
      loungeQuad.space = g.local;
      loungeQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
      loungeQuad.subImage.swapchain = g.loungeBoard.handle;
      loungeQuad.subImage.imageRect = {{0, 0}, {kLoungeW, kLoungeH}};
      loungeQuad.pose.orientation = facing;
      loungeQuad.pose.position = onBoard(kLoungeBoardY);
      loungeQuad.size = {kLoungeWidthM, boardH};
      layers.push_back((XrCompositionLayerBaseHeader*)&loungeQuad);
    }
    // Vorschau: das Bild des Spiels (bei VR das linke Auge), sobald eins da ist.
    if (g.haveImage && !g.overlay) {
      const auto& h = g.shown.head;
      bool flat = h.flags & wire::kFlat;
      int pw = flat ? h.width : h.width / 2, ph = h.height;
      g.videoAspectEye = float(pw) / std::max(1, ph);
      int cw = 768, ch = std::max(64, int(768 / g.videoAspectEye)) & ~1;
      makeChain(g.loungePreview, cw, ch);
      drawInto(g.loungePreview, 0, flat ? 1.f : 0.5f, h.flags & wire::kFlipY);
      float prevH = kPreviewWidthM / g.videoAspectEye;
      previewQuad.space = g.local;
      previewQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
      previewQuad.subImage.swapchain = g.loungePreview.handle;
      previewQuad.subImage.imageRect = {{0, 0}, {cw, ch}};
      previewQuad.pose.orientation = facing;
      previewQuad.pose.position = onBoard(kLoungeBoardY + boardH / 2 + 0.03f + prevH / 2);
      previewQuad.size = {kPreviewWidthM, prevH};
      layers.push_back((XrCompositionLayerBaseHeader*)&previewQuad);
    }
    if (g.loungeHover && g.cursorChain.handle && !g.overlay) {
      loungeCursor.space = g.local;
      loungeCursor.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
      loungeCursor.subImage.swapchain = g.cursorChain.handle;
      loungeCursor.subImage.imageRect = {{0, 0}, {8, 8}};
      loungeCursor.pose = g.cursorPose;
      loungeCursor.size = {0.014f, 0.014f};
      layers.push_back((XrCompositionLayerBaseHeader*)&loungeCursor);
    }
  }
  if (showVideo && fs.shouldRender) {
    const auto& h = g.shown.head;
    bool flip = h.flags & wire::kFlipY;
    g.videoFlat = h.flags & wire::kFlat;
    if (h.flags & wire::kFlat) {
      makeChain(g.quad, h.width, h.height);
      drawInto(g.quad, 0, 1, flip);
      quad.space = g.local;
      quad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
      quad.subImage.swapchain = g.quad.handle;
      quad.subImage.imageRect = {{0, 0}, {g.quad.w, g.quad.h}};
      quad.pose.orientation.w = 1;
      float aspect = float(h.width) / std::max<int>(1, h.height);
      g.videoAspect = aspect;
      if (g.menuKnown && g.hasCylinder && g.canvasRadius > 0.5f) {
        // Leicht gebogene Leinwand, fest im Raum: Mittelpunkt des Zylinders so weit vor dem Kopf,
        // dass die Leinwand `canvasDist` entfernt steht.
        cyl.space = g.local;
        cyl.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
        cyl.subImage = quad.subImage;
        cyl.pose.orientation.w = 1;
        cyl.pose.position = {0, g.canvasHeight, g.canvasRadius - g.canvasDist};
        cyl.radius = g.canvasRadius;
        cyl.centralAngle = std::min(3.f, g.canvasW / g.canvasRadius);
        cyl.aspectRatio = aspect;
        layers.push_back((XrCompositionLayerBaseHeader*)&cyl);
      } else {
        float w = g.menuKnown ? g.canvasW : 3.2f;
        quad.pose.position = {0, g.menuKnown ? g.canvasHeight : 0.f, g.menuKnown ? -g.canvasDist : -2.2f};
        quad.size = {w, w / aspect};
        layers.push_back((XrCompositionLayerBaseHeader*)&quad);
      }
    } else {
      int ew = h.width / 2;
      for (int e = 0; e < 2; e++) {
        makeChain(g.eyes[e], ew, h.height);
        drawInto(g.eyes[e], e * 0.5f, 0.5f, flip);
        // **Die Pose, mit der der Mac gerendert hat** — die Laufzeit gleicht den Rest aus.
        pv[e].pose = xrPose(h.eyes[e].pose);
        pv[e].fov = {h.eyes[e].angleLeft, h.eyes[e].angleRight, h.eyes[e].angleUp, h.eyes[e].angleDown};
        pv[e].subImage.swapchain = g.eyes[e].handle;
        pv[e].subImage.imageRect = {{0, 0}, {ew, h.height}};
      }
      proj.space = g.world;
      proj.viewCount = 2;
      proj.views = pv;
      layers.push_back((XrCompositionLayerBaseHeader*)&proj);
    }
  }
  XrCompositionLayerQuad menuQuad{XR_TYPE_COMPOSITION_LAYER_QUAD}, cursorQuad{XR_TYPE_COMPOSITION_LAYER_QUAD};
  XrCompositionLayerQuad pointerQuad{XR_TYPE_COMPOSITION_LAYER_QUAD};
  // Punkt, wo der Controller auf die Leinwand zeigt — sofort, die Maus des Spiels folgt mit dem Video.
  if (showVideo && fs.shouldRender && g.pointerVisible && g.menuReady && !menuVisible()) {
    pointerQuad.space = g.local;
    pointerQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
    pointerQuad.subImage.swapchain = g.cursorChain.handle;
    pointerQuad.subImage.imageRect = {{0, 0}, {8, 8}};
    pointerQuad.pose = g.pointerPose;
    pointerQuad.size = {0.018f, 0.018f};
    layers.push_back((XrCompositionLayerBaseHeader*)&pointerQuad);
  }
  if (menuVisible() && g.menuReady && fs.shouldRender) {
    menuQuad.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
    menuQuad.space = g.local;
    menuQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
    menuQuad.subImage.swapchain = g.menuChain.handle;
    menuQuad.subImage.imageRect = {{0, 0}, {g.menuChain.w, g.menuChain.h}};
    menuQuad.pose.orientation = {0, sinf(g.menuYaw / 2), 0, cosf(g.menuYaw / 2)};
    menuQuad.pose.position = {g.menuX - sinf(g.menuYaw) * kMenuDist, kMenuY, g.menuZ - cosf(g.menuYaw) * kMenuDist};
    menuQuad.size = {kMenuWidthM, kMenuHeightM};
    layers.push_back((XrCompositionLayerBaseHeader*)&menuQuad);
    if (g.cursorVisible) {
      cursorQuad.space = g.local;
      cursorQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
      cursorQuad.subImage.swapchain = g.cursorChain.handle;
      cursorQuad.subImage.imageRect = {{0, 0}, {8, 8}};
      cursorQuad.pose = g.cursorPose;
      cursorQuad.size = {0.014f, 0.014f};
      layers.push_back((XrCompositionLayerBaseHeader*)&cursorQuad);
    }
  }
  XrCompositionLayerQuad statsQuad{XR_TYPE_COMPOSITION_LAYER_QUAD};
  if (g.showStats && g.statsReady && fs.shouldRender && !(menuVisible() && g.menuReady)) {
    statsQuad.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
    statsQuad.space = g.view;
    statsQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
    statsQuad.subImage.swapchain = g.stats.handle;
    statsQuad.subImage.imageRect = {{0, 0}, {g.stats.w, g.stats.h}};
    // Unten im Blick, leicht zum Auge gekippt.
    // 15° zum Auge gekippt. Exakt normiert — die Laufzeit lehnt sonst die Ebene ab (LAYER_INVALID).
    const float tilt = 15.f * float(M_PI) / 180.f;
    statsQuad.pose.orientation = {sinf(tilt / 2), 0, 0, cosf(tilt / 2)};
    statsQuad.pose.position = {0, -0.32f, -0.9f};
    statsQuad.size = {0.62f, 0.62f * g.stats.h / g.stats.w};
    layers.push_back((XrCompositionLayerBaseHeader*)&statsQuad);
  }
  XrFrameEndInfo fei{XR_TYPE_FRAME_END_INFO};
  fei.displayTime = fs.predictedDisplayTime;
  fei.environmentBlendMode = XR_ENVIRONMENT_BLEND_MODE_OPAQUE;
  fei.layerCount = layers.size();
  fei.layers = layers.data();
  XrResult endResult = xrEndFrame(g.session, &fei);
  static int endErrors = 0;
  if (XR_FAILED(endResult) && endErrors++ < 5) LOG("xrEndFrame: %d (%zu Ebenen)", endResult, layers.size());
  if (fresh) g.toSubmit.add((nowNs() - g.shown.head.poseSendNs) / 1e6);
  report(nowNs());
}

static void pollEvents() {
  XrEventDataBuffer ev{XR_TYPE_EVENT_DATA_BUFFER};
  while (xrPollEvent(g.instance, &ev) == XR_SUCCESS) {
    if (ev.type == XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED) {
      auto* s = (XrEventDataSessionStateChanged*)&ev;
      g.state = s->state;
      LOG("Sitzung: %d", g.state);
      if (g.state == XR_SESSION_STATE_READY) {
        XrSessionBeginInfo bi{XR_TYPE_SESSION_BEGIN_INFO};
        bi.primaryViewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
        CHECK(xrBeginSession(g.session, &bi));
        g.running = true;
        if (g.requestRefresh) {
          float hz = 90;
          std::string want = intentString(g.android, "hz");
          if (!want.empty()) hz = atof(want.c_str());
          if (XR_SUCCEEDED(g.requestRefresh(g.session, hz))) g.refreshHz = hz;
          LOG("Bildwiederholrate %.0f Hz angefragt", hz);
        }
      } else if (g.state == XR_SESSION_STATE_STOPPING) {
        xrEndSession(g.session);
        g.running = false;
      } else if (g.state == XR_SESSION_STATE_EXITING || g.state == XR_SESSION_STATE_LOSS_PENDING) {
        g.running = false;
        ANativeActivity_finish(g.android->activity);
      }
    }
    ev = {XR_TYPE_EVENT_DATA_BUFFER};
  }
}

static void onCmd(android_app* app, int32_t cmd) {
  if (cmd == APP_CMD_RESUME) {
    g.resumed = true;
    if (g.audio) g.audio->resume();
  }
  if (cmd == APP_CMD_PAUSE) {
    g.resumed = false;
    if (g.audio) g.audio->pause();
  }
}

void android_main(android_app* app) {
  g.android = app;
  app->onAppCmd = onCmd;
  initEgl();
  initGl();
  if (!initXr()) {
    LOG("OpenXR geht nicht — Ende");
    ANativeActivity_finish(app->activity);
  }
  g.decoder = new Decoder(onDecoded);
  g.net = new Net(onFrame);
  g.audio = new AudioOut();
  g.net->setAudio(g.audio);
  std::string host = intentString(app, "host");
  g.showStats = intentString(app, "stats") != "0";
  g.overlayTest = intentString(app, "menuetest") == "1";
  std::string latch = intentString(app, "latch");
  if (!latch.empty()) g.latchMs = atof(latch.c_str());
  if (intentString(app, "wifilock") != "0")
    LOG("WLAN-Sperre (niedrige Latenz): %s", acquireLowLatencyWifi(app) ? "ja" : "nein");
  g.net->start(host);
  g.statsAt = nowNs();
  LOG("bereit, %s", host.empty() ? "suche Mac per Broadcast" : host.c_str());

  while (!app->destroyRequested) {
    int events;
    android_poll_source* source;
    int timeout = g.running ? 0 : 100;
    while (ALooper_pollOnce(timeout, nullptr, &events, (void**)&source) >= 0) {
      if (source) source->process(app, source);
      if (app->destroyRequested) break;
      timeout = 0;
    }
    if (g.instance) pollEvents();
    if (g.running) frame();
  }
  delete g.net;
  {
    std::lock_guard<std::mutex> l(g.decMutex);
    releaseImage(g.previous, g.previousEgl);
    releaseImage(g.current, g.currentEgl);
    delete g.decoder;
  }
  if (g.session) xrDestroySession(g.session);
  if (g.instance) xrDestroyInstance(g.instance);
  app->activity->vm->DetachCurrentThread();
}
