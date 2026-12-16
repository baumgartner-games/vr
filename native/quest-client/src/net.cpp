#include "net.h"

#include <android/log.h>
#include <arpa/inet.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include <ctime>

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "BGVR", __VA_ARGS__)

int64_t nowNs() {
  timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return int64_t(ts.tv_sec) * 1000000000LL + ts.tv_nsec;
}

Net::~Net() {
  stop_ = true;
  if (thread_.joinable()) thread_.join();
  if (fd_ >= 0) close(fd_);
}

bool Net::start(const std::string& fixedHost) {
  fd_ = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
  if (fd_ < 0) return false;
  int one = 1;
  setsockopt(fd_, SOL_SOCKET, SO_BROADCAST, &one, sizeof(one));
  int buf = 8 * 1024 * 1024;
  setsockopt(fd_, SOL_SOCKET, SO_RCVBUF, &buf, sizeof(buf));
  int tos = 0xB8;
  setsockopt(fd_, IPPROTO_IP, IP_TOS, &tos, sizeof(tos));
  sockaddr_in local{};
  local.sin_family = AF_INET;
  local.sin_port = 0;
  local.sin_addr.s_addr = INADDR_ANY;
  bind(fd_, (sockaddr*)&local, sizeof(local));
  if (!fixedHost.empty()) {
    HostInfo h;
    h.addr.sin_family = AF_INET;
    h.addr.sin_port = htons(wire::kPort);
    inet_pton(AF_INET, fixedHost.c_str(), &h.addr.sin_addr);
    h.name = fixedHost;
    {
      std::lock_guard<std::mutex> l(hostMutex_);
      host_ = h;
    }
    hasHost_ = true;
    LOG("Mac fest eingestellt: %s", fixedHost.c_str());
  }
  thread_ = std::thread([this] { loop(); });
  return true;
}

void Net::loop() {
  uint8_t buf[65536];
  while (!stop_) {
    int64_t now = nowNs();
    // Suchen: Broadcast, bis sich ein Mac meldet (der Quest-Browser könnte das nicht).
    if (!hasHost_ && now - lastDiscover_ > 500000000LL) {
      lastDiscover_ = now;
      wire::Header h;
      wire::fillHeader(h, wire::kDiscover);
      sockaddr_in to{};
      to.sin_family = AF_INET;
      to.sin_port = htons(wire::kPort);
      to.sin_addr.s_addr = INADDR_BROADCAST;
      sendto(fd_, &h, sizeof(h), 0, (sockaddr*)&to, sizeof(to));
    }
    if (hasHost_ && now - lastPing_ > 250000000LL) {
      lastPing_ = now;
      wire::PingPacket p;
      wire::fillHeader(p.h, wire::kPing);
      p.questNs = now;
      HostInfo h = host();
      sendto(fd_, &p, sizeof(p), 0, (sockaddr*)&h.addr, sizeof(h.addr));
    }
    if (hasHost_ && needKey_ && now - lastKeyReq_ > 100000000LL) requestKey();
    pollfd pfd{fd_, POLLIN, 0};
    if (poll(&pfd, 1, 50) <= 0) continue;
    while (true) {
      sockaddr_in from{};
      socklen_t len = sizeof(from);
      int n = recvfrom(fd_, buf, sizeof(buf), MSG_DONTWAIT, (sockaddr*)&from, &len);
      if (n <= 0) break;
      onPacket(buf, n, from);
    }
  }
}

void Net::onPacket(const uint8_t* buf, int n, const sockaddr_in& from) {
  if (n < (int)sizeof(wire::Header)) return;
  const auto* h = (const wire::Header*)buf;
  if (h->magic != wire::kMagic || h->version != wire::kVersion) return;
  packets++;
  switch (h->kind) {
    case wire::kAnnounce: {
      if (hasHost_ || n < 13) return;
      HostInfo info;
      info.addr = from;
      info.addr.sin_port = htons(wire::kPort);
      memcpy(&info.width, buf + 8, 2);
      info.width &= 0xffff;
      uint16_t hgt;
      memcpy(&hgt, buf + 10, 2);
      info.height = hgt;
      info.flat = buf[12] != 0;
      info.name.assign((const char*)buf + 13, n - 13);
      char ip[32];
      inet_ntop(AF_INET, &from.sin_addr, ip, sizeof(ip));
      LOG("Mac gefunden: %s (%s) %dx%d %s", info.name.c_str(), ip, info.width, info.height,
          info.flat ? "flach" : "VR");
      {
        std::lock_guard<std::mutex> l(hostMutex_);
        host_ = info;
      }
      hasHost_ = true;
      break;
    }
    case wire::kPong: {
      if (n < (int)sizeof(wire::PongPacket)) return;
      const auto* p = (const wire::PongPacket*)buf;
      int64_t now = nowNs();
      int64_t rtt = now - p->questNs;
      // Der kürzeste Ping der letzten 5 s gilt — der hatte am wenigsten Warteschlange.
      if (bestRtt_ == 0 || rtt <= bestRtt_ || now - bestRttAt_ > 5000000000LL) {
        bestRtt_ = rtt;
        bestRttAt_ = now;
        offset_ = p->macNs - (p->questNs + rtt / 2);
      }
      break;
    }
    case wire::kVideo:
      onVideo(buf, n);
      break;
    case wire::kAudio: {
      if (n < (int)sizeof(wire::AudioHeader) || !audio_) return;
      const auto* a = (const wire::AudioHeader*)buf;
      int frames = a->frames;
      if (a->channels != 2 || (int)sizeof(wire::AudioHeader) + frames * 4 > n) return;
      audio_->push((const int16_t*)(buf + sizeof(wire::AudioHeader)), frames);
      break;
    }
    case wire::kMenu: {
      std::string text((const char*)buf + sizeof(wire::Header), n - sizeof(wire::Header));
      std::lock_guard<std::mutex> l(menuMutex_);
      if (text != menu_ || menuVersion_ == 0) {
        menu_ = text;
        menuVersion_++;
      }
      break;
    }
    default:
      break;
  }
}

