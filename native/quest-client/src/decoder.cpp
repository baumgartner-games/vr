#include "decoder.h"

#include <android/hardware_buffer.h>
#include <android/log.h>
#include <media/NdkMediaFormat.h>

#include <cstring>

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "BGVR", __VA_ARGS__)

bool Decoder::start(int width, int height, bool hevc) {
  stop();
  width_ = width;
  height_ = height;
  hevc_ = hevc;
  const char* mime = hevc ? "video/hevc" : "video/avc";
  // Puffer, die die GPU direkt lesen kann. Genug, damit Decoder und Bildschleife sich nicht blockieren.
  media_status_t st = AImageReader_newWithUsage(width, height, AIMAGE_FORMAT_PRIVATE,
                                                AHARDWAREBUFFER_USAGE_GPU_SAMPLED_IMAGE, 6, &reader_);
  if (st != AMEDIA_OK) {
    LOG("AImageReader: %d", st);
    return false;
  }
  ANativeWindow* window = nullptr;
  AImageReader_getWindow(reader_, &window);
  codec_ = AMediaCodec_createDecoderByType(mime);
  if (!codec_) {
    LOG("kein Decoder für %s", mime);
    return false;
  }
  char* name = nullptr;
  if (AMediaCodec_getName(codec_, &name) == AMEDIA_OK && name) {
    LOG("Decoder %s für %s %dx%d", name, mime, width, height);
    AMediaCodec_releaseName(codec_, name);
  }
  AMediaFormat* format = AMediaFormat_new();
  AMediaFormat_setString(format, AMEDIAFORMAT_KEY_MIME, mime);
  AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_WIDTH, width);
  AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_HEIGHT, height);
  AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_MAX_INPUT_SIZE, 4 * 1024 * 1024);
  // KEY_LOW_LATENCY (Android 11) und dasselbe als Qualcomm-Schlüssel, dazu Echtzeit-Priorität.
  AMediaFormat_setInt32(format, "low-latency", 1);
  AMediaFormat_setInt32(format, "vendor.qti-ext-dec-low-latency.enable", 1);
  AMediaFormat_setInt32(format, "vendor.qti-ext-dec-picture-order.enable", 1);
  AMediaFormat_setInt32(format, "priority", 0);
  st = AMediaCodec_configure(codec_, format, window, nullptr, 0);
  AMediaFormat_delete(format);
  if (st != AMEDIA_OK) {
    LOG("configure: %d", st);
    return false;
  }
  st = AMediaCodec_start(codec_);
  if (st != AMEDIA_OK) {
    LOG("start: %d", st);
    return false;
  }
  AMediaFormat* in = AMediaCodec_getInputFormat(codec_);
  int32_t ll = 0;
  lowLatency_ = in && AMediaFormat_getInt32(in, "low-latency", &ll) && ll == 1;
  if (in) {
    LOG("Eingabeformat: %s", AMediaFormat_toString(in));
    AMediaFormat_delete(in);
  }
  stop_ = false;
  out_ = std::thread([this] { drain(); });
  return true;
}

void Decoder::stop() {
  stop_ = true;
  if (out_.joinable()) out_.join();
  if (codec_) {
    AMediaCodec_stop(codec_);
    AMediaCodec_delete(codec_);
    codec_ = nullptr;
  }
  if (reader_) {
    AImageReader_delete(reader_);
    reader_ = nullptr;
  }
  width_ = height_ = 0;
}

bool Decoder::feed(const uint8_t* data, size_t size, int64_t pts) {
  if (!codec_) return false;
  ssize_t idx = AMediaCodec_dequeueInputBuffer(codec_, 10000);  // 10 ms: bei 4 ms gingen große Bilder verloren
  if (idx < 0) return false;
  size_t cap = 0;
  uint8_t* buf = AMediaCodec_getInputBuffer(codec_, idx, &cap);
  if (!buf || cap < size) {
    AMediaCodec_queueInputBuffer(codec_, idx, 0, 0, pts, 0);
    return false;
  }
  memcpy(buf, data, size);
  return AMediaCodec_queueInputBuffer(codec_, idx, 0, size, pts, 0) == AMEDIA_OK;
}

void Decoder::drain() {
  while (!stop_) {
    AMediaCodecBufferInfo info;
    ssize_t idx = AMediaCodec_dequeueOutputBuffer(codec_, &info, 2000);
    if (idx >= 0) {
      // Gleich in die Fläche: Der AImageReader bekommt das Bild ohne Kopie.
      AMediaCodec_releaseOutputBuffer(codec_, idx, true);
      onDecoded_(info.presentationTimeUs);
    } else if (idx == AMEDIACODEC_INFO_OUTPUT_FORMAT_CHANGED) {
      AMediaFormat* f = AMediaCodec_getOutputFormat(codec_);
      LOG("Ausgabeformat: %s", AMediaFormat_toString(f));
      AMediaFormat_delete(f);
    }
  }
}
