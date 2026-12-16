# Garry's Mod in der Quest 3 (gerendert auf dem Mac)

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Gewünscht: _„Kannst du ausprobieren. Also ich würde mich über Half-Life oder
GMod freuen. Oder Counter-Strike.“_ — Garry's Mod in echtem VR, gerendert auf
dem Mac, mit den Karten von Half-Life 2 und Counter-Strike: Source. Rein privat;
der Besitzer hat Garry's Mod (Steam 4000), Half-Life 2 (220, Episoden 380/420)
und Counter-Strike: Source (240).

Stand Dezember 2026: **Prototyp, läuft.** Am Mac von Ende zu Ende geprüft
(nachgestellte Quest), auf der echten Quest gemessen (unten).

## Was es ist

Garry's Mod rendert **selbst** beide Augen nebeneinander ins Fenster, mit der
Kopfpose und dem Augenabstand der Quest. Der native Mac-Host
([Fernrendern, „Native App“](fernrendern.md#native-app-dezember-2026)) nimmt das
Fenster auf, kodiert es und schickt es an die native Quest-App, mit genau den
Augen, mit denen gerendert wurde — die Quest-App reicht sie als
Projektionsebene an den Compositor, der den Rest der Kopfdrehung ausgleicht.
Kein Browser, kein WebXR.

```
Quest (native/quest-client, unverändert)        Mac
  Pose + Knöpfe je Bild der Brille  ──UDP 47800──►  bgvr-host --source=gmod (GmodSource.swift)
                                                      │ jede Pose unverändert weiter
                                                      ▼ UDP 127.0.0.1:47801
                                                    Garry's Mod (x86_64 unter Rosetta)
                                                      gmcl_bgvr (C++): liest die jüngste Pose
                                                      bgvr.lua: RenderScene → 2 × render.RenderView
                                                        (je Auge Ort + Drehung, Sichtfeld symmetrisch),
                                                        oben links Streifen mit der Posennummer;
                                                        CreateMove: Sticks/Knöpfe → Spielfigur
                                                      ▼ Fenster 1920 × 960
                                                    ScreenCaptureKit → Streifen lesen → Pose dazu suchen
                                                    VideoToolbox H.264
  Projektionsebene mit der Renderpose ◄──UDP──────  Bildkopf mit den Augen der Renderpose
```

- **Warum ein binäres Modul:** Lua in Garry's Mod hat kein UDP (nur HTTP und
  Dateien). `gmcl_bgvr` ist ein kleines C++-Modul (`native/gmod-vr/modul/`),
  das auf 127.0.0.1:47801 hört, nicht blockierend alle Pakete abholt und Lua
  die jüngste Pose als Zahlenliste gibt (`bgvr.Poll()`, `bgvr.Pose()`), dazu
  `bgvr.Send()` (Zahlen an den Host, `[gmod] …`) und `bgvr.Command()` (Befehle
  vom Mac zum Prüfen ohne Tastatur). Verworfen: Posen über eine Datei in
  `garrysmod/data` (geht, aber Schreiben/Lesen je Bild und halbe Dateien).
- **Welche Pose zu welchem Bild:** Das Spiel rendert in seinem Takt (≈ 150
  Bilder/s), ScreenCaptureKit holt im Takt des Bildschirms (60/s). Damit der
  Host weiß, mit welcher Pose ein aufgenommenes Bild entstand, zeichnet
  `bgvr.lua` oben links einen Streifen: Weiß, Schwarz, dann 32 Blöcke zu
  8 × 4 Pixel — Posennummer (16 Bit) und ihr Komplement zur Prüfung. Der Host
  (`GmodSource.readStrip`) liest ihn aus dem BGRA-Puffer, sucht die Pose in
  seinem Ring der letzten 600 und gibt deren Augen in den Bildkopf. Unlesbare
  Streifen oder unbekannte Posen stehen in der Zeile des Hosts.
- **Sichtfeld:** symmetrisch je Auge, so groß, dass das (asymmetrische) Sichtfeld
  der Quest ganz drin ist: `tanX = max(tan links, tan rechts)`, ebenso oben/unten,
  dann ans Seitenverhältnis des halben Fensters angepasst. Lua und Host rechnen es
  aus denselben Posen und derselben Fenstergröße gleich. Echte Quest 3: tan 1,428 →
  110° waagerecht und senkrecht bei 960 × 960 je Auge (nachgestellte Quest: 108°).
  **Falle:** `render.RenderView` nimmt `fov` als waagerechtes Sichtfeld genau
  dieses Ausschnitts — **ohne** die 4:3-Umrechnung der Spielersicht
  (`ScaleFOVByWidthRatio`). Gemessen mit `bgvr_fovmarker` (drei Lichtpunkte
  30° rechts/oben/geradeaus, im aufgenommenen Bild an den erwarteten Pixeln
  ±1). `render.GetViewSetup()` zeigt in diesem Hook die Spielersicht, nicht die
  eigene — zum Prüfen unbrauchbar.
- **Raum → Welt:** OpenXR (x rechts, y oben, z zurück) → Source (x vorn, y
  links, z oben), 1 m = 39,37 Einheiten (Zoll; so stimmen die 64 Einheiten
  Augenhöhe der HL2-Figur mit 1,6 m). Höhe: Füße der Figur + 64 + (Kopfhöhe −
  Kopfhöhe beim Ausrichten), also Ducken/Aufstehen geht mit, Treppen auch. Der
  Quest-Raum hat einen Anker in der Welt und eine Drehung; beim Start (und mit
  linkem Stick drücken) steht der Kopf über der Figur und schaut wie sie.
- **Laufen:** Der linke Stick schiebt den Anker (Kopfrichtung, 190 E/s, mit
  linkem Griff schneller); die Figur läuft dem Kopf in 0,1 s hinterher
  (`CreateMove`, Vorwärts/Seitwärts). Eilt der Kopf mehr als 20 E voraus
  (Wand, gestoßen), wird der Anker zurückgeholt — man kann den Kopf nicht durch
  Wände stecken. Raumbewegung (Schritte, Ducken) geht so von selbst mit.
- **Zielen:** Die Blickrichtung der Figur (`cmd:SetViewAngles`) ist die
  **rechte Hand** — Kugeln, Gravity Gun und _benutzen_ gehen dorthin (Ursprung
  bleibt das Auge der Figur, nicht die Hand). Das Bild zeigt der Kopf. Die
  Waffe (ViewModel) hängt per `CalcViewModelView` an der Hand, dazu ein roter
  Zielstrahl bis zum Treffpunkt. Leben, Rüstung, Munition stehen klein an der
  linken Hand; der flache HUD ist aus.

## Steuerung

| Quest | Garry's Mod |
| --- | --- |
| linker Stick | laufen (Kopfrichtung) |
| linker Griff | greifen, halten, werfen; am Vordergriff langer Waffen: zweihändig zielen |
| linker Stick ganz ausgelenkt | schneller (+speed) |
| linker Abzug | Sekundärfeuer (+attack2) |
| linker Stick drücken | Raum neu ausrichten (Kopf über die Figur, Höhe neu) |
| X | benutzen (+use) |
| Y | Taschenlampe |
| rechter Stick links/rechts | drehen in 30°-Schritten |
| rechter Stick unten | ducken |
| rechter Abzug | schießen (+attack), Zielen mit der rechten Hand |
| rechter Griff | greifen, halten, werfen; ist nichts in Reichweite: benutzen (+use), mit der Gravity Gun aufheben (+attack2) |
| A | springen |
| B | nächste Waffe |
| rechter Stick drücken | nachladen |
| beide Sticks drücken | Messtafel der Quest-App an/aus |

## Hände wie in Half-Life: Alyx (14.12.2026)

`autorun/client/bgvr_haende.lua` erkennt, `autorun/server/bgvr_haende_sv.lua`
rechnet. Der Client schickt 90-mal je Sekunde beide Hände (`bgvr_hands`) und
Greifen/Loslassen (`bgvr_grab`), der Server hält eine kurze Spur je Hand.

- **Greifen:** Griff drücken, wenn die Hand höchstens 9 E (≈ 23 cm) an einem
  Physikobjekt ist. Was die Hand greifen würde, ist blau getönt, was sie hält,
  gelb (kein `halo.Add`: das macht beim Rendern je Auge das Bild weiß). Das Ding
  folgt der Hand über `ComputeShadowControl`, also mit Physik: es stößt an und
  bleibt hängen; mehr als 60 E von der Hand weg lässt die Hand los. Bis 250 kg,
  bei Ragdolls das nächste Knochenstück. Waffen am Boden und `item_*` nimmt die
  Hand direkt auf. Von Hand zu Hand übergeben geht.
- **Werfen:** Loslassen gibt dem Ding die Geschwindigkeit des Griffpunkts über
  die letzten 80 ms.
- **Zweihändig:** SMG, AR2, Schrotflinte, Armbrust, RPG, Annabelle. Ein Punkt
  14 E vor der rechten Hand zeigt den Vordergriff. Greift die linke Hand dort
  (näher als 10 E), zielt die Waffe von der rechten zur linken Hand, für
  Kugeln, Bild der Waffe und Zielstrahl (`BGVR.aimAngle`).
- **Brecheisen und Stunstick schwingen:** Die Spitze (20 E vor der Hand) zieht
  eine Spur; ist sie schneller als 110 E/s (≈ 2,8 m/s) und trifft die Spur
  etwas, gibt es 10 bis 60 Schaden je nach Tempo, Stoß, Klang und Einschlag.
  Dasselbe Ziel höchstens alle 0,35 s. Der Abzug schlägt weiter wie gewohnt.

Ohne Brille prüfen: `quest-nachstellen.py --ablauf=drehbuch.json` spielt Hände
und Knöpfe nach Schlüsselbildern ab (Format im Kopf des Skripts),
`bgvr_test_ding <modell> [vor] [links] [hoch] [schwebt]` stellt ein Ding an die
nachgestellte Hand, `bgvr_test_wo` sagt, wo es ist und wie schnell.
`bgvr_haende_debug 1` und `bgvr_haende_debug_sv 1` schreiben Greifen, Würfe und
Schläge ins Protokoll. Gemessen am 14.12.: Melone gegriffen, 25 cm gehoben,
geworfen; SMG zweihändig geführt; Holzkiste mit 410 E/s geschlagen (48 Schaden,
zerbrochen).

## Installieren

Einmalig (macht Steam; Klicks im Steam-Fenster):

1. Garry's Mod, Half-Life 2 und Counter-Strike: Source installieren
   (`open steam://install/4000`, `…/220`, `…/240`; Episoden kommen mit).
2. **Garry's Mod auf den Zweig `x86-64` stellen** (Eigenschaften → Spielversionen
   und Betas). Der Standardzweig liefert für macOS noch ein 32-Bit-`hl2_osx`
   (`Mach-O executable i386`), das seit macOS 10.15 nicht mehr startet. Der Zweig
   `x86-64` bringt `GarrysMod_Signed.app` (x86_64, läuft unter Rosetta auf
   Apple Silicon).
