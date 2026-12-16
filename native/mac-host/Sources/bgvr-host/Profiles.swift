// Spiele als Profile (docs/agents/spielemenue.md). Die Tabelle steht in native/mac-host/spiele.json:
// Steam-ID, Start, Bildquelle, Fenster, Prozess, Eingabe-Belegung, Leinwand. Der Host meldet der
// Quest nur, was auf diesem Mac installiert ist; ein neues Spiel ist ein neuer Eintrag dort.
import Foundation

struct Canvas: Codable {
  /// Breite der Leinwand in Metern, Abstand vom Startpunkt, Krümmungsradius (0 = flach).
  var breite: Float = 3.6
  var abstand: Float = 2.2
  var radius: Float = 3.0
  /// Höhe der Leinwandmitte über dem Kopf beim Start (m, negativ = tiefer).
  var hoehe: Float = 0
}

struct GameProfile: Codable {
  var id: String
  var titel: String
  /// Kurzer Hinweis unter dem Titel im Menü (Knöpfe).
  var hinweis: String?
  /// Nur im Menü, wenn diese Datei da ist (`~` erlaubt): Spiele außerhalb von Steam am Mac,
  /// z. B. Windows-Spiele in der CrossOver-Bottle.
  var datei: String?
  /// Steam-App-ID; nil = kein Spiel (z. B. der ganze Bildschirm).
  var steam: Int?
  /// Weitere Steam-Apps, die installiert sein müssen (Karten aus HL2/CS:S).
  var zusatz: [Int]?
  /// Statt `-applaunch`: dieses Programm im Spielordner direkt starten (Pfad relativ zum Ordner,
  /// mit SteamAppId in der Umgebung) — umgeht Startprogramme (Paradox, Larian, 2K).
  var direkt: String?
  /// Startargumente für `steam_osx -applaunch <steam> …` bzw. für `direkt`.
  var argumente: [String]?
  /// Statt Steam direkt: ein Skript im Repository (Pfad relativ zur Wurzel) mit Argumenten.
  var skript: [String]?
  /// Umgebungsvariablen für das Skript (Garry's Mod: BREITE/HOEHE des Fensters = beide Augen).
  var umgebung: [String: String]?
  /// Virtueller Hauptbildschirm „BxH“, solange das Spiel läuft (Fensterspiele in 2560 × 1440 statt
  /// 1080p: schärfer in der Brille, docs/agents/spielemenue.md). nil = der echte Bildschirm.
  var bildschirm: String?
  /// Bildquelle: window | display | gmod | test.
  var quelle: String
  /// Teil des Fenstertitels oder App-Namens (window, gmod).
  var fenster: String?
  /// Teil des Programmpfads des laufenden Spiels (zum Finden und Beenden).
  var prozess: String?
  /// Name einer Belegung aus `eingaben` (nil/„keine“: das Spiel liest die Posen selbst oder nichts).
  var eingabe: String?
  var leinwand: Canvas?
  /// Läuft schon ein Spiel mit demselben Prozess: statt neu zu starten diesen Text per UDP an
  /// 127.0.0.1:<udp> schicken (Garry's Mod: Karte wechseln).
  var umschalten: Switch?
  struct Switch: Codable {
    var udp: UInt16
    var text: String
  }
  /// Bildrate der Aufnahme.
  var fps: Int?
}

