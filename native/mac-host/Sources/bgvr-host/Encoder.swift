// VideoToolbox: H.264/HEVC in Echtzeit, ohne B-Bilder, ohne Bildverzögerung.
import CoreMedia
import CoreVideo
import Foundation
import VideoToolbox

final class VideoEncoder {
  struct Options {
    var hevc = false
    var mbps = 40.0
    var fps = 90.0
    /// Low-Latency-Ratensteuerung von VideoToolbox (nur H.264).
    var lowLatency = true
    /// kVTCompressionPropertyKey_Quality (0…1), nil = Voreinstellung.
    var quality: Double? = nil
    /// Feste Bitrate (kVTCompressionPropertyKey_ConstantBitRate) statt mittlerer.
    var cbr = false
    /// Harte Obergrenze in Mbit je Sekunde (DataRateLimits), nil = keine.
    var maxMbps: Double? = nil
    /// QP-Grenzen je Bild (kleiner = schärfer), nil = frei.
    var minQP: Int? = nil
    var maxQP: Int? = nil
    /// Variable Bitrate (kVTCompressionPropertyKey_VariableBitRate) mit `maxMbps` als VBV-Obergrenze.
    var vbr = false
    /// Räumlich angepasste QP aus (sonst Blöcke in glatten Flächen wie dem Himmel).
    var noAQ = false
  }

  private var session: VTCompressionSession?
  private var size = (0, 0)
  private let options: Options
  private var forceKey = true
  private let lock = NSLock()
  private(set) var inFlight = 0


  init(options: Options) { self.options = options }

  /// Sitzung freigeben (zurück im Menü, nichts zu kodieren).
  func reset() {
    if let session { VTCompressionSessionInvalidate(session) }
    session = nil
    size = (0, 0)
  }

  func requestKey() {
    lock.lock()
    forceKey = true
    lock.unlock()
  }

  private func ensure(width: Int, height: Int) -> VTCompressionSession? {
    if let session, size == (width, height) { return session }
    if let session { VTCompressionSessionInvalidate(session) }
    session = nil
    var spec: [CFString: Any] = [
      kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder: true
    ]
    // Die Niedrig-Latenz-Ratensteuerung liefert oberhalb von ~1920 Breite stumm keine Bilder
    // (Garry's Mod mit 3840 × 1920, 13.12.2026) — dort ohne sie.
    if options.lowLatency && !options.hevc && width <= 2048 {
      spec[kVTVideoEncoderSpecification_EnableLowLatencyRateControl] = true
    }
    var s: VTCompressionSession?
    let status = VTCompressionSessionCreate(
      allocator: nil, width: Int32(width), height: Int32(height),
      codecType: options.hevc ? kCMVideoCodecType_HEVC : kCMVideoCodecType_H264,
      encoderSpecification: spec as CFDictionary, imageBufferAttributes: nil,
      compressedDataAllocator: nil, outputCallback: nil, refcon: nil, compressionSessionOut: &s)
    guard status == noErr, let s else {
      print("[host] Encoder lässt sich nicht anlegen: \(status)")
      return nil
    }
    func set(_ key: CFString, _ value: Any) {
      let st = VTSessionSetProperty(s, key: key, value: value as CFTypeRef)
      if st != noErr { print("[host] Encoder-Eigenschaft \(key) abgelehnt: \(st)") }
    }
    set(kVTCompressionPropertyKey_RealTime, true)
    set(kVTCompressionPropertyKey_AllowFrameReordering, false)
    set(kVTCompressionPropertyKey_MaxFrameDelayCount, 0)
    set(
      kVTCompressionPropertyKey_ProfileLevel,
      options.hevc ? kVTProfileLevel_HEVC_Main_AutoLevel : kVTProfileLevel_H264_High_AutoLevel)
    if options.noAQ, #available(macOS 15.0, *) { set(kVTCompressionPropertyKey_SpatialAdaptiveQPLevel, kVTQPModulationLevel_Disable) }
    if let v = options.minQP { set(kVTCompressionPropertyKey_MinAllowedFrameQP, v) }
    if let v = options.maxQP { set(kVTCompressionPropertyKey_MaxAllowedFrameQP, v) }
    if options.vbr, #available(macOS 26.0, *) {
      set(kVTCompressionPropertyKey_VariableBitRate, Int(options.mbps * 1e6))
      if let m = options.maxMbps { set(kVTCompressionPropertyKey_VBVMaxBitRate, Int(m * 1e6)) }
    } else if options.cbr {
      set(kVTCompressionPropertyKey_ConstantBitRate, Int(options.mbps * 1e6))
    } else {
      set(kVTCompressionPropertyKey_AverageBitRate, Int(options.mbps * 1e6))
    }
    if let m = options.maxMbps, !options.vbr {
      set(kVTCompressionPropertyKey_DataRateLimits, [Int(m * 1e6 / 8), 1] as CFArray)
    }
    // Ohne Vorgabe spart VideoToolbox bei ruhigen Bildern stark (2–5 von 40 Mbit/s) und zeichnet
    // weich. Qualität hoch, die Bitrate bleibt die Obergrenze (Garry's Mod, 13.12.2026).
    if let q = options.quality {
      set(kVTCompressionPropertyKey_Quality, q)
    }
    set(kVTCompressionPropertyKey_ExpectedFrameRate, options.fps)
    set(kVTCompressionPropertyKey_MaxKeyFrameInterval, 100_000)
    // Spätestens alle 3 s ein Schlüsselbild: Geht trotz allem ein Bild unbemerkt verloren, zeigt die
    // Quest sonst bis zur nächsten Anfrage Matsch (Garry's Mod schickt nur auf Anfrage welche).
    set(kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration, 3)
    set(kVTCompressionPropertyKey_PrioritizeEncodingSpeedOverQuality, true)
    if !options.hevc { set(kVTCompressionPropertyKey_H264EntropyMode, kVTH264EntropyMode_CABAC) }
    VTCompressionSessionPrepareToEncodeFrames(s)
    session = s
    size = (width, height)
    forceKey = true
    print(
      "[host] Encoder \(options.hevc ? "HEVC" : "H.264") \(width)×\(height), \(options.mbps) Mbit/s, low-latency=\(options.lowLatency && !options.hevc && width <= 2048)"
    )
    return s
  }

  /// Kodiert ein Bild; `done` kommt auf einem Thread von VideoToolbox mit Annex-B-Daten.
  func encode(
    _ buffer: CVPixelBuffer, frameNo: Int64, done: @escaping (_ annexB: Data, _ key: Bool) -> Void
  ) {
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
    guard let s = ensure(width: width, height: height) else { return }
    lock.lock()
    let key = forceKey
    forceKey = false
    inFlight += 1
    lock.unlock()
    let props: CFDictionary? =
      key ? [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary : nil
    let hevc = options.hevc
    let status = VTCompressionSessionEncodeFrame(
      s, imageBuffer: buffer, presentationTimeStamp: CMTime(value: frameNo, timescale: 1000),
      duration: .invalid, frameProperties: props, infoFlagsOut: nil
    ) { [weak self] status, _, sample in
      guard let self else { return }
      self.lock.lock()
      self.inFlight -= 1
      self.lock.unlock()
      guard status == noErr, let sample else {
        if status != noErr { print("[host] Kodierfehler \(status)") }
        return
      }
      let (data, isKey) = annexB(sample, hevc: hevc)
      done(data, isKey)
    }
    if status != noErr {
      lock.lock()
      inFlight -= 1
      forceKey = true
      lock.unlock()
      print("[host] EncodeFrame \(status)")
    }
  }
}

