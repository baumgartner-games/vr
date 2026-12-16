// Was zwischen Mac und Quest über UDP geht. Gegenstück: native/quest-client/src/protocol.h
// Alles little-endian. Jedes Paket beginnt mit „BGVR“, Typ, Version, zwei Bytes Flags.
import Foundation

enum Wire {
  static let port: UInt16 = 47800
  static let magic: UInt32 = 0x5256_4742  // "BGVR" als Bytes
  static let version: UInt8 = 1
  static let maxPacket = 1200

  enum Kind: UInt8 {
    case discover = 1, announce = 2, pose = 3, video = 4, keyRequest = 5, ping = 6, pong = 7,
      stats = 8,
      /// Mac → Quest: das Spiele-Menü und was gerade läuft (Text, Zeilen mit Tabs, siehe MenuState).
      menu = 9,
      /// Quest → Mac: ein Spiel wählen (Text: Kennung; leer = zurück ins Menü).
      select = 10,
      /// Mac → Quest: Ton, rohes PCM (AudioCapture.swift)
      audio = 11
  }

  /// Bildkopf in jedem Videopaket (Bytes). Danach kommen die Nutzdaten.
  static let videoHeader = 8 + 4 + 2 + 2 + 4 + 4 + 8 + 8 + 4 * 4 + 2 + 2 + 4 + 88
  static var videoPayload: Int { maxPacket - videoHeader }

  struct VideoFlags: OptionSet {
    let rawValue: UInt8
    static let key = VideoFlags(rawValue: 1)
    static let hevc = VideoFlags(rawValue: 2)
    static let flat = VideoFlags(rawValue: 4)
    static let flipY = VideoFlags(rawValue: 8)
  }
}

/// Position + Drehung (x, y, z, qx, qy, qz, qw).
typealias Pose7 = [Float]

struct EyeView {
  var pose: Pose7  // 7
  var fov: [Float]  // angleLeft, angleRight, angleUp, angleDown (rad)
}

struct Hand {
  var valid: Bool
  var aim: Pose7
  var buttons: [Float]  // 7, Reihenfolge xr-standard
  var axes: [Float]  // 4, 2/3 = Stick
}

/// Eine Pose der Quest, so wie sie ankommt.
struct PoseIn {
  var seq: UInt32
  var questSendNs: Int64
  var questDisplayNs: Int64
  var predictMs: Float
  var head: Pose7
  var angVel: [Float]
  var linVel: [Float]
  var ipd: Float
  var eyes: [EyeView]
  var hands: [Hand]
  var wantKey: Bool
  /// Strahl links/rechts auf die Leinwand: u, v (0…1, links oben 0,0), −1 = daneben (ältere Quest-App: −1).
  var pointer: [Float] = [-1, -1, -1, -1]
  /// Mac-Uhr (ns), als die Pose ankam.
  var macRxNs: UInt64 = 0
}

struct ByteWriter {
  var data = Data()
  init(kind: Wire.Kind, flags: UInt16 = 0, capacity: Int = 64) {
    data.reserveCapacity(capacity)
    u32(Wire.magic)
    u8(kind.rawValue)
    u8(Wire.version)
    u16(flags)
  }
  mutating func u8(_ v: UInt8) { data.append(v) }
  mutating func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
  mutating func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
  mutating func i64(_ v: Int64) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
  mutating func f32(_ v: Float) { u32(v.bitPattern) }
  mutating func floats(_ v: [Float], count: Int) {
    for i in 0..<count { f32(i < v.count ? v[i] : 0) }
  }
}

struct ByteReader {
  let data: Data
  var at: Int
  init(_ data: Data, at: Int = 0) {
    self.data = data
    self.at = at
  }
  var remaining: Int { data.count - at }
  mutating func u8() -> UInt8 {
    defer { at += 1 }
    return data[data.startIndex + at]
  }
  mutating func u16() -> UInt16 { UInt16(u8()) | UInt16(u8()) << 8 }
  mutating func u32() -> UInt32 { UInt32(u16()) | UInt32(u16()) << 16 }
  mutating func i64() -> Int64 { Int64(bitPattern: UInt64(u32()) | UInt64(u32()) << 32) }
  mutating func f32() -> Float { Float(bitPattern: u32()) }
  mutating func floats(_ n: Int) -> [Float] { (0..<n).map { _ in f32() } }
}

