// BGVR-OpenXR-Laufzeit für Windows-Spiele unter Wine/CrossOver (docs/agents/openxr-wine.md).
//
// SteamVR läuft unter Wine auf dem Mac nicht (der Compositor braucht geteilte D3D11-Ressourcen,
// docs/agents/steamvr-crossover.md). Diese Laufzeit lebt deshalb ganz im Prozess des Spiels:
//   - Posen: Der Mac-Host reicht jedes Posenpaket der Quest an UDP 127.0.0.1:47801 weiter
//     (wie für Garry's Mod, GmodSource.swift). Ein Faden hier liest sie.
//   - Bild: xrEndFrame kopiert die beiden Augen der Projektionsebene nebeneinander in ein eigenes
//     Fenster „BGVR XR“ und zeichnet oben links den Posenstreifen (Posennummer + Komplement, wie
//     bgvr.lua). Der Host nimmt das Fenster auf, liest den Streifen und gibt der Quest die Augen
//     genau dieser Pose mit.
//   - Eingaben: Aktionen werden auf die Touch-Controller der Quest abgebildet (Knöpfe und Sticks
//     stecken im Posenpaket).
// Nur was Anwendungen und OpenComposite brauchen: D3D11, eine Projektionsebene, Stereo.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <winsock2.h>
#include <windows.h>
#include <d3d11.h>
#include <dxgi.h>
#include <d3dcompiler.h>

#define XR_USE_PLATFORM_WIN32
#define XR_USE_GRAPHICS_API_D3D11
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>
#include <openxr/openxr_loader_negotiation.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

// ---------------------------------------------------------------- Protokoll (protocol.h)
#pragma pack(push, 1)
struct WHeader { uint32_t magic; uint8_t kind, version; uint16_t flags; };
struct WPose7 { float x, y, z, qx, qy, qz, qw; };
struct WEye { WPose7 pose; float angleLeft, angleRight, angleUp, angleDown; };
struct WHand { uint8_t valid, pad[3]; WPose7 aim; float buttons[7]; float axes[4]; };
struct WPosePacket {
  WHeader h;
  uint32_t seq;
  int64_t sendNs, displayNs;
  float predictMs;
  WPose7 head;
  float angVel[3], linVel[3], ipd;
  WEye eyes[2];
  WHand hands[2];
};
// Neuere Quest-App: dahinter Zeigerpunkte und die Griffpose je Hand.
struct WPoseTail { float pointer[4]; WPose7 grip[2]; };
#pragma pack(pop)
static const uint32_t kMagic = 0x52564742;

// ---------------------------------------------------------------- Protokoll an den Host
static SOCKET g_logSock = INVALID_SOCKET;
static sockaddr_in g_hostAddr{};
static FILE* g_logFile = nullptr;
static std::mutex g_logMutex;

static void logf(const char* fmt, ...) {
  char buf[1024];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof buf, fmt, ap);
  va_end(ap);
  std::lock_guard<std::mutex> l(g_logMutex);
  if (!g_logFile) g_logFile = fopen("C:\\bgvr_xr.log", "w");
  if (g_logFile) {
    fprintf(g_logFile, "%s\n", buf);
    fflush(g_logFile);
  }
  OutputDebugStringA(buf);
  if (g_logSock != INVALID_SOCKET) {
    std::string s = std::string("[xr] ") + buf;
    sendto(g_logSock, s.data(), (int)s.size(), 0, (sockaddr*)&g_hostAddr, sizeof g_hostAddr);
  }
}

// ---------------------------------------------------------------- Mathe
struct Q { float x, y, z, w; };
struct V { float x, y, z; };
static Q qmul(Q a, Q b) {
  return {a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
          a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z};
}
static Q qinv(Q a) { return {-a.x, -a.y, -a.z, a.w}; }
static V qrot(Q q, V v) {
  V t{2 * (q.y * v.z - q.z * v.y), 2 * (q.z * v.x - q.x * v.z), 2 * (q.x * v.y - q.y * v.x)};
  return {v.x + q.w * t.x + (q.y * t.z - q.z * t.y), v.y + q.w * t.y + (q.z * t.x - q.x * t.z),
          v.z + q.w * t.z + (q.x * t.y - q.y * t.x)};
}
struct P { Q q{0, 0, 0, 1}; V p{0, 0, 0}; };
static P compose(const P& a, const P& b) {  // a ∘ b: erst b, dann a
  V r = qrot(a.q, b.p);
  return {qmul(a.q, b.q), {a.p.x + r.x, a.p.y + r.y, a.p.z + r.z}};
}
static P inverse(const P& a) {
  Q qi = qinv(a.q);
  V r = qrot(qi, a.p);
  return {qi, {-r.x, -r.y, -r.z}};
}
static P fromXr(const XrPosef& x) {
  return {{x.orientation.x, x.orientation.y, x.orientation.z, x.orientation.w}, {x.position.x, x.position.y, x.position.z}};
}
static XrPosef toXr(const P& a) {
  XrPosef x;
  x.orientation = {a.q.x, a.q.y, a.q.z, a.q.w};
  x.position = {a.p.x, a.p.y, a.p.z};
  return x;
}
static P fromWire(const WPose7& w) {
  P a{{w.qx, w.qy, w.qz, w.qw}, {w.x, w.y, w.z}};
  float n = sqrtf(a.q.x * a.q.x + a.q.y * a.q.y + a.q.z * a.q.z + a.q.w * a.q.w);
  if (n < 1e-6f) a.q = {0, 0, 0, 1};
  else a.q = {a.q.x / n, a.q.y / n, a.q.z / n, a.q.w / n};
  return a;
}

// ---------------------------------------------------------------- Zeit
static int64_t qpcFreq() {
  static int64_t f = [] { LARGE_INTEGER l; QueryPerformanceFrequency(&l); return (int64_t)l.QuadPart; }();
  return f;
}
static XrTime nowXr() {
  LARGE_INTEGER c;
  QueryPerformanceCounter(&c);
  return (XrTime)((__int128)c.QuadPart * 1000000000 / qpcFreq());
}

// ---------------------------------------------------------------- Posen vom Host
struct PoseSnap {
  bool valid = false;
  uint32_t seq = 0;
  P head, eye[2], hand[2];
  P grip[2];  // Griffpose (grip/pose); ohne sie von der Quest = Zeigepose
  bool handValid[2] = {false, false};
  float buttons[2][7] = {};
  float axes[2][4] = {};
  XrFovf fov[2] = {};
};

static std::mutex g_poseMutex;
static PoseSnap g_latest;
static std::atomic<bool> g_poseThreadRun{false};
static std::atomic<int> g_poseCount{0};
static float g_localY = 1.6f;
static bool g_localYSet = false;

static void poseThread() {
  SOCKET s = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
  sockaddr_in a{};
  a.sin_family = AF_INET;
  a.sin_port = htons(47801);
  a.sin_addr.s_addr = inet_addr("127.0.0.1");
  // Belegt: meist ein Rest der letzten Sitzung (abgestürztes Spiel, das Wine noch hält) — weiter versuchen.
  for (int tries = 0; bind(s, (sockaddr*)&a, sizeof a) != 0; tries++) {
    if (tries == 0) logf("UDP 47801 ist belegt (läuft Garry's Mod oder ein altes Spiel?) — versuche weiter");
    if (!g_poseThreadRun) return;
    Sleep(1000);
  }
  DWORD tmo = 200;
  setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&tmo, sizeof tmo);
  logf("warte auf Posen an UDP 127.0.0.1:47801");
  char buf[2048];
  while (g_poseThreadRun) {
    int n = recv(s, buf, sizeof buf, 0);
    if (n < (int)sizeof(WPosePacket)) continue;
    auto* p = (const WPosePacket*)buf;
    if (p->h.magic != kMagic || p->h.kind != 3) continue;
    PoseSnap snap;
    snap.valid = true;
    snap.seq = p->seq;
    snap.head = fromWire(p->head);
    for (int e = 0; e < 2; e++) {
      snap.eye[e] = fromWire(p->eyes[e].pose);
      snap.fov[e] = {p->eyes[e].angleLeft, p->eyes[e].angleRight, p->eyes[e].angleUp, p->eyes[e].angleDown};
    }
    for (int h = 0; h < 2; h++) {
      snap.handValid[h] = p->hands[h].valid != 0;
      snap.hand[h] = fromWire(p->hands[h].aim);
      snap.grip[h] = n >= (int)(sizeof(WPosePacket) + sizeof(WPoseTail))
                         ? fromWire(((const WPoseTail*)(buf + sizeof(WPosePacket)))->grip[h])
                         : snap.hand[h];
      memcpy(snap.buttons[h], p->hands[h].buttons, sizeof snap.buttons[h]);
      memcpy(snap.axes[h], p->hands[h].axes, sizeof snap.axes[h]);
    }
    std::lock_guard<std::mutex> l(g_poseMutex);
    if (!g_localYSet) {
      g_localY = snap.head.p.y;
      g_localYSet = true;
    }
    g_latest = snap;
    if (g_poseCount++ == 0) logf("erste Pose (Nummer %u, Kopf %.2f m hoch)", snap.seq, snap.head.p.y);
  }
  closesocket(s);
}