3. Beim ersten Start fragt macOS **„Steam möchte auf das Mikrofon zugreifen“**
   — Garry's Mod hängt, bis man antwortet (die Engine öffnet beim Laden den
   Audioeingang für Sprachchat). _Nicht erlauben_ reicht.
4. Die Inhalte von HL2 und CS:S hängt Garry's Mod selbst ein, wenn die Spiele
   installiert sind (`mount.cfg` bleibt leer).

Modul und Addon:

```
native/gmod-vr/build.sh            # Modul bauen (Header von Facepunch kommen nach build/), installieren
native/gmod-vr/build.sh entfernen  # alles wieder heraus
```

`build.sh` legt `gmcl_bgvr_osx64.dll` (und dieselbe Datei als `_osx.dll`) nach
`garrysmod/lua/bin/` und das Addon nach `garrysmod/addons/bgvr/`. Die Header
(`gmod-module-base` von Facepunch, ohne Lizenzdatei) werden beim Bau geholt und
nicht eingecheckt. Das Addon tut nichts, solange keine Posen ankommen — dann ist
Garry's Mod wie immer; nach 2 s ohne Pose schaltet es VR wieder aus.

## Starten

```
native/gmod-vr/spiel-starten.sh de_dust2                 # oder d1_trainstation_02, gm_construct …
native/mac-host/.build/release/bgvr-host --source=gmod  # (vorher: cd native/mac-host && swift build -c release)
# Quest: App „BGVR Fernbild“ (siehe Fernrendern), findet den Mac selbst
```

