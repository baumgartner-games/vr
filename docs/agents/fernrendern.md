# Fernrendern: der Mac als Grafikkarte der Brille

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Gewünscht: _„ob wir meinen mac als rechenleistung nutzen könnten für die
renderings. Dann wäre die quest im browser nur eine art joystick und rendert
das bild vom mac der im gleichen netzwerk ist. […] Die quest aus dem browser
sendet dann höhe, position und alle daten an den mac server, der berechnet
dann alles und schickt das video einfach zurück."_ Und dazu: **Latenz ist das
Hauptziel**, 40 ms sind zu viel, Ziel unter 20 ms Pose-bis-Bild im LAN.

Stand Dezember 2026: **Machbarkeits-Prototyp.** Er läuft am Mac von Ende zu
Ende (Host und nachgestellte Brille in zwei Fenstern), auf der echten Quest ist
er noch nicht gemessen.

## Starten

**Mac:**

```
npm run renderhost                        # Haunting, Code wird gewürfelt und ausgegeben
npm run renderhost -- --code=mond-riff-47 # fester Kopplungscode
npm run renderhost -- --eye=1280x1280 --mbps=60 --mission
```

Das Skript (`tools/renderhost.mjs`) startet selbst einen Vite-Server (Port 5199) und darin den installierten **Chrome mit echter GPU** (Playwright,
`channel: 'chrome'`, sichtbares Fenster), lädt
`?renderhost=<Code>#haunting`, stellt die Figur hin und startet die
nachgestellte Brille (`bgvr.enterVR()`). Die Zeilen `[fernrender] host {…}` und
`[fernrender] client {…}` im Terminal sind die Messwerte beider Seiten, einmal
je Sekunde. Das Fenster darf hinten liegen (`--disable-…-backgrounding`).

**Quest:** `remote.html` öffnen — über **https**, also von GitHub Pages
(`…/vr/remote.html`, sobald es gemergt ist) oder über einen Tunnel. Oder in der
App: _Menü → Zusammen → Verbindung → Rechner als Grafikkarte_. Kopplungscode
eintippen, _Suchen_, beim Mac _Verbinden_, _VR starten_. Die Messwerte stehen
auf der Seite und in der Brille unten im Blick.

**Messen am Mac allein:** `npm run renderhost -- --client --seconds=20` öffnet
ein zweites Fenster mit `remote.html?xr=sim` (IWER), verbindet, dreht den Kopf
(`--turn=90` Grad/s) und gibt am Ende die Tabelle der Stufen aus.
`--predict=0` schaltet die Vorhersage ab, `--rmode=track` misst den
Rückfall-Weg.

## Aufbau

```
Quest (remote.html, src/remote/client.ts)        Mac (index.html?renderhost=…, src/remote/renderHost.ts)
  XR-Bild n: Pose + Winkelgeschw. + Knöpfe  ──►  Datenkanal „pose“ (unordered, maxRetransmits 0)
                                                   Pose vorhersagen (predictPose) → IWER-Kopf/Controller
                                                   sofort rendern (PoseClock statt Bildschirmtakt)
                                                   App.afterFrame → new VideoFrame(canvas)
                                                   VideoEncoder H.264, realtime, Hardware
  FrameAssembler ◄──  Datenkanal „video“ (unordered, maxRetransmits 0), 16-kB-Stücke mit Kopf
  VideoDecoder (optimizeForLatency)
  nächstes XR-Bild: Textur, je Auge eine Ebene in Renderpose-Ausrichtung (Reprojektion)
                    ◄──► Datenkanal „ctl“ (zuverlässig): Format, Schlüsselbild-Bitte, Ping, Zahlen
```

- **Finden: ein Kopplungscode, kein Netzscan.** Ein Browser kann das LAN nicht
  absuchen (kein mDNS, keine Sockets), und eine `ws://`-Adresse im WLAN darf
  eine https-Seite nicht öffnen (Mixed Content). Der Mac meldet sich deshalb
  über **dieselbe Vermittlung wie das Zusammenspielen** (Trystero, Nostr) im
  Raum `fernrender-<Code>` (`protocol.pairingRoom`, `remote/signal.ts`), alle
  drei Sekunden und sofort, wenn jemand dazukommt; die Brille listet, wer sich
  dort meldet. Der Code wird einmal getippt und bleibt im Browser
  (`bgvr:render-code`). Verworfen: der Raum aus der **öffentlichen IP**
  (über STUN herauszufinden) — mit IPv6 hat jedes Gerät seine eigene, und hinter
  Carrier-NAT teilen sich Fremde eine; ein Fremder sähe dann das Spiel.
