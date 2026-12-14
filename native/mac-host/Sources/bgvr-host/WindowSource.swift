// Bildquelle „window“: ein beliebiges Mac-Fenster (ein Spiel) per ScreenCaptureKit. Rendert
// nicht nach Pose — die Quest zeigt es als großen flachen Bildschirm (Quad-Ebene).
// Braucht die Freigabe „Bildschirmaufnahme“ für das Programm, das den Host startet (Terminal).
import CoreMedia
import CoreVideo
import Foundation
import ScreenCaptureKit

final class WindowSource: NSObject, FrameSource, SCStreamOutput, SCStreamDelegate {
  let name: String
  let poseDriven = false
  let busy = false
  private(set) var size: (Int, Int) = (0, 0)
  private let match: String
  private let fps: Int
  private let maxWidth: Int
  private var stream: SCStream?
  private var deliver: ((SourceFrame) -> Void)?
  private let queue = DispatchQueue(label: "window-capture", qos: .userInteractive)
  /// Ganzer Bildschirm statt eines Fensters.
  private let display: Bool
  /// Fenster weiter suchen, bis es da ist (das Spiel startet erst noch) — so im Spiele-Menü.
  var keepSearching = false
  /// In Punkten statt in Bildschirmpixeln aufnehmen (Retina ×2 aus). Garry's Mod: das Spiel
  /// rendert in Punkten, der Posenstreifen hat 8 Pixel breite Blöcke (GmodSource.readStrip).
  var pointsOnly = false
  private var stopped = false
  /// Status für die Quest: was gerade aufgenommen wird oder warum nichts.
  private(set) var status = ""

  init(match: String, fps: Int, maxWidth: Int, display: Bool = false) {
    self.match = match.lowercased()
    self.fps = fps
    self.maxWidth = maxWidth
    self.display = display
    name = display ? "Bildschirm (ScreenCaptureKit)" : "Fenster „\(match)“ (ScreenCaptureKit)"
  }

  /// Alle Fenster auflisten (`--list-windows`).
  static func list() async throws {
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    for w in content.windows where w.frame.width > 100 {
      print("  \(w.owningApplication?.applicationName ?? "?") — \(w.title ?? "") (\(Int(w.frame.width))×\(Int(w.frame.height)))")
    }
  }

  func start(deliver: @escaping (SourceFrame) -> Void) throws {
    self.deliver = deliver
    Task {
      var quiet = false
      while !self.stopped {
        do {
          if try await self.open(quiet: quiet) || !self.keepSearching { return }
        } catch {
          self.status = "Bildschirmaufnahme nicht erlaubt"
          print("[fenster] ScreenCaptureKit: \(error.localizedDescription)")
          print("[fenster] Freigabe prüfen: Systemeinstellungen → Datenschutz → Bildschirmaufnahme")
          if !self.keepSearching { return }
        }
        quiet = true
        try? await Task.sleep(nanoseconds: 1_000_000_000)
      }
    }
  }

  func stop() {
    stopped = true
    deliver = nil
    let old = stream
    stream = nil
    Task { try? await old?.stopCapture() }
  }

  /// Fenster neu suchen (das Spiel wurde neu gestartet, das alte Fenster gibt es nicht mehr).
  func reopen() {
    guard !stopped else { return }
    Task {
      if let old = self.stream {
        self.stream = nil
        try? await old.stopCapture()
      }
      _ = try? await self.open(quiet: true)
    }
  }

  @discardableResult
  private func open(quiet: Bool = false) async throws -> Bool {
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    if display {
      guard let screen = content.displays.first else { return false }
      screenRect = screen.frame
      return try await capture(filter: SCContentFilter(display: screen, excludingWindows: []),
        width: Double(screen.width), height: Double(screen.height), label: "Bildschirm")
    }
    let candidates = content.windows.filter { w in
      w.frame.width > 100
        && ((w.title ?? "").lowercased().contains(match)
          || (w.owningApplication?.applicationName ?? "").lowercased().contains(match))
    }
    guard let window = WindowSource.best(candidates) else {
      status = "wartet auf das Fenster"
      if quiet { return false }
      print("[fenster] kein Fenster passt zu „\(match)“. Vorhanden:")
      try await WindowSource.list()
      return false
    }
    current = (window.windowID, window.frame.size)
    screenRect = window.frame
    return try await capture(filter: SCContentFilter(desktopIndependentWindow: window),
      width: window.frame.width, height: window.frame.height,
      label: "\(window.owningApplication?.applicationName ?? "?") — \(window.title ?? "")")
  }

