#include "audio.h"

#include <android/log.h>

#include <algorithm>
#include <cstdlib>
#include <cstring>

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "BGVR", __VA_ARGS__)

namespace {
constexpr int kRate = 48000;
constexpr size_t kCap = kRate / 2;           // 500 ms Platz
constexpr size_t kTarget = kRate * 40 / 1000;  // so viel vorhalten, bevor es losgeht (40 ms)
constexpr size_t kMax = kRate * 120 / 1000;    // mehr als das: Mac läuft voraus, auf das Ziel kürzen
}  // namespace

AudioOut::AudioOut() : ring_(kCap * 2) { open(); }
AudioOut::~AudioOut() { close(); }

void AudioOut::open() {
  AAudioStreamBuilder* b = nullptr;
  if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return;
  AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_I16);
  AAudioStreamBuilder_setChannelCount(b, 2);
  AAudioStreamBuilder_setSampleRate(b, kRate);
  AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
  AAudioStreamBuilder_setSharingMode(b, AAUDIO_SHARING_MODE_SHARED);
  AAudioStreamBuilder_setUsage(b, AAUDIO_USAGE_GAME);
  AAudioStreamBuilder_setDataCallback(b, onData, this);
  AAudioStreamBuilder_setErrorCallback(b, onError, this);
  aaudio_result_t r = AAudioStreamBuilder_openStream(b, &stream_);
  AAudioStreamBuilder_delete(b);
  if (r != AAUDIO_OK) {
    LOG("Ton: AAudio geht nicht auf (%s)", AAudio_convertResultToText(r));
    stream_ = nullptr;
    return;
  }
  LOG("Ton: AAudio %d Hz, %d Kanäle, Puffer %d Frames", AAudioStream_getSampleRate(stream_),
      AAudioStream_getChannelCount(stream_), AAudioStream_getBufferSizeInFrames(stream_));
  if (!paused_) AAudioStream_requestStart(stream_);
}

void AudioOut::close() {
  if (!stream_) return;
  AAudioStream_requestStop(stream_);
  AAudioStream_close(stream_);
  stream_ = nullptr;
}

void AudioOut::pause() {
  paused_ = true;
  if (stream_) AAudioStream_requestPause(stream_);
}

void AudioOut::resume() {
  paused_ = false;
  {
    std::lock_guard<std::mutex> l(mutex_);
    fill_ = 0;
    primed_ = false;
  }
  if (stream_) AAudioStream_requestStart(stream_);
}

int AudioOut::bufferedMs() {
  std::lock_guard<std::mutex> l(mutex_);
  return int(fill_ * 1000 / kRate);
}

void AudioOut::push(const int16_t* data, int frames) {
  // Ausgang verloren (Kopfhörer, Audiodienst neu)? Hier neu öffnen, nicht im Rückruf.
  if (reopen_.exchange(false)) {
    close();
    open();
  }
  packets++;
  int pk = 0;
  for (int i = 0; i < frames * 2; i++) pk = std::max(pk, std::abs((int)data[i]));
  if (pk > peak) peak = pk;
  std::lock_guard<std::mutex> l(mutex_);
  for (int i = 0; i < frames; i++) {
    if (fill_ >= kCap) break;
    size_t w = (read_ + fill_) % kCap;
    ring_[w * 2] = data[i * 2];
    ring_[w * 2 + 1] = data[i * 2 + 1];
    fill_++;
  }
  if (fill_ > kMax) {
    // Zu weit hinterher (die Uhren laufen etwas auseinander oder ein Stau löste sich): springen.
    size_t drop = fill_ - kTarget;
    read_ = (read_ + drop) % kCap;
    fill_ -= drop;
    dropped++;
  }
}

aaudio_data_callback_result_t AudioOut::onData(AAudioStream*, void* self, void* out, int32_t frames) {
  auto* a = (AudioOut*)self;
  auto* o = (int16_t*)out;
  std::lock_guard<std::mutex> l(a->mutex_);
  if (!a->primed_ && a->fill_ >= kTarget) a->primed_ = true;
  int32_t n = 0;
  if (a->primed_) {
    n = (int32_t)std::min<size_t>(frames, a->fill_);
    for (int32_t i = 0; i < n; i++) {
      size_t r = (a->read_ + i) % kCap;
      o[i * 2] = a->ring_[r * 2];
      o[i * 2 + 1] = a->ring_[r * 2 + 1];
    }
    a->read_ = (a->read_ + n) % kCap;
    a->fill_ -= n;
    if (n < frames) {
      // Leer gelaufen: neu vorhalten, damit es nicht dauernd stottert.
      a->primed_ = false;
      a->underruns++;
    }
  }
  if (n < frames) memset(o + n * 2, 0, size_t(frames - n) * 4);
  return AAUDIO_CALLBACK_RESULT_CONTINUE;
}

void AudioOut::onError(AAudioStream*, void* self, aaudio_result_t err) {
  LOG("Ton: AAudio-Fehler %s, öffne neu", AAudio_convertResultToText(err));
  ((AudioOut*)self)->reopen_ = true;
}
