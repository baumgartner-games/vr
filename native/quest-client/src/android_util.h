// Was nur über Java geht, per JNI aus nativem Code: Intent-Extras, WLAN-Sperre, Text in ein Bild.
#pragma once
#include <android_native_app_glue.h>

#include <string>
#include <vector>

/// `--es <key> <wert>` aus dem Start-Intent, sonst "".
std::string intentString(android_app* app, const char* key);

/// WifiManager.WIFI_MODE_FULL_LOW_LATENCY: kein Stromsparen des WLANs, solange die App vorne ist.
bool acquireLowLatencyWifi(android_app* app);

/// Zeilen Text mit android.graphics.Canvas in RGBA-Pixel (w × h, vormultipliziert) zeichnen.
bool drawText(android_app* app, const std::vector<std::string>& lines, int w, int h, std::vector<uint8_t>& rgba);

/// Das Spiele-Menü als Bild (w × h, RGBA vormultipliziert): Titel, Zeilen (Titel + Hinweis),
/// die Zeile `hover` hervorgehoben (-1 = keine), unten eine Statuszeile.
struct MenuRow {
  std::string title, hint;
  bool active = false;
};
/// Ab 15 Zeilen zwei Spalten (dann ohne Hinweiszeilen).
inline int menuColumns(size_t rows) { return rows > 14 ? 2 : 1; }
bool drawMenu(android_app* app, const std::string& title, const std::vector<MenuRow>& rows, int hover,
              const std::string& status, int w, int h, int rowTop, int rowH, std::vector<uint8_t>& rgba);
