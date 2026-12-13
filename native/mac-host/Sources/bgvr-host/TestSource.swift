// Bildquelle „test“: ein Prüfraum, per Metal-Compute je Pixel gerechnet, mit genau den Augen
// (Pose + asymmetrisches Sichtfeld), die die Quest geschickt hat. Braucht kein Chrome und
// zeigt, was die Kette allein kostet. Boden mit 1-m-Schachbrett, vier farbige Wände,
// Kugeln auf Augenhöhe, eine Kugel kreist (sichtbar, ob Bilder nachkommen).
import CoreVideo
import Foundation
import Metal

private let shader = """
#include <metal_stdlib>
using namespace metal;

struct Eye { float4 pos; float4 rot; float4 tan; };   // tan: left, right, up, down
struct Params { Eye eye[2]; float time; uint width; uint height; };

float3 qrot(float4 q, float3 v) {
  float3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

float sphere(float3 o, float3 d, float3 c, float r) {
  float3 oc = o - c;
  float b = dot(oc, d);
  float h = b * b - (dot(oc, oc) - r * r);
  if (h < 0.0) return 1e9;
  float t = -b - sqrt(h);
  return t > 0.0 ? t : 1e9;
}

kernel void room(texture2d<float, access::write> out [[texture(0)]],
                 constant Params& p [[buffer(0)]],
                 uint2 gid [[thread_position_in_grid]]) {
  if (gid.x >= p.width || gid.y >= p.height) return;
  uint half_w = p.width / 2;
  uint e = gid.x < half_w ? 0 : 1;
  Eye eye = p.eye[e];
  float u = (float(gid.x - e * half_w) + 0.5) / float(half_w);
  float v = (float(gid.y) + 0.5) / float(p.height);
  float tx = mix(eye.tan.x, eye.tan.y, u);
  float ty = mix(eye.tan.z, eye.tan.w, v);
  float3 d = normalize(qrot(eye.rot, normalize(float3(tx, ty, -1.0))));
  float3 o = eye.pos.xyz;

  float3 col = mix(float3(0.55, 0.7, 0.9), float3(0.15, 0.2, 0.35), clamp(d.y, 0.0, 1.0));
  float best = 1e9;
  // Raum 10 × 3 × 10 m
  if (d.y < 0.0) {
    float t = -o.y / d.y;
    if (t < best) {
      best = t;
      float3 h = o + d * t;
      float2 c = floor(h.xz);
      float k = fmod(abs(c.x + c.y), 2.0);
      col = mix(float3(0.25), float3(0.75), k);
      float2 f = abs(fract(h.xz) - 0.5);
      if (max(f.x, f.y) > 0.49) col = float3(0.1);
      if (length(h.xz) < 0.15) col = float3(1, 0.2, 0.2);
    }
  }
  if (d.y > 0.0) {
    float t = (3.0 - o.y) / d.y;
    if (t < best) { best = t; col = float3(0.35, 0.35, 0.4); }
  }
  float3 wallCol[4] = { float3(0.8,0.3,0.3), float3(0.3,0.7,0.3), float3(0.3,0.4,0.85), float3(0.85,0.75,0.3) };
  for (int i = 0; i < 4; i++) {
    float axis = (i < 2) ? d.x : d.z;
    float pos = (i < 2) ? o.x : o.z;
    float wall = (i % 2 == 0) ? 5.0 : -5.0;
    if (abs(axis) < 1e-5) continue;
    float t = (wall - pos) / axis;
    if (t > 0.0 && t < best) {
      float3 h = o + d * t;
      if (h.y > 0.0 && h.y < 3.0) {
        best = t;
        float along = (i < 2) ? h.z : h.x;
        float2 g = abs(fract(float2(along, h.y) * 2.0) - 0.5);
        col = wallCol[i] * ((max(g.x, g.y) > 0.46) ? 0.4 : 1.0);
      }
    }
  }
  float3 centers[5] = { float3(0, 1.5, -2), float3(1.2, 1.2, -3), float3(-1.4, 1.1, -2.5),
                        float3(0, 1.6, 2.5), float3(2.5 * cos(p.time), 1.4, 2.5 * sin(p.time)) };
  float3 colors[5] = { float3(1,1,1), float3(1,0.5,0.1), float3(0.2,0.9,0.9), float3(0.9,0.2,0.9), float3(1,1,0.2) };
  for (int i = 0; i < 5; i++) {
    float t = sphere(o, d, centers[i], i == 4 ? 0.2 : 0.3);
    if (t < best) {
      best = t;
      float3 n = normalize(o + d * t - centers[i]);
      col = colors[i] * (0.35 + 0.65 * max(0.0, dot(n, normalize(float3(0.4, 0.8, 0.3)))));
    }
  }
  out.write(float4(col, 1.0), gid);
}
"""

