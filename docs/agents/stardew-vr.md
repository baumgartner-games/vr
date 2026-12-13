# Stardew Valley als Diorama (Prototyp)

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Gewünscht: Das **laufende Stardew Valley** des Besitzers (Steam, am Mac) in
der Quest als **begehbares 3D-Diorama** — kein Video, sondern die Welt aus
ihren eigenen Bildern aufgebaut: Boden als Kachelfläche, Häuser, Bäume und
Figuren als aufgerichtete Pixel-Aufsteller, wahlweise als **Modelltisch** vor
einem oder in **Kopfhöhe**. Der Quest-Stick lässt die eigene Figur laufen.
Rein privat; das Spiel selbst liegt nicht im Repository und darf es nie.

Stand Dezember 2026: **Prototyp, läuft von Ende zu Ende am Mac** (Farm und
Bauernhaus als Diorama, Laufen und Werkzeug über die Fernsteuerung der Seite,
nachgestellte Quest mit `?xr=sim`) und auf der echten Quest am USB-Kabel
(90 fps, Laufen per Stick-Fernsteuerung bestätigt). Seit dem 13.12.2026
zeigt es nicht nur den Ort der Figur, sondern die **Landschaft rings herum**
(drei Ringe Außenorte: von der Farm aus Bushaltestelle, Wald, Hinterwald,
Stadt, Geheimwald, Berg, Strand), auf einem Tisch von 1,2, 2 oder 3 m und in
Kopfhöhe bis zum Horizont. Gewünscht: _„Kann man aber ggf mehr rendern als
nur den aktuellen Bildausschnitt?“_

## Was es ist

```
Mac: Stardew Valley 1.6 + SMAPI 4.5                       Quest / Browser: stardew.html
  native/stardew-vr-mod/ (C#, im Spiel)                     src/stardew/ (three.js, WebXR)
    Nachbarschaft: welche Außenorte wo liegen      ──► GET /karte.json (Orte + Lage)
    Abbild: zeichnet mit dem Spiel selbst in RenderTargets, je Ort
      Boden      — ein Bild der Karte von oben      ──► GET /ort/<v>.json + /bild/boden-<v>.png
      Aufsteller — Atlas aller stehenden Dinge       ──► GET /bild/aufsteller-<v>.png
      Figuren    — Atlas 8×4 Zellen, 20× je Sekunde ──► WebSocket /ws (binär, Art 1: Kopf-JSON + PNG)
      Leute der Nachbarorte — 16×6 Zellen, 5×/s     ──► WebSocket /ws (binär, Art 2)
    Server (HttpListener, Port 8615)
    Simulator (Game1.inputSimulator)               ◄── WebSocket /ws (JSON „eingabe“, 30× je s)
```

Die Seite fragt den Mod unter `/sdv` auf **ihrem eigenen Ursprung** — der
Vite-Dev-Server reicht das an `localhost:8615` weiter, WebSocket eingeschlossen
(`vite.config.ts`, `server.proxy`). Darum braucht die Quest am Kabel nur
**einen** Port. Wer den Mod woanders hat: `stardew.html?mod=http://<rechner>:8615`.

## Starten

**Einmalig** (am 13.12.2026 erledigt): Stardew über Steam installiert
(`steam://install/413150` — der Installieren-Dialog wollte einen Klick), SMAPI
4.5.2 mit dem offiziellen Installer ohne Rückfragen:

```
"SMAPI 4.5.2 installer/internal/macOS/SMAPI.Installer" --install --no-prompt \
  --game-path "$HOME/Library/Application Support/Steam/steamapps/common/Stardew Valley/Contents/MacOS"
```

.NET-SDK aus Homebrew (`dotnet`, Version 11 baut `net6.0` ohne Weiteres). Das
Spiel ist eine x86_64-Anwendung und läuft unter Rosetta.

**Jedes Mal:**

```
native/stardew-vr-mod/spiel-starten.sh            # bauen, Spiel mit SMAPI starten (Titelbild)
native/stardew-vr-mod/spiel-starten.sh neu        # … und einen neuen Test-Spielstand anlegen
native/stardew-vr-mod/spiel-starten.sh VR_456841348   # … und diesen Test-Spielstand laden
npm run dev                                       # die Seite
```

`dotnet build` in `native/stardew-vr-mod/` legt den Mod dank
`Pathoschild.Stardew.ModBuildConfig` gleich in `…/Contents/MacOS/Mods/StardewVrMod/`.
Ein laufendes Spiel lädt einen neu gebauten Mod **nicht** nach — beenden und
neu starten. Das Protokoll von SMAPI steht in
`~/.config/StardewValley/ErrorLogs/SMAPI-latest.txt`.

