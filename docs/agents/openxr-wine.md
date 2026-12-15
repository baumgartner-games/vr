# VR-Spiele für Windows unter CrossOver: eigene OpenXR-Laufzeit (15.12.2026)

SteamVR selbst läuft unter Wine am Mac nicht ([SteamVR unter CrossOver](steamvr-crossover.md)).
Darum läuft hier alles **im Prozess des Spiels**:

```
Spiel (OpenVR)  →  OpenComposite (ersetzt openvr_api.dll, übersetzt auf OpenXR)
                →  bgvr_xr.dll (unsere OpenXR-Laufzeit, native/openxr-wine/runtime/bgvr_xr.cpp)
                     · Posen: UDP 127.0.0.1:47801 (der Host reicht die Posenpakete der Quest weiter)
                     · Bild: beide Augen nebeneinander in ein Fenster „BGVR XR“, oben links der
                       Posenstreifen (wie Garry's Mod, bgvr.lua)
                →  Mac-Host mit Quelle „gmod“ und Fenster „BGVR XR“ (GmodSource: Fenster aufnehmen,
                   Streifen lesen, Augen der Pose mitgeben) →  Quest
```

OpenXR-Spiele brauchen OpenComposite nicht und laden die Laufzeit direkt.

## Bauen und einrichten

- `native/openxr-wine/build.sh` (mingw-w64: `brew install mingw-w64`) → `build/bgvr_xr.dll`, `build/bgvr_xr.json`.
- In die Bottle „Steam“: nach `C:\bgvr\` kopieren, dann
  `wine --bottle Steam reg add "HKLM\SOFTWARE\Khronos\OpenXR\1" /v ActiveRuntime /t REG_SZ /d "C:\bgvr\bgvr_xr.json" /f /reg:64`
  (CrossOver: `/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine`; braucht
  `/tmp/hook.dylib`, das der Start der CrossOver-App anlegt). SteamVR setzt beim Installieren
  sich selbst als ActiveRuntime — dann neu setzen. `library_path` im JSON absolut, sonst findet der
  Loader die DLL nicht.
- OpenComposite: `https://znix.xyz/OpenComposite/download.php?arch=x64&branch=openxr`, als
  `openvr_api.dll` neben das Spiel (Original sichern). Protokoll:
  `C:\users\crossover\AppData\Local\OpenComposite\logs\opencomposite.log`.
- Laufzeit-Protokoll: `C:\bgvr_xr.log` und im Host-Protokoll als `[gmod] [xr] …`.
- Augengröße: `BGVR_XR_AUGE=1529x1652` (Standard, wie Garry's Mod 3058 × 1652), Takt `BGVR_XR_HZ=90`.
  Das Fenster ist doppelt so breit: Der Mac braucht dafür einen virtuellen Bildschirm
  (`native/gmod-vr/build/virtueller-bildschirm 3058 1720 60`).

## Prüfen ohne Spiel

- `hello_xr.exe -g D3D11` aus dem OpenXR-SDK (Windows-Loader-Paket); braucht offenes stdin
  (`sleep 300 | wine … hello_xr.exe …`), sonst beendet es sich sofort („Press any key“).
- `native/openxr-wine/test/openvr_test.cpp`: kleines OpenVR-Programm (D3D11, Schachbrett,
  Kugeln), gegen OpenComposite gelinkt. Gebaut mit openvr.h **v2.5.1** — die neueste
  (IVRSystem_026) kennt OpenComposite (Stand Mai 2025) nicht. Keine OpenVR-Aufrufe, die eine
  Struktur zurückgeben (`GetEyeToHeadTransform` …): mingw-GCC ruft sie anders auf als MSVC.
- Host von Hand: `bgvr-host --source=gmod --window="BGVR XR" --hevc --mbps=45 --max-qp=24 --no-aq`.

## Gemessen (15.12.2026, echte Quest, Ende zu Ende)

| Programm | neu/s | verworfen | Mbit/s | Pose → Anzeige |
| --- | --- | --- | --- | --- |
| hello_xr (Würfel) | 62–63 | 0 | 1,8 | 76 ms |
| openvr_test über OpenComposite | 60–67 | 0 | 7 | ≈ 76 ms |

Programme selbst 90 Bilder/s (wined3d, M5 Pro). „Rendern“ im Host ≈ 22 ms ist Spiel + Fenster +
Bildschirmaufnahme.

## Grenzen und Nächstes

- Nur D3D11 (kein Vulkan, D3D12, OpenGL), eine Projektionsebene, keine Mehrfachabtastung beim
  Kopieren, Haptik ohne Wirkung, Griff-Pose = Zeige-Pose.
- Noch kein Spielprofil im Menü und kein echtes Spiel getestet (The Lab war nicht auf dem Konto,
  Steam in der Bottle läuft ohne Fenster, der Installationsdialog kam nicht).
