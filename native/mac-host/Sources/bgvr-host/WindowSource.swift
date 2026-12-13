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

  init(match: String, fps: Int, maxWidth: Int) {
    self.match = match.lowercased()
    self.fps = fps
    self.maxWidth = maxWidth
    name = "Fenster „\(match)“ (ScreenCaptureKit)"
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
      do {
        try await self.open()
      } catch {
        print("[fenster] ScreenCaptureKit: \(error.localizedDescription)")
        print("[fenster] Freigabe prüfen: Systemeinstellungen → Datenschutz → Bildschirmaufnahme")
      }
    }
  }

  /// Fenster neu suchen (das Spiel wurde neu gestartet, das alte Fenster gibt es nicht mehr).
  func reopen() {
    Task {
      if let old = self.stream {
        self.stream = nil
        try? await old.stopCapture()
      }
      try? await self.open(quiet: true)
    }
  }

  private func open(quiet: Bool = false) async throws {
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    let candidates = content.windows.filter { w in
      w.frame.width > 100
        && ((w.title ?? "").lowercased().contains(match)
          || (w.owningApplication?.applicationName ?? "").lowercased().contains(match))
    }
    guard let window = candidates.max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else {
      if quiet { return }
      print("[fenster] kein Fenster passt zu „\(match)“. Vorhanden:")
      try await WindowSource.list()
      return
    }
    let filter = SCContentFilter(desktopIndependentWindow: window)
    let config = SCStreamConfiguration()
    let scale = Double(filter.pointPixelScale)
    var w = Int(window.frame.width * scale)
    var h = Int(window.frame.height * scale)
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
    self.stream = stream
    print("[fenster] nehme auf: \(window.owningApplication?.applicationName ?? "?") — \(window.title ?? "") als \(w)×\(h) @ \(fps)")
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
  }
}
