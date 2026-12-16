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

## Spiele im Menü der Quest

- Profil in `native/mac-host/spiele.json` mit `quelle: gmod`, `fenster: "BGVR XR"`,
  `skript: native/openxr-wine/vr-spiel-starten.sh <spiel>` und `datei` (Pfad zur .exe in der
  Bottle: nur im Menü, wenn installiert). **Kein `bildschirm`**, siehe unten.
- `vr-spiel-starten.sh` bringt Laufzeit und OpenComposite auf Stand, startet Steam der Bottle
  (`-silent`) und das Spiel und **wartet, solange es läuft**. Das Menü beendet das Skript mit SIGTERM,
  das Skript dann das Spiel. Grund: `proc_pidpath` zeigt bei Wine-Programmen eine Datei aus
  `winetemp` (z. B. `UnityCrashHandler64.exe`), `prozess` im Profil taugt nicht.
  `pgrep -f` braucht `win64\\TheLab[.]exe` (Backslash im regulären Ausdruck verdoppeln).
- Wine-Ausgabe des Spiels: `~/Library/Logs/bgvr-vr-spiel.log`.
- Neues Spiel: Fall in `vr-spiel-starten.sh` (Windows-Pfad, Suchmuster, `openvr_api.dll`-Orte)
  und Profil.

### The Lab (16.12.2026)

- Unity 2019.4, D3D11, OpenVR → läuft über OpenComposite ohne Änderung am Spiel.
  `openvr_api.dll` ersetzt in `TheLab/win64/TheLab_Data/Plugins/x86_64/` (dazu vorsorglich in
  `SecretShop/…/Plugins/` und `RobotRepair/bin/win64/`, Originale als `.orig`; die beiden sind
  ungetestet, Robot Repair ist Source 2).
- **Adaptive Auflösung:** The Lab rendert je nach Last 1617×1747 bis 4278×2311 je Auge. Die Laufzeit
  hält das Fenster fest auf der empfohlenen Augengröße (`BGVR_XR_AUGE`) und **skaliert** mit einem
  kleinen Shader (`blitEyes`, sichert und stellt den D3D-Zustand des Spiels wieder her). sRGB-Bilder
  gehen in ein sRGB-Fenster, so bleiben Farben und Helligkeit wie vom Spiel.
- **Virtueller Bildschirm macht Unity kaputt:** Mit `bildschirm` im Profil (CGVirtualDisplay als
  Hauptbildschirm) blieb The Lab fast immer bei „GfxDevice: creating device client“ hängen. Ohne
  ihn startet es zuverlässig, und das Wine-Fenster wird ohnehin nicht auf den Bildschirm
  beschnitten (3058×1652 auf einem 1920×1080-Hauptbildschirm, Aufnahme voll). Das Skript startet
  trotzdem bis zu dreimal neu, wenn nach 90 s kein Bild kommt.

### Weitere Gratis-Spiele (16.12.2026)

Lizenzen ohne Fenster: Steam der Bottle mit `.cef-enable-remote-debugging` im Steam-Ordner
starten, dann per CDP (Port 8080) einen Store-Tab öffnen (`/json/new?https://store.steampowered.com/…`,
dort angemeldet) und `CrossDomainPost('https://store.steampowered.com/freelicense/addfreelicense/'+sub,
{ajax:true, sessionid:g_sessionID})`. Die Paketnummer steht auf der Store-Seite in
`AddFreeLicense(<sub>, …)` (nicht die aus der appdetails-API). Danach Manifest mit `StateFlags 1026`
und Steam der Bottle neu starten.

| Spiel | Technik | Ergebnis |
| --- | --- | --- |
| Aperture Hand Lab | Unity, OpenVR (SteamVR Input, für Index gebaut) | läuft, 80 Bilder/s an der Quest, im Menü |
| Blocks | Unity, OpenVR | läuft, aber das Spiel selbst nur ≈ 33 Bilder/s unter wined3d, im Menü |
| Portal Stories: VR | Unreal 4 (2015), OpenVR 0.9.12 | beendet sich ohne Meldung kurz nach dem Sitzungsstart |
| Google Earth VR | eigene Engine, **OpenGL** | beendet sich sofort (Laufzeit kann nur D3D11) |
| Open Brush | Unity, **OpenXR direkt**, D3D12 | schwarz (rendert mit D3D12/vkd3d); mit `-force-d3d11` hängt Unity beim Start |

Nächste Schritte, falls gewünscht: `XR_KHR_opengl_enable` (Earth VR) und `XR_KHR_D3D12_enable`
(Open Brush, Alyx-ähnliche neuere Spiele) in der Laufzeit.

### Hände: Griff- und Zeigepose (16.12.2026)

Gemeldet aus The Lab: _„die Hände sind in vr nicht Posen gleich mit den Controllern. Es müsste um 90°
gedreht werden"_ (Finger zeigten zum Boden). Ursache: Die Quest-App schickte nur die Zeigepose
(`aim/pose`), die Laufzeit gab sie für jede Pose-Aktion zurück. OpenComposite hängt die Handmodelle
aber an `grip/pose` (Aktionen `legacy-left-grip-pose` usw., siehe Log `Pose-Aktion …`).

Jetzt schickt die Quest-App am Ende des Posenpakets zusätzlich `grip[2]` (Posenpaket 400 statt 344
Bytes, ältere Empfänger lesen nur den Anfang). Die Laufzeit gibt einer Aktion, die für diese Hand
an `…/grip/pose` gebunden ist, die Griffpose, allen anderen die Zeigepose. Garry's Mod bleibt bei
der Zeigepose (dort ist der Versatz in `bgvr_haende.lua` eingerechnet).

Ton: siehe [Fernrendern](fernrendern.md), _Ton_.

## Gemessen (15.12.2026, echte Quest, Ende zu Ende)

| Programm | neu/s | verworfen | Mbit/s | Pose → Anzeige |
| --- | --- | --- | --- | --- |
| hello_xr (Würfel) | 62–63 | 0 | 1,8 | 76 ms |
| openvr_test über OpenComposite | 60–67 | 0 | 7 | ≈ 76 ms |
| The Lab (Eingangshalle), aus dem Menü | 68–75 | 0 | 5–7 | 75 ms |
| Aperture Hand Lab (Aufzug), aus dem Menü | 80 | 0 | 7 | ≈ 75 ms |
| Blocks, aus dem Menü | 33 (Spiel selbst) | 0 | 1,3 | ≈ 90 ms |

Programme selbst 90 Bilder/s (wined3d, M5 Pro). „Rendern“ im Host ≈ 22 ms ist Spiel + Fenster +
Bildschirmaufnahme.

## Grenzen und Nächstes

- Nur D3D11 (kein Vulkan, D3D12, OpenGL), eine Projektionsebene, keine Mehrfachabtastung beim
  Kopieren, Haptik ohne Wirkung, Griff-Pose = Zeige-Pose.
- Installieren in der Bottle ohne Fenster: `appmanifest_<id>.acf` mit `StateFlags 1026` anlegen
  und Steam der Bottle starten, das Spiel muss auf dem Konto sein.
