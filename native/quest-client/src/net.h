// UDP zum Mac: Finden per Broadcast, Posen hinauf, Bildstücke zusammensetzen, Uhrvergleich.
#pragma once
#include <netinet/in.h>

#include <atomic>
#include <cstdint>
#include <functional>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "audio.h"
#include "protocol.h"

int64_t nowNs();

/// Ein vollständiges Bild, so wie es aus dem Netz kommt.
struct FrameIn {
  wire::VideoHeader head;  // Kopf des ersten Stücks (alle tragen denselben)
  std::vector<uint8_t> data;
  int64_t firstRxNs = 0;
  int64_t lastRxNs = 0;
};

struct HostInfo {
  sockaddr_in addr{};
  std::string name;
  int width = 0, height = 0;
  bool flat = false;
};

class Net {
 public:
  /// `onFrame` kommt auf dem Netz-Thread, in Bildreihenfolge, nur Bilder, die dekodierbar sind.
  explicit Net(std::function<void(FrameIn&)> onFrame) : onFrame_(std::move(onFrame)) {}
  ~Net();
  /// `fixedHost`: IP aus dem Intent (`--es host …`) — sonst wird gesucht.
  bool start(const std::string& fixedHost);
  void sendPose(wire::PosePacket& p);
  void sendStats(const std::string& text);
  void requestKey();
  /// Spiel wählen (leer = zurück ins Menü).
  void sendSelect(const std::string& id);
  /// Neuester Menü-Text vom Mac und eine Nummer, die mit jedem neuen steigt (0 = nie bekommen).
  int menu(std::string& text) {
    std::lock_guard<std::mutex> l(menuMutex_);
    text = menu_;
    return menuVersion_;
  }
  /// Ton vom Mac (nil, wenn AAudio nicht aufging).
  AudioOut* audio() { return audio_; }
  void setAudio(AudioOut* a) { audio_ = a; }
  bool connected() const { return hasHost_; }
  HostInfo host() {
    std::lock_guard<std::mutex> l(hostMutex_);
    return host_;
  }
  /// Uhr des Macs minus Uhr der Quest (ns), aus dem Ping mit der kürzesten Laufzeit.
  int64_t clockOffset() const { return offset_; }
  int64_t rttNs() const { return bestRtt_; }
  bool needKey() const { return needKey_; }
  /// Ein vollständiges Bild kam nicht in den Decoder (kein Eingabepuffer frei): alles Folgende
  /// baut darauf auf — bis zum nächsten Schlüsselbild verwerfen und eines anfordern.
  void lostAfterComplete() {
    needKey_ = true;
    framesDropped++;
  }

  // Zähler je Sekunde (Netz-Thread schreibt, Bildschleife liest und setzt zurück).
  std::atomic<int> framesComplete{0}, framesDropped{0}, packets{0}, keyRequests{0};
  std::atomic<int64_t> bytes{0};

 private:
  void loop();
  void onPacket(const uint8_t* buf, int n, const sockaddr_in& from);
  void onVideo(const uint8_t* buf, int n);
  void complete(FrameIn& f);

  std::function<void(FrameIn&)> onFrame_;
  AudioOut* audio_ = nullptr;
  std::mutex menuMutex_;
  std::string menu_;
  int menuVersion_ = 0;
  int fd_ = -1;
  std::thread thread_;
  std::atomic<bool> stop_{false};
  std::mutex hostMutex_;
  HostInfo host_;
  std::atomic<bool> hasHost_{false};
  std::atomic<int64_t> offset_{0};
  std::atomic<int64_t> bestRtt_{0};
  int64_t bestRttAt_ = 0;
  int64_t lastPing_ = 0, lastDiscover_ = 0, lastKeyReq_ = 0;

  // Zusammensetzen
  struct Slot {
    FrameIn frame;
    std::vector<uint8_t> got;
    int count = 0;
    bool used = false;
  };
  Slot slots_[4];
  int64_t lastFed_ = -1;      // letzte weitergegebene Bildnummer
  uint32_t newestSeen_ = 0;
  std::atomic<bool> needKey_{true};
};
