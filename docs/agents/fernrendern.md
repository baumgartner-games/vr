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
| `tools/renderhost.mjs`                | `npm run renderhost`                                                                              |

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
niedriger Latenz statt Browser-Dekoder).