- **Verbinden: eine eigene `RTCPeerConnection`**, nicht die von Trystero. Nur
  so gibt es Datenkanäle ohne Wiederholung und volle Kontrolle über Codecs und
  Bitrate. Über Trystero läuft nur der Handschlag (`offer`/`answer`/`ice`).
  Im selben WLAN steht danach `path: host/host` in den Zahlen: direkt, ohne
  Router-Umweg.
- **Rendern auf Anfrage.** `PoseClock` ersetzt auf dem Host
  `requestAnimationFrame`, solange ein Client verbunden ist: IWER (`?xr=sim`
  ohne DevUI und Layers, `emulateQuest(true)`) treibt sein XR-Bild über genau
  diesen Aufruf, und der läuft jetzt, wenn eine Pose ankommt — nicht im Takt
  des Bildschirms. Ein Wächter tickt nach 100 ms ohne Pose von selbst, damit die
  Welt weiterläuft. Höchstens `--fps` Bilder je Sekunde; sitzt der Encoder noch
  am vorigen oder ist der Kanal voll (2 MB), wird ausgelassen statt gestaut.
- **Vorhersage.** Die Brille schickt Winkel- und Ortsgeschwindigkeit
  (`XRPose.angularVelocity`, sonst aus dem letzten Bild) und die gemessene
  Gesamtlatenz `pr`; der Host dreht den Kopf um so viel weiter
  (`predictPose`, höchstens 100 ms) und schreibt die **wirklich benutzte Pose**
  in den Kopf jedes Bildes.
- **Kodieren:** WebCodecs `VideoEncoder`, `avc1.640034` (H.264 High),
  `latencyMode: 'realtime'`, `prefer-hardware` (VideoToolbox), Annex B, ein
  Schlüsselbild nur am Anfang und auf Bitte (`{t:'key'}`), sonst P-Bilder.
  `--codec=hevc` geht auch.
- **Übertragen:** Ein Bild wird in Stücke zu 16 kB mit je 72 Byte Kopf
  zerlegt (`packFrame`): Bildnummer, Stück/Stücke, Posennummer, Renderpose,
  Zeitstempel des Hosts (Pose da, Render-, Kodierzeit, abgeschickt),
  Vorhersage. Fehlt ein Stück, ist das Bild verloren, sobald ein jüngeres
  vollständig ist; danach gibt `FrameAssembler` keine P-Bilder heraus, bis ein
  Schlüsselbild kommt (Test: `remote/protocol.test.ts`).
- **Dekodieren und Zeigen:** WebCodecs `VideoDecoder` mit
  `optimizeForLatency`, das neueste Bild wartet aufs nächste XR-Bild, ältere
  werden geschlossen. `THREE.VideoFrameTexture`, kein Puffer.
- **Rotations-Reprojektion** (`placeEyes`): Je Auge eine Ebene 20 m vor dem
  **aktuellen** Auge, gedreht wie die **Renderpose**, so groß wie der
  Sichtkegel des Hosts (`eyePlane`, IWER rechnet symmetrisch mit `--fov`,
  Vorgabe 100° senkrecht). Dreht man den Kopf seit dem Rendern, bleibt das
  Bild an der Welt stehen; am Rand zeigt sich höchstens ein schwarzer Saum.
  Ortsbewegung wird nicht ausgeglichen. Gemessen wird der Winkel, den die
  Reprojektion ausgleicht (`reprojDeg`).
- **Rückfall: Videospur.** Kann die Brille kein `VideoDecoder` für H.264, nimmt
  der Client von selbst eine WebRTC-Videospur (`canvas.captureStream`,
  `jitterBufferTarget = 0`, `playoutDelayHint = 0`, Startbitrate per SDP); die
  Posennummer steht dann als Blockstreifen oben im Bild (`stripBits`/
  `readStrip`), der Client liest ihn mit `requestVideoFrameCallback`.

## Messwerte

Mac (Apple M5 Pro), Chrome, Host und Client (nachgestellte Brille, 60 Hz)
**auf demselben Rechner**, Haunting, Kopf dreht mit 90°/s, Mittel der
Sekunden-Mediane, Dezember 2026:

