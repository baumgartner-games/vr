// bgvr-host — der Mac als Grafikkarte der Quest, nativ (docs/agents/fernrendern.md, „Native App“).
//
//   swift run -c release bgvr-host                       # Prüfraum (Metal), kein Chrome nötig
//   swift run -c release bgvr-host --source=chrome       # Render-Host-Seite in Chrome
//                                                        #   (dazu: npm run renderhost -- --native)
//   swift run -c release bgvr-host --source=window --window=Safari   # ein Fenster, flach
//   swift run -c release bgvr-host --source=gmod         # Garry's Mod rendert beide Augen selbst
//                                                        #   (native/gmod-vr, docs/agents/gmod-vr.md)
//   swift run -c release bgvr-host --list-windows
//
// Optionen: --eye=1024x1024 --fps=90 --mbps=40 --hevc --no-lowlatency --name=Mac --ws-port=47810
//           --chrome-raw (Chrome liefert Rohbilder, der Host kodiert; sonst kodiert Chrome selbst)
import AppKit
import CoreVideo
import Darwin
import Foundation

var args: [String: String] = [:]
for a in CommandLine.arguments.dropFirst() {
  let parts = a.replacingOccurrences(of: "--", with: "").split(separator: "=", maxSplits: 1)
  args[String(parts[0])] = parts.count > 1 ? String(parts[1]) : "true"
}
setvbuf(stdout, nil, _IOLBF, 0)

if args["list-windows"] != nil {
  let done = DispatchSemaphore(value: 0)
  Task {
    try? await WindowSource.list()
    done.signal()
  }
  done.wait()
  exit(0)
}

let eye = (args["eye"] ?? "1024x1024").split(separator: "x").compactMap { Int($0) }
let fps = Double(args["fps"] ?? "90") ?? 90
var encOptions = VideoEncoder.Options()
encOptions.hevc = args["hevc"] != nil
encOptions.mbps = Double(args["mbps"] ?? "40") ?? 40
encOptions.fps = fps
encOptions.lowLatency = args["no-lowlatency"] == nil
let hostName = args["name"] ?? (Host.current().localizedName ?? "Mac")
let sourceKind = args["source"] ?? "test"

let source: FrameSource
switch sourceKind {
case "chrome":
  source = try ChromeSource(port: UInt16(args["ws-port"] ?? "47810") ?? 47810)
case "window":
  // ScreenCaptureKit braucht die Verbindung zum Fensterserver, die sonst erst eine App aufbaut.
  _ = NSApplication.shared
  source = WindowSource(match: args["window"] ?? "", fps: Int(fps), maxWidth: Int(args["max-width"] ?? "2560") ?? 2560)
case "gmod":
  _ = NSApplication.shared
  source = try GmodSource(match: args["window"] ?? "Garry", fps: Int(fps))
default:
  source = try TestSource(eyeWidth: eye.first ?? 1024, eyeHeight: eye.count > 1 ? eye[1] : 1024)
}

/// Laufende Mediane für die Zeile je Sekunde.
final class Window {
  private var values: [Double] = []
  func add(_ v: Double) {
    values.append(v)
    if values.count > 200 { values.removeFirst(values.count - 200) }
  }
  func median() -> Double {
    guard !values.isEmpty else { return 0 }
    return values.sorted()[values.count / 2]
  }
  func reset() { values.removeAll() }
}

final class HostLoop {
  let udp: UdpSocket
  let encoder = VideoEncoder(options: encOptions)
  let queue = DispatchQueue(label: "host", qos: .userInteractive)
  var client: sockaddr_in?
  var clientKey = ""
  var latestPose: PoseIn?
  var frameId: UInt32 = 0
  var encodeNo: Int64 = 0
  var lastRenderNs: UInt64 = 0
  /// Nur mit `--fps` unter der Bildrate der Brille wird gedrosselt.
  let minInterval = fps < 90 ? UInt64(1e9 / fps * 0.9) : 0
  var lastKeyRequest: UInt64 = 0
  // Zahlen
  var poses = 0, rendered = 0, sent = 0, skipped = 0, bytes = 0, keys = 0
  let renderMs = Window(), encodeMs = Window(), waitMs = Window()