final class TestSource: FrameSource {
  let name = "Prüfraum (Metal)"
  let poseDriven = true
  private(set) var busy = false
  let size: (Int, Int)
  private let device: MTLDevice
  private let queue: MTLCommandQueue
  private let pipeline: MTLComputePipelineState
  private var cache: CVMetalTextureCache?
  private let pool: CVPixelBufferPool
  private var deliver: ((SourceFrame) -> Void)?
  private let started = monoNs()

  init(eyeWidth: Int, eyeHeight: Int) throws {
    size = (eyeWidth * 2, eyeHeight)
    guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue() else {
      throw NSError(domain: "metal", code: 1)
    }
    self.device = device
    self.queue = queue
    let library = try device.makeLibrary(source: shader, options: nil)
    pipeline = try device.makeComputePipelineState(function: library.makeFunction(name: "room")!)
    CVMetalTextureCacheCreate(nil, nil, device, nil, &cache)
    guard let pool = makePool(width: size.0, height: size.1) else { throw NSError(domain: "pool", code: 1) }
    self.pool = pool
  }

  func start(deliver: @escaping (SourceFrame) -> Void) throws { self.deliver = deliver }

  func render(_ pose: PoseIn) {
    guard !busy, let cache else { return }
    let begin = monoNs()
    var pb: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
    guard let pb else { return }
    var tex: CVMetalTexture?
    CVMetalTextureCacheCreateTextureFromImage(nil, cache, pb, nil, .bgra8Unorm, size.0, size.1, 0, &tex)
    guard let tex, let texture = CVMetalTextureGetTexture(tex) else { return }
    busy = true
    var params = [Float](repeating: 0, count: 2 * 12 + 4)
    for e in 0..<2 {
      let eye = pose.eyes[e]
      let base = e * 12
      params[base + 0] = eye.pose[0]
      params[base + 1] = eye.pose[1]
      params[base + 2] = eye.pose[2]
      params[base + 4] = eye.pose[3]
      params[base + 5] = eye.pose[4]
      params[base + 6] = eye.pose[5]
      params[base + 7] = eye.pose[6]
      params[base + 8] = tanf(eye.fov[0])
      params[base + 9] = tanf(eye.fov[1])
      params[base + 10] = tanf(eye.fov[2])
      params[base + 11] = tanf(eye.fov[3])
    }
    params[24] = Float(Double(begin - started) / 1e9)
    params[25] = Float(bitPattern: UInt32(size.0))
    params[26] = Float(bitPattern: UInt32(size.1))
    guard let cmd = queue.makeCommandBuffer(), let enc = cmd.makeComputeCommandEncoder() else {
      busy = false
      return
    }
    enc.setComputePipelineState(pipeline)
    enc.setTexture(texture, index: 0)
    enc.setBytes(params, length: params.count * 4, index: 0)
    let tg = MTLSize(width: 16, height: 16, depth: 1)
    enc.dispatchThreads(MTLSize(width: size.0, height: size.1, depth: 1), threadsPerThreadgroup: tg)
    enc.endEncoding()
    let eyes = pose.eyes
    cmd.addCompletedHandler { [weak self] _ in
      guard let self else { return }
      _ = tex  // bis hier festhalten
      self.busy = false
      self.deliver?(
        SourceFrame(pixels: pb, pose: pose, eyes: eyes, renderStartNs: begin, readyNs: monoNs()))
    }
    cmd.commit()
  }
}