| Stufe                                       | 2 × 1024² (Vorgabe)         | 2 × 1024², Übungsrunde | 2 × 1280²   | Videospur 2 × 1024² |
| ------------------------------------------- | --------------------------- | ---------------------- | ----------- | ------------------- |
| Pose hinauf                                 | 0,3 ms                      | 0,3 ms                 | 0,5 ms      | –                   |
| Rendern (Host, CPU)                         | 3,1 ms                      | 3,0 ms                 | 3,4 ms      | 3,1 ms              |
| Kodieren (Host, inkl. Abholen der Leinwand) | 10,1 ms                     | 10,0 ms                | 16,4 ms     | –                   |
| Warten (Host)                               | 0,0 ms                      | 0,0 ms                 | 0,0 ms      | –                   |
| Übertragen                                  | 4,7 ms                      | 4,9 ms                 | 3,5 ms      | –                   |
| Dekodieren                                  | 1,7 ms                      | 1,8 ms                 | 3,1 ms      | –                   |
| **Pose → dekodiert**                        | **20,1 ms**                 | **20,3 ms**            | **27,2 ms** | 49,1 ms             |
| bis Anzeige (nächstes XR-Bild)              | 13,2 ms                     | 13,1 ms                | 6,1 ms      | 0,8 ms              |
| **Pose → Bild**                             | 33,4 ms                     | 33,4 ms                | 33,4 ms     | 49,8 ms             |
| Host gerendert / kodiert                    | 60 / 60 je s                | 60 / 60                | 60 / 60     | 60 / –              |
| Client gezeigt                              | 60 je s                     | 60                     | 60          | 53                  |
| Bitrate                                     | 26 Mbit/s                   | 26 Mbit/s              | 26 Mbit/s   | –                   |
| Reprojektion (Median)                       | 0,3° (ohne Vorhersage 2,9°) | 0,2°                   | –           | 2,9°                |

Wie zu lesen:

- **Pose → Bild ist in ganzen Bildern der Brille gezählt.** Die Pose geht zu
  Beginn von XR-Bild _n_ hinaus, gezeigt wird frühestens in _n + 1_. Bei 60 Hz
  heißt alles zwischen 16,7 und 33,3 ms: „zwei Bilder“. Die ehrliche Zahl für
  die Kette ist **Pose → dekodiert**; in der Quest mit 90 Hz wären 20 ms
  ebenfalls zwei Bilder (22 ms), mit 120 Hz drei (25 ms).
- **Kodieren ist der größte Posten.** VideoToolbox braucht auf diesem Mac allein
  etwa 2,6 ms je Megapixel plus 3,5 ms (gemessen mit einer leeren Leinwand:
  1600×800 5,9 ms, 2048×1024 7,4 ms, 2560×1280 9,0 ms, 2880×1440 10,4 ms).
  Dazu kommt das Abholen der kantengeglätteten App-Leinwand (≈ 3 ms) und, nur
  in diesem Aufbau, der zweite Decoder des Clients auf derselben Grafikkarte
  (+2–4 ms). Zwei Encoder nebeneinander (je ein Auge) bringen nichts: Der Mac
  hat eine Kodier-Einheit, zwei halbe Bilder dauern so lang wie ein ganzes.
- **Übertragen** lief hier über die Loopback-Schnittstelle und kostet trotzdem
  4–5 ms — das ist SCTP in Chrome und die Bildschleife des Clients, nicht das
  Netz (64-kB-Stücke statt 16 kB: kein Unterschied). Im WLAN kommt die Luft dazu.
- **Die Vorhersage tut, was sie soll:** Der Winkel, den die Reprojektion noch
  ausgleichen muss, fällt bei 90°/s von 2,9° auf 0,2–0,3°.
- **Videospur** (Rückfall): rund 50 ms — der Jitter-Puffer und das Tempo von
  WebRTC lassen sich mit `jitterBufferTarget = 0` nicht ganz abstellen.

**Was das für das Ziel heißt:** Unter 20 ms Pose-bis-Bild ist mit diesem Weg
**knapp nicht** zu schaffen. Selbst ohne Netz liegt die Kette bei 2 × 1024² um
20 ms, davon 10 ms Kodieren; das Bild steht damit im übernächsten Bild der
Brille. Was es spürbar macht, ist die Reprojektion: **Kopfdrehen** fühlt sich
so schnell an wie ein Bild der Brille selbst, nur **Ortsbewegung, Hände und das
Spielgeschehen** hängen die 20–35 ms nach.

## Grenzen