`spiel-starten.sh` baut, installiert, startet Garry's Mod **über Steam**
(`steam_osx -applaunch 4000 …`; direkt gestartet fehlt die App-ID und es kommt
„Failed to initialize Steamworks API“) im Fenster 1920 × 960 ohne Rand,
Sandbox, mit der Karte, und wartet auf `[bgvr] geladen` in
`garrysmod/console.log`. Das Modul wird nur beim Start des Spiels geladen;
Lua-Änderungen greifen nach einem Kartenwechsel.

Karte wechseln oder Befehle ohne Tastatur (nur 127.0.0.1):

```
echo -n "CMD map d1_trainstation_02" | nc -u -w0 127.0.0.1 47801
echo -n "CMD bgvr_fovmarker" | nc -u -w0 127.0.0.1 47801
```

`map`/`changelevel` darf clientseitiges Lua nicht (`ConCommand is blocked`),
darum reicht `bgvr.lua` sie an `bgvr_sv.lua` (Server, nur Einzelspieler) weiter.

**Am Mac allein prüfen:** `native/gmod-vr/quest-nachstellen.py --seconds=15
--dump=/tmp/x.h264` stellt eine Quest nach (90 Posen/s, Quest-3-Sichtfeld,
Kopf pendelt, `--stick=0,-1` läuft, `--trigger` schießt), nimmt die
Videopakete an und gibt je Sekunde die Zahlen aus;
`ffmpeg -i /tmp/x.h264 -frames:v 1 x.png` zeigt, was die Quest bekäme.