/// Eine Eingabe-Belegung: Controller der Quest → Tasten am Mac.
struct InputProfile: Codable {
  var beschreibung: String?
  /// Lenken (−1 … 1) → zwei Tasten mit Pulsweite. Quelle: linker Stick, mit beiden Griffen
  /// wie ein Lenkrad (beide Hände drehen), mit nur dem rechten Griff die Neigung des rechten Controllers.
  var lenken: AxisRule?
  /// Achsen (Abzüge, Sticks) → Tasten, mit Pulsweite oder als Schwelle.
  var achsen: [AxisRule]?
  /// Knöpfe → Tasten, z. B. "rechts.a": "enter". Auch Maustasten: "maus.links", "maus.rechts",
  /// "maus.mitte".
  var knoepfe: [String: String]?
  /// Laserzeiger: der Strahl dieser Hand ("rechts"/"links") auf die Leinwand setzt die Maus dorthin.
  var zeiger: String?
  /// Zeiger nur, solange dieser Knopf gedrückt ist (z. B. "rechts.a" — beim Fahren dreht die Maus sonst
  /// die Kamera); derselbe Knopf als "maus.links" ergibt Zeigen-und-Drücken.
  var zeigerNur: String?
  /// Stick als Maus (relativ, für Kamera/Umsehen): "rechts.stick" bzw. "links.stick".
  var mausStick: String?
  /// Bildpunkte je Sekunde bei vollem Ausschlag (Vorgabe 900).
  var mausTempo: Float?
  /// Mausrad aus einer Achse, z. B. "rechts.stick.y" (oben = hoch rollen).
  var rad: String?
  /// Lenkwinkel für vollen Einschlag (Lenkrad/Neigung), Grad.
  var vollerEinschlag: Float?
}

struct AxisRule: Codable {
  /// links.stick.x, links.stick.y, rechts.stick.x, rechts.stick.y, links.abzug, rechts.abzug,
  /// links.griff, rechts.griff (beim Lenken nicht nötig).
  var von: String?
  /// Taste für negative bzw. positive Werte.
  var minus: String?
  var plus: String?
  /// Pulsweite (Vorgabe ja) oder Schwelle 0,5.
  var puls: Bool?
}

struct ProfileFile: Codable {
  var eingaben: [String: InputProfile]
  var spiele: [GameProfile]
}

enum Steam {
  static let root = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support/Steam")
  static let client = root.appendingPathComponent("Steam.AppBundle/Steam/Contents/MacOS/steam_osx").path

  /// Alle Bibliotheksordner (steamapps), auch auf anderen Platten.
  static func libraries() -> [URL] {
    var out = [root.appendingPathComponent("steamapps")]
    let vdf = root.appendingPathComponent("steamapps/libraryfolders.vdf")
    if let text = try? String(contentsOf: vdf, encoding: .utf8) {
      for line in text.split(separator: "\n") where line.contains("\"path\"") {
        let parts = line.split(separator: "\"")
        if parts.count >= 4 {
          let url = URL(fileURLWithPath: String(parts[3])).appendingPathComponent("steamapps")
          if !out.contains(url) { out.append(url) }
        }
      }
    }
    return out
  }

  /// Ganz installiert (StateFlags mit Bit 4 = „voll installiert“)?
  /// Ordner des Spiels (steamapps/common/<installdir>), nil = nicht gefunden.
  static func folder(_ appId: Int) -> URL? {
    for lib in libraries() {
      let acf = lib.appendingPathComponent("appmanifest_\(appId).acf")
      guard let text = try? String(contentsOf: acf, encoding: .utf8),
        let line = text.split(separator: "\n").first(where: { $0.contains("\"installdir\"") })
      else { continue }
      let parts = line.split(separator: "\"")
      if parts.count >= 4 { return lib.appendingPathComponent("common").appendingPathComponent(String(parts[3])) }
    }
    return nil
  }

  static func installed(_ appId: Int) -> Bool {
    for lib in libraries() {
      let acf = lib.appendingPathComponent("appmanifest_\(appId).acf")
      guard let text = try? String(contentsOf: acf, encoding: .utf8) else { continue }
      for line in text.split(separator: "\n") where line.contains("\"StateFlags\"") {
        let parts = line.split(separator: "\"")
        if parts.count >= 4, let flags = Int(parts[3]), flags & 4 != 0 { return true }
      }
    }
    return false
  }