- **Auf der echten Quest nicht gemessen.** Offen: ob der Quest Browser
  `VideoDecoder` für H.264 in Hardware kann (sonst nimmt der Client die
  Videospur — das steht dann als `mode: track` in den Zahlen), wie lange er
  dekodiert und was das WLAN kostet.
- Hände werden nicht vorhergesagt, nur der Kopf. Ortsbewegung wird nicht
  reprojiziert.
- Das Bild ist symmetrisch (IWER), die Quest-Augen sind es nicht; 100° senkrecht
  deckt das Sichtfeld der Quest 3 nicht ganz, am Rand ist es schwarz.
  2 × 1024² bei 100° sind etwa 10 Pixel je Grad (Quest 3 nativ ≈ 25).
- Kein Ton, keine Haptik zurück. Das Menü kommt mit ins Bild (ohne Layers),
  bedient wird es mit den Controllern der Brille wie sonst.
- Die Messtafel in der Brille steht immer im Blick.
- Ein Client je Host; ein neuer Client trennt den alten.

## Würde https direkt zum Mac etwas bringen?

Eine Seite unter `http://<LAN-IP>` geht nicht: WebXR braucht einen sicheren
Kontext. Ein **selbstsigniertes Zertifikat** (`https://<LAN-IP>`) ginge — die
Quest zeigt eine Warnung, die man jedes Mal wegklicken muss. Für die
**Latenz bringt es nichts**: Die Daten laufen schon jetzt direkt im LAN
(`path: host/host`), nur der Handschlag nimmt den Umweg über die Relays (einmal,
beim Verbinden). Gewinnen könnte man damit nur einen eigenen Server auf dem Mac
— WebSocket (TCP, Kopf-der-Schlange-Blockade, schlechter als der Datenkanal)
oder WebTransport mit Datagrammen (geht mit `serverCertificateHashes` sogar ohne
Warnung, braucht aber ein natives Programm auf dem Mac statt Chrome).

## Nächste Schritte

1. **Auf der Quest messen** (`remote.html` über https), Tabelle hier ergänzen,
   `mode` notieren.
2. **Kleiner kodieren, wo man nicht hinsieht:** Foveated Encoding — die Mitte
   jedes Auges scharf, den Rand in halber Auflösung (vorher verzerrt
   rendern/umpacken). Halbiert die Pixel und damit grob die Kodierzeit.
3. **App-Leinwand ohne Kantenglättung** auf dem Host (oder in einen eigenen
   Puffer rendern und den abholen) — spart das Auflösen vor dem Abholen.
4. Hände vorhersagen; Ortsbewegung mit Tiefenbild reprojizieren (Tiefe
   mitschicken) — aufwendig.
5. Ein **natives Host-Programm** (VideoToolbox mit Slices, WebTransport) statt
   Chrome, wenn die 10 ms Kodieren der Engpass bleiben.

## Was wo liegt

