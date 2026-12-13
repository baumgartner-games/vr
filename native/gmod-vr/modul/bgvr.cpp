// Binäres Modul für Garry's Mod (clientseitig): Lua selbst hat kein UDP. Der Mac-Host
// (native/mac-host, --source=gmod) reicht jede Pose der Quest unverändert an 127.0.0.1:47801
// weiter; dieses Modul nimmt je Bild des Spiels die jüngste davon und gibt sie an Lua.
// Siehe docs/agents/gmod-vr.md.
//
//   require("bgvr")
//   local n = bgvr.Poll()      -- neue Posen seit dem letzten Aufruf (0 = keine)
//   local t = { bgvr.Pose() }  -- seq, Kopf (7), Augen 2 × (7 + 4), Hände 2 × (gültig, 7, 7, 4)
//   bgvr.Send("text")          -- an den Host (erscheint dort als [gmod] …)
//   bgvr.Command()             -- nächster Konsolenbefehl, der als „CMD …“ an 47801 kam (sonst nil)
//
// Befehle zum Prüfen ohne Tastatur: echo -n "CMD map gm_construct" | nc -u -w0 127.0.0.1 47801
// Der Port hört nur auf 127.0.0.1.
//
// Gegenstück des Posenpakets: native/quest-client/src/protocol.h (PosePacket).
#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <cstring>
#include <deque>
#include <string>

#include "GarrysMod/Lua/Interface.h"

using namespace GarrysMod::Lua;

namespace {

constexpr uint16_t kGamePort = 47801;  // hier hört das Modul
constexpr uint16_t kHostPort = 47802;  // hier hört der Host auf Nachrichten des Spiels
constexpr uint32_t kMagic = 0x52564742;  // "BGVR"
constexpr int kPoseBody = 320;

int sock = -1;
unsigned char latest[8 + kPoseBody];
bool have = false;
std::deque<std::string> commands;

/// Floats und Ganzzahlen little-endian aus dem Paket lesen (der Mac ist es auch, x86 unter Rosetta ebenso).
struct Reader {
  const unsigned char* p;
  float f() {
    float v;
    memcpy(&v, p, 4);
    p += 4;
    return v;
  }
  uint32_t u32() {
    uint32_t v;
    memcpy(&v, p, 4);
    p += 4;
    return v;
  }
  void skip(int n) { p += n; }
};

void openSocket() {
  if (sock >= 0) return;
  sock = socket(AF_INET, SOCK_DGRAM, 0);
  if (sock < 0) return;
  int one = 1;
  setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  sockaddr_in a{};
  a.sin_family = AF_INET;
  a.sin_port = htons(kGamePort);
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(sock, (sockaddr*)&a, sizeof a) != 0) {
    close(sock);
    sock = -1;
    return;
  }
  fcntl(sock, F_SETFL, fcntl(sock, F_GETFL) | O_NONBLOCK);
}

}  // namespace

/// Alle wartenden Pakete lesen, das jüngste Posenpaket behalten. Gibt die Anzahl neuer Posen zurück.
LUA_FUNCTION(Poll) {
  int n = 0;
  if (sock >= 0) {
    unsigned char buf[1500];
    for (;;) {
      ssize_t r = recv(sock, buf, sizeof buf, 0);
      if (r <= 0) break;
      uint32_t magic;
      memcpy(&magic, buf, 4);
      if (r >= 8 + kPoseBody && magic == kMagic && buf[4] == 3) {
        memcpy(latest, buf, 8 + kPoseBody);
        have = true;
        n++;
      } else if (r > 4 && memcmp(buf, "CMD ", 4) == 0 && commands.size() < 16) {
        commands.emplace_back((const char*)buf + 4, (size_t)(r - 4));
      }
    }
  }
  LUA->PushNumber(n);
  return 1;
}

/// Die jüngste Pose als viele Zahlen (Reihenfolge wie PosePacket, Zeiten weggelassen).
LUA_FUNCTION(Pose) {
  if (!have) return 0;
  Reader r{latest + 8};
  int count = 0;
  auto push = [&](double v) {
    LUA->PushNumber(v);
    count++;
  };
  push(r.u32());   // seq
  r.skip(8 + 8 + 4);  // sendNs, displayNs, predictMs
  for (int i = 0; i < 7; i++) push(r.f());  // Kopf
  r.skip(12 + 12);  // Winkel- und Ortsgeschwindigkeit
  push(r.f());      // ipd
  for (int e = 0; e < 2; e++)
    for (int i = 0; i < 11; i++) push(r.f());  // Pose (7) + Sichtfeld (4)
  for (int h = 0; h < 2; h++) {
    push(*r.p);  // gültig
    r.skip(4);
    for (int i = 0; i < 18; i++) push(r.f());  // Ziel (7), Knöpfe (7), Achsen (4)
  }
  return count;
}

/// Nächster wartender Konsolenbefehl oder nil.
LUA_FUNCTION(Command) {
  if (commands.empty()) return 0;
  LUA->PushString(commands.front().c_str());
  commands.pop_front();
  return 1;
}

/// Eine Textzeile an den Host (Statistik des Spiels).
LUA_FUNCTION(Send) {
  unsigned int len = 0;
  const char* s = LUA->CheckString(1);
  len = (unsigned int)strlen(s);
  if (sock >= 0) {
    sockaddr_in a{};
    a.sin_family = AF_INET;
    a.sin_port = htons(kHostPort);
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    sendto(sock, s, len, 0, (sockaddr*)&a, sizeof a);
  }
  return 0;
}

GMOD_MODULE_OPEN() {
  openSocket();
  LUA->PushSpecial(SPECIAL_GLOB);
  LUA->CreateTable();
  LUA->PushCFunction(Poll);
  LUA->SetField(-2, "Poll");
  LUA->PushCFunction(Pose);
  LUA->SetField(-2, "Pose");
  LUA->PushCFunction(Send);
  LUA->SetField(-2, "Send");
  LUA->PushCFunction(Command);
  LUA->SetField(-2, "Command");
  LUA->PushBool(sock >= 0);
  LUA->SetField(-2, "ok");
  LUA->SetField(-2, "bgvr");
  LUA->Pop();
  return 0;
}

GMOD_MODULE_CLOSE() {
  if (sock >= 0) close(sock);
  sock = -1;
  have = false;
  return 0;
}