  init() throws {
    udp = try UdpSocket(port: Wire.port)
  }

  func run() throws {
    try source.start { [weak self] frame in self?.queue.async { self?.onFrame(frame) } }
    udp.startReceiving { [weak self] data, from in self?.queue.async { self?.onPacket(data, from) } }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + 1, repeating: 1)
    timer.setEventHandler { [weak self] in self?.report() }
    timer.resume()
    print("[host] \(hostName): Quelle \(source.name), UDP \(Wire.port), wartet auf die Quest")
    withExtendedLifetime(timer) { dispatchMain() }
  }

  func onPacket(_ data: Data, _ from: sockaddr_in) {
    guard let (kind, flags, r) = parseHeader(data) else { return }
    switch kind {
    case .discover:
      var w = ByteWriter(kind: .announce)
      let (sw, sh) = source.size
      w.u16(UInt16(sw))
      w.u16(UInt16(sh))
      w.u8(source.flat ? 1 : 0)
      w.data.append(hostName.data(using: .utf8)!.prefix(64))
      udp.send(w.data, to: from)
    case .pose:
      guard var pose = parsePose(r, flags: flags) else { return }
      pose.macRxNs = monoNs()
      let key = describe(from)
      if key != clientKey {
        clientKey = key
        client = from
        encoder.requestKey()
        print("[host] Quest verbunden: \(key)")
      }
      poses += 1
      latestPose = pose
      if pose.wantKey { requestKey() }
      source.onPose(pose, raw: data)
      guard source.poseDriven else { return }
      if source.busy || encoder.inFlight > 0 || pose.macRxNs - lastRenderNs < minInterval {
        // Nicht stauen: Die neueste Pose wartet, bis Quelle und Encoder frei sind, ältere verfallen.
        if pendingPose != nil { skipped += 1 }
        pendingPose = pose
        return
      }
      renderNow(pose)
    case .keyRequest:
      requestKey()
    case .ping:
      var rr = r
      let t = rr.i64()
      var w = ByteWriter(kind: .pong)
      w.i64(t)
      w.i64(Int64(monoNs()))
      udp.send(w.data, to: from)
    case .stats:
      let text = String(decoding: data.dropFirst(8), as: UTF8.self)
      print("[quest] \(text)")
    default:
      break
    }
  }

  var pendingPose: PoseIn?

  func renderNow(_ pose: PoseIn) {
    pendingPose = nil
    lastRenderNs = monoNs()
    source.render(pose)
  }

  /// Nach jedem gesendeten Bild: Wartet eine Pose, ist jetzt Platz für sie.
  func renderPending() {
    guard let pose = pendingPose, source.poseDriven, !source.busy, encoder.inFlight == 0 else { return }
    // Älter als ein Bild der Brille? Dann kommt ohnehin gleich die nächste.
    if monoNs() - pose.macRxNs > 12_000_000 {
      pendingPose = nil
      skipped += 1
      return
    }
    renderNow(pose)
  }

  func requestKey() {
    let now = monoNs()
    guard now - lastKeyRequest > 100_000_000 else { return }
    lastKeyRequest = now
    keys += 1
    encoder.requestKey()
    (source as? ChromeSource)?.requestKey()
    if !source.poseDriven { resendWindowFrame() }
  }

  /// Letztes Fensterbild: ScreenCaptureKit liefert nur, wenn sich etwas ändert — ruht das Spiel,
  /// käme nach einem Verlust nie wieder ein Schlüsselbild. Darum wird es bei Bedarf neu kodiert.
  var lastWindowFrame: SourceFrame?

  func resendWindowFrame() {
    guard var frame = lastWindowFrame, client != nil else { return }
    let now = monoNs()
    frame.renderStartNs = now
    frame.readyNs = now
    onFrame(frame)
  }

  func onFrame(_ frame: SourceFrame) {
    if !source.poseDriven, frame.pixels != nil { lastWindowFrame = frame }
    guard client != nil else { return }
    rendered += 1
    let pose = frame.pose ?? latestPose
    // Fenster rendern nicht nach Pose: dort gibt es kein „Pose da → Rendern“.
    let waitUs = frame.pose.map { UInt32(clamping: (Int64(frame.renderStartNs) - Int64($0.macRxNs)) / 1000) } ?? 0
    var meta = FrameMeta()
    meta.poseSeq = pose?.seq ?? 0
    meta.questSendNs = pose?.questSendNs ?? 0
    meta.macRxNs = pose?.macRxNs ?? 0
    meta.waitUs = waitUs
    meta.renderUs = UInt32((frame.readyNs - frame.renderStartNs) / 1000) &- frame.externalEncodeUs
    meta.eyes = frame.eyes
    meta.flags = frame.flags
    renderMs.add(Double(meta.renderUs) / 1000)
    waitMs.add(Double(waitUs) / 1000)
    if let data = frame.encoded {
      meta.encodeUs = frame.externalEncodeUs
      encodeMs.add(Double(meta.encodeUs) / 1000)
      if frame.encodedKey { meta.flags.insert(.key) }
      let (w, h) = source.size
      meta.width = UInt16(w)
      meta.height = UInt16(h)
      send(data, meta: meta)
    } else if let pb = frame.pixels {
      meta.width = UInt16(CVPixelBufferGetWidth(pb))
      meta.height = UInt16(CVPixelBufferGetHeight(pb))
      if encOptions.hevc { meta.flags.insert(.hevc) }
      let start = monoNs()
      encodeNo += 1
      encoder.encode(pb, frameNo: encodeNo) { [weak self] data, key in
        guard let self else { return }
        let end = monoNs()
        self.queue.async {
          var m = meta
          m.encodeUs = UInt32((end - start) / 1000)
          self.encodeMs.add(Double(m.encodeUs) / 1000)
          if key { m.flags.insert(.key) }
          self.send(data, meta: m)
        }
      }
    }
  }

  func send(_ data: Data, meta m: FrameMeta) {
    guard let client else { return }
    var meta = m
    frameId &+= 1
    meta.frameId = frameId
    let total = meta.macRxNs > 0 ? UInt32(clamping: (monoNs() - meta.macRxNs) / 1000) : 0
    for packet in packVideo(data, meta: meta, macTotalUs: total) { udp.send(packet, to: client) }
    sent += 1
    bytes += data.count
    renderPending()
  }

  func report() {
    // Ruhendes Fenster: einmal je Sekunde das letzte Bild, damit eine neue Brille etwas sieht.
    if !source.poseDriven, let last = lastWindowFrame, monoNs() - last.readyNs > 1_000_000_000 { resendWindowFrame() }
    defer {
      poses = 0; rendered = 0; sent = 0; skipped = 0; bytes = 0; keys = 0
    }
    guard client != nil else { return }
    if let gmod = source as? GmodSource {
      let (unreadable, unknown, repeated) = gmod.takeCounters()
      if unreadable + unknown > 0 || repeated > 0 {
        print("[host] gmod: Streifen unlesbar \(unreadable), Pose unbekannt \(unknown), gleiche Pose wie zuvor \(repeated)")
      }
    }
    print(
      String(
        format: "[host] Posen %d, gerendert %d, gesendet %d, ausgelassen %d, Schlüssel %d, %.1f Mbit/s | warten %.1f ms, rendern %.1f ms, kodieren %.1f ms",
        poses, rendered, sent, skipped, keys, Double(bytes * 8) / 1e6, waitMs.median(), renderMs.median(),
        encodeMs.median()))
  }
}

extension ChromeSource {
  func requestKey() { sendControl(["t": "key"]) }
}

let loop = try HostLoop()
try loop.run()
