// bgvr-host — der Mac als Grafikkarte der Quest, nativ (docs/agents/fernrendern.md, „Native App“).
//
//   swift run -c release bgvr-host                       # Prüfraum (Metal), kein Chrome nötig
//   swift run -c release bgvr-host --source=chrome       # Render-Host-Seite in Chrome
//                                                        #   (dazu: npm run renderhost -- --native)
//   swift run -c release bgvr-host --source=window --window=Safari   # ein Fenster, flach
//   swift run -c release bgvr-host --source=gmod         # Garry's Mod rendert beide Augen selbst
//                                                        #   (native/gmod-vr, docs/agents/gmod-vr.md)
//   swift run -c release bgvr-host --list-windows
//   swift run -c release bgvr-host --menue               # Spiele-Menü: die Quest wählt, der Host startet
//                                                        #   (spiele.json, docs/agents/spielemenue.md)
//
// Optionen: --eye=1024x1024 --fps=90 --mbps=40 --quality=0.9 --hevc --no-lowlatency --name=Mac --ws-port=47810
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
encOptions.quality = args["quality"].flatMap(Double.init)
encOptions.cbr = args["cbr"] != nil
encOptions.maxMbps = args["max-mbps"].flatMap(Double.init)
encOptions.minQP = args["min-qp"].flatMap(Int.init)
encOptions.maxQP = args["max-qp"].flatMap(Int.init)
encOptions.vbr = args["vbr"] != nil
encOptions.noAQ = args["no-aq"] != nil
encOptions.fps = fps
encOptions.lowLatency = args["no-lowlatency"] == nil
let hostName = args["name"] ?? (Host.current().localizedName ?? "Mac")
let maxWidth = Int(args["max-width"] ?? "2560") ?? 2560

/// Spiele-Menü: kein fester Quelle, die Quest wählt ein Profil.
let menuMode = args["menue"] != nil || args["spiele"] != nil
// ScreenCaptureKit und NSWorkspace brauchen die Verbindung zum Fensterserver, die sonst erst eine App aufbaut.
_ = NSApplication.shared
NSApplication.shared.setActivationPolicy(.prohibited)

func makeSource(kind: String, window: String?, fps sourceFps: Int, keepSearching: Bool = false) throws -> FrameSource {
  switch kind {
  case "chrome":
    return try ChromeSource(port: UInt16(args["ws-port"] ?? "47810") ?? 47810)
  case "window", "display":
    let w = WindowSource(match: window ?? "", fps: sourceFps, maxWidth: maxWidth, display: kind == "display")
    w.keepSearching = keepSearching
    return w
  case "gmod":
    return try GmodSource(match: window ?? "Garry", fps: sourceFps)
  default:
    return try TestSource(eyeWidth: eye.first ?? 1024, eyeHeight: eye.count > 1 ? eye[1] : 1024)
  }
}

