// Kleines OpenVR-Programm (D3D11) zum Prüfen der Kette OpenVR → OpenComposite → BGVR-OpenXR-Laufzeit
// → Mac-Host → Quest, ohne ein Spiel zu brauchen (docs/agents/openxr-wine.md).
// Je Auge ein Strahl je Pixel: Schachbrett-Boden, Himmel, farbige Kugeln um den Startpunkt — alles fest
// in der Welt, so sieht man in der Brille sofort, ob Kopf, Stereo und Sichtfeld stimmen. Die rechte
// Hand (Abzug) färbt die Kugeln um.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <d3d11.h>
#include <d3dcompiler.h>
#include <cstdio>
#include <cmath>
#include "openvr/openvr.h"
static FILE* g_f = fopen("C:\\bgvr\\ovtest\\test.log", "w");
#define STEP(s) do { fprintf(g_f, "[test] %s\n", s); fflush(g_f); } while (0)

static const char* kShader = R"(
cbuffer Eye : register(b0) {
  float4 row0, row1, row2;  // Drehung Auge → Welt (Zeilen)
  float4 origin;            // Augenort in der Welt, w = Zeit
  float4 tans;              // links, rechts, oben, unten (OpenVR roh)
  float4 tint;
};
struct VSOut { float4 pos : SV_Position; float2 uv : UV; };
VSOut vs(uint id : SV_VertexID) {
  VSOut o;
  float2 p = float2((id << 1) & 2, id & 2);
  o.uv = p;
  o.pos = float4(p * float2(2, -2) + float2(-1, 1), 0, 1);
  return o;
}
float sphere(float3 o, float3 d, float3 c, float r) {
  float3 oc = o - c;
  float b = dot(oc, d), q = dot(oc, oc) - r * r, h = b * b - q;
  if (h < 0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0 ? t : 1e9;
}
float4 ps(VSOut i) : SV_Target {
  float tx = lerp(tans.x, tans.y, i.uv.x), ty = lerp(tans.z, tans.w, i.uv.y);
  float3 de = normalize(float3(tx, -ty, -1));
  float3 d = float3(dot(row0.xyz, de), dot(row1.xyz, de), dot(row2.xyz, de));
  float3 o = origin.xyz;
  float3 col = lerp(float3(0.55, 0.7, 0.9), float3(0.15, 0.3, 0.7), saturate(d.y));
  float best = 1e9;
  if (d.y < -1e-3) {
    float t = -o.y / d.y;
    float3 p = o + d * t;
    float c = (fmod(floor(p.x) + floor(p.z) + 1000, 2) < 1) ? 0.85 : 0.35;
    float fade = exp(-t * 0.04);
    col = lerp(col, float3(c, c, c) * float3(0.9, 1, 0.9), fade);
    best = t;
  }
  for (int k = 0; k < 8; k++) {
    float a = k * 0.785398 + origin.w * 0.2;
    float3 c = float3(sin(a) * 2.5, 1.5 + 0.3 * sin(origin.w + k), -cos(a) * 2.5);
    float t = sphere(o, d, c, 0.3);
    if (t < best) {
      best = t;
      float3 n = normalize(o + d * t - c);
      float3 base = float3(k & 1, (k >> 1) & 1, (k >> 2) & 1) * 0.8 + 0.2;
      base = lerp(base, tint.rgb, tint.a);
      col = base * (0.35 + 0.65 * saturate(dot(n, normalize(float3(0.4, 1, 0.3)))));
    }
  }
  return float4(col, 1);
}
)";

struct EyeCB {
  float row0[4], row1[4], row2[4], origin[4], tans[4], tint[4];
};

static vr::HmdMatrix34_t mul(const vr::HmdMatrix34_t& a, const vr::HmdMatrix34_t& b) {
  vr::HmdMatrix34_t r{};
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 4; j++) {
      r.m[i][j] = a.m[i][0] * b.m[0][j] + a.m[i][1] * b.m[1][j] + a.m[i][2] * b.m[2][j] + (j == 3 ? a.m[i][3] : 0);
    }
  return r;
}