**Am Mac:** `http://localhost:5173/stardew.html` — WASD laufen, Leertaste
Werkzeug, F Aktion, E Menü, Q/R Werkzeugleiste, M Ansicht, T Tischgröße,
+/− zoomen, G alles zeigen, Maus dreht. `?xr=sim` stellt die Quest nach
(IWER), `?tisch=2` wählt die Tischgröße, `?hz=72` die Bildrate der Brille.
Bilder davon schießt
`node tools/stardew-shot.mjs <basis> <datei.png> [tisch|kopf] [laufen-ms] [sim]`
(Umgebung: `STICK='[x,y]'`, `ZOOM=0.05`, `TISCH=3`, `ALLES=1`, `GIER=90`,
`KAMERA='[x,y,z,zielX,zielY,zielZ]'`); es wartet, bis alle Orte geladen
sind.

Wer das Startskript in eine Pipe schickt (`spiel-starten.sh … | tail`),
wartet ewig: Der Build-Server von `dotnet` bleibt nach dem Bauen am Leben
und hält die Pipe offen. Ausgabe in eine Datei oder nach `/dev/null`.

**In der Quest am USB-Kabel:**

```
export ANDROID_SERIAL=2G0YC1ZF7Y0QNW
adb reverse tcp:5173 tcp:5173
adb shell am start -a android.intent.action.VIEW -d http://localhost:5173/stardew.html com.oculus.browser
```

`http://localhost` ist für den Browser ein sicherer Ursprung, WebXR geht also
ohne Zertifikat. _VR starten_ auf der Seite.

**Über WLAN** (noch nicht gebaut, der Weg): Der Mod lauscht dann im ganzen
Netz (`NurLokal: false` in `Mods/StardewVrMod/config.json`), und die Seite
braucht https — entweder `npm run dev -- --https` mit einem selbst signierten
Zertifikat (einmal in der Quest bestätigen; der Proxy `/sdv` bleibt dann auf
demselben Ursprung, also kein Mixed Content), oder die Seite kommt von GitHub
Pages und der Zustand über die **P2P-Kopplung** des Fernrenderns
(`src/remote/signal.ts`, WebRTC-Datenkanal): Ein kleiner Knoten am Mac spräche
WebSocket zum Mod und WebRTC zur Brille. Das Zweite ist der saubere Weg, weil
`https://…github.io` nie `ws://` in ein LAN öffnen darf.

## Der Mod

`native/stardew-vr-mod/` — `ModEntry.cs` (Takt, Befehle, Eingabe), `Abbild.cs`
(Zeichnen), `Server.cs` (HTTP + WebSocket), `Png.cs` (Kodierer). Nur Code;
`bin/` und `obj/` stehen in `.gitignore`, Spielgrafiken entstehen erst zur
Laufzeit und verlassen den Mac nur über den lokalen Server.

**Der Kniff, der den Mod klein hält:** Jede Zeichenroutine des Spiels rechnet
ihre Lage über `Game1.GlobalToLocal(Game1.viewport, …)`. `Abbild` setzt den
Viewport für einen Augenblick genau auf das Rechteck um _ein_ Ding, tauscht
`Game1.spriteBatch` gegen seinen eigenen (manches, etwa das Werkzeug in der
Hand, zeichnet direkt darauf) und schiebt das Ergebnis mit einer Matrix
(Maßstab ¼, also Spielpixel) und einer Schere in seine Zelle im Atlas. So
kommt jeder Baum, jede Pflanze, jedes Gebäude und jede Figur in dem Aussehen
heraus, das das Spiel ihm gerade gibt — Jahreszeit, Wachstumsstufe, Animation,
Werkzeugschwung —, ohne dass ein einziges Quellrechteck nachgebaut wird.
Gezeichnet wird im `UpdateTicked` auf dem Spielfaden: Dort ist kein SpriteBatch
offen, und MonoGame zeichnet auf demselben Faden.

- **Boden:** `drawBackground`, die Back-Ebenen, Wasser, `drawFloorDecorations`
  (Wege, Teppiche, Gebäude-Untergrund), bestellte Erde ohne Pflanze
  (`HoeDirt.DrawOptimized(b, b, null)`), dann Buildings- und Front-Ebenen —
  alles in ein Bild, 16 Pixel je Kachel (über 4096 Pixel 8). Neu gezeichnet,
  wenn sich die **Boden-Signatur** ändert (Ort, Jahreszeit, Erde, Wege,
  Gebäude, Teppiche), höchstens alle 30 Ticks. Das Wasser bleibt deshalb
  stehen.
