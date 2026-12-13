// Bildquelle „gmod“: Garry's Mod rendert selbst beide Augen nebeneinander ins Fenster
// (native/gmod-vr, docs/agents/gmod-vr.md). Der Host
//   1. reicht jede Pose der Quest unverändert an das Spiel weiter (UDP 127.0.0.1:47801, das
//      binäre Modul gmcl_bgvr liest sie),
//   2. nimmt das Fenster per ScreenCaptureKit auf (wie --source=window),
//   3. liest oben links den Streifen, den das Spiel mit der Posennummer dazuzeichnet, und gibt
//      der Quest die Augen dieser Pose mit — so reicht die Quest-App das Bild mit genau der Pose,
//      mit der gerendert wurde, an den Compositor.
// Das Sichtfeld ist symmetrisch und wird auf beiden Seiten gleich gerechnet (hier und in bgvr.lua).
import CoreVideo
import Darwin
import Foundation

final class GmodSource: FrameSource {
  let name: String
  let poseDriven = false
  let flat = false
  let busy = false
  var size: (Int, Int) { window.size }
  private let window: WindowSource
  private let toGame: UdpSocket
  private var gameAddr = sockaddr_in()
  private var poses: [UInt16: PoseIn] = [:]
  private let lock = NSLock()
  private var deliver: ((SourceFrame) -> Void)?
  // Zahlen
  private(set) var unreadable = 0, unknownPose = 0, repeated = 0
  private var lastSeq: UInt16?

  static let blockWidth = 8

  init(match: String, fps: Int) throws {
    window = WindowSource(match: match, fps: fps, maxWidth: 8192)
    window.keepSearching = true
    window.pointsOnly = true
    name = "Garry's Mod (Fenster „\(match)“, Posenstreifen)"
    toGame = try UdpSocket(port: 47802)
    gameAddr.sin_family = sa_family_t(AF_INET)
    gameAddr.sin_port = UInt16(47801).bigEndian
    gameAddr.sin_addr.s_addr = inet_addr("127.0.0.1")
  }

  func start(deliver: @escaping (SourceFrame) -> Void) throws {
    self.deliver = deliver
    toGame.startReceiving { data, _ in
      print("[gmod] \(String(decoding: data, as: UTF8.self))")
    }
    try window.start { [weak self] frame in self?.onWindowFrame(frame) }
    // Spiel neu gestartet oder Karte gewechselt → Fenster neu suchen, wenn nichts mehr kommt.
    let timer = DispatchSource.makeTimerSource(queue: .global())
    timer.schedule(deadline: .now() + 3, repeating: 3)
    timer.setEventHandler { [weak self] in
      guard let self else { return }
      if monoNs() - self.lastFrameNs > 3_000_000_000 { self.window.reopen() }
    }
    timer.resume()
    watchdog = timer
  }

  func stop() {
    watchdog?.cancel()
    watchdog = nil
    deliver = nil
    window.stop()
    toGame.close()
  }

  private var watchdog: DispatchSourceTimer?
  private var lastFrameNs: UInt64 = 0

  func render(_ pose: PoseIn) {}

  /// Jede Pose sofort ans Spiel; für die Zuordnung der Bilder aufheben.
  func onPose(_ pose: PoseIn, raw: Data) {
    toGame.send(raw, to: gameAddr)
    lock.lock()
    poses[UInt16(truncatingIfNeeded: pose.seq)] = pose
    if poses.count > 600 {
      let keep = pose.seq
      poses = poses.filter { keep &- UInt32($0.value.seq) < 300 }
    }
    lock.unlock()
  }

  private func onWindowFrame(_ frame: SourceFrame) {
    guard let pb = frame.pixels else { return }
    lastFrameNs = monoNs()
    guard let seq = GmodSource.readStrip(pb) else {
      unreadable += 1
      return
    }
    if seq == lastSeq {
      repeated += 1
    }
    lastSeq = seq
    lock.lock()
    let pose = poses[seq]
    lock.unlock()
    guard let pose else {
      unknownPose += 1
      return
    }
    let w = CVPixelBufferGetWidth(pb)
    let h = CVPixelBufferGetHeight(pb)
    var out = frame
    out.flags = []
    out.pose = pose
    out.eyes = GmodSource.eyes(for: pose, width: w, height: h)
    // „Rendern“ heißt hier: Pose da → Bild des Spiels aufgenommen (Spiel + Bildschirmtakt + Aufnahme).
    out.renderStartNs = pose.macRxNs
    deliver?(out)
  }

  /// Augen, mit denen das Spiel gerechnet hat: Orte und Drehung der Quest, Sichtfeld symmetrisch.
  static func eyes(for pose: PoseIn, width: Int, height: Int) -> [EyeView] {
    var tx: Float = 0, ty: Float = 0
    for e in pose.eyes {
      tx = max(tx, tanf(-e.fov[0]), tanf(e.fov[1]))
      ty = max(ty, tanf(e.fov[2]), tanf(-e.fov[3]))
    }
    let aspect = Float(width / 2) / Float(max(1, height))
    ty = max(ty, tx / aspect)
    tx = ty * aspect
    let ax = atanf(tx), ay = atanf(ty)
    return pose.eyes.map { EyeView(pose: $0.pose, fov: [-ax, ax, ay, -ay]) }
  }

  /// Streifen oben links: Weiß, Schwarz, dann 32 Blöcke (Bit 0 zuerst): Posennummer (16 Bit) und
  /// ihr Komplement (16 Bit) zur Prüfung. Jeder Block 8 × 4 Pixel.
  static func readStrip(_ pb: CVPixelBuffer) -> UInt16? {
    CVPixelBufferLockBaseAddress(pb, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(pb), CVPixelBufferGetWidth(pb) >= 34 * blockWidth,
      CVPixelBufferGetHeight(pb) >= 4
    else { return nil }
    let row = base.advanced(by: CVPixelBufferGetBytesPerRow(pb) * 2).assumingMemoryBound(to: UInt8.self)
    func bit(_ i: Int) -> Bool {
      let x = i * blockWidth + blockWidth / 2
      let g = Int(row[x * 4 + 1])
      return g > 127
    }
    guard bit(0), !bit(1) else { return nil }
    var v: UInt32 = 0
    for i in 0..<32 where bit(i + 2) { v |= 1 << UInt32(i) }
    let seq = UInt16(v & 0xffff)
    guard UInt16(v >> 16) == ~seq else { return nil }
    return seq
  }

  func takeCounters() -> (Int, Int, Int) {
    defer { unreadable = 0; unknownPose = 0; repeated = 0 }
    return (unreadable, unknownPose, repeated)
  }
}
