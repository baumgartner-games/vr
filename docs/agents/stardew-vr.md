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
(90 fps, Laufen per Stick-Fernsteuerung bestätigt).

## Was es ist

```
Mac: Stardew Valley 1.6 + SMAPI 4.5                       Quest / Browser: stardew.html
  native/stardew-vr-mod/ (C#, im Spiel)                     src/stardew/ (three.js, WebXR)
    Abbild: zeichnet mit dem Spiel selbst in RenderTargets
      Boden      — ein Bild der Karte von oben      ──► GET /karte.json + /bild/boden-<v>.png
      Aufsteller — Atlas aller stehenden Dinge       ──► GET /bild/aufsteller-<v>.png
      Figuren    — Atlas 8×4 Zellen, 20× je Sekunde ──► WebSocket /ws (binär: Kopf-JSON + PNG)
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
Werkzeug, F Aktion, E Menü, Q/R Werkzeugleiste, M Ansicht, Maus dreht.
`?xr=sim` stellt die Quest nach (IWER). Bilder davon schießt
`node tools/stardew-shot.mjs <basis> <datei.png> [tisch|kopf] [laufen-ms] [sim]`
(`STICK='[x,y]'` und `ZOOM=0.05` als Umgebung).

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
fasst der Mod nicht an. SMAPIs mitgelieferter _Save Backup_ legt
beim Start ein ZIP aller Spielstände unter `…/MacOS/save-backups/` ab.

## Die Seite

`stardew.html`, `src/stardew/` — `main.ts` (Bild, Ansichten, Eingabe,
Anzeige in der Brille), `diorama.ts` (Netze), `protokoll.ts` (Typen,
`leseFiguren`, `tageslicht`). Kein Teil der Welten der Spielwiese, keine
Physik, kein Menü: eine eigene Seite wie `remote.html`.

- **Boden** ein Netz, **alle Aufsteller ein Netz** (senkrechte Vierecke auf
  ihrem Fußpunkt, nach Süden gewandt, `alphaTest`), **jede Figur ein Netz**
  (dreht sich um die Hochachse zum Betrachter). Auf der Farm sind das bei
  1617 Aufstellern drei Zeichenaufrufe plus Figuren.
- **Modelltisch:** Die eigene Figur steht immer in der Tischmitte, die Karte
  ist an vier Schnittebenen (`clippingPlanes`) auf 1,2 × 1,2 m abgeschnitten,
  Maßstab 4 cm je Kachel (`?zoom=`), rechter Stick zoomt (1,2 bis 25 cm) und
  dreht in 45°-Schritten.
- **Kopfhöhe:** eine Kachel 0,8 m, man steht, wo die Figur steht (die eigene
  Figur ist dann ausgeblendet), rechter Stick dreht.
- **Laufen** ist kopfbezogen: Stick nach vorn heißt dorthin, wohin man
  schaut, umgerechnet in Kartenrichtung.
- **Tageslicht:** draußen ab 18 Uhr dunkler und blauer, ab 20 Uhr Nacht —
  als Farbe auf allen Materialien (in sRGB gesetzt, linear wirkte 0,4 wie
  zwei Drittel) und am Himmel.
- **Knöpfe:** linker Stick laufen, rechter Abzug Werkzeug, A (oder linker
  Abzug) Aktion, B Menü, Griffe Werkzeugleiste links/rechts, X Ansicht.
- Für Skripte: `globalThis.bgvrStardew` (`enterVR`, `setModus`, `fern.stick`,
  `fern.werkzeug`, `zustand`, `fps`, `ms`, `diorama`).

## Messwerte

Am Mac (M-Serie, Spiel unter Rosetta), Farm am ersten Tag, 13.12.2026:

| Was | Wert |
| --- | --- |
| Figuren-Nachrichten | 20 je Sekunde, 5,2 kB je Nachricht |
| Figuren zeichnen + auslesen (Spielfaden) | 0,8 ms je Nachricht |
| Boden zeichnen + auslesen (80 × 65 Kacheln, 1280 × 1040) | 9,9 ms, nur bei Änderung; PNG 733 kB |
| Aufsteller-Atlas (1617 Stück, 2048 × 1888) | 27 ms, nur bei Änderung; PNG 583 kB |
| Seite am Mac (Playwright, Chromium) | 60 fps |

Auf der **Quest 3** (Quest Browser, am USB-Kabel, `adb reverse`, Farm,
Modelltisch und Kopfhöhe, `adb logcat -s VrApi`):

| Was | Wert |
| --- | --- |
| Bildrate | **90/90** in beiden Ansichten |
| GPU je Bild (`App=`) | 0,8–0,9 ms |
| GPU-/CPU-Auslastung | 19 % / 15–21 % |
| Laufen per Stick (Fernsteuerung `fern.stick`, 1,5 s vorwärts) | 3,5 Kacheln, kopfbezogen |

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
- Höchstens 32 Figuren je Ort; Projektile, Schmetterlinge, fliegende Funken
  (`TemporarySprites`) fehlen.

## Was wo liegt

- `native/stardew-vr-mod/` — der Mod (C#, `net6.0`), `spiel-starten.sh`
- `stardew.html`, `src/stardew/` — die Seite
- `vite.config.ts` — Eingang `stardew`, Proxy `/sdv`
- `tools/stardew-shot.mjs` — Bilder und Lauftest am Mac