- **Aufsteller:** Bäume, Obstbäume, Gras, Pflanzen, Büsche, Brocken, Dinge
  (`objects`), Möbel, Gebäude. Jeder mit einem Rechteck (`getRenderBounds`,
  sonst geschätzt) und einem **Fußpunkt**. Gebäude stehen in der Tiefe dort,
  wo das Spiel sie einsortiert (Unterkante minus `SortTileOffset`, beim
  Bauernhaus 2 Kacheln) — sonst verschwände, wer auf der Veranda steht,
  hinter der Fassade. Regalbrett-Packen in einen Atlas
  2048 breit; neu, wenn sich die Signatur eines Stücks ändert (Wachstum,
  Stumpf, Schütteln, Inhalt …), geprüft alle 10 Ticks.
- **Figuren:** Spieler (`farmers`), Leute (`characters`), Tiere (`animals`),
  höchstens 32, je eine Zelle 64 × 80 Spielpixel, Füße bei (32, 72). Jedes
  dritte Tick (20/s) mit Kopf-JSON (Ort, Zeit, Werkzeug, offenes Menü,
  Figurenlagen, Messwerte `ms`).

PNG-Kodieren läuft auf dem Threadpool; ist die vorige Stufe noch nicht durch,
wird die nächste ausgelassen.

**Die Nachbarschaft** (`Orte.cs`): Alle Orte liegen in `Game1.locations` im
Speicher, und das Spiel bewegt auch die Leute dort weiter. Eine Weltkarte
hat es aber nicht — die Orte hängen nur über **Warps** zusammen. Ein Warp
sagt: Wer auf (x, y) tritt, steht danach auf (zx, zy) des Ziels; in einer
durchgehenden Landschaft ist das dieselbe Stelle, also liegt die Ecke des
Ziels bei (x − zx, y − zy). Gelegt wird per Breitensuche vom Ort der Figur
aus, `NachbarRinge` (3) Ringe weit, nur Außenorte (`IsOutdoors`) — Türen,
Höhlen und Innenräume fallen von selbst heraus, und in einem Innenraum gibt
es gar keine Nachbarn. Die Karten von 1.6 sind dabei **nicht
widerspruchsfrei**, daher drei Regeln:

- **Beide Richtungen zählen, der dichteste Haufen gewinnt.** Die Stadt hat
  drei verschiedene Warps zum Berg, die Bushaltestelle zwei Reihen zur Stadt
  (x = 44 und x = 65). Jeder Warp hin und jeder zurück ist ein Hinweis auf
  die Lage; es gilt der Median des Haufens, um den sich die meisten sammeln
  (±2 Kacheln).
- **Jeder Ort wird an seinen Ausgängen beschnitten** (`Rahmen`). Die
  Bushaltestelle ist 65 Kacheln breit gemalt, man läuft aber nur zwischen
  x = 9 (Warp zur Farm) und x = 44 (zur Stadt) — der Rest ist das Land der
  Nachbarn und läge sonst auf ihnen. Gezeigt wird x 10 … 43; Aufsteller und
  Leute dahinter fallen weg, der Boden wird zugeschnitten. Mehrere Ausgänge
  an einer Seite: der, der am wenigsten wegnimmt; nie mehr als ein Drittel.
  (Die Back-Ebene taugt dafür nicht: Sie ist auch im weitergemalten Rand
  voll.)
- **Wer zuerst kommt, liegt.** Über die Bushaltestelle liegt die Stadt
  39 Kacheln höher als über den Wald, der Berg über den Hinterwald ganz
  woanders als über die Stadt. Die Breitensuche legt einen Ort dorthin, wo
  ihn der erste Weg hinbringt, und lässt ihn an einer zweiten Stelle weg,
  wenn sich die Rahmen dort um mehr als drei Kacheln in beide Richtungen
  überschnitten. Darum hängt der Hinterwald im Osten ins Leere und der Wald
  im Osten nicht an der Stadt. Das SMAPI-Protokoll nennt bei jeder neuen
  Lage, was wo weggelassen wurde.

