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
