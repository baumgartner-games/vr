// Spiele starten und beenden (docs/agents/spielemenue.md): über Steam (`steam_osx -applaunch`,
// sonst fehlt den Spielen die App-ID) oder über ein Skript im Repository; beendet wird über den
// Prozess aus dem Profil.
import AppKit
import Foundation

final class GameRunner {
  let profiles: Profiles
  private let queue = DispatchQueue(label: "spiele")
  /// Spielprozess vorne? (für die Eingaben; alle 250 ms aufgefrischt, liest sich billig)
  private(set) var gameFront = false
  private var gamePid: pid_t = 0

  init(profiles: Profiles) {
    self.profiles = profiles
  }

  /// Vom Host gestartete Spiele (Profil, Startzeit) und das gewählte. Wer schnell umschaltet, wählt
  /// weiter, bevor das vorige Spiel einen Prozess hat; es kam dann später im Hintergrund hoch und
  /// lief neben dem nächsten weiter (14.12.2026: Gang Beasts, Starbound, Stardew neben Garry's Mod,
  /// das dadurch 20 statt 150 Bilder/s schaffte). Darum räumt `sweep` nicht gewählte ab, die bis
  /// drei Minuten nach ihrem Start noch auftauchen. Spiele, die man selbst am Mac startet, bleiben.
  private var launched: [String: (profile: GameProfile, at: Date)] = [:]
  private var current: String?
  private var currentProc: String?
  private var sweeping = false

  private func sweep() {
    for (id, entry) in launched where id != current {
      let proc = entry.profile.prozess
      if let proc, proc != currentProc, GameRunner.running(proc) {
        print("[spiele] \(entry.profile.titel) nicht mehr gewählt, beende")
        stopSync(entry.profile, keepLauncher: true)
      }
      if Date().timeIntervalSince(entry.at) > 180 { launched[id] = nil }
    }
    guard !launched.isEmpty else { sweeping = false; return }
    queue.asyncAfter(deadline: .now() + 2) { self.sweep() }
  }

  private func noteLaunch(_ p: GameProfile) {
    launched[p.id] = (p, Date())
    if !sweeping { sweeping = true; queue.asyncAfter(deadline: .now() + 2) { self.sweep() } }
  }

  /// Prozesse, deren **Programmpfad** `pattern` enthält. Nicht die ganze Kommandozeile (`pgrep -f`):
  /// die träfe auch jede Shell, in deren Befehl der Pfad vorkommt — und `pkill` beendete sie mit.
  /// Prozesse, deren Programmpfad `pattern` enthält. Echter Pfad über proc_pidpath — `ps -o comm`
  /// zeigt bei Spielen, die sich mit relativem Pfad starten (Terraria, SMAPI), nur „./Terraria.bin.osx“.
  static func pids(_ pattern: String) -> [pid_t] {
    let me = getpid()
    var list = [pid_t](repeating: 0, count: 4096)
    let n = Int(proc_listallpids(&list, Int32(list.count * MemoryLayout<pid_t>.size)))
    var buf = [CChar](repeating: 0, count: 4096)
    return list.prefix(max(0, n)).filter { pid in
      guard pid > 0, pid != me, proc_pidpath(pid, &buf, UInt32(buf.count)) > 0 else { return false }
      return String(cString: buf).contains(pattern)
    }
  }

  static func running(_ pattern: String) -> Bool { !pids(pattern).isEmpty }