Je Ort hält der Mod ein `OrtBild` (Boden, Atlas, Aufsteller, Signaturen).
Nachbarn zeichnet er mit **halber Auflösung** (8 statt 16 Pixel je Kachel,
`NachbarnHalb`) und **reihum**: alle vier Ticks ein Nachbar, abwechselnd
Boden- und Aufsteller-Signatur, nie im selben Tick wie ein neues Bild des
eigenen Orts — die erste Runde nach dem Laden verteilt sich so über gut eine
Sekunde. Wechselt die Figur den Ort, wird neu gelegt; was schon gezeichnet
war, bleibt (nur die Auflösung wechselt einmal). Ersetzte Bilder nimmt der
Server wieder heraus. Die Leute der Nachbarorte gehen in einem eigenen Atlas
(16 × 6 Zellen) 5-mal je Sekunde hinaus (`FernFigurenJeSekunde`).

**Eingabe:** `Game1.inputSimulator` — der Eingang, den das Spiel selbst für
nachgemachte Eingaben hat (`IInputSimulator`). Das war die zweite Wahl nach
einem Irrweg: SMAPIs `OverrideButton` (WASD als gedrückte Tasten) kam im Spiel
nie an, weil Stardew die Steuerung **ohne Fensterfokus gar nicht liest**
(`Game1._update`: `IsActiveNoOverlay || inputSimulator != null`). Und den
Fokus hat die Brille, nicht das Fenster. Dazu `pauseWhenOutOfFocus = false`
(nur im Speicher). Der Stick wird auf acht Richtungen gerundet (das Spiel
kennt nur die). Menüs laufen ohne Fokus ebenfalls nicht über die Tastatur:
B macht deshalb direkt `new GameMenu()` auf bzw. `exitThisMenu()` zu, A/Abzug
klicken ein Gespräch (`DialogueBox`) weiter. Gibt die Seite 500 ms nichts,
lässt der Mod alles los.

**Befehle** (`GET /befehl/…`): `neues-spiel` legt vom Titelbild aus einen
Spielstand an (Farmer „Diorama“, Farm „VR“, Standardfarm, ohne Vorspann) —
das Spiel speichert ihn sofort (`VR_<zahl>`), und wie jeder Spielstand
wieder am Ende jedes Tages — auch, wenn die Figur um 2 Uhr umkippt, weil
niemand mehr am Stick ist. Der Test-Spielstand dieses Prototyps heißt
`VR_456841348`. `laden?name=VR_…` lädt einen
davon, und **nur** solche: Die übrigen Spielstände des Besitzers
fasst der Mod nicht an. Zum Testen: `hin?ort=BusStop&x=40&y=23` stellt die
Figur dorthin (nur in einem `VR_…`-Spielstand), `warps?ort=Farm` listet die
Warps eines Orts samt seinem Rahmen. SMAPIs mitgelieferter _Save Backup_ legt
beim Start ein ZIP aller Spielstände unter `…/MacOS/save-backups/` ab.

## Die Seite

`stardew.html`, `src/stardew/` — `main.ts` (Bild, Ansichten, Eingabe,
Anzeige in der Brille), `diorama.ts` (Netze), `protokoll.ts` (Typen,
`leseFiguren`, `tageslicht`). Kein Teil der Welten der Spielwiese, keine
Physik, kein Menü: eine eigene Seite wie `remote.html`.

- Je Ort **Boden ein Netz** (über seinen Rahmen zugeschnitten, leerer
  Kartenrand durchsichtig, der Ort der Figur liegt oben) und **alle
  Aufsteller ein Netz** (senkrechte Vierecke auf ihrem Fußpunkt, nach Süden
  gewandt, `alphaTest`), **jede Figur ein Netz** (dreht sich um die
  Hochachse zum Betrachter). Von der Farm aus: 8 Orte, 16 Zeichenaufrufe
  plus Figuren, 2697 Aufsteller.
- **Seitenkoordinaten, damit nichts springt:** Jeder Ort hängt an seiner
  Ecke in Kacheln. Kommt eine neue Lage (die Figur ist hinübergelaufen),
  bleibt ein Ort, den die Seite schon kennt, wo er ist (`verschiebung` in
  `protokoll.ts`) — die Welt verschiebt sich nur, und die Figur steht an der
  Ecke ihres Orts plus ihrer Lage darin. Größter Schritt der gezeigten Figur
  beim Übertritt Farm → Bushaltestelle: 0,5 Kacheln in einem Bild (der Warp
  des Spiels setzt sie eine Kachel weiter, weich nachgezogen). Nur nach
  einer Tür (kein bekannter Ort) fängt die Seite bei 0, 0 neu an.