  /// Startet das Spiel auf diesem Mac überhaupt? Alte Mac-Fassungen (DiRT 3, 2014) sind reine
  /// 32-Bit-Programme (i386) — die laufen seit macOS 10.15 nicht mehr, auch nicht unter Rosetta.
  /// Falsch nur, wenn jedes .app im Spielordner ausschließlich 32 Bit ist; unbekannt zählt als ja.
  static func runs64(_ appId: Int) -> Bool {
    let fm = FileManager.default
    for lib in libraries() {
      let acf = lib.appendingPathComponent("appmanifest_\(appId).acf")
      guard let text = try? String(contentsOf: acf, encoding: .utf8),
        let line = text.split(separator: "\n").first(where: { $0.contains("\"installdir\"") })
      else { continue }
      let parts = line.split(separator: "\"")
      guard parts.count >= 4 else { continue }
      let dir = lib.appendingPathComponent("common").appendingPathComponent(String(parts[3]))
      let apps = ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).filter { $0.hasSuffix(".app") }
      if apps.isEmpty { return true }
      for app in apps {
        let macos = dir.appendingPathComponent(app).appendingPathComponent("Contents/MacOS")
        for exe in (try? fm.contentsOfDirectory(atPath: macos.path)) ?? [] {
          if has64(macos.appendingPathComponent(exe)) { return true }
        }
      }
      return false
    }
    return true
  }

  /// Mach-O mit 64-Bit-Teil (x86_64 oder arm64)? Liest nur den Kopf.
  private static func has64(_ url: URL) -> Bool {
    guard let h = try? FileHandle(forReadingFrom: url) else { return false }
    defer { try? h.close() }
    let d = (try? h.read(upToCount: 8 + 20 * 8)) ?? Data()
    guard d.count >= 8 else { return false }
    func be(_ o: Int) -> UInt32 { d[o..<o + 4].reduce(0) { $0 << 8 | UInt32($1) } }
    func le(_ o: Int) -> UInt32 { d[o..<o + 4].reversed().reduce(0) { $0 << 8 | UInt32($1) } }
    switch le(0) {
    case 0xfeed_facf: return true  // dünn, 64 Bit
    case 0xfeed_face: return false  // dünn, 32 Bit
    default: break
    }
    guard be(0) == 0xcafe_babe else { return false }  // fett: Liste der Architekturen
    let n = min(Int(be(4)), (d.count - 8) / 20)
    return (0..<n).contains { be(8 + $0 * 20) & 0x0100_0000 != 0 }  // CPU_ARCH_ABI64
  }
}

final class Profiles {
  let file: ProfileFile
  /// Wurzel des Repositorys — dort liegen die Skripte. Vorgabe: zwei Ordner über spiele.json
  /// (native/mac-host/spiele.json); der Dienst gibt sie mit `--repo=` an, weil er eine Kopie liest.
  let repoRoot: URL

  init(path: String, repo: String? = nil) throws {
    let url = URL(fileURLWithPath: path)
    file = try JSONDecoder().decode(ProfileFile.self, from: Data(contentsOf: url))
    repoRoot = repo.map { URL(fileURLWithPath: $0) }
      ?? url.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  }

  /// Was auf diesem Mac geht (Steam-Spiel samt Zusätzen installiert, oder gar kein Spiel).
  func available() -> [GameProfile] {
    file.spiele.filter { p in
      if let f = p.datei, !FileManager.default.fileExists(atPath: (f as NSString).expandingTildeInPath) {
        return false
      }
      guard let id = p.steam else { return true }
      guard Steam.installed(id) && (p.zusatz ?? []).allSatisfy(Steam.installed) else { return false }
      if !Steam.runs64(id) {
        if Profiles.warned.insert(p.id).inserted {
          print("[spiele] \(p.titel): nur 32-Bit-Programm, startet auf diesem macOS nicht — nicht im Menü")
        }
        return false
      }
      return true
    }
  }

  private static var warned = Set<String>()

  func input(for p: GameProfile) -> InputProfile? {
    guard let name = p.eingabe, name != "keine" else { return nil }
    return file.eingaben[name]
  }

  /// Standardort: neben dem Paket (native/mac-host/spiele.json), vom Programm aus gesucht.
  static func defaultPath() -> String? {
    var dir = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath().deletingLastPathComponent()
    for _ in 0..<6 {
      let candidate = dir.appendingPathComponent("spiele.json")
      if FileManager.default.fileExists(atPath: candidate.path) { return candidate.path }
      let nested = dir.appendingPathComponent("native/mac-host/spiele.json")
      if FileManager.default.fileExists(atPath: nested.path) { return nested.path }
      dir.deleteLastPathComponent()
    }
    return nil
  }
}