/// AVCC/HVCC (Längenpräfix) → Annex B (Startcodes), Parametersätze vor Schlüsselbildern.
private func annexB(_ sample: CMSampleBuffer, hevc: Bool) -> (Data, Bool) {
  var isKey = true
  if let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false)
    as? [[CFString: Any]], let first = attachments.first
  {
    isKey = !(first[kCMSampleAttachmentKey_NotSync] as? Bool ?? false)
  }
  var out = Data()
  let start: [UInt8] = [0, 0, 0, 1]
  if isKey, let format = CMSampleBufferGetFormatDescription(sample) {
    var count = 0
    if hevc {
      CMVideoFormatDescriptionGetHEVCParameterSetAtIndex(
        format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
        parameterSetCountOut: &count, nalUnitHeaderLengthOut: nil)
    } else {
      CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
        format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
        parameterSetCountOut: &count, nalUnitHeaderLengthOut: nil)
    }
    for i in 0..<count {
      var ptr: UnsafePointer<UInt8>?
      var size = 0
      if hevc {
        CMVideoFormatDescriptionGetHEVCParameterSetAtIndex(
          format, parameterSetIndex: i, parameterSetPointerOut: &ptr, parameterSetSizeOut: &size,
          parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil)
      } else {
        CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
          format, parameterSetIndex: i, parameterSetPointerOut: &ptr, parameterSetSizeOut: &size,
          parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil)
      }
      if let ptr {
        out.append(contentsOf: start)
        out.append(ptr, count: size)
      }
    }
  }
  guard let block = CMSampleBufferGetDataBuffer(sample) else { return (out, isKey) }
  var length = 0
  var pointer: UnsafeMutablePointer<CChar>?
  CMBlockBufferGetDataPointer(
    block, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &pointer)
  guard let pointer else { return (out, isKey) }
  pointer.withMemoryRebound(to: UInt8.self, capacity: length) { p in
    var at = 0
    while at + 4 <= length {
      let n = Int(p[at]) << 24 | Int(p[at + 1]) << 16 | Int(p[at + 2]) << 8 | Int(p[at + 3])
      at += 4
      guard n > 0, at + n <= length else { break }
      out.append(contentsOf: start)
      out.append(p + at, count: n)
      at += n
    }
  }
  return (out, isKey)
}