## Messwerte

Mac M5 Pro, Garry's Mod (x86-64-Zweig, Rosetta), Fenster 1920 × 960 (2 × 960²),
H.264, Dezember 2026:

| Stufe | nachgestellte Quest (Mac allein) |
| --- | --- |
| Spiel (Garry's Mod) | 150 Bilder/s |
| aufgenommen und gesendet | 60 je s (Bildschirmtakt) |
| Pose da → Bild aufgenommen (Spiel + Bildschirm + ScreenCaptureKit) | 17–21 ms |
| Kodieren | 4,5–5 ms |
| Pose → Bild ganz da (Loopback) | 22–27 ms |
| Bitrate | 2–12 Mbit/s |

**Auf der echten Quest 3** (13.12.2026, native App, WLAN, `de_dust2` und
`d1_trainstation_02`, Brille lag auf dem Tisch; Mittel über 20 Sekundenwerte
aus `adb logcat -s BGVR`, Spalten wie in [Fernrendern](fernrendern.md#gemessen-auf-der-echten-quest-13122026)):

| Stufe | Garry's Mod | zum Vergleich: Prüfraum (Metal) |
| --- | --- | --- |
| Pose hinauf (WLAN) | 3,4 ms | 4,5 ms |
| „Rendern“ = Pose da → Fenster aufgenommen | 18,1 ms (16–19) | 1,1 ms |
| Kodieren (VideoToolbox) | 4,5 ms | 4,5 ms |
| Übertragen hinab | 4,4 ms | 3,9 ms |
| Dekodieren (Quest) | 4,0 ms | 3,8 ms |
| **Pose → dekodiert** | **34,6 ms** | 18,1 ms |
| **Pose → eingereicht** | **45,2 ms** | 23,1 ms |
| Pose → Anzeige | 62,9 ms | 41 ms |
| Bild später als lokal gerendert | 44 ms (4 Bilder der Brille) | 22 ms |
| neue Bilder vom Mac | 59,5 je s | 86 je s |
| Anzeige der Brille (`VrApi`) | 89–91 fps, Stale ≈ 1 | 90 fps |
| Bitrate | 2,7–2,8 Mbit/s (ruhender Kopf) | 4 Mbit/s |
| Sichtfeld je Auge | 110° (tan 1,428) | wie Quest |

Wie zu lesen: Netz, Kodieren und Dekodieren kosten zusammen gut 16 ms wie
beim Prüfraum; der Unterschied ist **das Spiel mit der Aufnahme (18 ms statt
1 ms)** und der 60-Hz-Takt des Fensters (das Bild wartet im Mittel ein halbes
Bild der Brille länger aufs Einreichen). Kopfdrehen gleicht der Compositor aus,
es fühlt sich direkt an; Hände, Laufen und Spielgeschehen hängen ≈ 45 ms nach.

## Grenzen

- **60 Bilder/s vom Mac**, nicht 90: ScreenCaptureKit liefert im Takt des
  Bildschirms (hier 60 Hz), obwohl das Spiel 150 rendert. Die Brille bleibt auf
  ihren 90 Hz (der Compositor richtet das letzte Bild neu aus), aber Bewegung im
  Spiel ruckelt etwas. Abhilfe wäre, das Bild im Spiel selbst abzuholen (GL-Puffer
  im Modul lesen) statt über das Fenster.
- **Pose → Bild am Mac ≈ 20 ms** allein fürs Spiel und die Aufnahme: das Spiel
  nimmt die Pose erst im nächsten eigenen Bild, das Fenster kommt erst mit dem
  nächsten Bildschirmtakt heraus.
- **Sichtfeld symmetrisch**, 960 × 960 je Auge bei 110°: rund 9 Pixel je Grad
  (Quest 3 nativ ≈ 25). Größer geht nur mit größerem Fenster — es muss auf den
  Bildschirm passen (1920 × 1080 hier).
- Zwischensequenzen (`point_viewcontrol`, die G-Man-Rede am Anfang von
  `d1_trainstation_01`) zeigen sich nicht: gerendert wird immer vom Kopf aus.
  Für HL2 lieber `d1_trainstation_02` und folgende.
- Die Waffe sitzt geschätzt an der Hand (Versatz aus dem ViewModel), nicht für
  jede Waffe passend. Hände ohne Waffe gibt es nicht.
- Die Hinweise von Sandbox (`cl_showhints`) schaltet das Addon während VR aus
  und danach wieder auf den vorigen Wert.
- Ton kommt in die Brille ([Fernrendern](fernrendern.md), _Ton_), keine Haptik.
- Einzelspieler; Mehrspieler-Server würden die Blickwinkel-Sprünge der Hand
  ohnehin nicht mögen.
- Den Windows-„VRMod“ gibt es für macOS nicht (braucht SteamVR); er ist hier
  weder kopiert noch benutzt.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `native/gmod-vr/modul/bgvr.cpp` | binäres Modul `gmcl_bgvr`: UDP 47801, jüngste Pose an Lua, Befehle, Zahlen an den Host (47802) |
| `native/gmod-vr/addon/lua/autorun/client/bgvr.lua` | Rendern beider Augen, Streifen, Raum → Welt, Steuerung, Waffe an der Hand, Zielstrahl, Anzeige an der linken Hand, `bgvr_fovmarker` |
| `native/gmod-vr/addon/lua/autorun/server/bgvr_sv.lua` | Kartenwechsel für Befehle vom Mac |
| `native/gmod-vr/build.sh` | Modul bauen (x86_64), Modul + Addon installieren/entfernen |
| `native/gmod-vr/spiel-starten.sh` | Garry's Mod über Steam im Fenster mit Karte starten |
| `native/gmod-vr/quest-nachstellen.py` | Quest nachstellen, Zahlen und H.264-Mitschnitt |
| `native/mac-host/Sources/bgvr-host/GmodSource.swift` | Bildquelle `gmod`: Posen weiterreichen, Fenster aufnehmen, Streifen lesen, Augen dazu |

## Schärfe: 3840 × 1920 auf einem virtuellen Bildschirm (13.12.2026)

Mit 1920 × 960 (960² je Auge bei 110°, ≈ 9 Pixel je Grad) war es in der Brille „viel zu pixelig“.
Das Fenster ist jetzt größer (bis 3840 × 1920 = 1920² je Auge, ≈ 17 Pixel je Grad; Standard 2880 × 1440, siehe unten). macOS begrenzt ein
Fenster aber auf seinen Bildschirm (hier ein 4K-Monitor, skaliert auf 1920 × 1080 Punkte — und
nach Modus-Wechseln meldete er zeitweise nur noch 1080p). Darum startet `spiel-starten.sh` bei
`BREITE` > 1920 zuerst `virtueller-bildschirm` (CGVirtualDisplay, private API wie BetterDisplay):
ein unsichtbarer Bildschirm 3840 × 2160 bei **90 Hz**, als Hauptbildschirm, solange Garry's Mod läuft
(danach verschwindet er, der Monitor wird wieder Hauptbildschirm). Das Spiel startet dort; der Host
nimmt in Punkten auf (`pointsOnly`) und mit 90 Bildern/s (`fps` im Profil). Größe kommt aus dem Profil
(`umgebung`: `BREITE`/`HOEHE` in `native/mac-host/spiele.json`).

Gemessen (echte Quest, `d1_trainstation_02`): Spiel 150 Bilder/s, an der Quest 84 je s,
HEVC (Dienst mit `--hevc`) Kodieren 13 ms, Pose → eingereicht ≈ 57 ms (vorher 1920 × 960: 45 ms).
H.264 bei 3840: mit Niedrig-Latenz-Ratensteuerung kommt **kein** Bild (stumm), ohne sie 22–27 ms
Kodieren. HEVC mit Niedrig-Latenz: Spiel fällt auf 31 Bilder/s — nicht benutzen.

**Grafikkarte am Limit (später am Abend gemessen, Brille ruhig auf dem Tisch):** In
`d1_trainstation_02` wechseln leichte Phasen (150 Bilder/s) mit schweren (GPU 100 %, laut
`ioreg IOAccelerator` „Device Utilization“). Spiel-Bilder/s in den schweren Phasen:

| Fenster | Standard-Grafik | leichtere Grafik (Startargumente) |
| --- | --- | --- |
| 3840 × 1920 | 31–34 | 40–44 |
| 3200 × 1600 | 43–48 | 55–62 (nur Bewegungsunschärfe aus) |
| **2880 × 1440** | – | **67–77** |

Darum steht im Profil **2880 × 1440** (1440² je Auge, ≈ 13 Pixel je Grad, 2,25 × die Pixel von
1920 × 960). `spiel-starten.sh` startet mit `+mat_motion_blur_enabled 0 +mat_hdr_level 0
+mat_antialias 0 +r_waterforceexpensive 0` (eigene Werte: `GRAFIK=…`); Bewegungsunschärfe verwischt
in VR ohnehin. `mat_hdr_level`, `mat_aaquality`, `mat_forceaniso` lassen sich aus Lua nicht setzen
(„ConCommand is blocked“), nur beim Start.

Falle beim Prüfen: `spiel-starten.sh` sucht das Spiel per `pgrep -x gmod` — nicht `pgrep -f` mit dem
App-Pfad, das trifft auch Shells, in deren Befehl der Pfad steht („Garry's Mod läuft schon“).

## Maßstab Haunting: mindestens so scharf (13.12.2026, spät)

Vorgabe: _„Haunting ist einfach unser default und gmod bzw. pc muss gleich oder schärfer sein“_ —
und zwar wirklich gerendert, nicht hochskaliert. Verglichen wird die **Pixeldichte im Sichtfeld**
(Pixel je Tangens-Einheit; × π/180 ≈ Pixel je Grad in der Bildmitte).

Gemessen an der echten Quest 3 (Host schreibt beim Verbinden `[host] Auge links/rechts: Sichtfeld …`):
je Auge 54° außen, 40° innen, 44° oben, 55° unten (tan 1,376 + 0,839 = 2,215 breit,
0,966 + 1,428 = 2,394 hoch). Haunting (WebXR-Projektionsebene, `textureWidth` 2352 × 1232 für
beide Augen, Foveation 1) rendert **1176 × 1232 je Auge = 531 Pixel je tan** (≈ 9,3 je Grad).

- **Asymmetrisches Sichtfeld:** `bgvr.lua` rendert je Auge genau das Sichtfeld der Quest:
  symmetrischer Kegel `fov` = 2·atan(max(tan links, tan rechts)), `aspect` = W/H, dazu
  `offcenter` — laut Wiki **in Pixeln des Ausschnitts** (natürlich 0…w, 0…h) und mit
  **vertauschtem top/bottom** (top = wo die Unterkante beginnt). Als Anteile 0…1 übergeben bleibt
  das Bild schwarz. Geprüft mit `bgvr_fovmarker` (zeichnet jetzt durch Wände): geradeaus,
  30° rechts, 30° oben pixelgenau an der Erwartung. Der Host reicht die Augen der Quest
  unverändert durch (`GmodSource.eyes`). Symmetrisch verschenkte rund 25 % der Pixel.
  `bgvr_symmetrisch 1` schaltet aufs alte Verfahren (dann passen die Augen des Hosts nicht).
- **Fenstergröße = Dichte × Tangens-Spannen:** Fenster = 2 · d · 2,215 × d · 2,394.
- **Videoqualität:** `--quality=0.9` (kVTCompressionPropertyKey_Quality) im Dienst; vorher nutzte
  HEVC nur 2–5 von 40 Mbit/s und zeichnete weich, jetzt 20–28 Mbit/s, Kodieren 6–8 ms.

| Dichte (× Haunting) | Fenster | Spiel in schweren Szenen | an der Quest | Pose → eingereicht |
| --- | --- | --- | --- | --- |
| 1,0 (531/tan) | 2352 × 1272 | ≈ 100 Bilder/s | 66/s | 76 ms |
| **1,1 (584/tan)** | **2588 × 1398** | **≈ 76–90** | **68/s** | **85 ms** |
| 1,2 (637/tan) | 2824 × 1526 | ≈ 70–75 | 61/s | 99 ms |
| zum Vergleich alt: symmetrisch 2880 × 1440 | | | | 504/tan, also unter Haunting |

Profil (`native/mac-host/spiele.json`): 1,1 × Haunting. Rund 20 ms von „Pose → aufgenommen“
sind fest (Fenster → WindowServer → ScreenCaptureKit), unabhängig von der Größe.

## Schuss aus dem Lauf

Kugeln starten an der **Mündung der Waffe in der Hand**, nicht am Auge der Figur.
`bgvr.lua` rechnet die Mündung (`muzzle`: Anhängepunkt „muzzle“ des ViewModels,
solange er höchstens 40 Einheiten von der Hand liegt, sonst 8 Einheiten vor der
Hand auf ihrer Zeigerichtung) und schickt sie mit jedem Eingabetakt als
`bgvr_muzzle` an den Server. `bgvr_sv.lua` setzt in `EntityFireBullets`
`data.Src`/`data.Dir` darauf. Schutz: nur bis 60 Einheiten vom Auge, Angaben
älter als 0,5 s gelten nicht (dann wie gewohnt vom Auge); steckt die Mündung in
einer Wand, startet die Kugel davor (Spur Auge → Mündung) — durch Wände schießen
geht nicht. Der rote Zielstrahl beginnt an derselben Mündung, Laser und Kugel
zeigen also auf denselben Punkt. Gravity Gun und _benutzen_ gehen weiter vom
Auge in Handrichtung; Geschosse (Armbrust, Raketen, Granaten) fliegen wie im
Spiel vorgesehen, nicht über `FireBullets`.

Prüfen: `echo -n "CMD bgvr_muzzle_debug 1" | nc -u -w0 127.0.0.1 47801`, dann
schreibt jeder Schuss Ursprung und Abstand zum Auge ins Protokoll. Am Mac mit
`quest-nachstellen.py --trigger` gemessen (Pistole, gm_construct): Ursprung
45–48 Einheiten vom Auge an der Hand der nachgestellten Brille, keine Wand.