| Datei                                 | Was                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/remote/protocol.ts`              | Nachrichten, Bildkopf, Stücke, `FrameAssembler`, Vorhersage, Bildstreifen, Ebenengröße (mit Test) |
| `src/remote/signal.ts`                | Kopplungsraum über Trystero, Handschlag                                                           |
| `src/remote/renderHost.ts`            | Host: `PoseClock`, Pose → IWER, Encoder, Senden, Zahlen                                           |
| `src/remote/client.ts`, `remote.html` | Brille: Finden, Verbinden, Posen, Decoder, Reprojektion, Messtafel                                |
| `src/core/App.ts`                     | `afterFrame` (Haken nach jedem Bild), Menüpunkt `net:remote`                                      |
| `src/core/xrEmulator.ts`              | `emulateQuest(true)`: IWER ohne DevUI und Layers                                                  |
| `src/main.ts`                         | `?renderhost=` startet den Host                                                                   |
| `tools/renderhost.mjs`                | `npm run renderhost` (`--native`: für den nativen Host)                                           |
| `native/mac-host/`                    | Nativer Host (Swift): UDP, VideoToolbox, Bildquellen Prüfraum/Chrome/Fenster („Native App“)       |
| `native/quest-client/`                | Native Quest-App (C++, OpenXR, MediaCodec), `build.sh` („Native App“)                             |

## Auf der echten Quest gemessen (13.12.2026)

Quest 3 im WLAN, Mac M5 Pro als Host, Haunting, 2 × 1024², WebCodecs-Weg.
Der Quest Browser kann H.264 per Hardware dekodieren
(`VideoDecoder.isConfigSupported` → `true`), gewählt wurde `codec`, der
Datenweg ist direkt im LAN (`host/host`, Hin und Zurück 7 ms).

| Stufe | Quest (drei Proben) |
|---|---|
| Pose hinauf | 4,4–5,7 ms |
| Rendern (Mac) | 1,5–1,7 ms |
| Kodieren (Mac) | 10,2–10,4 ms |
| Übertragen (WLAN) | 11,8–15,7 ms |
| Dekodieren (Quest) | 16,3–19 ms |
| **Pose → Bild** | **48–56 ms** |
| Anzeige der Brille | 90 fps (`VrApi` FPS=90/90, Stale ≈ 0) |
| Bilder vom Mac | 41–56 je Sekunde, 7–15 Mbit/s |

Die Brille selbst bleibt auf 90 fps, weil sie das letzte Bild nur neu
ausrichtet (Kopfdrehen fühlt sich darum direkt an). Langsam ist der Weg des
Bildes: **Dekodieren in der Quest (16–19 ms) und das WLAN (12–16 ms)** sind
die zwei größten Posten, nicht der Mac. Hebel in dieser Reihenfolge: kleinere
Bilder bzw. Ränder der Augen niedriger auflösen (weniger zu dekodieren und zu
senden), Bild in Scheiben (Slices) schicken und dekodieren, 5-GHz/Wi-Fi-6-Netz
prüfen; der große Sprung wäre ein nativer Client auf der Quest (MediaCodec mit
niedriger Latenz statt Browser-Dekoder) — gebaut, siehe nächster Abschnitt.

## Native App (Dezember 2026)

Gewünscht: _„Du kannst gerne eine eigene quest app laufen lassen um die zeit zu
reduzieren das muss nicht im web laufen um die latenz zu reduzieren."_ Ziel:
Pose → Bild deutlich unter 30 ms im LAN, und später auch Mac-Spiele
(Spielfenster) streamen.

### Aufbau

```
Quest: native/quest-client (NativeActivity, C++, OpenXR, GLES)     Mac: native/mac-host (Swift, bgvr-host)
  je Bild der Brille: Augen (Pose + Sichtfeld), Kopf,     ─UDP─►  Port 47800, Bildquelle (austauschbar):
  Geschwindigkeit, Controller (xr-standard),                         test    Prüfraum in Metal, mit genau diesen Augen
  vorhergesagte Anzeigezeit                                          chrome  Render-Host-Seite (WebSocket 127.0.0.1:47810)
                                                                     window  ein Mac-Fenster (ScreenCaptureKit), flach
                                                                   VideoToolbox H.264/HEVC: Echtzeit, kein B-Bild,
                                                                   MaxFrameDelayCount 0, Low-Latency-Ratensteuerung
  Stücke zusammensetzen, Verlust → Schlüsselbild-Bitte  ◄─UDP─  Pakete ≤ 1200 B; Kopf: Bild-/Posennummer, Zeiten,
  MediaCodec (low-latency) → AImageReader (GPU, ohne Kopie)        die Augen, mit denen gerendert wurde
  neuestes Bild → Swapchain → Projektionsebene MIT DER RENDERPOSE
  (flach: Quad-Ebene, 3,2 m breit, 2,2 m vor dem Startpunkt)
  die Laufzeit reprojiziert (ATW) selbst
