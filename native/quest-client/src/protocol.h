// Was zwischen Mac und Quest über UDP geht. Gegenstück: native/mac-host/Sources/bgvr-host/Protocol.swift
// Alles little-endian (die Quest ist es auch). Jedes Paket: "BGVR", Typ, Version, zwei Bytes Flags.
#pragma once
#include <cstdint>
#include <cstring>

namespace wire {

constexpr uint16_t kPort = 47800;
constexpr uint32_t kMagic = 0x52564742;  // "BGVR"
constexpr uint8_t kVersion = 1;
constexpr int kMaxPacket = 1200;

enum Kind : uint8_t {
  kDiscover = 1,
  kAnnounce = 2,
  kPose = 3,
  kVideo = 4,
  kKeyRequest = 5,
  kPing = 6,
  kPong = 7,
  kStats = 8,
  kMenu = 9,     // Mac → Quest: Spiele-Menü und Zustand, Text (Zeilen, Felder mit Tab), siehe main.swift sendMenu
  kSelect = 10,  // Quest → Mac: Spiel wählen, Text = Kennung; leer = zurück ins Menü
  kAudio = 11,   // Mac → Quest: Ton, AudioHeader + Stereo-PCM 16 Bit 48 kHz (AudioCapture.swift)
};

enum VideoFlags : uint8_t { kKey = 1, kHevc = 2, kFlat = 4, kFlipY = 8 };

#pragma pack(push, 1)
struct Header {
  uint32_t magic;
  uint8_t kind;
  uint8_t version;
  uint16_t flags;
};

struct Pose7 {
  float x, y, z, qx, qy, qz, qw;
};

struct Eye {
  Pose7 pose;
  float angleLeft, angleRight, angleUp, angleDown;
};

struct HandWire {
  uint8_t valid;
  uint8_t pad[3];
  Pose7 aim;
  float buttons[7];  // xr-standard: Trigger, Griff, -, Stick drücken, A/X, B/Y, Daumenauflage
  float axes[4];     // 2/3 = Stick
};

/// Quest → Mac, je Bild der Brille einmal. Flags: Bit 0 = bitte Schlüsselbild.
struct PosePacket {
  Header h;
  uint32_t seq;
  int64_t sendNs;     // CLOCK_MONOTONIC der Quest beim Senden
  int64_t displayNs;  // vorhergesagte Anzeigezeit dieses Bildes (CLOCK_MONOTONIC)
  float predictMs;    // so weit soll der Mac vorhersagen (gemessene Kette)
  Pose7 head;
  float angVel[3];
  float linVel[3];
  float ipd;
  Eye eyes[2];
  HandWire hands[2];
  /// Wo der Strahl jeder Hand die Leinwand trifft: u, v (0…1, links oben = 0,0); −1 = daneben.
  /// Der Mac macht daraus die Mausposition (Profile mit „zeiger“). Ältere Hosts lesen es nicht.
  float pointer[4];
  /// Griffpose je Hand (OpenXR grip/pose): so halten Spiele (SteamVR, OpenXR) ihre Handmodelle.
  /// `aim` zeigt dagegen den Strahl. Ältere Empfänger lesen es nicht.
  Pose7 grip[2];
};

/// Mac → Quest, ein Stück eines Bildes; danach die Nutzdaten.
struct VideoHeader {
  Header h;
  uint32_t frameId;
  uint16_t chunk;
  uint16_t chunks;
  uint32_t frameBytes;
  uint32_t poseSeq;
  int64_t poseSendNs;  // Echo von PosePacket.sendNs (Uhr der Quest)
  int64_t macRxNs;     // Uhr des Macs, als die Pose ankam
  uint32_t waitUs;     // Pose da → Rendern beginnt
  uint32_t renderUs;
  uint32_t encodeUs;
  uint32_t macTotalUs;  // Pose da → erstes Paket hinaus
  uint16_t width;
  uint16_t height;
  uint8_t flags;
  uint8_t pad[3];
  Eye eyes[2];  // so wurde gerendert — so geht es in die Projektionsebene
};

struct AudioHeader {
  Header h;
  uint32_t seq;
  uint16_t frames;
  uint8_t channels;
  uint8_t pad;
};

struct PingPacket {
  Header h;
  int64_t questNs;
};

struct PongPacket {
  Header h;
  int64_t questNs;
  int64_t macNs;
};
#pragma pack(pop)

static_assert(sizeof(PosePacket) == 8 + 336 + 56, "Posenpaket passt nicht zu Protocol.swift");
static_assert(sizeof(VideoHeader) == 152, "Bildkopf passt nicht zu Protocol.swift");
constexpr int kVideoPayload = kMaxPacket - (int)sizeof(VideoHeader);

inline void fillHeader(Header& h, Kind kind, uint16_t flags = 0) {
  h.magic = kMagic;
  h.kind = kind;
  h.version = kVersion;
  h.flags = flags;
}

}  // namespace wire
