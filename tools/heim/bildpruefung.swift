// Prüft ein Foto auf dem Mac, bevor es behalten wird: Menschen im Bild, Helligkeit, Schärfe. Nichts verlässt den Rechner.
// Liest Dateinamen von der Standardeingabe, schreibt je Zeile ein JSON.
import AppKit
import Vision
while let pfad = readLine() {
  guard let d = NSImage(contentsOfFile: pfad), let bild = d.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("{\"fehler\":true}"); fflush(stdout); continue }
  let koerper = VNDetectHumanRectanglesRequest(), gesicht = VNDetectFaceRectanglesRequest()
  koerper.upperBodyOnly = false
  do { try VNImageRequestHandler(cgImage: bild, options: [:]).perform([koerper, gesicht]) } catch { print("{\"fehler\":true}"); fflush(stdout); continue }
  let menschen = (koerper.results ?? []).filter { $0.confidence > 0.6 }.count + (gesicht.results ?? []).filter { $0.confidence > 0.6 }.count
  let w = 640, h = 480
  var g = [UInt8](repeating: 0, count: w * h)
  let c = CGContext(data: &g, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
  c.interpolationQuality = .high
  c.draw(bild, in: CGRect(x: 0, y: 0, width: w, height: h))
  var hell = 0.0, m = 0.0, q = 0.0, n = 0.0
  for y in 1..<(h - 1) { for x in 1..<(w - 1) {
    let i = y * w + x, l = Double(4 * Int(g[i]) - Int(g[i - 1]) - Int(g[i + 1]) - Int(g[i - w]) - Int(g[i + w]))
    hell += Double(g[i]); m += l; q += l * l; n += 1
  } }
  print(String(format: "{\"menschen\":%d,\"hell\":%.1f,\"scharf\":%.1f}", menschen, hell / n, q / n - (m / n) * (m / n))); fflush(stdout)
}
