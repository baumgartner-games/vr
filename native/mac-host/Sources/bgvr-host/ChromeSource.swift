// Bildquelle „chrome“: die bestehende Render-Host-Seite (`?renderhost=…&rnative=<Port>`, gestartet
// mit `npm run renderhost -- --native`). Sie verbindet sich per WebSocket mit 127.0.0.1:<Port>,
// bekommt je Pose eine `PoseMessage` (JSON, wie über WebRTC) und schickt das Bild zurück:
//
//   u32 Länge des Kopfs | Kopf (JSON) | Daten
//
// Die Daten sind schon kodiert (`kind: "h264"`/`"hevc"`, WebCodecs in Chrome — darunter liegt
// ohnehin VideoToolbox), Annex B. Rohbilder (8 MB je Bild) über den WebSocket waren gemessen
// 32 ms langsamer und sind darum verworfen.
import CoreVideo
import Foundation
import Network

final class ChromeSource: FrameSource {
  let name = "Chrome (Render-Host-Seite)"
  let poseDriven = true
  var busy: Bool { connection == nil }
  private(set) var size: (Int, Int) = (0, 0)
  private let listener: NWListener
  private var connection: NWConnection?
  private var deliver: ((SourceFrame) -> Void)?
  private let queue = DispatchQueue(label: "chrome-ws", qos: .userInteractive)
  private var sentAt: [UInt32: (UInt64, PoseIn)] = [:]

  init(port: UInt16) throws {
    let params = NWParameters.tcp
    let ws = NWProtocolWebSocket.Options()
    ws.autoReplyPing = true
    ws.maximumMessageSize = 64 * 1024 * 1024
    params.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
    params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
    if let tcp = params.defaultProtocolStack.transportProtocol as? NWProtocolTCP.Options {
      tcp.noDelay = true
    }
    listener = try NWListener(using: params)
  }

  func start(deliver: @escaping (SourceFrame) -> Void) throws {
    self.deliver = deliver
    listener.newConnectionHandler = { [weak self] conn in
      guard let self else { return }
      print("[chrome] Render-Host-Seite verbunden")
      self.connection?.cancel()
      self.connection = conn
      conn.stateUpdateHandler = { [weak self] state in
        if case .failed = state { self?.drop(conn) }
        if case .cancelled = state { self?.drop(conn) }
      }
      conn.start(queue: self.queue)
      self.receive(conn)
    }
    listener.start(queue: queue)
    print("[chrome] warte auf die Render-Host-Seite (npm run renderhost -- --native)")
  }

  private func drop(_ conn: NWConnection) {
    queue.async {
      if self.connection === conn {
        self.connection = nil
        print("[chrome] Render-Host-Seite getrennt")
      }
    }
  }

  func render(_ pose: PoseIn) {
    queue.async { [self] in
      guard let conn = connection else { return }
      let json = poseJSON(pose)
      let now = monoNs()
      sentAt[pose.seq & 0xffff] = (now, pose)
      if sentAt.count > 256 { sentAt = sentAt.filter { $0.value.0 + 1_000_000_000 > now } }
      let meta = NWProtocolWebSocket.Metadata(opcode: .text)
      let ctx = NWConnection.ContentContext(identifier: "pose", metadata: [meta])
      conn.send(content: json, contentContext: ctx, isComplete: true, completion: .idempotent)
    }
  }

  /// Eine Steuernachricht an die Seite, z. B. `{"t":"key"}`.
  func sendControl(_ obj: [String: Any]) {
    queue.async { [self] in
      guard let conn = connection, let json = try? JSONSerialization.data(withJSONObject: obj) else { return }
      let meta = NWProtocolWebSocket.Metadata(opcode: .text)
      let ctx = NWConnection.ContentContext(identifier: "ctl", metadata: [meta])
      conn.send(content: json, contentContext: ctx, isComplete: true, completion: .idempotent)
    }
  }

  private func receive(_ conn: NWConnection) {
    conn.receiveMessage { [weak self] data, _, _, error in
      guard let self else { return }
      if let data, !data.isEmpty { self.onMessage(data) }
      if error == nil { self.receive(conn) }
    }
  }

  private func onMessage(_ data: Data) {
    let now = monoNs()
    guard data.count > 4 else { return }
    var r = ByteReader(data)
    let metaLen = Int(r.u32())
    guard data.count >= 4 + metaLen,
      let meta = try? JSONSerialization.jsonObject(with: data.subdata(in: 4..<(4 + metaLen)))
        as? [String: Any]
    else { return }
    let body = data.subdata(in: (4 + metaLen)..<data.count)
    let seq = UInt32((meta["seq"] as? Int) ?? 0) & 0xffff
    guard let (sent, pose) = sentAt.removeValue(forKey: seq) else { return }
    let width = meta["w"] as? Int ?? 0
    let height = meta["h"] as? Int ?? 0
    size = (width, height)
    let head = (meta["head"] as? [Double])?.map { Float($0) } ?? pose.head
    let ipd = Float(meta["ipd"] as? Double ?? Double(pose.ipd))
    let fovY = Float((meta["fovY"] as? Double ?? 100) * .pi / 180)
    let eyes = symmetricEyes(head: head, ipd: ipd, fovY: fovY, aspect: Float(width / 2) / Float(height))
    var used = pose
    used.head = head
    let kind = meta["kind"] as? String ?? "h264"
    var frame = SourceFrame(pose: used, eyes: eyes, renderStartNs: sent, readyNs: now)
    frame.encoded = body
    frame.encodedKey = meta["key"] as? Bool ?? false
    frame.externalEncodeUs = UInt32(max(0, (meta["encodeMs"] as? Double ?? 0) * 1000))
    if kind == "hevc" { frame.flags.insert(.hevc) }
    deliver?(frame)
  }
}

/// Dieselbe `PoseMessage` wie über WebRTC (`src/remote/protocol.ts`).
private func poseJSON(_ p: PoseIn) -> Data {
  func hand(_ h: Hand) -> Any {
    guard h.valid else { return NSNull() }
    return ["p": h.aim, "b": h.buttons, "a": h.axes]
  }
  let obj: [String: Any] = [
    "t": "p", "i": Int(p.seq & 0xffff), "h": p.head, "ipd": p.ipd,
    "l": hand(p.hands[0]), "r": hand(p.hands[1]), "w": p.angVel, "v": p.linVel,
    "pr": p.predictMs,
  ]
  return (try? JSONSerialization.data(withJSONObject: obj)) ?? Data()
}