```

- **Finden:** Die App ruft per UDP-Broadcast (`DISCOVER`) ins LAN, jeder
  `bgvr-host` antwortet mit Name, Bildgröße und VR/flach. Die App nimmt den
  ersten; ein fester Mac geht mit `--es host <IP>`. Kein Kopplungscode, keine
  Vermittlung, kein https — das brauchte nur der Browser.
- **Protokoll:** `native/quest-client/src/protocol.h` und
  `native/mac-host/Sources/bgvr-host/Protocol.swift` müssen zueinander passen
  (ein `static_assert` prüft die Größen). Pose 328 B, Bildkopf 152 B, Nutzlast
  1048 B je Paket. Ping/Pong vergleicht die Uhren (der kürzeste Ping gilt),
  daraus „hinauf“ und „hinab“ getrennt.
- **Verlust:** Fehlt ein Bild in der Folge, verwirft die App alle P-Bilder bis
  zum nächsten Schlüsselbild und bittet darum (Paket `KEY` und ein Bit in jeder
  Pose, der Host nimmt höchstens eine Bitte je 100 ms). Ein ruhendes Fenster
  liefert über ScreenCaptureKit keine neuen Bilder, darum kodiert der Host das
  letzte bei Bedarf neu.
- **Kein Stau:** Der Host rendert nur, wenn Quelle und Encoder frei sind; die
  neueste Pose wartet, ältere verfallen. Die App nimmt je Bild der Brille das
  neueste dekodierte Bild (`acquireLatestImage`).
- **Projektionsebene mit der Renderpose:** Der Mac schreibt die Augen, mit
  denen er gerechnet hat, in jeden Bildkopf; die App reicht sie unverändert als
  `XrCompositionLayerProjectionView.pose/fov` ein. Die eigene Reprojektion aus
  `client.ts` entfällt — das macht der Compositor der Quest (Drehung; für
  Ortsbewegung fehlt ein Tiefenbild).
- **Chrome als Quelle** (`--source=chrome`): `npm run renderhost -- --native`
  lädt `?renderhost=…&rnative=47810`; `renderHost.ts` verbindet sich per
  WebSocket statt WebRTC, bekommt die Posen als dieselbe `PoseMessage` und
  schickt jedes Bild schon mit WebCodecs kodiert zurück (darunter liegt
  ohnehin VideoToolbox); der Host verteilt es nur in UDP-Pakete. IWER rechnet
  symmetrisch (`--fov`), der Host gibt der App die passenden Augen mit.
- **Fenster als Quelle** (`--source=window --window=<Teil von Titel oder
  App>`): ScreenCaptureKit, BGRA, bis `--max-width` (2560), in der Quest ein
  flacher Bildschirm. Braucht die Freigabe „Bildschirmaufnahme“ für das
  Terminal; `--list-windows` zeigt, was es gibt.
- **WLAN:** Die App hält eine `WIFI_MODE_FULL_LOW_LATENCY`-Sperre (kein
  Stromsparen des WLANs, solange sie vorne ist), die Pakete tragen DSCP 46.
- **Statistik:** kleine Tafel unten im Blick (an/aus über die Tafel „Spiel wechseln“, beide Sticks; ohne Menü-Host schalten beide Sticks direkt,
  `--es stats 0` aus), dieselbe Zeile in `adb logcat -s BGVR` und im Terminal
  des Hosts (`[quest] …`).

### Bauen, installieren, starten

Einmalig auf dem Mac (Java 17 ist da):

```
brew install --cask android-commandlinetools
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
sdkmanager --sdk_root=$HOME/Library/Android/sdk "platforms;android-34" "build-tools;34.0.0" "ndk;27.2.12479018"
```

Quest-App — ohne Gradle (NDK-clang, aapt2, zipalign, apksigner); der
OpenXR-Loader (Khronos) kommt beim ersten Bau von Maven Central, signiert wird
mit dem Debug-Schlüssel in `~/.android/`:

```
native/quest-client/build.sh                    # → native/quest-client/build/bgvr-remote.apk
ANDROID_SERIAL=<Seriennummer> native/quest-client/build.sh install
adb shell am start -n de.baumgartner.vr.remote/android.app.NativeActivity
#   Extras: --es host <IP>  --es hz 120  --es stats 0  --es latch 8  --es wifilock 0
```

Mac-Host:

```
cd native/mac-host && swift build -c release
.build/release/bgvr-host                                   # Prüfraum (Metal)
.build/release/bgvr-host --source=chrome                   # dazu: npm run renderhost -- --native
.build/release/bgvr-host --source=window --window=Stardew --fps=60
#   --eye=1024x1024 --mbps=40 --hevc --no-lowlatency --name=… --ws-port=47810 --list-windows
```

In der Brille steht die App in der Bibliothek unter „Unbekannte Quellen“ als
_BGVR Fernbild_. Fallen beim Start über adb, auf der echten Quest gefunden:

- **„Zu Controllern wechseln“** blockt den Start, wenn die Controller
  schlafen — außer die App erklärt Handtracking
  (`oculus.software.handtracking`, nicht Pflicht). Steht im Manifest.
- **„Tracking aktivieren“** blockt Apps, die 6DoF verlangen, wenn die Brille
  ohne Raum-Tracking läuft (liegt auf dem Tisch). Darum ist
  `android.hardware.vr.headtracking` `required="false"`.
- **„Position im Raum wird gesucht“** (Guardian) nimmt einen Tipper per
  `adb shell input -d 0 tap <x> <y>` auf „Ohne Tracking fortfahren“ nur kurz
  nach dem Wecken an: schlafen legen, wecken, `prox_close`, dann tippen
  (Koordinaten aus `uiautomator dump --windows`).
- Zwei adb-Geräte (USB und WLAN-adb): `ANDROID_SERIAL` setzen, sonst schlägt
  `adb install` fehl, ohne dass es auffällt.

### Gemessen auf der echten Quest (13.12.2026)

Quest 3 (90 Hz) und Mac M5 Pro **beide im WLAN** (Ping Quest ↔ Mac 5–7 ms),
2 × 1024² je Auge, H.264, Mittel über 20–25 Sekundenwerte (je Sekunde der
Median). „Pose → eingereicht“ entspricht dem „Pose → Bild“ des Browsers: von
der abgeschickten Pose bis zum Bild der Brille, in dem das Videobild übergeben
wird.

| Stufe                             | Browser (`remote.html`)  | Nativ, Prüfraum (Metal) | Nativ, Chrome (Haunting) |
| --------------------------------- | ------------------------ | ----------------------- | ------------------------ |
| Pose hinauf (WLAN)                | 4,4–5,7 ms               | 4,5 ms                  | 4,3 ms                   |
| Rendern (Mac)                     | 1,5–1,7 ms               | 1,1 ms                  | 2,1 ms                   |
| Kodieren (Mac)                    | 10,2–10,4 ms (WebCodecs) | 4,5 ms (VideoToolbox)   | 10,3 ms (WebCodecs)      |
| Übertragen hinab                  | 11,8–15,7 ms (SCTP)      | 3,9 ms (UDP)            | 5,8 ms (UDP)             |
| Dekodieren (Quest)                | 16,3–19 ms               | 3,8 ms (MediaCodec)     | 4,8 ms (MediaCodec)      |
| **Pose → dekodiert**              | –                        | **18,1 ms**             | **27,8 ms**              |
| **Pose → eingereicht („→ Bild“)** | **48–56 ms**             | **23,1 ms**             | **34,3 ms**              |
| Bild später als lokal gerendert   | –                        | 22 ms (2 Bilder)        | 33 ms (3 Bilder)         |
| Anzeige der Brille (`VrApi`)      | 90 fps                   | 90 fps, Stale ≈ 0       | 90 fps, Stale ≈ 0        |
| Bilder vom Mac je Sekunde         | 41–56                    | 89 (86 neu gezeigt)     | 89 (85 neu gezeigt)      |
| Bitrate                           | 7–15 Mbit/s              | 4 Mbit/s                | 30 Mbit/s                |

Fenster als Quelle (Stardew Valley, 1920 × 1080, 60 Bilder/s): Kodieren
5,2 ms, Übertragen 3,3 ms, Dekodieren 3,9 ms; das Bild steht ruhig als
Leinwand im Raum, der Kopf bewegt sich frei davor.

Wie zu lesen:

- **Die Quest war der große Posten.** Dekodieren fällt von 16–19 ms (Quest
  Browser) auf 4–5 ms (MediaCodec in einen AImageReader), Übertragen von
  12–16 ms (SCTP im Datenkanal) auf 4–6 ms (UDP) — zusammen über 20 ms.
- **Mit Chrome als Quelle bleibt Chromes Kodieren** (10 ms für 2 × 1024²,
  samt Abholen der Leinwand) der größte Posten; VideoToolbox direkt braucht für
  dieselbe Größe 4,5 ms. Darum: Prüfraum 23 ms, Haunting über Chrome 34 ms.
  **Unter 30 ms nur, wenn die Bilder nativ auf dem Mac entstehen** (Metal,
  Spielfenster), nicht über Chrome.
- **Rohbilder aus Chrome** (`readPixels`, 8 MB je Bild über den WebSocket, der
  Host kodiert) waren langsamer: 32 ms nur für Hin und Zurück, 28 Bilder/s —
  verworfen und wieder ausgebaut. Einen schnelleren Weg aus Chrome heraus
  (geteilte GPU-Textur) gibt es nicht; ScreenCaptureKit auf das Chrome-Fenster
  hinge am Bildschirmtakt (bis 16 ms dazu).
- **„Bild später als lokal“** ist, was man bei Händen, Spielgeschehen und
  Ortsbewegung spürt: so viel später erscheint das Bild als ein lokal
  gerendertes mit derselben Pose. Kopfdrehen gleicht der Compositor aus.
- **Der Vorlauf der Brille** (von `xrWaitFrame` bis zur vorhergesagten
  Anzeige) lag meist bei 18 ms, in einzelnen Sitzungen bei 40 ms — das ist die
  Laufzeit selbst. Bis zum Licht („Pose → Anzeige“) sind es darum 41 ms
  (Prüfraum) bzw. 52 ms (Chrome); ein lokal gerendertes Spiel hätte hier die
  18 ms.
- **Spät zugreifen** (`--es latch 8`: das Videobild erst 8 ms nach Bildbeginn
  holen) senkt „Bild später als lokal“ im Mittel von 22 auf 14 ms, aber die
  Laufzeit verlängert dafür ihren Vorlauf (`Prd` 20 → 28 ms) — unterm Strich
  3 ms. Vorgabe bleibt 0.
- `KEY_LOW_LATENCY` bestätigt der Decoder (`c2.qti.avc.decoder`) im
  Eingabeformat nicht; 3,8 ms für 2048 × 1024 sprechen trotzdem dafür, dass er
  nichts puffert.

### Was fehlt

- **Eingaben fürs Fenster:** gebaut als Tasten per `CGEvent` mit Belegung je
  Spiel, siehe [Spiele-Menü](spielemenue.md); ein virtuelles Gamepad geht unter
  macOS ohne Apples Entitlement nicht. Maus fehlt noch. Für Garry's Mod gibt es den Weg mit
  echtem VR: Bildquelle `--source=gmod`, das Spiel rendert beide Augen selbst
  und bekommt die Posen samt Knöpfen ([Garry's Mod in der Quest](gmod-vr.md)).
- Ton: siehe _Ton_ unten. Keine Haptik.
- Mehrere Macs: Die App nimmt den ersten, der antwortet (keine Auswahl).
- Spiele starten und wechseln aus der Brille: [Spiele-Menü](spielemenue.md)
  (`bgvr-host --menue`, als Dienst über `native/mac-host/dienst.sh`).
- HEVC (`--hevc`) ist eingebaut, auf der Quest aber nicht gemessen.
- Ortsbewegung reprojiziert der Compositor ohne Tiefenbild nicht
  (`XR_KHR_composition_layer_depth`; der Mac müsste Tiefe mitschicken).
- Mac per Kabel ans Netz: spart vermutlich 2–3 ms je Richtung (nicht gemessen).
- Unter 30 ms mit dem Spiel selbst bräuchte einen Renderer auf dem Mac ohne
  Chrome dazwischen; der Prüfraum zeigt, dass die Kette es kann
  (Pose → dekodiert 18 ms).

### Ton (16.12.2026)

Gewünscht, nachdem The Lab lief: _„ich habe kein Ausgabe Ton an der Quest?"_

- Mac: `AudioCapture.swift` nimmt den **ganzen Systemton** per ScreenCaptureKit auf
  (`capturesAudio`, der eigene Prozess ausgenommen), solange eine Quest Posen schickt
  (`updateAudio` im Sekundentakt). Spiele unter CrossOver spielen normal über CoreAudio, also kommt
  alles mit. Abschalten: `--kein-ton`.
- Leitung: Pakettyp 11 (`kAudio`), `AudioHeader` + rohes PCM, 48 kHz Stereo 16 Bit, 240 Frames
  (5 ms) je Paket, 200 Pakete/s, rund 1,5 Mbit/s. Kein Codec: ein verlorenes Paket ist ein Knackser.
- Quest: `audio.cpp`, Ringpuffer → AAudio (Low Latency). Hält 40 ms vor, bevor es spielt. Bei mehr
  als 120 ms (Uhren laufen auseinander) springt es zurück auf 40 ms. Läuft es leer, wird neu vorgehalten.
- Statuszeile der Quest: `ton 200/s pegel 23% puffer 48 ms leer 0 gekuerzt 0`. `pegel` ist der
  lauteste Wert der Sekunde, so lässt sich ohne Brille prüfen, ob wirklich Ton ankommt
  (`afplay /System/Library/Sounds/Glass.aiff` → ≈ 19 %).
- ScreenCaptureKit nimmt vor dem Lautstärkeregler auf: Der Mac darf stumm oder auf 0 stehen, die
  Quest bekommt trotzdem vollen Ton (geprüft: stumm und Lautstärke 0, Testklang 19 % Pegel). Leiser
  wird es nur an der Quest selbst.
