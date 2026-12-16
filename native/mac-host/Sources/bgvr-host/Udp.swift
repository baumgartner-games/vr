// Ein UDP-Socket (POSIX), blockierendes Lesen auf eigenem Thread.
import Darwin
import Foundation

final class UdpSocket {
  let fd: Int32
  private var closed = false

  init(port: UInt16) throws {
    fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
    guard fd >= 0 else { throw NSError(domain: "udp", code: Int(errno)) }
    var one: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &one, socklen_t(MemoryLayout<Int32>.size))
    var buf: Int32 = 4 * 1024 * 1024
    setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &buf, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &buf, socklen_t(MemoryLayout<Int32>.size))
    // Pakete als „interaktiv“ markieren (WMM-Sprachklasse im WLAN), wenn der Router es beachtet.
    var tos: Int32 = 0xB8
    setsockopt(fd, IPPROTO_IP, IP_TOS, &tos, socklen_t(MemoryLayout<Int32>.size))
    var addr = sockaddr_in()
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = port.bigEndian
    addr.sin_addr.s_addr = INADDR_ANY
    let ok = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
      }
    }
    guard ok == 0 else { throw NSError(domain: "udp bind", code: Int(errno)) }
  }

  func send(_ data: Data, to addr: sockaddr_in) {
    var a = addr
    data.withUnsafeBytes { raw in
      _ = withUnsafePointer(to: &a) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
          sendto(fd, raw.baseAddress, raw.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
        }
      }
    }
  }

  /// Schließen; der Lese-Thread endet damit.
  func close() {
    guard !closed else { return }
    closed = true
    shutdown(fd, SHUT_RDWR)
    Darwin.close(fd)
  }

  /// Liest auf einem eigenen Thread, bis `close()`.
  func startReceiving(_ handler: @escaping (Data, sockaddr_in) -> Void) {
    let thread = Thread { [fd, weak self] in
      var buffer = [UInt8](repeating: 0, count: 65536)
      while true {
        var from = sockaddr_in()
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        let n = withUnsafeMutablePointer(to: &from) {
          $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
            recvfrom(fd, &buffer, buffer.count, 0, $0, &len)
          }
        }
        if n > 0 {
          handler(Data(buffer[0..<n]), from)
        } else if n < 0, self?.closed ?? true {
          return
        }
      }
    }
    thread.qualityOfService = .userInteractive
    thread.start()
  }
}

func describe(_ a: sockaddr_in) -> String {
  var addr = a.sin_addr
  var buf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
  inet_ntop(AF_INET, &addr, &buf, socklen_t(INET_ADDRSTRLEN))
  return "\(String(cString: buf)):\(UInt16(bigEndian: a.sin_port))"
}
