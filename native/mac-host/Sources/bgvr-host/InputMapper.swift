// Controller der Quest → Tastatur am Mac (CGEvent), für Spiele ohne Mod (docs/agents/spielemenue.md).
//
// Ein virtuelles Gamepad (IOHIDUserDevice) wäre für Rennspiele schöner, geht unter macOS aber nur
// mit dem Entitlement com.apple.developer.hid.virtual.device, das Apple einzeln vergibt — ohne gibt
// IOHIDUserDeviceCreate nil zurück, mit selbst eingetragenem Entitlement beendet AMFI das Programm
// (ausprobiert Dezember 2026). Darum Tasten, und analoge Werte (Gas, Bremse, Lenken) als
// **Pulsweite**: Taste je 50 ms so lange gedrückt, wie der Wert groß ist.
//
// Braucht die Freigabe „Bedienungshilfen“ für den Host. Tasten gehen nur hinaus, solange das Spiel
// vorne ist — nie in ein anderes Programm.
import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

final class InputMapper {
  let profile: InputProfile
  private let isGameFront: () -> Bool
  private let queue = DispatchQueue(label: "input", qos: .userInteractive)
  private var timer: DispatchSourceTimer?
  private var latest: PoseIn?
  private var latestAt: UInt64 = 0
  private var pressed: Set<CGKeyCode> = []
  private let source = CGEventSource(stateID: .hidSystemState)
  private let period: Double = 0.05
  private var startNs = monoNs()
  /// Für die Zeile des Hosts: aktueller Lenkwert und Lenkart.
  private(set) var steer: Float = 0
  private(set) var steerMode = "stick"

  init(profile: InputProfile, isGameFront: @escaping () -> Bool) {
    self.profile = profile
    self.isGameFront = isGameFront
  }

  static var trusted: Bool { AXIsProcessTrusted() }

  /// Einmal fragen: macOS trägt den Host in die Liste „Bedienungshilfen“ ein (der Besitzer schaltet ihn an).
  static func askForPermission() {
    let key = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
    _ = AXIsProcessTrustedWithOptions([key: true] as CFDictionary)
  }

  func start() {
    let t = DispatchSource.makeTimerSource(queue: queue)
    t.schedule(deadline: .now(), repeating: .milliseconds(5))
    t.setEventHandler { [weak self] in self?.tick() }
    t.resume()
    timer = t
  }

  func stop() {
    timer?.cancel()
    timer = nil
    queue.sync { self.apply([]) }
  }

  func onPose(_ pose: PoseIn) {
    queue.async {
      self.latest = pose
      self.latestAt = monoNs()
    }
  }

  // MARK: - Werte aus der Pose

  private func value(_ name: String, _ p: PoseIn) -> Float {
    let parts = name.split(separator: ".").map(String.init)
    guard parts.count >= 2 else { return 0 }
    let hand = parts[0] == "links" ? p.hands[0] : p.hands[1]
    switch parts[1] {
    case "abzug": return hand.buttons[0]
    case "griff": return hand.buttons[1]
    case "stick":
      guard parts.count == 3 else { return 0 }
      // Pose: oben = negativ (Gamepad); hier oben = positiv, wie man es liest.
      return parts[2] == "x" ? hand.axes[2] : -hand.axes[3]
    case "a", "x": return hand.buttons[4]
    case "b", "y": return hand.buttons[5]
    case "stickdruck": return hand.buttons[3]
    case "menue": return hand.buttons[2]
    default: return 0
    }
  }

