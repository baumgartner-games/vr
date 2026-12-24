// Was nur über Java geht: Schilder malen, Erlaubnisse, Bild packen, Adresse öffnen, Intent-Angaben.
#pragma once
#include <android_native_app_glue.h>
#include <string>
#include <vector>
struct Kasten { float x, y, b, h; uint32_t f; float rund; };
struct Zeile { std::string t; float x, y, s; uint32_t f; bool dick; };
std::string intentText(android_app* app, const char* key);
bool male(android_app* app, int w, int h, const std::vector<Kasten>& k, const std::vector<Zeile>& z, std::vector<uint8_t>& rgba);
bool darf(android_app* app, const char* recht);
void frage(android_app* app, const std::vector<const char*>& rechte);
/// NV21 → JPEG.
std::vector<uint8_t> jpeg(android_app* app, const std::vector<uint8_t>& nv21, int w, int h);
void oeffne(android_app* app, const std::string& adresse);