var profiles: Profiles?
if menuMode {
  guard let path = args["spiele"].flatMap({ $0 == "true" ? nil : $0 }) ?? Profiles.defaultPath() else {
    print("[host] spiele.json nicht gefunden (--spiele=<Pfad>)")
    exit(1)
  }
  profiles = try Profiles(path: path, repo: args["repo"])
  print("[host] Spiele-Menü aus \(path): \(profiles!.available().map(\.titel).joined(separator: ", "))")
}
let initialSource: FrameSource? = menuMode ? nil : try makeSource(kind: args["source"] ?? "test", window: args["window"], fps: Int(fps))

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
  /// Die Bildquelle — im Spiele-Menü wechselt sie mit dem Spiel, nil = nichts läuft.
  var source: FrameSource?
  var client: sockaddr_in?
  var clientKey = ""
  var latestPose: PoseIn?
  var lastPoseNs: UInt64 = 0
  // Startwert aus der Uhr (ms): nach einem Neustart des Hosts sind die Nummern größer als alle
  // vorigen — die Quest-App verwirft sonst jedes Bild als „älter als das zuletzt gezeigte“.
  var frameId = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000))
  var encodeNo: Int64 = 0
  var lastRenderNs: UInt64 = 0
  /// Nur mit `--fps` unter der Bildrate der Brille wird gedrosselt.
  let minInterval = fps < 90 ? UInt64(1e9 / fps * 0.9) : 0
  var lastKeyRequest: UInt64 = 0
  // Zahlen
  var poses = 0, rendered = 0, sent = 0, skipped = 0, bytes = 0, keys = 0
  let renderMs = Window(), encodeMs = Window(), waitMs = Window()

  // Spiele-Menü
  let runner: GameRunner?
  var active: GameProfile?
  var activeSince: UInt64 = 0
  var lastSentNs: UInt64 = 0
  var input: InputMapper?
  var lastMenuText = ""
  /// Systemton an die Quest, solange eine verbunden ist (`--kein-ton` schaltet ab).
  var audio: AudioCapture?
  private let audioLock = NSLock()
  private var audioTarget: sockaddr_in?
  /// So lange ohne Pose (Brille ab, App zu) → Spiel beenden, Host ruht.
  let idleStopNs: UInt64 = 300_000_000_000

  init(source: FrameSource?) throws {
    self.source = source
    udp = try UdpSocket(port: Wire.port)
    runner = profiles.map { GameRunner(profiles: $0) }
    if args["kein-ton"] == nil {
      audio = AudioCapture { [weak self] data in
        guard let self else { return }
        self.audioLock.lock()
        let to = self.audioTarget
        self.audioLock.unlock()
        if let to { self.udp.send(data, to: to) }
      }
    }
  }

  /// Ton an, solange eine Quest Posen schickt; sonst aus.
  func updateAudio() {
    guard let audio else { return }
    let live = client != nil && lastPoseNs > 0 && monoNs() - lastPoseNs < 3_000_000_000
    audioLock.lock()
    audioTarget = live ? client : nil
    audioLock.unlock()
    if live { audio.start() } else { audio.stop() }
  }

  func run() throws {
    try source?.start { [weak self] frame in self?.queue.async { self?.onFrame(frame) } }
    udp.startReceiving { [weak self] data, from in self?.queue.async { self?.onPacket(data, from) } }
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(deadline: .now() + 1, repeating: 1)
    timer.setEventHandler { [weak self] in self?.report() }
    timer.resume()
    if let runner {
      // Ist das Spiel vorne? NSWorkspace auf dem Hauptthread.
      let front = DispatchSource.makeTimerSource(queue: .main)
      front.schedule(deadline: .now() + 1, repeating: .milliseconds(250))
      front.setEventHandler { [weak self] in runner.refreshFront(self?.active) }
      front.resume()
      frontTimer = front
      if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
      if !InputMapper.trusted { InputMapper.askForPermission() }
      print("[host] \(hostName): Spiele-Menü, UDP \(Wire.port), wartet auf die Quest")
      print("[host] Rechte: Bildschirmaufnahme \(CGPreflightScreenCaptureAccess() ? "ja" : "FEHLT"), Bedienungshilfen \(InputMapper.trusted ? "ja" : "FEHLT")")
    } else {
      print("[host] \(hostName): Quelle \(source?.name ?? "-"), UDP \(Wire.port), wartet auf die Quest")
    }
    // Hauptlauf mit RunLoop (nicht dispatchMain): NSWorkspace erfährt nur so, welches Programm vorne ist.
    withExtendedLifetime(timer) { RunLoop.main.run() }
  }

  var frontTimer: DispatchSourceTimer?

  func onPacket(_ data: Data, _ from: sockaddr_in) {
    guard let (kind, flags, r) = parseHeader(data) else { return }
    switch kind {
    case .discover:
      var w = ByteWriter(kind: .announce)
      let (sw, sh) = source?.size ?? (0, 0)
      w.u16(UInt16(sw))
      w.u16(UInt16(sh))
      w.u8(source?.flat ?? true ? 1 : 0)
      w.data.append(hostName.data(using: .utf8)!.prefix(64))
      udp.send(w.data, to: from)
    case .pose:
      guard var pose = parsePose(r, flags: flags) else { return }
      pose.macRxNs = monoNs()
      lastPoseNs = pose.macRxNs
      let key = describe(from)
      if key != clientKey {
        clientKey = key
        client = from
        encoder.requestKey()
        print("[host] Quest verbunden: \(key)")
        let deg = { (r: Float) in String(format: "%.1f", r * 180 / .pi) }
        for (i, e) in pose.eyes.enumerated() where e.fov.count == 4 {
          print("[host] Auge \(i == 0 ? "links" : "rechts"): Sichtfeld links \(deg(e.fov[0]))° rechts \(deg(e.fov[1]))° oben \(deg(e.fov[2]))° unten \(deg(e.fov[3]))°")
        }
        sendMenu(force: true)
      }
      poses += 1
      latestPose = pose
      input?.onPose(pose)
      if pose.wantKey { requestKey() }
      guard let source else { return }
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
    case .select:
      let id = String(decoding: data.dropFirst(8), as: UTF8.self)
      select(id)
    default:
      break
    }
  }

  // MARK: - Spiele-Menü

  /// Die Quest hat gewählt (leer = zurück ins Menü).
  func select(_ id: String) {
    guard let runner, let profiles else { return }
    if id == (active?.id ?? "") { return }
    let previous = active
    let next = id.isEmpty ? nil : profiles.available().first { $0.id == id }
    if !id.isEmpty && next == nil {
      print("[host] unbekanntes oder nicht installiertes Spiel: \(id)")
      return
    }
    print("[host] gewählt: \(next?.titel ?? "Menü")")
    // Gleicher Prozess, nur umschalten (Karte): Quelle und Eingabe bleiben.
    let keepSource = next != nil && previous?.prozess != nil && previous?.prozess == next?.prozess
      && next?.umschalten != nil && previous?.quelle == next?.quelle
    if !keepSource {
      stopSource()
    }
    active = next
    activeSince = monoNs()
    lastSentNs = 0
    contentSeen = false
    if let next {
      runner.start(next, previous: previous) { _ in }
      if !keepSource { startSource(for: next) }
    } else if let previous {
      runner.stop(previous)
    }
    sendMenu(force: true)
  }

  func startSource(for p: GameProfile) {
    do {
      let s = try makeSource(kind: p.quelle, window: p.fenster, fps: p.fps ?? 60, keepSearching: true)
      source = s
      try s.start { [weak self] frame in self?.queue.async { self?.onFrame(frame) } }
    } catch {
      print("[host] Quelle \(p.quelle) geht nicht: \(error)")
      source = nil
    }
    if let profile = profiles?.input(for: p), let runner {
      let window = source as? WindowSource
      let mapper = InputMapper(profile: profile, isGameFront: { runner.gameFront }, screenRect: { window?.screenRect })
      mapper.start()
      input = mapper
    }
    encoder.requestKey()
  }

  func stopSource() {
    sourceGeneration += 1
    input?.stop()
    input = nil
    source?.stop()
    source = nil
    lastWindowFrame = nil
    pendingPose = nil
    encoder.reset()
  }

  /// Das neue Spiel hat schon etwas anderes als Schwarz gezeigt. Erst dann meldet der Host
  /// „läuft“, und die Quest verlässt die Warte-Lounge (ein VR-Fenster ist beim Laden lange schwarz).
  var contentSeen = false

  /// Was gerade läuft, in Worten für die Quest.
  func activeStatus() -> String {
    guard let active else { return "" }
    let now = monoNs()
    if lastSentNs > 0 && now - lastSentNs < 2_000_000_000 && !contentSeen {
      return "lädt … \(Int((now - activeSince) / 1_000_000_000)) s"
    }
    if lastSentNs > 0 && now - lastSentNs < 2_000_000_000 {
      if input != nil && !InputMapper.trusted { return "läuft, Eingaben fehlen (Bedienungshilfen am Mac)" }
      return "läuft"
    }
    if !CGPreflightScreenCaptureAccess() { return "Bildschirmaufnahme am Mac nicht erlaubt" }
    let secs = Int((now - activeSince) / 1_000_000_000)
    if secs > 90, let proc = active.prozess, !GameRunner.running(proc) {
      return "Spiel läuft nicht (am Mac nachsehen: Dialog von Steam?)"
    }
    return "startet … \(secs) s"
  }

  /// Menü und Zustand an die Quest: Zeilen mit Tabs (protocol.h, `kMenu`).
  func sendMenu(force: Bool = false) {
    guard let profiles, let client else { return }
    var lines: [String] = []
    lines.append(["aktiv", active?.id ?? "", activeStatus()].joined(separator: "\t"))
    let c = active?.leinwand ?? Canvas()
    lines.append(String(format: "leinwand\t%.2f\t%.2f\t%.2f\t%.2f", c.breite, c.abstand, c.radius, c.hoehe))
    lines.append("rechte\t\(CGPreflightScreenCaptureAccess() ? 1 : 0)\t\(InputMapper.trusted ? 1 : 0)")
    for p in profiles.available() {
      lines.append(["spiel", p.id, p.titel, p.hinweis ?? ""].joined(separator: "\t"))
    }
    var text = ""
    // Bis 8 KB: größer als ein Videostück, im WLAN zerlegt und wieder zusammengesetzt (die App liest
    // bis 64 KB). Mit 1200 Byte fielen ab dem 14. Spiel alle weg.
    for l in lines where text.utf8.count + l.utf8.count + 1 <= 8000 { text += l + "\n" }
    if !force && text == lastMenuText { return }
    lastMenuText = text
    var w = ByteWriter(kind: .menu)
    w.data.append(Data(text.utf8))
    udp.send(w.data, to: client)
  }

  // MARK: - Bilder

  var pendingPose: PoseIn?

  func renderNow(_ pose: PoseIn) {
    pendingPose = nil
    lastRenderNs = monoNs()
    source?.render(pose)
  }

  /// Nach jedem gesendeten Bild: Wartet eine Pose, ist jetzt Platz für sie.
  func renderPending() {
    guard let pose = pendingPose, let source, source.poseDriven, !source.busy, encoder.inFlight == 0 else { return }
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
    // Höchstens 2 Schlüsselbilder je s: Bei Qualität 0,9 ist eines bei 2588 × 1398 rund 1 MB; mit
    // 10 je s (vorher) schaukelten sich Verluste und Anfragen auf 200–300 Mbit/s hoch (14.12.2026).
    guard now - lastKeyRequest > 500_000_000 else { return }
    lastKeyRequest = now
    keys += 1
    encoder.requestKey()
    (source as? ChromeSource)?.requestKey()
    if let source, !source.poseDriven { resendWindowFrame() }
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
    guard let source else { return }
    if !contentSeen { contentSeen = frame.pixels.map(hasContent) ?? true }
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
      let generation = sourceGeneration
      encoder.encode(pb, frameNo: encodeNo) { [weak self] data, key in
        guard let self else { return }
        let end = monoNs()
        self.queue.async {
          // Inzwischen zurück im Menü oder anderes Spiel? Dann gehört das Bild nicht mehr hin.
          guard generation == self.sourceGeneration, self.source != nil else { return }
          var m = meta
          m.encodeUs = UInt32((end - start) / 1000)
          self.encodeMs.add(Double(m.encodeUs) / 1000)
          if key { m.flags.insert(.key) }
          self.send(data, meta: m)
        }
      }
    }
  }

  /// Zählt mit jedem Quellenwechsel hoch.
  var sourceGeneration = 0

  func send(_ data: Data, meta m: FrameMeta) {
    guard let client else { return }
    var meta = m
    frameId &+= 1
    meta.frameId = frameId
    let total = meta.macRxNs > 0 ? UInt32(clamping: (monoNs() - meta.macRxNs) / 1000) : 0
    for packet in packVideo(data, meta: meta, macTotalUs: total) { udp.send(packet, to: client) }
    sent += 1
    bytes += data.count
    lastSentNs = monoNs()
    renderPending()
  }

  func report() {
    updateAudio()
    // Ruhendes Fenster: einmal je Sekunde das letzte Bild, damit eine neue Brille etwas sieht.
    if let source, !source.poseDriven, let last = lastWindowFrame, monoNs() - last.readyNs > 1_000_000_000 {
      // Als Schlüsselbild: ging das erste Bild eines ruhenden Titelbildschirms verloren (LIMBO,
      // Starbound), zeigte die Quest sonst weiter das Bild des vorigen Spiels (14.12.2026).
      encoder.requestKey()
      resendWindowFrame()
    }
    defer {
      poses = 0; rendered = 0; sent = 0; skipped = 0; bytes = 0; keys = 0
    }
    if runner != nil {
      // Lange keine Pose: Spiel beenden, Quelle zu — der Host wartet sparsam auf die nächste Quest.
      if active != nil, lastPoseNs > 0, monoNs() - lastPoseNs > idleStopNs {
        print("[host] seit fünf Minuten keine Quest — beende \(active?.titel ?? "")")
        select("")
        client = nil
        clientKey = ""
      }
      sendMenu()
    }
    guard client != nil, poses > 0 || sent > 0 else { return }
    if let gmod = source as? GmodSource {
      let (unreadable, unknown, repeated) = gmod.takeCounters()
      if unreadable + unknown > 0 || repeated > 0 {
        print("[host] gmod: Streifen unlesbar \(unreadable), Pose unbekannt \(unknown), gleiche Pose wie zuvor \(repeated)")
      }
    }
    if let input {
      print(String(format: "[host] Eingabe: lenken %+.2f (%@), Spiel vorne %@", input.steer, input.steerMode, runner?.gameFront == true ? "ja" : "nein"))
    }
    guard source != nil else { return }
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

let loop: HostLoop
do {
  loop = try HostLoop(source: initialSource)
} catch {
  print("[host] UDP \(Wire.port) ist belegt — läuft schon ein bgvr-host (der Dienst)? Anhalten: native/mac-host/dienst.sh stoppen")
  exit(1)
}
try loop.run()

/// Zeigt das Bild mehr als Schwarz? Stichproben auf einem Gitter, ohne den Posenstreifen oben.
func hasContent(_ pb: CVPixelBuffer) -> Bool {
  guard CVPixelBufferGetPixelFormatType(pb) == kCVPixelFormatType_32BGRA else { return true }
  CVPixelBufferLockBaseAddress(pb, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
  guard let base = CVPixelBufferGetBaseAddress(pb) else { return true }
  let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb), row = CVPixelBufferGetBytesPerRow(pb)
  var lit = 0
  for gy in 1..<16 {
    let y = h / 8 + (h * 7 / 8 - 1) * gy / 16
    let line = base.advanced(by: y * row).assumingMemoryBound(to: UInt8.self)
    for gx in 1..<16 {
      let p = line.advanced(by: (w * gx / 16) * 4)
      if max(p[0], p[1], p[2]) > 24 { lit += 1 }
    }
  }
  return lit >= 4
}