  private static func best(_ list: [SCWindow]) -> SCWindow? {
    // Größtes Fenster; bei gleicher Größe das mit Titel — Vollbildspiele (Starbound, Gang Beasts)
    // haben daneben ein gleich großes Fenster ohne Titel, das sich nie ändert (14.12.2026).
    func score(_ w: SCWindow) -> (CGFloat, Int, Int) {
      (w.frame.width * w.frame.height, (w.title ?? "").isEmpty ? 0 : 1, w.isOnScreen ? 1 : 0)
    }
    return list.max(by: { score($0) < score($1) })
  }

  /// Das aufgenommene Fenster und seine Größe — wechselt das Spiel sein Fenster (Startfenster →
  /// Spiel, andere Auflösung), wird neu aufgenommen.
  private var current: (CGWindowID, CGSize)?
  /// Wo das aufgenommene Bild auf dem Mac liegt (globale Punkte) — für den Laserzeiger.
  private(set) var screenRect: CGRect?
  private var watching = false

  private func watch() {
    guard keepSearching, !display, !watching else { return }
    watching = true
    Task {
      while !self.stopped {
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        guard !self.stopped, let content = try? await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        else { continue }
        let candidates = content.windows.filter { w in
          w.frame.width > 100
            && ((w.title ?? "").lowercased().contains(self.match)
              || (w.owningApplication?.applicationName ?? "").lowercased().contains(self.match))
        }
        let best = WindowSource.best(candidates)
        if let b = best, b.windowID == self.current?.0 { self.screenRect = b.frame }  // verschoben
        let changed = best.map { b in self.current.map { $0.0 != b.windowID || $0.1 != b.frame.size } ?? true } ?? false
        if changed || (self.stream == nil && best != nil) {
          print("[fenster] Fenster hat sich geändert — nehme neu auf")
          if let old = self.stream {
            self.stream = nil
            try? await old.stopCapture()
          }
          _ = try? await self.open(quiet: true)
        }
      }
    }
  }

  private func capture(filter: SCContentFilter, width: Double, height: Double, label: String) async throws -> Bool {
    guard !stopped else { return false }
    let config = SCStreamConfiguration()
    let scale = pointsOnly ? 1.0 : Double(filter.pointPixelScale)
    var w = Int(width * scale)
    var h = Int(height * scale)
    if w > maxWidth {
      h = h * maxWidth / w
      w = maxWidth
    }
    w &= ~1
    h &= ~1
    config.width = w
    config.height = h
    config.pixelFormat = kCVPixelFormatType_32BGRA
    config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(fps))
    config.queueDepth = 4
    config.showsCursor = true
    size = (w, h)
    let stream = SCStream(filter: filter, configuration: config, delegate: self)
    try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
    try await stream.startCapture()
    if stopped {
      try? await stream.stopCapture()
      return false
    }
    self.stream = stream
    status = ""
    watch()
    print("[fenster] nehme auf: \(label) als \(w)×\(h) @ \(fps)")
    return true
  }

  func render(_ pose: PoseIn) {}

  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let pb = CMSampleBufferGetImageBuffer(sample) else { return }
    if let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
      let raw = attachments.first?[.status] as? Int, let status = SCFrameStatus(rawValue: raw), status != .complete
    {
      return
    }
    let now = monoNs()
    deliver?(SourceFrame(pixels: pb, pose: nil, eyes: [], renderStartNs: now, readyNs: now, flags: [.flat]))
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    print("[fenster] Aufnahme beendet: \(error.localizedDescription)")
    if self.stream === stream { self.stream = nil }
  }
}