  @discardableResult
  static func run(_ tool: String, _ args: [String], wait: Bool = true, cwd: URL? = nil) -> (status: Int32, out: String) {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: tool)
    p.arguments = args
    if let cwd { p.currentDirectoryURL = cwd }
    let pipe = Pipe()
    p.standardOutput = wait ? pipe : FileHandle.nullDevice
    p.standardError = wait ? pipe : FileHandle.nullDevice
    do { try p.run() } catch { return (-1, "\(error)") }
    guard wait else { return (0, "") }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    p.waitUntilExit()
    return (p.terminationStatus, String(decoding: data, as: UTF8.self))
  }

  /// Startet `next`; ein anderes laufendes Spiel wird vorher beendet. `done` kommt, wenn der
  /// Start abgeschickt ist (das Fenster kommt später).
  func start(_ next: GameProfile, previous: GameProfile?, done: @escaping (String?) -> Void) {
    queue.async {
      self.current = next.id
      self.currentProc = next.prozess
      if self.launched[next.id] != nil { self.launched[next.id]?.at = Date() }
      // Gleiches Spiel, anderer Inhalt (Garry's Mod: andere Karte) → umschalten statt neu starten.
      if let prev = previous, let proc = prev.prozess, proc == next.prozess, let sw = next.umschalten,
        GameRunner.running(proc)
      {
        GameRunner.sendUdp(sw.text, port: sw.udp)
        print("[spiele] \(next.titel): umgeschaltet (\(sw.text))")
        done(nil)
        return
      }
      if let prev = previous, prev.id != next.id { self.stopSync(prev) }
      self.noteLaunch(next)
      if let proc = next.prozess, GameRunner.running(proc) {
        print("[spiele] \(next.titel) läuft schon")
        self.focusSoon(next)
        done(nil)
        return
      }
      self.ensureScreen(next)
      if let script = next.skript, let first = script.first {
        let path = self.profiles.repoRoot.appendingPathComponent(first).path
        print("[spiele] \(next.titel): \(first) \(script.dropFirst().joined(separator: " "))")
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/bash")
        p.arguments = [path] + script.dropFirst()
        p.currentDirectoryURL = self.profiles.repoRoot
        if let env = next.umgebung {
          p.environment = ProcessInfo.processInfo.environment.merging(env) { $1 }
        }
        p.standardOutput = FileHandle.standardOutput
        p.standardError = FileHandle.standardError
        try? p.run()
        self.launcher = p
      } else if let id = next.steam, let rel = next.direkt, let dir = Steam.folder(id) {
        let exe = dir.appendingPathComponent(rel)
        print("[spiele] \(next.titel): direkt \(rel) \((next.argumente ?? []).joined(separator: " "))")
        let p = Process()
        p.executableURL = exe
        p.arguments = next.argumente ?? []
        p.currentDirectoryURL = exe.deletingLastPathComponent()
        var env = ProcessInfo.processInfo.environment
        env["SteamAppId"] = String(id)
        env["SteamGameId"] = String(id)
        p.environment = env.merging(next.umgebung ?? [:]) { $1 }
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { print("[spiele] \(next.titel) startet nicht: \(error)") }
      } else if let id = next.steam {
        print("[spiele] \(next.titel): steam -applaunch \(id) \((next.argumente ?? []).joined(separator: " "))")
        GameRunner.run(Steam.client, ["-applaunch", String(id)] + (next.argumente ?? []), wait: false)
      }
      self.focusSoon(next)
      done(nil)
    }
  }

  func stop(_ p: GameProfile) {
    queue.async {
      self.current = nil
      self.currentProc = nil
      self.stopSync(p)
      self.stopScreen()
    }
  }

  /// Virtueller Bildschirm (`native/gmod-vr/build/virtueller-bildschirm`, CGVirtualDisplay) als
  /// Hauptbildschirm, damit das Spiel dort in seiner Größe startet. Garry's Mod legt seinen eigenen
  /// an (`spiel-starten.sh`), darum hier nur für Profile mit `bildschirm`.
  private var screenProc: Process?
  private var screenSpec = ""

  private func ensureScreen(_ p: GameProfile) {
    guard let spec = p.bildschirm else { stopScreen(); return }
    let wh = spec.split(separator: "x").compactMap { Int($0) }
    guard wh.count == 2 else { print("[spiele] bildschirm \(spec)? erwartet BxH"); return }
    if let s = screenProc, s.isRunning, screenSpec == spec { return }
    stopScreen()
    let exe = profiles.repoRoot.appendingPathComponent("native/gmod-vr/build/virtueller-bildschirm")
    guard FileManager.default.isExecutableFile(atPath: exe.path) else {
      print("[spiele] kein \(exe.path) — Spiel startet auf dem echten Bildschirm")
      return
    }
    GameRunner.run("/usr/bin/pkill", ["-x", "virtueller-bildschirm"])
    let proc = Process()
    proc.executableURL = exe
    proc.arguments = [String(wh[0]), String(wh[1]), "60"]
    proc.standardOutput = FileHandle.nullDevice
    proc.standardError = FileHandle.nullDevice
    do { try proc.run() } catch { print("[spiele] virtueller Bildschirm: \(error)"); return }
    screenProc = proc
    screenSpec = spec
    for _ in 0..<40 {
      let main = CGMainDisplayID()
      if CGDisplayPixelsWide(main) == wh[0] && CGDisplayPixelsHigh(main) == wh[1] { break }
      Thread.sleep(forTimeInterval: 0.1)
    }
    print("[spiele] virtueller Bildschirm \(spec) ist Hauptbildschirm")
  }

  private func stopScreen() {
    guard let s = screenProc else { return }
    if s.isRunning {
      s.terminate()
      s.waitUntilExit()
      print("[spiele] virtueller Bildschirm \(screenSpec) weg")
    }
    screenProc = nil
    screenSpec = ""
  }

  /// Das Startskript (wartet, bis das Spiel geladen ist) — beim Zurück mit beenden.
  private var launcher: Process?

  private func stopSync(_ p: GameProfile, keepLauncher: Bool = false) {
    if !keepLauncher {
      if let l = launcher, l.isRunning { l.terminate() }
      launcher = nil
    }
    guard let proc = p.prozess, GameRunner.running(proc) else { return }
    print("[spiele] beende \(p.titel)")
    for pid in GameRunner.pids(proc) { kill(pid, SIGTERM) }
    for _ in 0..<40 {
      if !GameRunner.running(proc) { return }
      Thread.sleep(forTimeInterval: 0.25)
    }
    for pid in GameRunner.pids(proc) { kill(pid, SIGKILL) }
    Thread.sleep(forTimeInterval: 0.5)
  }

  static func sendUdp(_ text: String, port: UInt16) {
    guard let sock = try? UdpSocket(port: 0) else { return }
    var addr = sockaddr_in()
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = port.bigEndian
    addr.sin_addr.s_addr = inet_addr("127.0.0.1")
    sock.send(Data(text.utf8), to: addr)
    sock.close()
  }

  // MARK: - Vorne?

  /// Das Programm des Spiels: zuerst nach Programmpfad (`prozess`), sonst nach Namen — nie ein
  /// Hilfsprozess von macOS („ThemeWidgetControlViewService (Stardew Valley)“ hat den Namen im Titel).
  private func matches(_ a: NSRunningApplication, _ p: GameProfile) -> Bool {
    if let proc = p.prozess, let path = a.executableURL?.path { return path.contains(proc) }
    guard a.activationPolicy != .prohibited, let w = p.fenster?.lowercased(),
      let name = a.localizedName?.lowercased()
    else { return false }
    return name.contains(w)
  }

  private func app(for p: GameProfile) -> NSRunningApplication? {
    let apps = NSWorkspace.shared.runningApplications.filter { matches($0, p) }
    return apps.first { $0.activationPolicy == .regular } ?? apps.first
  }

  /// Nach dem Start einige Male versuchen, das Spiel nach vorne zu holen (Tasten gehen nur dorthin).
  private func focusSoon(_ p: GameProfile) {
    for delay in [3.0, 8.0, 15.0, 25.0, 40.0] {
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
        guard let self, let a = self.app(for: p), !a.isActive else { return }
        a.activate(options: [])
      }
    }
  }

  /// Alle 250 ms vom Host: Ist das aktive Spiel vorne?
  func refreshFront(_ p: GameProfile?) {
    guard let p else {
      gameFront = false
      return
    }
    let front = NSWorkspace.shared.frontmostApplication
    if let front, matches(front, p) {
      gamePid = front.processIdentifier
    } else if gamePid == 0 || NSRunningApplication(processIdentifier: gamePid) == nil {
      gamePid = app(for: p)?.processIdentifier ?? 0
    }
    gameFront = gamePid != 0 && front?.processIdentifier == gamePid
    // Wer in der Brille spielt, sieht den Mac nicht: rutscht das Spiel nach hinten (Dialog, anderes
    // Programm), alle 3 s wieder nach vorne holen — sonst gehen keine Tasten hinaus (14.12.2026).
    if !gameFront, gamePid != 0, monoNs() - lastActivateNs > 3_000_000_000,
      let app = NSRunningApplication(processIdentifier: gamePid)
    {
      lastActivateNs = monoNs()
      app.activate(options: [])
      print("[spiele] \(p.titel) wieder nach vorne (vorne war: \(front?.localizedName ?? "?"))")
    }
  }
  private var lastActivateNs: UInt64 = 0
}