  /// Lenken: linker Stick; beide Griffe = Lenkrad (Winkel der Linie zwischen den Händen);
  /// nur rechter Griff = Neigung des rechten Controllers.
  private func steering(_ p: PoseIn) -> Float {
    let full = (profile.vollerEinschlag ?? 90) * .pi / 180
    let l = p.hands[0], r = p.hands[1]
    if l.valid, r.valid, l.buttons[1] > 0.5, r.buttons[1] > 0.5 {
      steerMode = "lenkrad"
      let dx = r.aim[0] - l.aim[0], dy = r.aim[1] - l.aim[1], dz = r.aim[2] - l.aim[2]
      let len = max(0.05, sqrtf(dx * dx + dy * dy + dz * dz))
      // Rechte Hand tiefer als die linke = nach rechts drehen.
      return clamp(-asinf(max(-1, min(1, dy / len))) / full)
    }
    if r.valid, r.buttons[1] > 0.5, l.buttons[1] <= 0.5 {
      steerMode = "neigung"
      // x-Achse des Controllers in der Welt: Neigung nach rechts senkt sie.
      let right = rotate((r.aim[3], r.aim[4], r.aim[5], r.aim[6]), (1, 0, 0))
      return clamp(-asinf(max(-1, min(1, right.1))) / full)
    }
    steerMode = "stick"
    return l.axes[2]
  }

  private func clamp(_ v: Float) -> Float { max(-1, min(1, v)) }

  // MARK: - Tasten

  /// Pulsweite: Anteil |v| eines Taktes gedrückt; kleine Werte zählen nicht, große halten durch.
  private func pulse(_ v: Float, _ phase: Double) -> Bool {
    let a = abs(v)
    if a < 0.12 { return false }
    if a > 0.9 { return true }
    return phase < Double(a)
  }

  private func tick() {
    var want: Set<CGKeyCode> = []
    defer { apply(want) }
    // Keine Pose seit 0,3 s (Brille ab, Netz weg) oder Spiel nicht vorne: alles loslassen.
    guard let p = latest, monoNs() - latestAt < 300_000_000, isGameFront() else { return }
    let phase = (Double(monoNs() - startNs) / 1e9).truncatingRemainder(dividingBy: period) / period
    func axis(_ v: Float, _ rule: AxisRule) {
      let on = rule.puls ?? true ? pulse(v, phase) : abs(v) > 0.5
      guard on else { return }
      if v < 0, let k = rule.minus.flatMap(KeyNames.code) { want.insert(k) }
      if v > 0, let k = rule.plus.flatMap(KeyNames.code) { want.insert(k) }
    }
    if let rule = profile.lenken {
      steer = steering(p)
      axis(steer, rule)
    }
    for rule in profile.achsen ?? [] {
      guard let from = rule.von else { continue }
      axis(value(from, p), rule)
    }
    for (button, key) in profile.knoepfe ?? [:] where value(button, p) > 0.5 {
      if let k = KeyNames.code(key) { want.insert(k) }
    }
  }

  private func apply(_ want: Set<CGKeyCode>) {
    for k in pressed.subtracting(want) { post(k, down: false) }
    for k in want.subtracting(pressed) { post(k, down: true) }
    pressed = want
  }

  private func post(_ key: CGKeyCode, down: Bool) {
    CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: down)?.post(tap: .cghidEventTap)
  }
}

/// Tastennamen der Profile → virtuelle Tastencodes (US-Belegung, wie Spiele sie lesen).
enum KeyNames {
  static let table: [String: CGKeyCode] = [
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
    "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
    "9": 25, "7": 26, "8": 28, "0": 29, "o": 31, "u": 32, "i": 34, "p": 35, "l": 37, "j": 38, "k": 40,
    "n": 45, "m": 46, "enter": 36, "tab": 48, "space": 49, "leer": 49, "backspace": 51, "esc": 53,
    "cmd": 55, "shift": 56, "caps": 57, "alt": 58, "ctrl": 59, "f1": 122, "f2": 120, "f3": 99, "f4": 118,
    "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
    "pos1": 115, "bildhoch": 116, "entf": 117, "ende": 119, "bildrunter": 121,
    "links": 123, "rechts": 124, "runter": 125, "hoch": 126,
  ]
  static func code(_ name: String) -> CGKeyCode? { table[name.lowercased()] }
}