void Net::onVideo(const uint8_t* buf, int n) {
  if (n < (int)sizeof(wire::VideoHeader)) return;
  const auto* v = (const wire::VideoHeader*)buf;
  int64_t now = nowNs();
  bytes += n;
  // Älter als das zuletzt weitergegebene? Weg damit.
  if (lastFed_ >= 0 && int32_t(v->frameId - uint32_t(lastFed_)) <= 0) return;
  if (int32_t(v->frameId - newestSeen_) > 0) newestSeen_ = v->frameId;
  Slot* slot = nullptr;
  for (auto& s : slots_)
    if (s.used && s.frame.head.frameId == v->frameId) slot = &s;
  if (!slot) {
    // Freien oder ältesten Platz nehmen.
    for (auto& s : slots_)
      if (!s.used) slot = &s;
    if (!slot) {
      slot = &slots_[0];
      for (auto& s : slots_)
        if (int32_t(s.frame.head.frameId - slot->frame.head.frameId) < 0) slot = &s;
    }
    slot->used = true;
    slot->count = 0;
    slot->frame.head = *v;
    slot->frame.data.assign(v->frameBytes, 0);
    slot->got.assign(v->chunks, 0);
    slot->frame.firstRxNs = now;
  }
  if (v->chunk >= slot->got.size() || slot->got[v->chunk]) return;
  size_t at = size_t(v->chunk) * wire::kVideoPayload;
  size_t len = n - sizeof(wire::VideoHeader);
  if (at + len > slot->frame.data.size()) return;
  memcpy(slot->frame.data.data() + at, buf + sizeof(wire::VideoHeader), len);
  slot->got[v->chunk] = 1;
  slot->count++;
  slot->frame.lastRxNs = now;
  if (slot->count == (int)slot->got.size()) {
    slot->used = false;
    complete(slot->frame);
    // Alles Ältere ist jetzt verloren.
    for (auto& s : slots_)
      if (s.used && int32_t(s.frame.head.frameId - uint32_t(lastFed_)) <= 0) {
        s.used = false;
      }
  }
}

void Net::complete(FrameIn& f) {
  bool key = f.head.flags & wire::kKey;
  bool inOrder = lastFed_ < 0 || f.head.frameId == uint32_t(lastFed_ + 1);
  framesComplete++;
  if (!key && (needKey_ || !inOrder)) {
    // Ein Bild fehlt: P-Bilder bauen darauf auf. Ohne Schlüsselbild nur Matsch.
    if (!needKey_) LOG("Bild %u fehlt, bitte Schlüsselbild", uint32_t(lastFed_ + 1));
    needKey_ = true;
    framesDropped++;
    lastFed_ = f.head.frameId;
    return;
  }
  if (key) needKey_ = false;
  lastFed_ = f.head.frameId;
  onFrame_(f);
}

void Net::requestKey() {
  if (!hasHost_) return;
  lastKeyReq_ = nowNs();
  keyRequests++;
  wire::Header h;
  wire::fillHeader(h, wire::kKeyRequest);
  HostInfo host = this->host();
  sendto(fd_, &h, sizeof(h), 0, (sockaddr*)&host.addr, sizeof(host.addr));
}

void Net::sendPose(wire::PosePacket& p) {
  if (!hasHost_) return;
  wire::fillHeader(p.h, wire::kPose, needKey_ ? 1 : 0);
  HostInfo host = this->host();
  sendto(fd_, &p, sizeof(p), 0, (sockaddr*)&host.addr, sizeof(host.addr));
}

void Net::sendSelect(const std::string& id) {
  if (!hasHost_) return;
  std::vector<uint8_t> buf(sizeof(wire::Header) + id.size());
  wire::fillHeader(*(wire::Header*)buf.data(), wire::kSelect);
  memcpy(buf.data() + sizeof(wire::Header), id.data(), id.size());
  HostInfo host = this->host();
  // Zweimal: ein verlorenes Paket soll die Wahl nicht verschlucken (der Mac nimmt die zweite nicht doppelt).
  for (int i = 0; i < 2; i++) sendto(fd_, buf.data(), buf.size(), 0, (sockaddr*)&host.addr, sizeof(host.addr));
}

void Net::sendStats(const std::string& text) {
  if (!hasHost_) return;
  std::vector<uint8_t> buf(sizeof(wire::Header) + text.size());
  wire::fillHeader(*(wire::Header*)buf.data(), wire::kStats);
  memcpy(buf.data() + sizeof(wire::Header), text.data(), text.size());
  HostInfo host = this->host();
  sendto(fd_, buf.data(), buf.size(), 0, (sockaddr*)&host.addr, sizeof(host.addr));
}