/// Kopf prüfen; gibt Typ und Flags zurück.
func parseHeader(_ data: Data) -> (Wire.Kind, UInt16, ByteReader)? {
  guard data.count >= 8 else { return nil }
  var r = ByteReader(data)
  guard r.u32() == Wire.magic, let kind = Wire.Kind(rawValue: r.u8()) else { return nil }
  _ = r.u8()
  let flags = r.u16()
  return (kind, flags, r)
}

/// Größe der Pose-Nutzdaten — muss zu `pose_write` in protocol.h passen.
let poseBodySize = 4 + 8 + 8 + 4 + 28 + 12 + 12 + 4 + 2 * 44 + 2 * (4 + 28 + 28 + 16)

func parsePose(_ r0: ByteReader, flags: UInt16) -> PoseIn? {
  var r = r0
  guard r.remaining >= poseBodySize else { return nil }
  let seq = r.u32()
  let send = r.i64()
  let display = r.i64()
  let predict = r.f32()
  let head = r.floats(7)
  let w = r.floats(3)
  let v = r.floats(3)
  let ipd = r.f32()
  var eyes: [EyeView] = []
  for _ in 0..<2 { eyes.append(EyeView(pose: r.floats(7), fov: r.floats(4))) }
  var hands: [Hand] = []
  for _ in 0..<2 {
    let valid = r.u8() != 0
    _ = r.u8()
    _ = r.u16()
    hands.append(Hand(valid: valid, aim: r.floats(7), buttons: r.floats(7), axes: r.floats(4)))
  }
  var pose = PoseIn(
    seq: seq, questSendNs: send, questDisplayNs: display, predictMs: predict, head: head,
    angVel: w, linVel: v, ipd: ipd, eyes: eyes, hands: hands, wantKey: flags & 1 != 0)
  if r.remaining >= 16 { pose.pointer = r.floats(4) }
  return pose
}

/// Was in den Kopf jedes Videopakets eines Bildes gehört.
struct FrameMeta {
  var frameId: UInt32 = 0
  var poseSeq: UInt32 = 0
  var questSendNs: Int64 = 0
  var macRxNs: UInt64 = 0
  /// Pose da → Rendern beginnt.
  var waitUs: UInt32 = 0
  /// Rendern (bei Chrome: Pose an Chrome → Bild zurück).
  var renderUs: UInt32 = 0
  var encodeUs: UInt32 = 0
  var width: UInt16 = 0
  var height: UInt16 = 0
  var flags: Wire.VideoFlags = []
  var eyes: [EyeView] = []
}

/// Ein Bild in Pakete ≤ 1200 B zerlegen.
func packVideo(_ payload: Data, meta: FrameMeta, macTotalUs: UInt32) -> [Data] {
  let per = Wire.videoPayload
  let chunks = max(1, (payload.count + per - 1) / per)
  var out: [Data] = []
  out.reserveCapacity(chunks)
  for c in 0..<chunks {
    var w = ByteWriter(kind: .video, capacity: Wire.maxPacket)
    w.u32(meta.frameId)
    w.u16(UInt16(c))
    w.u16(UInt16(chunks))
    w.u32(UInt32(payload.count))
    w.u32(meta.poseSeq)
    w.i64(meta.questSendNs)
    w.i64(Int64(bitPattern: meta.macRxNs))
    w.u32(meta.waitUs)
    w.u32(meta.renderUs)
    w.u32(meta.encodeUs)
    w.u32(macTotalUs)
    w.u16(meta.width)
    w.u16(meta.height)
    w.u8(meta.flags.rawValue)
    w.u8(0)
    w.u16(0)
    for e in 0..<2 {
      let eye = e < meta.eyes.count ? meta.eyes[e] : EyeView(pose: [0, 0, 0, 0, 0, 0, 1], fov: [0, 0, 0, 0])
      w.floats(eye.pose, count: 7)
      w.floats(eye.fov, count: 4)
    }
    assert(w.data.count == Wire.videoHeader)
    let start = c * per
    let end = min(payload.count, start + per)
    w.data.append(payload.subdata(in: (payload.startIndex + start)..<(payload.startIndex + end)))
    out.append(w.data)
  }
  return out
}

func monoNs() -> UInt64 { clock_gettime_nsec_np(CLOCK_UPTIME_RAW) }
