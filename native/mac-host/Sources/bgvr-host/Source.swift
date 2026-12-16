// Bildquellen: austauschbar. Eine Quelle bekommt Posen (oder nicht) und liefert Bilder —
// roh (CVPixelBuffer, kodiert der Host mit VideoToolbox) oder schon kodiert.
import CoreVideo
import Foundation

struct SourceFrame {
  /// Rohes Bild, das der Host kodiert …
  var pixels: CVPixelBuffer?
  /// … oder schon kodiertes Annex B (Chrome kodiert selbst), mit Schlüsselbild-Flag.
  var encoded: Data?
  var encodedKey = false
  /// Die Pose, mit der gerechnet wurde (nil bei Fenstern, die nicht nach Pose rendern).
  var pose: PoseIn?
  /// Wo die Augen beim Rendern standen und wie weit sie sahen — kommt so in die Projektionsebene.
  var eyes: [EyeView]
  var renderStartNs: UInt64
  var readyNs: UInt64
  /// Kodieren außerhalb des Hosts (Chrome), in µs.
  var externalEncodeUs: UInt32 = 0
  var flags: Wire.VideoFlags = []
}

protocol FrameSource: AnyObject {
  var name: String { get }
  /// Rendert auf Anfrage einer Pose (VR) — sonst liefert die Quelle im eigenen Takt (Fenster).
  var poseDriven: Bool { get }
  /// Sitzt noch am vorigen Bild?
  var busy: Bool { get }
  /// Bildgröße (beide Augen nebeneinander bzw. das Fenster), 0 solange unbekannt.
  var size: (Int, Int) { get }
  /// Bilder ohne Pose (flacher Bildschirm in der Quest)? Vorgabe: wer nicht nach Pose rendert.
  var flat: Bool { get }
  func start(deliver: @escaping (SourceFrame) -> Void) throws
  func render(_ pose: PoseIn)
  /// Jede ankommende Pose, auch wenn die Quelle nicht auf Anfrage rendert (Garry's Mod liest sie selbst).
  func onPose(_ pose: PoseIn, raw: Data)
  /// Aufhören (Spiel gewechselt, zurück im Menü): Aufnahme beenden, Sockets schließen.
  func stop()
}

extension FrameSource {
  var flat: Bool { !poseDriven }
  func onPose(_ pose: PoseIn, raw: Data) {}
  func stop() {}
}

/// Pixelpuffer, die VideoToolbox und Metal ohne Kopie teilen.
func makePool(width: Int, height: Int, format: OSType = kCVPixelFormatType_32BGRA) -> CVPixelBufferPool? {
  let attrs: [CFString: Any] = [
    kCVPixelBufferPixelFormatTypeKey: format,
    kCVPixelBufferWidthKey: width,
    kCVPixelBufferHeightKey: height,
    kCVPixelBufferIOSurfacePropertiesKey: [:] as [CFString: Any],
    kCVPixelBufferMetalCompatibilityKey: true,
  ]
  var pool: CVPixelBufferPool?
  CVPixelBufferPoolCreate(nil, [kCVPixelBufferPoolMinimumBufferCountKey: 4] as CFDictionary, attrs as CFDictionary, &pool)
  return pool
}

/// Augen aus Kopf + Augenabstand bei symmetrischem Sichtfeld (so rechnet IWER in Chrome).
func symmetricEyes(head: Pose7, ipd: Float, fovY: Float, aspect: Float) -> [EyeView] {
  let q = (head[3], head[4], head[5], head[6])
  let t = tanf(fovY / 2)
  let tx = t * aspect
  let fovX = atanf(tx)
  let fovYh = fovY / 2
  return [-ipd / 2, ipd / 2].map { dx in
    let offset = rotate(q, (dx, 0, 0))
    return EyeView(
      pose: [head[0] + offset.0, head[1] + offset.1, head[2] + offset.2, q.0, q.1, q.2, q.3],
      fov: [-fovX, fovX, fovYh, -fovYh])
  }
}

func rotate(_ q: (Float, Float, Float, Float), _ v: (Float, Float, Float)) -> (Float, Float, Float) {
  let (x, y, z, w) = q
  // t = 2 * cross(q.xyz, v); v' = v + w*t + cross(q.xyz, t)
  let tx = 2 * (y * v.2 - z * v.1)
  let ty = 2 * (z * v.0 - x * v.2)
  let tz = 2 * (x * v.1 - y * v.0)
  return (
    v.0 + w * tx + (y * tz - z * ty),
    v.1 + w * ty + (z * tx - x * tz),
    v.2 + w * tz + (x * ty - y * tx)
  )
}