- **Modelltisch:** 1,2 m, 2 m oder 3 m (linker Y, `T`, `?tisch=`; der große
  steht tiefer, die vordere Kante immer 5 cm vor einem), an vier
  Schnittebenen (`clippingPlanes`) abgeschnitten. Die eigene Figur steht in
  der Tischmitte, bis man so weit herauszoomt, dass der Rand der Landschaft
  erreicht ist — dann rückt die Mitte weg, damit der Tisch voll bleibt.
  Maßstab 4 cm je Kachel (`?zoom=`), rechter Stick zoomt (2 mm bis 25 cm)
  und dreht in 45°-Schritten; linken Stick drücken (`G`) zoomt so weit
  heraus, dass die ganze Landschaft draufpasst.
- **Kopfhöhe:** eine Kachel 0,8 m, man steht, wo die Figur steht (die eigene
  Figur ist dann ausgeblendet), rechter Stick dreht. Die Nachbarorte reichen
  bis zum Horizont; darunter liegt ein grüner Boden bis 1,4 km, und Dunst
  (`scene.fog`, 60–320 m, in der Farbe des Himmels) lässt beides in der
  Ferne verschwinden.
- **Laufen** ist kopfbezogen: Stick nach vorn heißt dorthin, wohin man
  schaut, umgerechnet in Kartenrichtung.
- **Tageslicht:** draußen ab 18 Uhr dunkler und blauer, ab 20 Uhr Nacht —
  als Farbe auf allen Materialien (in sRGB gesetzt, linear wirkte 0,4 wie
  zwei Drittel) und am Himmel.
- **Knöpfe:** linker Stick laufen, rechter Abzug Werkzeug, A (oder linker
  Abzug) Aktion, B Menü, Griffe Werkzeugleiste links/rechts, X Ansicht,
  Y Tischgröße, linken Stick drücken alles zeigen.
- **Bildrate:** Die Quest fängt eine Sitzung mit 72 Hz an; `enterVR` bittet
  um 90 (`updateTargetFrameRate`, `?hz=`).
- Für Skripte: `globalThis.bgvrStardew` (`enterVR`, `setModus`, `setTisch`,
  `allesZeigen`, `setGier`, `kamera`, `fern.stick`, `fern.werkzeug`,
  `zustand`, `fps`, `ms`, `statistik` — Orte, Aufsteller, Texturspeicher —,
  `ich`, `xr`, `diorama`).

## Messwerte

Am Mac (M-Serie, Spiel unter Rosetta), Farm am ersten Tag, 13.12.2026:

| Was                                                      | Wert                                 |
| -------------------------------------------------------- | ------------------------------------ |
| Figuren-Nachrichten                                      | 20 je Sekunde, 5,2 kB je Nachricht   |
| Figuren zeichnen + auslesen (Spielfaden)                 | 0,8 ms je Nachricht                  |
| Boden zeichnen + auslesen (80 × 65 Kacheln, 1280 × 1040) | 9,9 ms, nur bei Änderung; PNG 733 kB |
| Aufsteller-Atlas (1617 Stück, 2048 × 1888)               | 27 ms, nur bei Änderung; PNG 583 kB  |
| Seite am Mac (Playwright, Chromium)                      | 60 fps                               |

Mit der Landschaft (Farm, drei Ringe, 13.12.2026):

| Was                                       | Wert                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| Orte                                      | 8 (Farm, Bushaltestelle, Wald, Hinterwald, Stadt, Geheimwald, Berg, Strand) |
| Aufsteller                                | 2697 (Farm 1648)                                                            |
| Texturspeicher der Seite                  | 46 MB (aus der Bushaltestelle: 9 Orte, 34 MB)                               |
| Bilder aller Nachbarn (PNG)               | 2,4 MB Boden + 0,1 MB Atlas; Farm 0,7 + 0,6 MB                              |
| Nachbarn zeichnen + auslesen (Spielfaden) | zusammen 45–67 ms, je Ort 2–15 ms, einmal und verteilt                      |
| Leute der Nachbarorte                     | 5 je Sekunde, ~1 ms je Nachricht, bis 96 Figuren                            |

Auf der **Quest 3** mit der Landschaft (Quest Browser, am USB-Kabel, 90 Hz,
8 Orte, `adb logcat -s VrApi`, je 8 s):