static PoseSnap latestPose() {
  std::lock_guard<std::mutex> l(g_poseMutex);
  PoseSnap s = g_latest;
  if (!s.valid) {
    // Noch keine Quest: geradeaus auf 1,6 m, typisches Sichtfeld.
    s.head.p = {0, 1.6f, 0};
    for (int e = 0; e < 2; e++) {
      s.eye[e].p = {e ? 0.032f : -0.032f, 1.6f, 0};
      s.fov[e] = {e ? -0.70f : -0.94f, e ? 0.94f : 0.70f, 0.77f, -0.87f};
      s.hand[e].p = {e ? 0.2f : -0.2f, 1.25f, -0.35f};
      s.grip[e] = s.hand[e];
    }
  }
  return s;
}

// ---------------------------------------------------------------- Objekte
struct Instance;
struct Session;

struct Path {
  std::vector<std::string> names;
  std::map<std::string, XrPath> ids;
  XrPath get(const std::string& s) {
    auto it = ids.find(s);
    if (it != ids.end()) return it->second;
    names.push_back(s);
    XrPath id = names.size();
    ids[s] = id;
    return id;
  }
  std::string name(XrPath p) const { return p >= 1 && p <= names.size() ? names[p - 1] : ""; }
};

struct ActionSet;
struct Action {
  ActionSet* set;
  std::string name;
  XrActionType type;
  std::vector<XrPath> subactions;
  // Bindungen nach dem Anhängen: (Hand 0/1, Bauteil wie "trigger/value")
  std::vector<std::pair<int, std::string>> bound;
  // Zustand je Hand (0, 1) und gesamt (2)
  float value[3] = {}, prevValue[3] = {};
  float vx[3] = {}, vy[3] = {};
  bool changed[3] = {};
  bool active[3] = {};
  XrTime changeTime[3] = {};
};
struct ActionSet {
  Instance* inst;
  std::string name;
  std::vector<Action*> actions;
  bool attached = false;
};

struct Space {
  Session* session;
  bool isAction = false;
  XrReferenceSpaceType ref = XR_REFERENCE_SPACE_TYPE_STAGE;
  Action* action = nullptr;
  int hand = -1;
  P offset;
};

struct Swapchain {
  Session* session;
  XrSwapchainCreateInfo info;
  std::vector<ID3D11Texture2D*> images;
  uint32_t next = 0;
  int lastReleased = -1;
  std::vector<uint32_t> acquired;
  std::vector<ID3D11ShaderResourceView*> srvs;  // je Bild, für die skalierende Ausgabe
};

struct FrameRec {
  XrTime displayTime;
  PoseSnap pose;
};

struct Session {
  Instance* inst;
  ID3D11Device* device = nullptr;
  ID3D11DeviceContext* context = nullptr;
  XrSessionState state = XR_SESSION_STATE_UNKNOWN;
  bool running = false, exitRequested = false;
  std::vector<ActionSet*> attached;
  XrPath profile = XR_NULL_PATH;
  // Takt
  XrTime period = 1000000000LL / 90;
  XrTime nextWake = 0;
  FrameRec frames[16];
  int frameHead = 0;
  // Fenster
  HWND hwnd = nullptr;
  IDXGISwapChain* swap = nullptr;
  ID3D11Texture2D* back = nullptr;
  ID3D11Texture2D* strip = nullptr;
  DXGI_FORMAT backFormat = DXGI_FORMAT_UNKNOWN;
  int eyeW = 0, eyeH = 0;
  ID3D11RenderTargetView* backRtv = nullptr;
  // Skalieren: Spiele wie The Lab ändern ihre Bildgröße laufend, das Fenster bleibt fest.
  ID3D11VertexShader* vs = nullptr;
  ID3D11PixelShader* ps = nullptr;
  ID3D11SamplerState* sampler = nullptr;
  ID3D11Buffer* cb = nullptr;
  ID3D11RasterizerState* rs = nullptr;
  ID3D11BlendState* blend = nullptr;
  ID3D11DepthStencilState* dss = nullptr;
  bool blitFailed = false;
  bool srgbWindowFailed = false;
  int frameCount = 0;
};

struct Instance {
  std::string appName;
  Path paths;
  std::vector<XrEventDataBuffer> events;
  std::mutex eventMutex;
  Session* session = nullptr;
  std::map<XrPath, std::vector<std::pair<Action*, XrPath>>> suggested;  // Profil → (Aktion, Pfad)
  bool d3d11Enabled = false;
};

static Instance* g_instance = nullptr;
static int g_eyeW = 1529, g_eyeH = 1652;

template <typename T> static T* obj(uint64_t h) { return reinterpret_cast<T*>(h); }
#define HANDLE_OF(T, x) reinterpret_cast<T>(x)

static void pushEvent(Instance* inst, const void* ev, size_t size) {
  XrEventDataBuffer b{};
  memcpy(&b, ev, std::min(size, sizeof b));
  std::lock_guard<std::mutex> l(inst->eventMutex);
  inst->events.push_back(b);
}

static void setState(Session* s, XrSessionState st) {
  s->state = st;
  XrEventDataSessionStateChanged ev{XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED};
  ev.session = HANDLE_OF(XrSession, s);
  ev.state = st;
  ev.time = nowXr();
  pushEvent(s->inst, &ev, sizeof ev);
  logf("Sitzung: Zustand %d", (int)st);
}

