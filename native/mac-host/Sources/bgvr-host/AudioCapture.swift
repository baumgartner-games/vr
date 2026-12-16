// Ton für die Quest: der ganze Systemton des Macs per ScreenCaptureKit (Spiele unter CrossOver
// spielen ganz normal über CoreAudio). Geht als rohes PCM (48 kHz, Stereo, 16 Bit, 5 ms je Paket,
// rund 1,5 Mbit/s) an die Quest — kein Codec, ein verlorenes Paket ist nur ein Knackser.
// Gegenstück: native/quest-client/src/audio.cpp.
import AVFoundation
import CoreMedia
import Foundation
import ScreenCaptureKit

final class AudioCapture: NSObject, SCStreamOutput, SCStreamDelegate {
  static let rate = 48000
  static let framesPerPacket = 240  // 5 ms

  private var stream: SCStream?
  private let queue = DispatchQueue(label: "audio-capture", qos: .userInteractive)
  private let send: (Data) -> Void
  private var seq: UInt32 = 0
  private var pending: [Int16] = []  // verschachtelt L, R, L, R …
  private var starting = false
  private(set) var running = false
  /// Pakete seit dem letzten Abholen (für die Zeile je Sekunde).
  private(set) var packets = 0

  init(send: @escaping (Data) -> Void) {
    self.send = send
  }

  func start() {
    guard !running, !starting else { return }
    starting = true
    Task {
      defer { self.starting = false }
      do {
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        guard let display = content.displays.first else { return }
        let config = SCStreamConfiguration()
        config.capturesAudio = true
        config.excludesCurrentProcessAudio = true
        config.sampleRate = AudioCapture.rate
        config.channelCount = 2
        // Bild braucht es nicht: so klein und selten wie möglich.
        config.width = 2
        config.height = 2
        config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
        let s = SCStream(filter: SCContentFilter(display: display, excludingWindows: []), configuration: config, delegate: self)
        try s.addStreamOutput(self, type: .audio, sampleHandlerQueue: queue)
        try await s.startCapture()
        self.stream = s
        self.running = true
        print("[ton] Systemton geht an die Quest (48 kHz Stereo)")
      } catch {
        print("[ton] Aufnahme geht nicht: \(error.localizedDescription)")
      }
    }
  }

  func stop() {
    guard running else { return }
    running = false
    let old = stream
    stream = nil
    Task { try? await old?.stopCapture() }
    queue.async { self.pending.removeAll() }
    print("[ton] aus")
  }

  func takePackets() -> Int {
    defer { packets = 0 }
    return packets
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .audio, running, let fmt = CMSampleBufferGetFormatDescription(sample),
      let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(fmt)?.pointee,
      asbd.mFormatID == kAudioFormatLinearPCM
    else { return }
    let frames = CMSampleBufferGetNumSamples(sample)
    guard frames > 0 else { return }
    var blockBuffer: CMBlockBuffer?
    var size = 0
    CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
      sample, bufferListSizeNeededOut: &size, bufferListOut: nil, bufferListSize: 0,
      blockBufferAllocator: nil, blockBufferMemoryAllocator: nil, flags: 0, blockBufferOut: nil)
    let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: 16)
    defer { raw.deallocate() }
    let abl = raw.bindMemory(to: AudioBufferList.self, capacity: 1)
    guard
      CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(
        sample, bufferListSizeNeededOut: nil, bufferListOut: abl, bufferListSize: size,
        blockBufferAllocator: nil, blockBufferMemoryAllocator: nil,
        flags: kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment, blockBufferOut: &blockBuffer) == noErr
    else { return }
    let buffers = UnsafeMutableAudioBufferListPointer(abl)
    let isFloat = asbd.mFormatFlags & kAudioFormatFlagIsFloat != 0
    let nonInterleaved = asbd.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0
    let channels = Int(asbd.mChannelsPerFrame)
    guard isFloat, asbd.mBitsPerChannel == 32, channels >= 1 else { return }
    func value(_ ch: Int, _ i: Int) -> Float {
      let c = min(ch, channels - 1)
      if nonInterleaved {
        guard c < buffers.count, let d = buffers[c].mData else { return 0 }
        return d.assumingMemoryBound(to: Float.self)[i]
      }
      guard let d = buffers[0].mData else { return 0 }
      return d.assumingMemoryBound(to: Float.self)[i * channels + c]
    }
    pending.reserveCapacity(pending.count + frames * 2)
    for i in 0..<frames {
      for ch in 0..<2 {
        let v = max(-1, min(1, value(ch, i)))
        pending.append(Int16(v * 32767))
      }
    }
    let per = AudioCapture.framesPerPacket * 2
    var at = 0
    while pending.count - at >= per {
      var w = ByteWriter(kind: .audio, capacity: 16 + per * 2)
      w.u32(seq)
      w.u16(UInt16(AudioCapture.framesPerPacket))
      w.u8(2)
      w.u8(0)
      pending[at..<at + per].withUnsafeBytes { w.data.append(contentsOf: $0) }
      seq &+= 1
      at += per
      packets += 1
      send(w.data)
    }
    pending.removeFirst(at)
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    print("[ton] Aufnahme beendet: \(error.localizedDescription)")
    if self.stream === stream {
      self.stream = nil
      running = false
    }
  }
}