int main() {
  vr::EVRInitError err = vr::VRInitError_None;
  vr::IVRSystem* sys = vr::VR_Init(&err, vr::VRApplication_Scene);
  if (!sys) {
    printf("VR_Init: Fehler %d\n", err);
    return 1;
  }
  STEP("VR_Init ok");
  uint32_t w = 0, h = 0;
  sys->GetRecommendedRenderTargetSize(&w, &h);
  printf("OpenVR läuft, empfohlen %u×%u je Auge\n", w, h);

  ID3D11Device* dev = nullptr;
  ID3D11DeviceContext* ctx = nullptr;
  int32_t adapterIndex = 0;
  sys->GetDXGIOutputInfo(&adapterIndex);
  D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx);
  if (!dev) {
    printf("kein D3D11-Gerät\n");
    return 1;
  }
  STEP("D3D11 ok");
  ID3DBlob *vsb = nullptr, *psb = nullptr, *errb = nullptr;
  if (FAILED(D3DCompile(kShader, strlen(kShader), "t", nullptr, nullptr, "vs", "vs_4_0", 0, 0, &vsb, &errb)) ||
      FAILED(D3DCompile(kShader, strlen(kShader), "t", nullptr, nullptr, "ps", "ps_4_0", 0, 0, &psb, &errb))) {
    printf("Shader: %s\n", errb ? (const char*)errb->GetBufferPointer() : "?");
    return 1;
  }
  STEP("Shader ok");
  ID3D11VertexShader* vsh;
  ID3D11PixelShader* psh;
  dev->CreateVertexShader(vsb->GetBufferPointer(), vsb->GetBufferSize(), nullptr, &vsh);
  dev->CreatePixelShader(psb->GetBufferPointer(), psb->GetBufferSize(), nullptr, &psh);
  D3D11_BUFFER_DESC bd{sizeof(EyeCB), D3D11_USAGE_DEFAULT, D3D11_BIND_CONSTANT_BUFFER, 0, 0, 0};
  ID3D11Buffer* cb;
  dev->CreateBuffer(&bd, nullptr, &cb);
  ID3D11Texture2D* tex[2];
  ID3D11RenderTargetView* rtv[2];
  for (int e = 0; e < 2; e++) {
    D3D11_TEXTURE2D_DESC td{};
    td.Width = w;
    td.Height = h;
    td.MipLevels = td.ArraySize = 1;
    td.Format = DXGI_FORMAT_R8G8B8A8_UNORM_SRGB;
    td.SampleDesc.Count = 1;
    td.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    dev->CreateTexture2D(&td, nullptr, &tex[e]);
    dev->CreateRenderTargetView(tex[e], nullptr, &rtv[e]);
  }
  float tans[2][4];
  vr::HmdMatrix34_t eyeToHead[2];
  for (int e = 0; e < 2; e++) {
    sys->GetProjectionRaw((vr::EVREye)e, &tans[e][0], &tans[e][1], &tans[e][2], &tans[e][3]);
    // Nicht GetEyeToHeadTransform: Rückgabe einer Struktur ruft mingw-GCC anders auf als MSVC.
    float ipd = sys->GetFloatTrackedDeviceProperty(vr::k_unTrackedDeviceIndex_Hmd, vr::Prop_UserIpdMeters_Float);
    if (ipd < 0.04f || ipd > 0.09f) ipd = 0.064f;
    eyeToHead[e] = {{{1, 0, 0, e ? ipd / 2 : -ipd / 2}, {0, 1, 0, 0}, {0, 0, 1, 0}}};
  }
  STEP("Texturen ok");
  vr::IVRCompositor* comp = vr::VRCompositor();
  STEP(comp ? "Compositor ok" : "kein Compositor");
  vr::VRCompositor()->SetTrackingSpace(vr::TrackingUniverseStanding);
  LARGE_INTEGER f, t0, t;
  QueryPerformanceFrequency(&f);
  QueryPerformanceCounter(&t0);
  int frames = 0;
  for (;;) {
    vr::TrackedDevicePose_t poses[vr::k_unMaxTrackedDeviceCount];
    if (frames < 2) STEP("WaitGetPoses");
    comp->WaitGetPoses(poses, vr::k_unMaxTrackedDeviceCount, nullptr, 0);
    if (frames < 2) STEP("WaitGetPoses zurück");
    vr::VREvent_t ev;
    while (sys->PollNextEvent(&ev, sizeof ev))
      if (ev.eventType == vr::VREvent_Quit) return 0;
    float tint[4] = {1, 0.5f, 0, 0};
    vr::TrackedDeviceIndex_t rh = sys->GetTrackedDeviceIndexForControllerRole(vr::TrackedControllerRole_RightHand);
    vr::VRControllerState_t cs{};
    if (rh != vr::k_unTrackedDeviceIndexInvalid && sys->GetControllerState(rh, &cs, sizeof cs)) tint[3] = cs.rAxis[1].x;
    QueryPerformanceCounter(&t);
    float time = float(t.QuadPart - t0.QuadPart) / f.QuadPart;
    const auto& hp = poses[vr::k_unTrackedDeviceIndex_Hmd].mDeviceToAbsoluteTracking;
    for (int e = 0; e < 2; e++) {
      vr::HmdMatrix34_t m = mul(hp, eyeToHead[e]);
      EyeCB c{};
      for (int k = 0; k < 3; k++) {
        float* row = k == 0 ? c.row0 : k == 1 ? c.row1 : c.row2;
        row[0] = m.m[k][0];
        row[1] = m.m[k][1];
        row[2] = m.m[k][2];
        c.origin[k] = m.m[k][3];
      }
      c.origin[3] = time;
      memcpy(c.tans, tans[e], sizeof c.tans);
      memcpy(c.tint, tint, sizeof c.tint);
      ctx->UpdateSubresource(cb, 0, nullptr, &c, 0, 0);
      D3D11_VIEWPORT vp{0, 0, (float)w, (float)h, 0, 1};
      ctx->RSSetViewports(1, &vp);
      ctx->OMSetRenderTargets(1, &rtv[e], nullptr);
      ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
      ctx->VSSetShader(vsh, nullptr, 0);
      ctx->PSSetShader(psh, nullptr, 0);
      ctx->PSSetConstantBuffers(0, 1, &cb);
      ctx->Draw(3, 0);
      vr::Texture_t vt{tex[e], vr::TextureType_DirectX, vr::ColorSpace_Gamma};
      vr::EVRCompositorError se = comp->Submit((vr::EVREye)e, &vt);
      if (frames < 2) printf("[test] Submit %d: %d\n", e, se);
    }
    if (++frames % 450 == 0)
      printf("%d Bilder, Kopf %.2f %.2f %.2f\n", frames, hp.m[0][3], hp.m[1][3], hp.m[2][3]);
    fflush(stdout);
  }
}
