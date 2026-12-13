// MediaCodec im Niedrig-Latenz-Modus, Ausgabe direkt in einen AImageReader (GPU-Puffer,
// keine Kopie), den die Bildschleife als externe Textur liest.
#pragma once
#include <media/NdkImageReader.h>
#include <media/NdkMediaCodec.h>

#include <atomic>
#include <cstdint>
#include <functional>
#include <thread>

class Decoder {
 public:
  /// `onDecoded(pts)` kommt auf dem Ausgabe-Thread, sobald ein Bild fertig ist.
  explicit Decoder(std::function<void(int64_t pts)> onDecoded) : onDecoded_(std::move(onDecoded)) {}
  ~Decoder() { stop(); }

  bool running(int width, int height, bool hevc) const {
    return codec_ && width == width_ && height == height_ && hevc == hevc_;
  }
  bool start(int width, int height, bool hevc);
  void stop();
  /// Eine ganze Zugriffseinheit (Annex B). `pts` in µs — wir nehmen die Bildnummer.
  bool feed(const uint8_t* data, size_t size, int64_t pts);
  AImageReader* reader() const { return reader_; }
  bool lowLatency() const { return lowLatency_; }

 private:
  void drain();
  std::function<void(int64_t)> onDecoded_;
  AMediaCodec* codec_ = nullptr;
  AImageReader* reader_ = nullptr;
  std::thread out_;
  std::atomic<bool> stop_{false};
  int width_ = 0, height_ = 0;
  bool hevc_ = false;
  bool lowLatency_ = false;
};