| Ansicht                             | Bildrate | GPU je Bild (`App=`) | GPU / CPU      |
| ----------------------------------- | -------- | -------------------- | -------------- |
| Tisch 1,2 m, 4 cm je Kachel         | 90/90    | 0,92 ms              | 19 % / 19 %    |
| Tisch 1,2 m, alles                  | 90/90    | 0,85 ms              | 18 % / 20 %    |
| Tisch 3 m, alles                    | 90/90    | 1,28 ms              | 23 % / 21 %    |
| Tisch 3 m, 3 cm je Kachel           | 90/90    | 1,08 ms              | 22 % / 21 %    |
| Kopfhöhe, Blick nach Osten / Norden | 90/90    | 1,1 ms               | 21–22 % / 21 % |

Vorher, nur die Farm (Quest Browser, am USB-Kabel, `adb reverse`,
Modelltisch und Kopfhöhe):

| Was                                                           | Wert                          |
| ------------------------------------------------------------- | ----------------------------- |
| Bildrate                                                      | **90/90** in beiden Ansichten |
| GPU je Bild (`App=`)                                          | 0,8–0,9 ms                    |
| GPU-/CPU-Auslastung                                           | 19 % / 15–21 %                |
| Laufen per Stick (Fernsteuerung `fern.stick`, 1,5 s vorwärts) | 3,5 Kacheln, kopfbezogen      |

Zum Anlaufen der Quest per adb zwei Dialoge, die einen Tipper wollen
(Koordinaten jeweils aus `adb shell uiautomator dump --windows`, getippt mit
`adb shell input -d 0 tap x y`): „Position im Raum wird gesucht“ → _Ohne
Tracking fortfahren_ (nur kurz nach dem Wecken), und beim ersten _VR starten_
„localhost:<port> gestatten, immersive Erlebnisse zu öffnen?“ → _Zulassen_.
Danach: Tab schließen (`localhost:9333/json/close/<id>`), `KEYCODE_SLEEP`.

## Grenzen

- **Menüs sieht man in der Brille nicht.** Inventar, Läden, Gespräche laufen
  im Spielfenster; die Anzeige in der Brille nennt nur das offene Menü. Ein
  Gespräch lässt sich weiterklicken, ein Menü schließen — bedienen nicht.
- **Alles Flache bleibt flach:** Die Buildings- und Front-Ebenen der Karte
  (Klippen, Zäune aus der Karte, Baumkronen am Rand) liegen im Bodenbild, nur
  was das Spiel als eigenes Ding zeichnet, steht auf.
- **Wasser und Kartenanimationen stehen**, solange sich am Boden nichts
  ändert. Wetter, Licht und Schatten des Spiels fehlen (nur ein
  Tageslichtfaktor).
- **Ein geänderter Aufsteller-Atlas** (Baum gefällt, Stein zerschlagen) kostet
  den Spielfaden einmal ~27 ms auf der Farm — ein kleiner Ruck im Spiel, nicht
  in der Brille.
- Laufen kennt acht Richtungen; durch Türen muss man so genau zielen wie mit
  der Tastatur.
- Höchstens 32 Figuren je Ort (auf allen Nachbarorten zusammen 96);
  Projektile, Schmetterlinge, fliegende Funken (`TemporarySprites`) fehlen.
- **Die Landschaft ist so stimmig wie die Warps.** Wo das Spiel zwei Wege
  zum selben Ort hat, die nicht zusammenpassen (Stadt über Bushaltestelle
  oder Wald, Berg über Hinterwald oder Stadt), liegt er am ersten, und am
  anderen Rand bleibt eine Lücke. Wie die Landschaft aussieht, hängt also
  davon ab, wo die Figur steht.
- **Die Häuser der Stadt sind flach:** Sie sind Kacheln der Buildings-Ebene,
  keine Gebäude-Objekte wie auf der Farm, und liegen deshalb im Bodenbild.
  Aus Kopfhöhe sieht man von der Stadt vor allem Bäume, Büsche und Leute.
- Drei Ringe von der Farm aus reichen bis Berg und Strand; Bahngleise,
  Gipfel und Wüste kämen erst mit einem vierten (`NachbarRinge` in
  `config.json`, nicht gemessen).

## Was wo liegt

- `native/stardew-vr-mod/` — der Mod (C#, `net6.0`), `spiel-starten.sh`;
  `Orte.cs` legt die Nachbarschaft
- `stardew.html`, `src/stardew/` — die Seite
- `vite.config.ts` — Eingang `stardew`, Proxy `/sdv`
- `tools/stardew-shot.mjs` — Bilder und Lauftest am Mac
