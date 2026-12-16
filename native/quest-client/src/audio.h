// Ton vom Mac abspielen: rohes PCM aus dem Netz (wire::kAudio) → Ringpuffer → AAudio.
#pragma once
#include <aaudio/AAudio.h>

#include <atomic>
#include <cstdint>
#include <mutex>
#include <vector>

class AudioOut {
 public:
  AudioOut();
  ~AudioOut();
  /// Vom Netz-Thread: ein Paket, `frames` Stereo-Werte 16 Bit verschachtelt.
  void push(const int16_t* data, int frames);
  /// Pause (App im Hintergrund) und weiter.
  void pause();
  void resume();
  std::atomic<int> underruns{0}, dropped{0}, packets{0}, peak{0};  // peak: lautester Wert seit dem Abholen
  int bufferedMs();

 private:
  static aaudio_data_callback_result_t onData(AAudioStream*, void* self, void* out, int32_t frames);
  static void onError(AAudioStream*, void* self, aaudio_result_t err);
  void open();
  void close();
  std::mutex mutex_;
  std::vector<int16_t> ring_;  // Stereo verschachtelt
  size_t read_ = 0, fill_ = 0;  // in Frames
  bool primed_ = false;
  AAudioStream* stream_ = nullptr;
  std::atomic<bool> reopen_{false};
  bool paused_ = false;
};