// Zwei-Aufruf-Muster
template <typename T>
static XrResult enumerate(const std::vector<T>& items, uint32_t cap, uint32_t* count, T* out) {
  if (!count) return XR_ERROR_VALIDATION_FAILURE;
  *count = (uint32_t)items.size();
  if (cap == 0) return XR_SUCCESS;
  if (cap < items.size()) return XR_ERROR_SIZE_INSUFFICIENT;
  for (size_t i = 0; i < items.size(); i++) out[i] = items[i];
  return XR_SUCCESS;
}
static XrResult enumerateString(const std::string& s, uint32_t cap, uint32_t* count, char* out) {
  if (!count) return XR_ERROR_VALIDATION_FAILURE;
  *count = (uint32_t)s.size() + 1;
  if (cap == 0) return XR_SUCCESS;
  if (cap < s.size() + 1) return XR_ERROR_SIZE_INSUFFICIENT;
  memcpy(out, s.c_str(), s.size() + 1);
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Instanz
static const char* kExtensions[] = {
    XR_KHR_D3D11_ENABLE_EXTENSION_NAME,
    XR_KHR_WIN32_CONVERT_PERFORMANCE_COUNTER_TIME_EXTENSION_NAME,
};

static XrResult XRAPI_CALL xrEnumerateApiLayerProperties_(uint32_t cap, uint32_t* count, XrApiLayerProperties*) {
  if (count) *count = 0;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrEnumerateInstanceExtensionProperties_(const char* layer, uint32_t cap, uint32_t* count,
                                                                    XrExtensionProperties* props) {
  uint32_t n = sizeof kExtensions / sizeof *kExtensions;
  *count = n;
  if (cap == 0) return XR_SUCCESS;
  if (cap < n) return XR_ERROR_SIZE_INSUFFICIENT;
  for (uint32_t i = 0; i < n; i++) {
    strncpy(props[i].extensionName, kExtensions[i], XR_MAX_EXTENSION_NAME_SIZE);
    props[i].extensionVersion = 1;
  }
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrCreateInstance_(const XrInstanceCreateInfo* ci, XrInstance* out) {
  if (g_logSock == INVALID_SOCKET) {
    WSADATA w;
    WSAStartup(MAKEWORD(2, 2), &w);
    g_logSock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    g_hostAddr.sin_family = AF_INET;
    g_hostAddr.sin_port = htons(47802);
    g_hostAddr.sin_addr.s_addr = inet_addr("127.0.0.1");
  }
  for (uint32_t i = 0; i < ci->enabledExtensionCount; i++) {
    bool ok = false;
    for (auto* e : kExtensions) ok = ok || strcmp(e, ci->enabledExtensionNames[i]) == 0;
    if (!ok) {
      logf("Erweiterung fehlt: %s", ci->enabledExtensionNames[i]);
      return XR_ERROR_EXTENSION_NOT_PRESENT;
    }
  }
  auto* inst = new Instance();
  inst->appName = ci->applicationInfo.applicationName;
  for (uint32_t i = 0; i < ci->enabledExtensionCount; i++)
    if (!strcmp(ci->enabledExtensionNames[i], XR_KHR_D3D11_ENABLE_EXTENSION_NAME)) inst->d3d11Enabled = true;
  if (const char* e = getenv("BGVR_XR_AUGE")) sscanf(e, "%dx%d", &g_eyeW, &g_eyeH);
  g_instance = inst;
  if (!g_poseThreadRun.exchange(true)) std::thread(poseThread).detach();
  logf("Instanz für „%s“ (Engine „%s“), Auge %d×%d", ci->applicationInfo.applicationName,
       ci->applicationInfo.engineName, g_eyeW, g_eyeH);
  *out = HANDLE_OF(XrInstance, inst);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrDestroyInstance_(XrInstance instance) {
  if (g_instance == obj<Instance>((uint64_t)instance)) g_instance = nullptr;
  delete obj<Instance>((uint64_t)instance);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrGetInstanceProperties_(XrInstance, XrInstanceProperties* p) {
  p->runtimeVersion = XR_MAKE_VERSION(0, 1, 0);
  strncpy(p->runtimeName, "BGVR Quest (Wine)", XR_MAX_RUNTIME_NAME_SIZE);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrPollEvent_(XrInstance instance, XrEventDataBuffer* out) {
  auto* inst = obj<Instance>((uint64_t)instance);
  std::lock_guard<std::mutex> l(inst->eventMutex);
  if (inst->events.empty()) return XR_EVENT_UNAVAILABLE;
  *out = inst->events.front();
  inst->events.erase(inst->events.begin());
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrResultToString_(XrInstance, XrResult r, char buf[XR_MAX_RESULT_STRING_SIZE]) {
  snprintf(buf, XR_MAX_RESULT_STRING_SIZE, "XR_RESULT_%d", (int)r);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrStructureTypeToString_(XrInstance, XrStructureType t, char buf[XR_MAX_STRUCTURE_NAME_SIZE]) {
  snprintf(buf, XR_MAX_STRUCTURE_NAME_SIZE, "XR_STRUCTURE_TYPE_%d", (int)t);
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- System
static const XrSystemId kSystem = 1;

static XrResult XRAPI_CALL xrGetSystem_(XrInstance, const XrSystemGetInfo* gi, XrSystemId* id) {
  if (gi->formFactor != XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY) return XR_ERROR_FORM_FACTOR_UNSUPPORTED;
  *id = kSystem;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrGetSystemProperties_(XrInstance, XrSystemId, XrSystemProperties* p) {
  p->systemId = kSystem;
  p->vendorId = 0x2833;  // Oculus
  strncpy(p->systemName, "Meta Quest 3 (BGVR)", XR_MAX_SYSTEM_NAME_SIZE);
  p->graphicsProperties.maxSwapchainImageWidth = 4096;
  p->graphicsProperties.maxSwapchainImageHeight = 4096;
  p->graphicsProperties.maxLayerCount = 16;
  p->trackingProperties.orientationTracking = XR_TRUE;
  p->trackingProperties.positionTracking = XR_TRUE;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrEnumerateEnvironmentBlendModes_(XrInstance, XrSystemId, XrViewConfigurationType, uint32_t cap,
                                                             uint32_t* count, XrEnvironmentBlendMode* out) {
  return enumerate<XrEnvironmentBlendMode>({XR_ENVIRONMENT_BLEND_MODE_OPAQUE}, cap, count, out);
}
static XrResult XRAPI_CALL xrEnumerateViewConfigurations_(XrInstance, XrSystemId, uint32_t cap, uint32_t* count,
                                                          XrViewConfigurationType* out) {
  return enumerate<XrViewConfigurationType>({XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO}, cap, count, out);
}
static XrResult XRAPI_CALL xrGetViewConfigurationProperties_(XrInstance, XrSystemId, XrViewConfigurationType t,
                                                             XrViewConfigurationProperties* p) {
  if (t != XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO) return XR_ERROR_VIEW_CONFIGURATION_TYPE_UNSUPPORTED;
  p->viewConfigurationType = t;
  p->fovMutable = XR_FALSE;
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrEnumerateViewConfigurationViews_(XrInstance, XrSystemId, XrViewConfigurationType t, uint32_t cap,
                                                              uint32_t* count, XrViewConfigurationView* out) {
  if (t != XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO) return XR_ERROR_VIEW_CONFIGURATION_TYPE_UNSUPPORTED;
  *count = 2;
  if (cap == 0) return XR_SUCCESS;
  if (cap < 2) return XR_ERROR_SIZE_INSUFFICIENT;
  for (int i = 0; i < 2; i++) {
    out[i].recommendedImageRectWidth = g_eyeW;
    out[i].recommendedImageRectHeight = g_eyeH;
    out[i].maxImageRectWidth = 4096;
    out[i].maxImageRectHeight = 4096;
    out[i].recommendedSwapchainSampleCount = 1;
    out[i].maxSwapchainSampleCount = 4;
  }
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrGetD3D11GraphicsRequirementsKHR_(XrInstance, XrSystemId, XrGraphicsRequirementsD3D11KHR* r) {
  IDXGIFactory1* f = nullptr;
  memset(&r->adapterLuid, 0, sizeof r->adapterLuid);
  if (SUCCEEDED(CreateDXGIFactory1(__uuidof(IDXGIFactory1), (void**)&f))) {
    IDXGIAdapter1* a = nullptr;
    if (SUCCEEDED(f->EnumAdapters1(0, &a))) {
      DXGI_ADAPTER_DESC1 d;
      a->GetDesc1(&d);
      r->adapterLuid = d.AdapterLuid;
      a->Release();
    }
    f->Release();
  }
  r->minFeatureLevel = D3D_FEATURE_LEVEL_10_0;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrConvertWin32PerformanceCounterToTimeKHR_(XrInstance, const LARGE_INTEGER* pc, XrTime* t) {
  *t = (XrTime)((__int128)pc->QuadPart * 1000000000 / qpcFreq());
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrConvertTimeToWin32PerformanceCounterKHR_(XrInstance, XrTime t, LARGE_INTEGER* pc) {
  pc->QuadPart = (LONGLONG)((__int128)t * qpcFreq() / 1000000000);
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Pfade
static XrResult XRAPI_CALL xrStringToPath_(XrInstance instance, const char* s, XrPath* out) {
  *out = obj<Instance>((uint64_t)instance)->paths.get(s);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrPathToString_(XrInstance instance, XrPath p, uint32_t cap, uint32_t* count, char* out) {
  std::string s = obj<Instance>((uint64_t)instance)->paths.name(p);
  if (s.empty()) return XR_ERROR_PATH_INVALID;
  return enumerateString(s, cap, count, out);
}

// ---------------------------------------------------------------- Sitzung
static XrResult XRAPI_CALL xrCreateSession_(XrInstance instance, const XrSessionCreateInfo* ci, XrSession* out) {
  auto* inst = obj<Instance>((uint64_t)instance);
  const XrGraphicsBindingD3D11KHR* gb = nullptr;
  for (auto* n = (const XrBaseInStructure*)ci->next; n; n = n->next)
    if (n->type == XR_TYPE_GRAPHICS_BINDING_D3D11_KHR) gb = (const XrGraphicsBindingD3D11KHR*)n;
  if (!gb || !gb->device) {
    logf("Sitzung ohne D3D11-Gerät — nur D3D11 geht");
    return XR_ERROR_GRAPHICS_DEVICE_INVALID;
  }
  auto* s = new Session();
  s->inst = inst;
  s->device = gb->device;
  s->device->AddRef();
  s->device->GetImmediateContext(&s->context);
  if (const char* hz = getenv("BGVR_XR_HZ")) s->period = 1000000000LL / std::max(30, atoi(hz));
  inst->session = s;
  *out = HANDLE_OF(XrSession, s);
  setState(s, XR_SESSION_STATE_IDLE);
  setState(s, XR_SESSION_STATE_READY);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrDestroySession_(XrSession session) {
  auto* s = obj<Session>((uint64_t)session);
  if (s->swap) s->swap->Release();
  if (s->back) s->back->Release();
  if (s->strip) s->strip->Release();
  if (s->hwnd) DestroyWindow(s->hwnd);
  if (s->context) s->context->Release();
  if (s->device) s->device->Release();
  if (s->inst->session == s) s->inst->session = nullptr;
  delete s;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrBeginSession_(XrSession session, const XrSessionBeginInfo*) {
  auto* s = obj<Session>((uint64_t)session);
  s->running = true;
  setState(s, XR_SESSION_STATE_SYNCHRONIZED);
  setState(s, XR_SESSION_STATE_VISIBLE);
  setState(s, XR_SESSION_STATE_FOCUSED);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrEndSession_(XrSession session) {
  auto* s = obj<Session>((uint64_t)session);
  s->running = false;
  setState(s, XR_SESSION_STATE_IDLE);
  if (s->exitRequested) setState(s, XR_SESSION_STATE_EXITING);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrRequestExitSession_(XrSession session) {
  auto* s = obj<Session>((uint64_t)session);
  s->exitRequested = true;
  setState(s, XR_SESSION_STATE_VISIBLE);
  setState(s, XR_SESSION_STATE_SYNCHRONIZED);
  setState(s, XR_SESSION_STATE_STOPPING);
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Räume
static XrResult XRAPI_CALL xrEnumerateReferenceSpaces_(XrSession, uint32_t cap, uint32_t* count, XrReferenceSpaceType* out) {
  return enumerate<XrReferenceSpaceType>(
      {XR_REFERENCE_SPACE_TYPE_VIEW, XR_REFERENCE_SPACE_TYPE_LOCAL, XR_REFERENCE_SPACE_TYPE_STAGE}, cap, count, out);
}
static XrResult XRAPI_CALL xrCreateReferenceSpace_(XrSession session, const XrReferenceSpaceCreateInfo* ci, XrSpace* out) {
  auto* sp = new Space();
  sp->session = obj<Session>((uint64_t)session);
  sp->ref = ci->referenceSpaceType;
  sp->offset = fromXr(ci->poseInReferenceSpace);
  *out = HANDLE_OF(XrSpace, sp);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrGetReferenceSpaceBoundsRect_(XrSession, XrReferenceSpaceType t, XrExtent2Df* b) {
  b->width = 2;
  b->height = 2;
  return t == XR_REFERENCE_SPACE_TYPE_STAGE ? XR_SUCCESS : XR_SPACE_BOUNDS_UNAVAILABLE;
}
static XrResult XRAPI_CALL xrDestroySpace_(XrSpace space) {
  delete obj<Space>((uint64_t)space);
  return XR_SUCCESS;
}

static int handOfPath(Instance* inst, XrPath p) {
  std::string s = inst->paths.name(p);
  if (s.rfind("/user/hand/left", 0) == 0) return 0;
  if (s.rfind("/user/hand/right", 0) == 0) return 1;
  return -1;
}

static XrResult XRAPI_CALL xrCreateActionSpace_(XrSession session, const XrActionSpaceCreateInfo* ci, XrSpace* out) {
  auto* s = obj<Session>((uint64_t)session);
  auto* sp = new Space();
  sp->session = s;
  sp->isAction = true;
  sp->action = obj<Action>((uint64_t)ci->action);
  sp->hand = ci->subactionPath ? handOfPath(s->inst, ci->subactionPath) : -1;
  sp->offset = fromXr(ci->poseInActionSpace);
  *out = HANDLE_OF(XrSpace, sp);
  return XR_SUCCESS;
}

/// Ort eines Raums in der Welt (Quest-Raum) für eine Pose; false = gerade nicht verfolgt.
static bool worldOf(const Space* sp, const PoseSnap& ps, P& out) {
  if (!sp->isAction) {
    P base;
    if (sp->ref == XR_REFERENCE_SPACE_TYPE_VIEW) base = ps.head;
    else if (sp->ref == XR_REFERENCE_SPACE_TYPE_LOCAL) base.p = {0, g_localY, 0};
    out = compose(base, sp->offset);
    return true;
  }
  int h = sp->hand;
  if (h < 0 && sp->action && !sp->action->bound.empty()) h = sp->action->bound[0].first;
  if (h < 0 || (!ps.handValid[h] && ps.valid)) return false;
  // Griff oder Zeiger: wie die Aktion für diese Hand gebunden ist (…/input/grip/pose oder …/aim/pose).
  bool grip = false;
  if (sp->action)
    for (auto& [bh, comp] : sp->action->bound)
      if (bh == h && comp.rfind("grip", 0) == 0) grip = true;
  out = compose(grip ? ps.grip[h] : ps.hand[h], sp->offset);
  return true;
}

static PoseSnap poseFor(Session* s, XrTime t) {
  for (auto& f : s->frames)
    if (f.displayTime == t && f.pose.valid) return f.pose;
  return latestPose();
}

static XrResult XRAPI_CALL xrLocateSpace_(XrSpace space, XrSpace baseSpace, XrTime time, XrSpaceLocation* loc) {
  auto* sp = obj<Space>((uint64_t)space);
  auto* base = obj<Space>((uint64_t)baseSpace);
  PoseSnap ps = poseFor(sp->session, time);
  P a, b;
  if (!worldOf(sp, ps, a) || !worldOf(base, ps, b)) {
    loc->locationFlags = 0;
    return XR_SUCCESS;
  }
  loc->pose = toXr(compose(inverse(b), a));
  loc->locationFlags = XR_SPACE_LOCATION_ORIENTATION_VALID_BIT | XR_SPACE_LOCATION_POSITION_VALID_BIT |
                       XR_SPACE_LOCATION_ORIENTATION_TRACKED_BIT | XR_SPACE_LOCATION_POSITION_TRACKED_BIT;
  for (auto* n = (XrBaseOutStructure*)loc->next; n; n = n->next)
    if (n->type == XR_TYPE_SPACE_VELOCITY) ((XrSpaceVelocity*)n)->velocityFlags = 0;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrLocateViews_(XrSession session, const XrViewLocateInfo* li, XrViewState* vs, uint32_t cap,
                                          uint32_t* count, XrView* views) {
  auto* s = obj<Session>((uint64_t)session);
  *count = 2;
  if (cap == 0) return XR_SUCCESS;
  if (cap < 2) return XR_ERROR_SIZE_INSUFFICIENT;
  PoseSnap ps = poseFor(s, li->displayTime);
  P base;
  worldOf(obj<Space>((uint64_t)li->space), ps, base);
  P ib = inverse(base);
  for (int e = 0; e < 2; e++) {
    views[e].pose = toXr(compose(ib, ps.eye[e]));
    views[e].fov = ps.fov[e];
  }
  vs->viewStateFlags = XR_VIEW_STATE_ORIENTATION_VALID_BIT | XR_VIEW_STATE_POSITION_VALID_BIT |
                       XR_VIEW_STATE_ORIENTATION_TRACKED_BIT | XR_VIEW_STATE_POSITION_TRACKED_BIT;
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Swapchains
static const std::vector<int64_t> kFormats = {
    DXGI_FORMAT_R8G8B8A8_UNORM_SRGB, DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_FORMAT_B8G8R8A8_UNORM_SRGB,
    DXGI_FORMAT_B8G8R8A8_UNORM,      DXGI_FORMAT_R10G10B10A2_UNORM, DXGI_FORMAT_R16G16B16A16_FLOAT,
    DXGI_FORMAT_D32_FLOAT,           DXGI_FORMAT_D24_UNORM_S8_UINT, DXGI_FORMAT_D16_UNORM,
    DXGI_FORMAT_D32_FLOAT_S8X24_UINT,
};

static XrResult XRAPI_CALL xrEnumerateSwapchainFormats_(XrSession, uint32_t cap, uint32_t* count, int64_t* out) {
  return enumerate<int64_t>(kFormats, cap, count, out);
}

static bool isDepth(DXGI_FORMAT f) {
  return f == DXGI_FORMAT_D32_FLOAT || f == DXGI_FORMAT_D24_UNORM_S8_UINT || f == DXGI_FORMAT_D16_UNORM ||
         f == DXGI_FORMAT_D32_FLOAT_S8X24_UINT;
}

/// Für Farbe die typlose Familie, damit die Anwendung UNORM oder SRGB als Sicht nehmen kann.
static DXGI_FORMAT typeless(DXGI_FORMAT f) {
  switch (f) {
    case DXGI_FORMAT_R8G8B8A8_UNORM:
    case DXGI_FORMAT_R8G8B8A8_UNORM_SRGB: return DXGI_FORMAT_R8G8B8A8_TYPELESS;
    case DXGI_FORMAT_B8G8R8A8_UNORM:
    case DXGI_FORMAT_B8G8R8A8_UNORM_SRGB: return DXGI_FORMAT_B8G8R8A8_TYPELESS;
    case DXGI_FORMAT_D32_FLOAT: return DXGI_FORMAT_R32_TYPELESS;
    case DXGI_FORMAT_D24_UNORM_S8_UINT: return DXGI_FORMAT_R24G8_TYPELESS;
    case DXGI_FORMAT_D16_UNORM: return DXGI_FORMAT_R16_TYPELESS;
    case DXGI_FORMAT_D32_FLOAT_S8X24_UINT: return DXGI_FORMAT_R32G8X24_TYPELESS;
    default: return f;
  }
}

static XrResult XRAPI_CALL xrCreateSwapchain_(XrSession session, const XrSwapchainCreateInfo* ci, XrSwapchain* out) {
  auto* s = obj<Session>((uint64_t)session);
  auto* sc = new Swapchain();
  sc->session = s;
  sc->info = *ci;
  DXGI_FORMAT fmt = (DXGI_FORMAT)ci->format;
  D3D11_TEXTURE2D_DESC d{};
  d.Width = ci->width;
  d.Height = ci->height;
  d.MipLevels = std::max<uint32_t>(1, ci->mipCount);
  d.ArraySize = std::max<uint32_t>(1, ci->arraySize);
  // Typlos geht nur, wenn die Anwendung es zulässt (MUTABLE_FORMAT) — sonst das genaue Format.
  d.Format = (ci->createFlags & 0) || (ci->usageFlags & XR_SWAPCHAIN_USAGE_MUTABLE_FORMAT_BIT) || isDepth(fmt) ? typeless(fmt) : fmt;
  d.SampleDesc.Count = std::max<uint32_t>(1, ci->sampleCount);
  d.Usage = D3D11_USAGE_DEFAULT;
  if (isDepth(fmt)) d.BindFlags = D3D11_BIND_DEPTH_STENCIL | (ci->usageFlags & XR_SWAPCHAIN_USAGE_SAMPLED_BIT ? D3D11_BIND_SHADER_RESOURCE : 0);
  else {
    d.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    if (ci->usageFlags & XR_SWAPCHAIN_USAGE_UNORDERED_ACCESS_BIT) d.BindFlags |= D3D11_BIND_UNORDERED_ACCESS;
  }
  int n = (ci->createFlags & XR_SWAPCHAIN_CREATE_STATIC_IMAGE_BIT) ? 1 : 3;
  for (int i = 0; i < n; i++) {
    ID3D11Texture2D* t = nullptr;
    HRESULT hr = s->device->CreateTexture2D(&d, nullptr, &t);
    if (FAILED(hr)) {
      logf("Swapchain-Bild %u×%u Format %d geht nicht: 0x%08lx", ci->width, ci->height, (int)fmt, hr);
      for (auto* x : sc->images) x->Release();
      delete sc;
      return XR_ERROR_RUNTIME_FAILURE;
    }
    sc->images.push_back(t);
  }
  logf("Swapchain %u×%u ×%u, Format %d, Stichproben %u", ci->width, ci->height, ci->arraySize, (int)fmt, ci->sampleCount);
  *out = HANDLE_OF(XrSwapchain, sc);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrDestroySwapchain_(XrSwapchain swapchain) {
  auto* sc = obj<Swapchain>((uint64_t)swapchain);
  for (auto* v : sc->srvs)
    if (v) v->Release();
  for (auto* t : sc->images) t->Release();
  delete sc;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrEnumerateSwapchainImages_(XrSwapchain swapchain, uint32_t cap, uint32_t* count,
                                                       XrSwapchainImageBaseHeader* out) {
  auto* sc = obj<Swapchain>((uint64_t)swapchain);
  *count = (uint32_t)sc->images.size();
  if (cap == 0) return XR_SUCCESS;
  if (cap < sc->images.size()) return XR_ERROR_SIZE_INSUFFICIENT;
  auto* imgs = (XrSwapchainImageD3D11KHR*)out;
  for (size_t i = 0; i < sc->images.size(); i++) imgs[i].texture = sc->images[i];
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrAcquireSwapchainImage_(XrSwapchain swapchain, const XrSwapchainImageAcquireInfo*, uint32_t* index) {
  auto* sc = obj<Swapchain>((uint64_t)swapchain);
  *index = sc->next;
  sc->acquired.push_back(sc->next);
  sc->next = (sc->next + 1) % sc->images.size();
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrWaitSwapchainImage_(XrSwapchain, const XrSwapchainImageWaitInfo*) { return XR_SUCCESS; }
static XrResult XRAPI_CALL xrReleaseSwapchainImage_(XrSwapchain swapchain, const XrSwapchainImageReleaseInfo*) {
  auto* sc = obj<Swapchain>((uint64_t)swapchain);
  if (sc->acquired.empty()) return XR_ERROR_CALL_ORDER_INVALID;
  sc->lastReleased = sc->acquired.front();
  sc->acquired.erase(sc->acquired.begin());
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Fenster
static LRESULT CALLBACK wndProc(HWND h, UINT m, WPARAM w, LPARAM l) {
  if (m == WM_CLOSE) return 0;  // schließt nur das Spiel
  return DefWindowProcW(h, m, w, l);
}

static bool makeWindow(Session* s, int eyeW, int eyeH, DXGI_FORMAT fmt) {
  if (s->swap) {
    s->swap->Release();
    s->swap = nullptr;
  }
  if (s->backRtv) {
    s->backRtv->Release();
    s->backRtv = nullptr;
  }
  if (s->back) {
    s->back->Release();
    s->back = nullptr;
  }
  s->eyeW = eyeW;
  s->eyeH = eyeH;
  s->backFormat = fmt;
  int w = eyeW * 2, h = eyeH;
  if (!s->hwnd) {
    WNDCLASSW wc{};
    wc.lpfnWndProc = wndProc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpszClassName = L"BGVR_XR";
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    RegisterClassW(&wc);
    s->hwnd = CreateWindowExW(0, L"BGVR_XR", L"BGVR XR", WS_POPUP | WS_VISIBLE, 0, 0, w, h, nullptr, nullptr,
                              wc.hInstance, nullptr);
  } else {
    SetWindowPos(s->hwnd, nullptr, 0, 0, w, h, SWP_NOZORDER);
  }
  IDXGIDevice* dd = nullptr;
  IDXGIAdapter* ad = nullptr;
  IDXGIFactory* f = nullptr;
  s->device->QueryInterface(__uuidof(IDXGIDevice), (void**)&dd);
  dd->GetAdapter(&ad);
  ad->GetParent(__uuidof(IDXGIFactory), (void**)&f);
  DXGI_SWAP_CHAIN_DESC sd{};
  sd.BufferDesc.Width = w;
  sd.BufferDesc.Height = h;
  sd.BufferDesc.Format = fmt;
  sd.SampleDesc.Count = 1;
  sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  sd.BufferCount = 1;
  sd.OutputWindow = s->hwnd;
  sd.Windowed = TRUE;
  sd.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;
  HRESULT hr = f->CreateSwapChain(s->device, &sd, &s->swap);
  f->Release();
  ad->Release();
  dd->Release();
  if (FAILED(hr)) {
    logf("Fenster-Swapchain %d×%d geht nicht: 0x%08lx", w, h, hr);
    return false;
  }
  s->swap->GetBuffer(0, __uuidof(ID3D11Texture2D), (void**)&s->back);
  s->device->CreateRenderTargetView(s->back, nullptr, &s->backRtv);
  if (!s->strip) {
    D3D11_TEXTURE2D_DESC d{};
    d.Width = 34 * 8;
    d.Height = 4;
    d.MipLevels = d.ArraySize = 1;
    d.Format = fmt;
    d.SampleDesc.Count = 1;
    d.Usage = D3D11_USAGE_DEFAULT;
    s->device->CreateTexture2D(&d, nullptr, &s->strip);
  }
  logf("Fenster „BGVR XR“ %d×%d, Format %d", w, h, (int)fmt);
  return true;
}

static void pumpMessages(Session* s) {
  if (!s->hwnd) return;
  MSG m;
  while (PeekMessageW(&m, s->hwnd, 0, 0, PM_REMOVE)) {
    TranslateMessage(&m);
    DispatchMessageW(&m);
  }
}

/// Streifen wie bgvr.lua: Weiß, Schwarz, 16 Bit Nummer, 16 Bit Komplement; je Block 8 × 4.
static void drawStrip(Session* s, uint16_t seq) {
  uint32_t px[34 * 8 * 4];
  uint32_t v = seq | ((uint32_t)(uint16_t)~seq << 16);
  for (int b = 0; b < 34; b++) {
    bool on = b == 0 ? true : b == 1 ? false : ((v >> (b - 2)) & 1);
    for (int y = 0; y < 4; y++)
      for (int x = 0; x < 8; x++) px[y * 34 * 8 + b * 8 + x] = on ? 0xFFFFFFFF : 0xFF000000;
  }
  s->context->UpdateSubresource(s->strip, 0, nullptr, px, 34 * 8 * 4, 0);
  s->context->CopySubresourceRegion(s->back, 0, 0, 0, 0, s->strip, 0, nullptr);
}

static DXGI_FORMAT windowFormatFor(DXGI_FORMAT f) {
  switch (f) {
    case DXGI_FORMAT_B8G8R8A8_UNORM:
    case DXGI_FORMAT_B8G8R8A8_TYPELESS: return DXGI_FORMAT_B8G8R8A8_UNORM;
    case DXGI_FORMAT_B8G8R8A8_UNORM_SRGB: return DXGI_FORMAT_B8G8R8A8_UNORM_SRGB;
    case DXGI_FORMAT_R8G8B8A8_UNORM_SRGB: return DXGI_FORMAT_R8G8B8A8_UNORM_SRGB;
    default: return DXGI_FORMAT_R8G8B8A8_UNORM;
  }
}


// ---------------------------------------------------------------- Skalieren
// sRGB-Bild → sRGB-Fenster: der Sampler entschlüsselt, das Ziel verschlüsselt wieder, die Bytes
// bleiben (bis auf Filterung) wie vom Spiel gerendert.
static const char* kBlitHlsl = R"(
cbuffer C : register(b0) { float4 rect; float slice; float3 pad; };
Texture2DArray t : register(t0);
SamplerState sm : register(s0);
struct V { float4 p : SV_Position; float2 uv : TEXCOORD0; };
V vs(uint id : SV_VertexID) {
  V o; float2 q = float2((id << 1) & 2, id & 2);
  o.p = float4(q * float2(2, -2) + float2(-1, 1), 0, 1);
  o.uv = rect.xy + q * rect.zw; return o; }
float4 ps(V i) : SV_Target { return float4(t.Sample(sm, float3(i.uv, slice)).rgb, 1); }
)";

static bool initBlit(Session* s) {
  if (s->vs) return true;
  if (s->blitFailed) return false;
  ID3DBlob *vb = nullptr, *pb = nullptr, *err = nullptr;
  HRESULT hr = D3DCompile(kBlitHlsl, strlen(kBlitHlsl), "blit", nullptr, nullptr, "vs", "vs_4_0", 0, 0, &vb, &err);
  if (SUCCEEDED(hr)) hr = D3DCompile(kBlitHlsl, strlen(kBlitHlsl), "blit", nullptr, nullptr, "ps", "ps_4_0", 0, 0, &pb, &err);
  if (FAILED(hr)) {
    logf("Shader geht nicht: %s", err ? (const char*)err->GetBufferPointer() : "?");
    s->blitFailed = true;
    return false;
  }
  s->device->CreateVertexShader(vb->GetBufferPointer(), vb->GetBufferSize(), nullptr, &s->vs);
  s->device->CreatePixelShader(pb->GetBufferPointer(), pb->GetBufferSize(), nullptr, &s->ps);
  vb->Release();
  pb->Release();
  D3D11_SAMPLER_DESC sd{};
  sd.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR;
  sd.AddressU = sd.AddressV = sd.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
  sd.MaxLOD = D3D11_FLOAT32_MAX;
  s->device->CreateSamplerState(&sd, &s->sampler);
  D3D11_BUFFER_DESC bd{};
  bd.ByteWidth = 32;
  bd.Usage = D3D11_USAGE_DEFAULT;
  bd.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
  s->device->CreateBuffer(&bd, nullptr, &s->cb);
  D3D11_RASTERIZER_DESC rd{};
  rd.FillMode = D3D11_FILL_SOLID;
  rd.CullMode = D3D11_CULL_NONE;
  rd.DepthClipEnable = TRUE;
  s->device->CreateRasterizerState(&rd, &s->rs);
  D3D11_BLEND_DESC bl{};
  bl.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
  s->device->CreateBlendState(&bl, &s->blend);
  D3D11_DEPTH_STENCIL_DESC dd{};
  s->device->CreateDepthStencilState(&dd, &s->dss);
  bool ok = s->vs && s->ps && s->sampler && s->cb && s->rs && s->blend && s->dss;
  if (!ok) s->blitFailed = true;
  logf("Skalieren %s", ok ? "bereit" : "geht nicht");
  return ok;
}

static ID3D11ShaderResourceView* srvFor(Session* s, Swapchain* sc, int img) {
  if (sc->srvs.size() != sc->images.size()) sc->srvs.assign(sc->images.size(), nullptr);
  if (!sc->srvs[img]) {
    D3D11_SHADER_RESOURCE_VIEW_DESC d{};
    d.Format = (DXGI_FORMAT)sc->info.format;
    d.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2DARRAY;
    d.Texture2DArray.MipLevels = 1;
    d.Texture2DArray.ArraySize = std::max<uint32_t>(1, sc->info.arraySize);
    HRESULT hr = s->device->CreateShaderResourceView(sc->images[img], &d, &sc->srvs[img]);
    if (FAILED(hr)) logf("SRV geht nicht: 0x%08lx, Format %d", hr, (int)d.Format);
  }
  return sc->srvs[img];
}

/// Zeichnet beide Augen skaliert ins Fenster. Sichert vorher den Zustand des Spiels im Kontext.
static bool blitEyes(Session* s, const XrCompositionLayerProjection* proj) {
  if (!initBlit(s) || !s->backRtv) return false;
  ID3D11DeviceContext* c = s->context;
  // sichern
  D3D11_PRIMITIVE_TOPOLOGY topo;
  c->IAGetPrimitiveTopology(&topo);
  ID3D11InputLayout* il = nullptr;
  c->IAGetInputLayout(&il);
  ID3D11VertexShader* ovs = nullptr;
  c->VSGetShader(&ovs, nullptr, nullptr);
  ID3D11PixelShader* ops = nullptr;
  c->PSGetShader(&ops, nullptr, nullptr);
  ID3D11GeometryShader* ogs = nullptr;
  c->GSGetShader(&ogs, nullptr, nullptr);
  ID3D11HullShader* ohs = nullptr;
  c->HSGetShader(&ohs, nullptr, nullptr);
  ID3D11DomainShader* ods = nullptr;
  c->DSGetShader(&ods, nullptr, nullptr);
  ID3D11ShaderResourceView* osrv = nullptr;
  c->PSGetShaderResources(0, 1, &osrv);
  ID3D11SamplerState* osm = nullptr;
  c->PSGetSamplers(0, 1, &osm);
  ID3D11Buffer *ocbp = nullptr, *ocbv = nullptr;
  c->PSGetConstantBuffers(0, 1, &ocbp);
  c->VSGetConstantBuffers(0, 1, &ocbv);
  ID3D11RasterizerState* ors = nullptr;
  c->RSGetState(&ors);
  UINT nvp = D3D11_VIEWPORT_AND_SCISSORRECT_OBJECT_COUNT_PER_PIPELINE;
  D3D11_VIEWPORT ovp[D3D11_VIEWPORT_AND_SCISSORRECT_OBJECT_COUNT_PER_PIPELINE];
  c->RSGetViewports(&nvp, ovp);
  ID3D11RenderTargetView* ortv[D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT] = {};
  ID3D11DepthStencilView* odsv = nullptr;
  c->OMGetRenderTargets(D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT, ortv, &odsv);
  ID3D11BlendState* obl = nullptr;
  float obf[4];
  UINT osmask;
  c->OMGetBlendState(&obl, obf, &osmask);
  ID3D11DepthStencilState* odss = nullptr;
  UINT oref;
  c->OMGetDepthStencilState(&odss, &oref);

  c->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  c->IASetInputLayout(nullptr);
  c->VSSetShader(s->vs, nullptr, 0);
  c->PSSetShader(s->ps, nullptr, 0);
  c->GSSetShader(nullptr, nullptr, 0);
  c->HSSetShader(nullptr, nullptr, 0);
  c->DSSetShader(nullptr, nullptr, 0);
  c->PSSetSamplers(0, 1, &s->sampler);
  c->VSSetConstantBuffers(0, 1, &s->cb);
  c->PSSetConstantBuffers(0, 1, &s->cb);
  c->RSSetState(s->rs);
  c->OMSetRenderTargets(1, &s->backRtv, nullptr);
  float bf[4] = {0, 0, 0, 0};
  c->OMSetBlendState(s->blend, bf, 0xFFFFFFFF);
  c->OMSetDepthStencilState(s->dss, 0);
  for (int e = 0; e < 2; e++) {
    const auto& si = proj->views[e].subImage;
    auto* sc = obj<Swapchain>((uint64_t)si.swapchain);
    if (sc->lastReleased < 0) continue;
    ID3D11ShaderResourceView* srv = srvFor(s, sc, sc->lastReleased);
    if (!srv) continue;
    float W = (float)sc->info.width, H = (float)sc->info.height;
    float cbd[8] = {si.imageRect.offset.x / W, si.imageRect.offset.y / H, si.imageRect.extent.width / W,
                    si.imageRect.extent.height / H, (float)si.imageArrayIndex, 0, 0, 0};
    c->UpdateSubresource(s->cb, 0, nullptr, cbd, 0, 0);
    D3D11_VIEWPORT vp{(float)(e * s->eyeW), 0, (float)s->eyeW, (float)s->eyeH, 0, 1};
    c->RSSetViewports(1, &vp);
    c->PSSetShaderResources(0, 1, &srv);
    c->Draw(3, 0);
  }
  ID3D11ShaderResourceView* none = nullptr;
  c->PSSetShaderResources(0, 1, &none);

  // zurück
  c->IASetPrimitiveTopology(topo);
  c->IASetInputLayout(il);
  c->VSSetShader(ovs, nullptr, 0);
  c->PSSetShader(ops, nullptr, 0);
  c->GSSetShader(ogs, nullptr, 0);
  c->HSSetShader(ohs, nullptr, 0);
  c->DSSetShader(ods, nullptr, 0);
  c->PSSetShaderResources(0, 1, &osrv);
  c->PSSetSamplers(0, 1, &osm);
  c->PSSetConstantBuffers(0, 1, &ocbp);
  c->VSSetConstantBuffers(0, 1, &ocbv);
  c->RSSetState(ors);
  c->RSSetViewports(nvp, ovp);
  c->OMSetRenderTargets(D3D11_SIMULTANEOUS_RENDER_TARGET_COUNT, ortv, odsv);
  c->OMSetBlendState(obl, obf, osmask);
  c->OMSetDepthStencilState(odss, oref);
  IUnknown* rel[] = {il, ovs, ops, ogs, ohs, ods, osrv, osm, ocbp, ocbv, ors, odsv, obl, odss};
  for (auto* r : rel)
    if (r) r->Release();
  for (auto* r : ortv)
    if (r) r->Release();
  return true;
}

// ---------------------------------------------------------------- Bildtakt
static XrResult XRAPI_CALL xrWaitFrame_(XrSession session, const XrFrameWaitInfo*, XrFrameState* fs) {
  auto* s = obj<Session>((uint64_t)session);
  pumpMessages(s);
  XrTime now = nowXr();
  if (s->nextWake == 0 || now - s->nextWake > s->period * 2) s->nextWake = now;
  while ((now = nowXr()) < s->nextWake) {
    int64_t ms = (s->nextWake - now) / 1000000;
    if (ms > 1) Sleep((DWORD)(ms - 1));
    else std::this_thread::yield();
  }
  s->nextWake += s->period;
  XrTime display = now + s->period * 2;
  FrameRec& f = s->frames[s->frameHead++ % 16];
  f.displayTime = display;
  f.pose = latestPose();
  if (!f.pose.valid) f.pose.valid = true;  // ohne Quest: Ersatzpose, aber fest für dieses Bild
  fs->predictedDisplayTime = display;
  fs->predictedDisplayPeriod = s->period;
  fs->shouldRender = s->running ? XR_TRUE : XR_FALSE;
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrBeginFrame_(XrSession, const XrFrameBeginInfo*) { return XR_SUCCESS; }

static XrResult XRAPI_CALL xrEndFrame_(XrSession session, const XrFrameEndInfo* ei) {
  auto* s = obj<Session>((uint64_t)session);
  const XrCompositionLayerProjection* proj = nullptr;
  for (uint32_t i = 0; i < ei->layerCount; i++)
    if (ei->layers[i] && ei->layers[i]->type == XR_TYPE_COMPOSITION_LAYER_PROJECTION) {
      proj = (const XrCompositionLayerProjection*)ei->layers[i];
      break;
    }
  if (!proj || proj->viewCount < 2) return XR_SUCCESS;
  const auto& v0 = proj->views[0].subImage;
  auto* sc0 = obj<Swapchain>((uint64_t)v0.swapchain);
  DXGI_FORMAT wf = windowFormatFor((DXGI_FORMAT)sc0->info.format);
  // Fenster fest auf der empfohlenen Augengröße; abweichende Bilder werden skaliert.
  int ew = g_eyeW, eh = g_eyeH;
  if (s->srgbWindowFailed && wf == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB) wf = DXGI_FORMAT_R8G8B8A8_UNORM;
  if (s->srgbWindowFailed && wf == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB) wf = DXGI_FORMAT_B8G8R8A8_UNORM;
  if (!s->swap || ew != s->eyeW || eh != s->eyeH || wf != s->backFormat) {
    if (!makeWindow(s, ew, eh, wf)) {
      bool srgb = wf == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB || wf == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB;
      if (!srgb) return XR_SUCCESS;
      s->srgbWindowFailed = true;  // dann ohne sRGB, das Bild wird etwas dunkler
      wf = wf == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB ? DXGI_FORMAT_R8G8B8A8_UNORM : DXGI_FORMAT_B8G8R8A8_UNORM;
      if (!makeWindow(s, ew, eh, wf)) return XR_SUCCESS;
    }
  }
  bool sameSize = true;
  for (int e = 0; e < 2; e++) {
    const auto& r = proj->views[e].subImage.imageRect.extent;
    if (r.width != s->eyeW || r.height != s->eyeH) sameSize = false;
  }
  bool sameFormat = s->backFormat == wf && !s->srgbWindowFailed;
  if (!(sameSize && sameFormat && sc0->info.sampleCount <= 1) && blitEyes(s, proj)) {
    // skaliert gezeichnet
  } else for (int e = 0; e < 2; e++) {
    const auto& si = proj->views[e].subImage;
    auto* sc = obj<Swapchain>((uint64_t)si.swapchain);
    if (sc->lastReleased < 0) continue;
    ID3D11Texture2D* tex = sc->images[sc->lastReleased];
    D3D11_BOX box{(UINT)si.imageRect.offset.x, (UINT)si.imageRect.offset.y, 0,
                  (UINT)(si.imageRect.offset.x + std::min(si.imageRect.extent.width, s->eyeW)),
                  (UINT)(si.imageRect.offset.y + std::min(si.imageRect.extent.height, s->eyeH)), 1};
    UINT sub = D3D11CalcSubresource(0, si.imageArrayIndex, std::max<uint32_t>(1, sc->info.mipCount));
    if (sc->info.sampleCount > 1) continue;
    s->context->CopySubresourceRegion(s->back, 0, e * s->eyeW, 0, 0, tex, sub, &box);
  }
  PoseSnap ps = poseFor(s, ei->displayTime);
  drawStrip(s, (uint16_t)ps.seq);
  s->swap->Present(0, 0);
  if (s->frameCount++ % 900 == 0)
    logf("Bild %d, Pose %u, %d Posen bisher", s->frameCount, ps.seq, g_poseCount.load());
  return XR_SUCCESS;
}

// ---------------------------------------------------------------- Aktionen
static XrResult XRAPI_CALL xrCreateActionSet_(XrInstance instance, const XrActionSetCreateInfo* ci, XrActionSet* out) {
  auto* as = new ActionSet();
  as->inst = obj<Instance>((uint64_t)instance);
  as->name = ci->actionSetName;
  *out = HANDLE_OF(XrActionSet, as);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrDestroyActionSet_(XrActionSet set) {
  auto* as = obj<ActionSet>((uint64_t)set);
  for (auto* a : as->actions) delete a;
  delete as;
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrCreateAction_(XrActionSet set, const XrActionCreateInfo* ci, XrAction* out) {
  auto* as = obj<ActionSet>((uint64_t)set);
  if (as->attached) return XR_ERROR_ACTIONSETS_ALREADY_ATTACHED;
  auto* a = new Action();
  a->set = as;
  a->name = ci->actionName;
  a->type = ci->actionType;
  a->subactions.assign(ci->subactionPaths, ci->subactionPaths + ci->countSubactionPaths);
  as->actions.push_back(a);
  *out = HANDLE_OF(XrAction, a);
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrDestroyAction_(XrAction) { return XR_SUCCESS; }

static XrResult XRAPI_CALL xrSuggestInteractionProfileBindings_(XrInstance instance,
                                                                const XrInteractionProfileSuggestedBinding* sb) {
  auto* inst = obj<Instance>((uint64_t)instance);
  auto& list = inst->suggested[sb->interactionProfile];
  list.clear();
  for (uint32_t i = 0; i < sb->countSuggestedBindings; i++)
    list.push_back({obj<Action>((uint64_t)sb->suggestedBindings[i].action), sb->suggestedBindings[i].binding});
  logf("Bindungen für %s: %u", inst->paths.name(sb->interactionProfile).c_str(), sb->countSuggestedBindings);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrAttachSessionActionSets_(XrSession session, const XrSessionActionSetsAttachInfo* ai) {
  auto* s = obj<Session>((uint64_t)session);
  auto* inst = s->inst;
  if (!s->attached.empty()) return XR_ERROR_ACTIONSETS_ALREADY_ATTACHED;
  // Profil wählen: Touch, sonst das einfache, sonst das erste vorgeschlagene.
  const char* prefs[] = {"/interaction_profiles/oculus/touch_controller", "/interaction_profiles/meta/touch_controller_plus",
                         "/interaction_profiles/meta/touch_plus_controller", "/interaction_profiles/khr/simple_controller"};
  XrPath chosen = XR_NULL_PATH;
  for (auto* p : prefs) {
    XrPath id = inst->paths.get(p);
    if (inst->suggested.count(id)) {
      chosen = id;
      break;
    }
  }
  if (!chosen && !inst->suggested.empty()) chosen = inst->suggested.begin()->first;
  s->profile = chosen;
  for (uint32_t i = 0; i < ai->countActionSets; i++) {
    auto* as = obj<ActionSet>((uint64_t)ai->actionSets[i]);
    as->attached = true;
    s->attached.push_back(as);
  }
  if (chosen) {
    for (auto& [action, path] : inst->suggested[chosen]) {
      std::string b = inst->paths.name(path);  // /user/hand/left/input/trigger/value
      int hand = b.rfind("/user/hand/left/", 0) == 0 ? 0 : b.rfind("/user/hand/right/", 0) == 0 ? 1 : -1;
      if (hand < 0) continue;
      size_t at = b.find("/input/");
      std::string comp = at != std::string::npos ? b.substr(at + 7) : b.substr(b.rfind('/') + 1);
      if (b.find("/output/") != std::string::npos) comp = "haptic";
      action->bound.push_back({hand, comp});
      if (comp.find("pose") != std::string::npos) logf("Pose-Aktion %s: %s", action->name.c_str(), b.c_str());
    }
  }
  logf("Aktionen angehängt, Profil %s", inst->paths.name(chosen).c_str());
  XrEventDataInteractionProfileChanged ev{XR_TYPE_EVENT_DATA_INTERACTION_PROFILE_CHANGED};
  ev.session = session;
  pushEvent(inst, &ev, sizeof ev);
  return XR_SUCCESS;
}

static XrResult XRAPI_CALL xrGetCurrentInteractionProfile_(XrSession session, XrPath top, XrInteractionProfileState* st) {
  auto* s = obj<Session>((uint64_t)session);
  if (s->attached.empty()) return XR_ERROR_ACTIONSET_NOT_ATTACHED;
  st->interactionProfile = handOfPath(s->inst, top) >= 0 ? s->profile : XR_NULL_PATH;
  return XR_SUCCESS;
}

/// Wert eines Bauteils der Quest-Controller. b: Abzug, Griff, Menü, Stick drücken, A/X, B/Y, Daumenauflage.
static void readComponent(const PoseSnap& ps, int h, const std::string& c, float& v, float& x, float& y) {
  const float* b = ps.buttons[h];
  const float* ax = ps.axes[h];
  float sx = ax[2], sy = -ax[3];
  auto ends = [&](const char* s) { return c.size() >= strlen(s) && c.compare(c.size() - strlen(s), strlen(s), s) == 0; };
  auto starts = [&](const char* s) { return c.rfind(s, 0) == 0; };
  v = x = y = 0;
  if (starts("trigger")) v = ends("click") ? (b[0] > 0.5f) : ends("touch") ? (b[0] > 0.02f) : b[0];
  else if (starts("squeeze")) v = ends("click") ? (b[1] > 0.5f) : ends("touch") ? (b[1] > 0.02f) : b[1];
  else if (c == "thumbstick") { x = sx; y = sy; }
  else if (c == "thumbstick/x") v = sx;
  else if (c == "thumbstick/y") v = sy;
  else if (c == "thumbstick/click") v = b[3];
  else if (c == "thumbstick/touch") v = (b[3] > 0.5f || fabsf(sx) + fabsf(sy) > 0.05f || b[6] < 0.5f) ? 1.f : 0.f;
  else if (starts("x/") || starts("a/")) v = b[4];
  else if (starts("y/") || starts("b/")) v = b[5];
  else if (starts("menu")) v = b[2];
  else if (starts("select")) v = b[0] > 0.5f;
  else if (starts("thumbrest")) v = b[6];
}

static XrResult XRAPI_CALL xrSyncActions_(XrSession session, const XrActionsSyncInfo* si) {
  auto* s = obj<Session>((uint64_t)session);
  PoseSnap ps = latestPose();
  XrTime now = nowXr();
  bool focused = s->state == XR_SESSION_STATE_FOCUSED;
  for (uint32_t i = 0; i < si->countActiveActionSets; i++) {
    auto* as = obj<ActionSet>((uint64_t)si->activeActionSets[i].actionSet);
    for (auto* a : as->actions) {
      for (int k = 0; k < 3; k++) {
        float v = 0, x = 0, y = 0;
        bool act = false;
        for (auto& [h, comp] : a->bound) {
          if (k < 2 && h != k) continue;
          if (comp == "haptic" || comp.find("pose") != std::string::npos) {
            act = act || ps.handValid[h] || !ps.valid;
            continue;
          }
          float cv, cx, cy;
          readComponent(ps, h, comp, cv, cx, cy);
          act = true;
          if (fabsf(cv) > fabsf(v)) v = cv;
          if (cx * cx + cy * cy > x * x + y * y) { x = cx; y = cy; }
        }
        if (!focused) v = x = y = 0, act = false;
        a->prevValue[k] = a->value[k];
        bool isBool = a->type == XR_ACTION_TYPE_BOOLEAN_INPUT;
        if (isBool) v = v > 0.5f ? 1.f : 0.f;
        a->changed[k] = isBool ? (v != a->prevValue[k]) : (fabsf(v - a->prevValue[k]) > 1e-4f || x != a->vx[k] || y != a->vy[k]);
        if (a->changed[k]) a->changeTime[k] = now;
        a->value[k] = v;
        a->vx[k] = x;
        a->vy[k] = y;
        a->active[k] = act;
      }
    }
  }
  return XR_SUCCESS;
}

static int slotOf(Action* a, XrPath sub) {
  if (!sub) return 2;
  int h = handOfPath(a->set->inst, sub);
  return h < 0 ? 2 : h;
}

static XrResult XRAPI_CALL xrGetActionStateBoolean_(XrSession, const XrActionStateGetInfo* gi, XrActionStateBoolean* st) {
  auto* a = obj<Action>((uint64_t)gi->action);
  int k = slotOf(a, gi->subactionPath);
  st->currentState = a->value[k] > 0.5f;
  st->changedSinceLastSync = a->changed[k];
  st->lastChangeTime = a->changeTime[k];
  st->isActive = a->active[k];
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrGetActionStateFloat_(XrSession, const XrActionStateGetInfo* gi, XrActionStateFloat* st) {
  auto* a = obj<Action>((uint64_t)gi->action);
  int k = slotOf(a, gi->subactionPath);
  st->currentState = a->value[k];
  st->changedSinceLastSync = a->changed[k];
  st->lastChangeTime = a->changeTime[k];
  st->isActive = a->active[k];
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrGetActionStateVector2f_(XrSession, const XrActionStateGetInfo* gi, XrActionStateVector2f* st) {
  auto* a = obj<Action>((uint64_t)gi->action);
  int k = slotOf(a, gi->subactionPath);
  st->currentState = {a->vx[k], a->vy[k]};
  st->changedSinceLastSync = a->changed[k];
  st->lastChangeTime = a->changeTime[k];
  st->isActive = a->active[k];
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrGetActionStatePose_(XrSession, const XrActionStateGetInfo* gi, XrActionStatePose* st) {
  auto* a = obj<Action>((uint64_t)gi->action);
  st->isActive = a->active[slotOf(a, gi->subactionPath)];
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrEnumerateBoundSourcesForAction_(XrSession, const XrBoundSourcesForActionEnumerateInfo* ei,
                                                             uint32_t cap, uint32_t* count, XrPath* out) {
  auto* a = obj<Action>((uint64_t)ei->action);
  std::vector<XrPath> paths;
  for (auto& [h, comp] : a->bound)
    paths.push_back(a->set->inst->paths.get(std::string(h ? "/user/hand/right/input/" : "/user/hand/left/input/") + comp));
  return enumerate(paths, cap, count, out);
}
static XrResult XRAPI_CALL xrGetInputSourceLocalizedName_(XrSession session, const XrInputSourceLocalizedNameGetInfo* gi,
                                                          uint32_t cap, uint32_t* count, char* out) {
  auto* s = obj<Session>((uint64_t)session);
  return enumerateString(s->inst->paths.name(gi->sourcePath), cap, count, out);
}
static XrResult XRAPI_CALL xrApplyHapticFeedback_(XrSession, const XrHapticActionInfo*, const XrHapticBaseHeader*) {
  return XR_SUCCESS;
}
static XrResult XRAPI_CALL xrStopHapticFeedback_(XrSession, const XrHapticActionInfo*) { return XR_SUCCESS; }

// ---------------------------------------------------------------- Funktionstabelle
static XrResult XRAPI_CALL xrGetInstanceProcAddr_(XrInstance instance, const char* name, PFN_xrVoidFunction* fn);

struct Entry {
  const char* name;
  PFN_xrVoidFunction fn;
};
#define E(n) {#n, (PFN_xrVoidFunction)n##_}
static const Entry kEntries[] = {
    E(xrGetInstanceProcAddr), E(xrEnumerateApiLayerProperties), E(xrEnumerateInstanceExtensionProperties),
    E(xrCreateInstance), E(xrDestroyInstance), E(xrGetInstanceProperties), E(xrPollEvent), E(xrResultToString),
    E(xrStructureTypeToString), E(xrGetSystem), E(xrGetSystemProperties), E(xrEnumerateEnvironmentBlendModes),
    E(xrEnumerateViewConfigurations), E(xrGetViewConfigurationProperties), E(xrEnumerateViewConfigurationViews),
    E(xrGetD3D11GraphicsRequirementsKHR), E(xrConvertWin32PerformanceCounterToTimeKHR),
    E(xrConvertTimeToWin32PerformanceCounterKHR), E(xrStringToPath), E(xrPathToString), E(xrCreateSession),
    E(xrDestroySession), E(xrBeginSession), E(xrEndSession), E(xrRequestExitSession), E(xrEnumerateReferenceSpaces),
    E(xrCreateReferenceSpace), E(xrGetReferenceSpaceBoundsRect), E(xrDestroySpace), E(xrCreateActionSpace),
    E(xrLocateSpace), E(xrLocateViews), E(xrEnumerateSwapchainFormats), E(xrCreateSwapchain), E(xrDestroySwapchain),
    E(xrEnumerateSwapchainImages), E(xrAcquireSwapchainImage), E(xrWaitSwapchainImage), E(xrReleaseSwapchainImage),
    E(xrWaitFrame), E(xrBeginFrame), E(xrEndFrame), E(xrCreateActionSet), E(xrDestroyActionSet), E(xrCreateAction),
    E(xrDestroyAction), E(xrSuggestInteractionProfileBindings), E(xrAttachSessionActionSets),
    E(xrGetCurrentInteractionProfile), E(xrSyncActions), E(xrGetActionStateBoolean), E(xrGetActionStateFloat),
    E(xrGetActionStateVector2f), E(xrGetActionStatePose), E(xrEnumerateBoundSourcesForAction),
    E(xrGetInputSourceLocalizedName), E(xrApplyHapticFeedback), E(xrStopHapticFeedback),
};
#undef E

static XrResult XRAPI_CALL xrGetInstanceProcAddr_(XrInstance instance, const char* name, PFN_xrVoidFunction* fn) {
  for (auto& e : kEntries)
    if (!strcmp(e.name, name)) {
      *fn = e.fn;
      return XR_SUCCESS;
    }
  static std::map<std::string, bool> missing;
  if (!missing[name]) {
    missing[name] = true;
    logf("nicht vorhanden: %s", name);
  }
  *fn = nullptr;
  return XR_ERROR_FUNCTION_UNSUPPORTED;
}

extern "C" __declspec(dllexport) XrResult XRAPI_CALL xrNegotiateLoaderRuntimeInterface(const XrNegotiateLoaderInfo* li,
                                                                                       XrNegotiateRuntimeRequest* rr) {
  if (!li || !rr || li->structType != XR_LOADER_INTERFACE_STRUCT_LOADER_INFO ||
      rr->structType != XR_LOADER_INTERFACE_STRUCT_RUNTIME_REQUEST)
    return XR_ERROR_INITIALIZATION_FAILED;
  rr->runtimeInterfaceVersion = XR_CURRENT_LOADER_RUNTIME_VERSION;
  rr->runtimeApiVersion = XR_MAKE_VERSION(1, 0, 34);
  if (li->maxApiVersion >= XR_MAKE_VERSION(1, 1, 0) && li->minApiVersion <= XR_MAKE_VERSION(1, 1, 0))
    rr->runtimeApiVersion = XR_MAKE_VERSION(1, 1, 0);
  rr->getInstanceProcAddr = xrGetInstanceProcAddr_;
  return XR_SUCCESS;
}
