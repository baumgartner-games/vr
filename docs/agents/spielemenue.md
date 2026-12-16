# Spiele-Menü: Mac-Spiele aus der Quest-App starten

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Gewünscht: _„Gerne weitere Spiele wie Autospiel DiRT umsetzen. Oder andere
Spiele in Steam. […] Und Dokument auf dem Desktop, wie ich die Spiele starte —
oder besser in der App auf der Quest einbauen.“_ — Die native Quest-App
([Fernrendern, „Native App“](fernrendern.md#native-app-dezember-2026)) zeigt
nach dem Verbinden eine **Liste der Spiele**, die auf dem Mac installiert sind;
eine Wahl startet das Spiel am Mac, nimmt sein Fenster auf und schickt die
Controller als Tasten hinein. Der Mac-Host läuft als **Hintergrunddienst**, der
Besitzer braucht kein Terminal.

Stand Dezember 2026: läuft von Ende zu Ende (Menü in der Brille, Wahl,
Garry's Mod, Mac-Bildschirm, Prüfraum). Die gewünschten Rennspiele DiRT 3 und
GRID 2 gibt es für den Mac nur als 32-Bit-Programme — siehe
[Rennspiele](#rennspiele-dirt-3-und-grid-2).

## Ablauf

```
Quest: BGVR Fernbild öffnen
  → findet den Mac (Broadcast), Mac schickt das Menü        (Paket MENU, je Sekunde und bei Änderung)
  → Tafel 1,4 m vor einem: zeigen + Abzug (oder Stick + A/X)
  → SELECT <id> an den Mac                                   (zweimal; nach 1 s noch einmal, bis bestätigt)
Mac: bgvr-host --menue (launchd)
  → altes Spiel beenden (SIGTERM an den Prozess des Profils), neues starten (steam_osx -applaunch / Skript)
  → Bildquelle des Profils (window, display, gmod, test), Eingabe-Belegung des Profils
  → MENU mit „aktiv <id> <Status>“; sobald Bilder fließen, verschwindet die Tafel
Quest: linker Menü-Knopf lang (0,8 s) → SELECT "" → Spiel wird beendet, Tafel kommt wieder
Quest: beide Sticks drücken → Tafel über dem laufenden Spiel („Spiel wechseln“)
```

- **Beide Sticks drücken** (14.12.2026): Die Tafel erscheint über dem laufenden
  Spiel, 1,4 m vor dem Blick (Gieren des Kopfes, nicht des Startpunkts). Oben
  „Weiterspielen“, dann alle Spiele (das laufende markiert, es zu wählen heißt
  ebenfalls weiterspielen), unten „Messtafel an/aus“ und „Spiel beenden“.
  Nochmal beide Sticks schließt sie. Solange sie offen ist, schickt die App dem
  Mac Knöpfe und Sticks als null, das Spiel schießt also nicht beim Wählen.
  Ab 15 Zeilen zwei Spalten ohne Hinweiszeilen. Ohne Menü-Host schalten beide
  Sticks wie früher die Messtafel. Prüfen ohne Hände:
  `am start … --es menuetest 1` öffnet sie einmal, sobald ein Spiel zu sehen ist.

- **Protokoll:** zwei neue Pakete in `protocol.h`/`Protocol.swift` (`kMenu = 9`,
  `kSelect = 10`), beide reiner Text. MENU: Zeilen `aktiv\t<id>\t<status>`,
  `leinwand\t<breite>\t<abstand>\t<radius>\t<höhe>`, `rechte\t<bildschirm>\t<bedienung>`,
  `spiel\t<id>\t<titel>\t<hinweis>` (höchstens ein Paket bis 8000 B, im WLAN fragmentiert; bis 14.12. waren es 1180 B,
  und ab dem 14. Spiel fiel der Rest still weg). Ein Host
  ohne `--menue` schickt kein MENU — dann verhält sich die App wie vorher
  (zeigt gleich das Bild).
- **Tafel:** Quad-Ebene im LOCAL-Raum (Kopf beim Start; System-Neuausrichten
  mit dem Meta-Knopf verschiebt sie mit), gezeichnet mit `android.graphics.Canvas`
  (`drawMenu` in `android_util.cpp`) nur, wenn sich etwas ändert; ein kleines
  Quadrat zeigt, wohin der Strahl trifft. Ohne Mac steht dort „Suche den Mac …“.
- **Leinwand:** flache Quellen als **Zylinder-Ebene**
  (`XR_KHR_composition_layer_cylinder`), Maße aus dem Profil — fest im Raum,
  der Kopf frei; Neu-Ausrichten mit dem Meta-Knopf (gedrückt halten). Radius 0
  oder ohne Erweiterung: flache Quad-Ebene.
- **Menü-Knopf kurz** geht als Knopf 2 der linken Hand an den Mac (150 ms Puls),
  die Belegung `links.menue` macht daraus z. B. Esc (Pause im Spiel).
- **Sparsam:** Im Menü gibt es keine Quelle und keinen Encoder (`stopSource`,
  `encoder.reset`); der Host blockiert in `recvfrom`. Fünf Minuten ohne Pose
  (Brille ab) → laufendes Spiel beenden.

## Die Profile: `native/mac-host/spiele.json`

**Nur echtes VR (14.12.2026):** Gewünscht ist nur, was in der Brille wirklich
räumlich ist. Alle Profile mit `quelle: window` (Fensterspiele auf der Leinwand:
DiRT 3, GRID 2, Stardew, Terraria, Castle Crashers, Gang Beasts, UCH, LIMBO,
Bastion, Starbound, KSP, Cities, DOS2, ETS2, BL2, Batman, Torchlight) und
`quelle: display` (Mac-Bildschirm) sind samt ihren Eingabe-Belegungen aus der
Liste genommen; übrig sind die drei Garry's-Mod-Einträge und der Prüfraum. Die
Leinwand-Technik selbst (Fensteraufnahme, Zylinder-Ebene, Tastenbelegungen,
virtueller Bildschirm) ist noch im Code, und die alten Profile stehen in der
Git-Historie (Commit vor „Nur echtes VR“). Die Abschnitte unten über
Fensterspiele beschreiben diesen früheren Stand.

Ein neues Spiel ist ein Eintrag — der Host meldet der Quest nur, was
installiert ist (`appmanifest_<id>.acf` mit StateFlags-Bit 4, in allen
Steam-Bibliotheken aus `libraryfolders.vdf`; `zusatz` für Karten aus anderen
Spielen) **und starten kann**: Ist jedes Programm in den `.app` des Spielordners
ein reines 32-Bit-Mach-O (`Steam.runs64`, liest nur den Kopf), bleibt es mit
einer Zeile im Protokoll draußen.

| Feld | Bedeutung |
| --- | --- |
| `id`, `titel`, `hinweis` | Kennung, Zeile im Menü, kleine Zeile darunter (Knöpfe) |
| `datei` | nur im Menü, wenn diese Datei existiert (`~` erlaubt), für Spiele außerhalb von Steam am Mac (Windows-Spiele in CrossOver, [openxr-wine](openxr-wine.md)) |
| `steam`, `zusatz` | Steam-App-ID; weitere IDs, die installiert sein müssen |
| `argumente` | Startargumente für `steam_osx -applaunch <steam> …` |
| `skript` | statt Steam: Skript relativ zur Wurzel des Repositorys, mit Argumenten (Garry's Mod: `native/gmod-vr/spiel-starten.sh de_dust2`) |
| `quelle` | `window` (Fenster), `display` (ganzer Bildschirm), `gmod`, `test` (Prüfraum) |
| `fenster` | Teil von Fenstertitel oder App-Name; der Host sucht, bis es da ist, und nimmt neu auf, wenn es wechselt (Startfenster → Spiel, andere Größe) |
| `prozess` | Teil des Programmpfads (`ps -o comm`, nicht die Kommandozeile — sonst träfe `pkill -f` auch Shells mit dem Pfad im Befehl), zum Erkennen und Beenden |
| `eingabe` | Name einer Belegung aus `eingaben` (fehlt: keine Tasten) |
| `umschalten` | läuft derselbe Prozess schon: Text per UDP an 127.0.0.1:`udp` statt Neustart (Garry's Mod: `CMD map …`) |
| `leinwand` | `breite`, `abstand`, `radius` (0 = flach), `hoehe` in Metern |
| `fps` | Bildrate der Aufnahme |

**Belegungen** (`eingaben`): `lenken` (zwei Tasten, Pulsweite), `achsen`
(`von`: `links|rechts` + `.abzug`, `.griff`, `.stick.x`, `.stick.y`; `plus`/`minus`
Taste, `puls` ja/nein) und `knoepfe` (`rechts.a`, `rechts.b`, `links.x`,
`links.y`, `links.stickdruck`, `rechts.stickdruck`, `links.menue` → Taste).
Tastennamen in `InputMapper.swift` (`KeyNames`: Buchstaben, Ziffern, `hoch`,
`runter`, `links`, `rechts`, `enter`, `esc`, `space`, `shift`, `f1`…).

## Warte-Lounge (16.12.2026)

Gewünscht: _„Wenn ich die App Wechsel soll direkt in eine warte Lounge kommen bis das Spiel soweit
bereit ist"_ und genauer _„ein Raum mit Boden, und einem kleinen Bild das zeigt das ein Spiel
geöffnet wird, und man dann in die Welt einsteigen kann wenn man darauf klickt."_

- Ein Spiel wählen bringt sofort in die Lounge (`updateLounge` in `quest-client/src/main.cpp`):
  ein prozedural gezeichneter Raum (9 × 9 m, Holzdielen, Wände mit Sockel- und Zierleiste,
  Lichtfeld an der Decke; Shader `lfs` in `initGl`), mittig um die Stelle, an der man stand.
- Vor einem steht eine Tafel: Spielname und „Wird geöffnet … 12 s“. Sobald Bilder kommen, zeigt
  sie darüber eine Vorschau (bei VR-Spielen das linke Auge).
- **Bereit** heißt: der Mac meldet „läuft“ und ein Bild ist da. Der Mac meldet „läuft“ erst, wenn
  das neue Spiel etwas anderes als Schwarz gezeigt hat (`hasContent`, `contentSeen` in
  `mac-host/…/main.swift`), sonst „lädt … N s“. Dann steht auf der Tafel „Bereit · Klicken zum
  Einsteigen“.
- **Einsteigen**: auf die Tafel zeigen + Abzug, oder A/X. Erst dann kommt das Spiel (`readyId`).
  Der Abzug geht erst ans Spiel, wenn er losgelassen wurde (`blockUntilRelease`). Solange man in
  der Lounge steht, bekommt das Spiel keine Knöpfe.
- Abbrechen: Menü-Knopf links lang. Beide Sticks öffnen die Spieleliste, auch während des Wartens.

## Eingaben ohne Mod

Ein **virtuelles Gamepad** wäre für Rennspiele das Richtige, geht unter macOS
aber nicht ohne Apple: `IOHIDUserDeviceCreate(WithProperties)` gibt ohne das
Entitlement `com.apple.developer.hid.virtual.device` `nil` zurück; trägt man es
selbst ein (ad hoc signiert), beendet AMFI das Programm sofort (Exit 137).
Ausprobiert Dezember 2026. Das Entitlement vergibt Apple nur auf Antrag
(DriverKit), Kernel-Erweiterungen wie foohid laufen auf Apple Silicon nur mit
herabgesetzter Sicherheit — beides verworfen.

Darum **Tastatur per `CGEvent`** (`InputMapper.swift`), Takt 5 ms:

- **Analoge Werte als Pulsweite:** je 50 ms ist die Taste so lange gedrückt,
  wie der Wert groß ist (unter 0,12 nie, über 0,9 immer). Gas = rechter Abzug,
  Bremse = linker Abzug.
- **Lenken:** linker Stick; **beide Griffe gedrückt = Lenkrad** (Winkel der
  Linie zwischen den Händen, rechte Hand tiefer = rechts); **nur rechter Griff =
  Neigung** des rechten Controllers. Voller Einschlag bei `vollerEinschlag`
  Grad (Vorgabe 90).
- Tasten gehen **nur hinaus, solange das Spiel vorne ist**
  (`NSWorkspace.frontmostApplication` gegen den Prozess des Profils, alle
  250 ms) und nur mit frischer Pose (< 0,3 s) — sonst wird alles losgelassen.
  **Falle:** `frontmostApplication` bleibt auf dem Startwert stehen, wenn der
  Hauptfaden in `dispatchMain()` läuft — NSWorkspace erfährt Wechsel nur über
  die RunLoop. Darum endet `main.swift` mit `RunLoop.main.run()`.
- Geprüft mit einem Testfenster, das Tastendrücke zählt: Stick 0,5 → Pfeil
  rechts 20 × je Sekunde, zusammen ≈ 480 ms gedrückt (Pulsweite stimmt); Abzug
  voll → Pfeil hoch dauerhaft gedrückt.
  Nach dem Start holt der Host das Spiel einige Male nach vorne (3–40 s).
- Braucht die Freigabe **Bedienungshilfen** für „BGVR Host“.

## Der Dienst: `native/mac-host/dienst.sh`

```
native/mac-host/dienst.sh             # bauen, als ~/Applications/BGVR Host.app, launchd-Agent laden
native/mac-host/dienst.sh status      # läuft er, Rechte, Protokoll (~/Library/Logs/bgvr-host.log)
native/mac-host/dienst.sh stoppen     # anhalten — nötig, um bgvr-host von Hand zu starten (Port 47800)
native/mac-host/dienst.sh starten | entfernen
```

- launchd-Agent `de.baumgartner.vr.host` (`~/Library/LaunchAgents/`),
  `RunAtLoad`, `KeepAlive`, `ProcessType Interactive`, **`AbandonProcessGroup`**
  (gestartete Spiele bleiben, wenn der Dienst neu startet).
- Die App-Hülle hat eine eigene Kennung und ist **ad hoc** signiert. macOS
  bindet die Freigaben an die Signatur, darum fasst `dienst.sh` die App nur an,
  wenn sich das Programm geändert hat (`cmp`) — sonst bleiben die Freigaben.
  `SIGNIEREN=1 dienst.sh` nimmt das erste Entwicklerzertifikat (Freigaben
  überleben dann auch Neubauten), macOS fragt dabei aber nach dem
  Schlüsselbund-Passwort — ein Agent kann diesen Dialog weder bedienen noch
  wegklicken (SecurityAgent nimmt keine künstlichen Klicks an), darum nie von
  selbst.
- `spiele.json` liegt als Kopie in `~/Library/Application Support/BGVR/`
  (nach Änderungen `dienst.sh` erneut; die App bleibt dabei unangetastet);
  Skripte laufen aus dem Haupt-Checkout (`git worktree list`, erster Eintrag;
  `REPO=` überschreibt).
- Beim ersten Start fragt der Host nach **Bildschirmaufnahme**
  (`CGRequestScreenCaptureAccess`) und **Bedienungshilfen**
  (`AXIsProcessTrustedWithOptions`) — beides muss der Besitzer einmal in den
  Systemeinstellungen einschalten (Datenschutz & Sicherheit → Bildschirm- und
  Systemaudioaufnahme bzw. Bedienungshilfen → „BGVR Host“), danach
  `dienst.sh starten`. Was fehlt, steht in der Tafel der Quest.

## Rennspiele: DiRT 3 und GRID 2

Gewünscht war DiRT 3 (Steam 321040) und GRID 2 (44350) auf einer großen,
leicht gebogenen Leinwand. Ausprobiert Dezember 2026, Apple Silicon, macOS 26:

- **DiRT 3 Complete Edition** (Feral, Mac-Fassung 1.0.3 von 2014): das
  Programm ist **nur i386** (`file …/MacOS/DiRT 3 Complete Edition` →
  „Mach-O executable i386“), Start ergibt „bad CPU type in executable“.
  32-Bit-Programme laufen seit macOS 10.15 nicht mehr, Rosetta 2 übersetzt nur
  64 Bit. Damit ist es auf keinem aktuellen Mac spielbar; das Profil bleibt in
  `spiele.json`, der Host blendet es aus (`Steam.runs64`).
- **GRID 2:** Mac-Fassung ebenfalls von Feral (2014); Ergebnis der Prüfung
  siehe Bericht/Commit — gleiche Prüfung (`lipo -archs` auf
  `Grid 2.app/Contents/MacOS/Grid 2`), gleiche Regel: 32 Bit → ausgeblendet.
- Der Weg selbst ist fertig und mit anderen Fenstern geprüft: Profil mit
  `quelle: window`, `eingabe: rennen`, `leinwand` (3,6 m breit, 2,0 m Abstand,
  Radius 2,6 m), Zylinder-Ebene in der Brille, Tasten per Pulsweite. Ein
  Rennspiel mit 64-Bit-Mac-Fassung ist ein neuer Eintrag mit eigenem `prozess`
  und `fenster`.
- Kandidaten mit 64-Bit-Mac-Fassung (Feral, Metal): **DiRT Rally** (Steam
  310560) und **GRID Autosport** (255220) — beide nicht in der Bibliothek des
  Besitzers (Steam: „Keine Lizenzen“), also nicht ausprobiert. Windows-Spiele
  bräuchten eine Übersetzungsschicht (CrossOver/Whisky) — nicht versucht.

## Maus aus der Quest: Laserzeiger, Stick-Maus, Rad (14.12.2026)

Gewünscht: _„Bereite einfach die anderen Spiele vor … anpassen umbauen und immer mit der Quest
testen“_ — die meisten Spiele brauchen die Maus. Darum:

- **Laserzeiger:** Die Quest rechnet selbst, wo der Strahl jeder Hand die Leinwand trifft
  (`hitCanvas` in `quest-client/src/main.cpp`, flach und gebogen genau wie gezeichnet, im
  LOCAL-Raum — die Posen gehen im LOCAL_FLOOR-Raum hinaus, darum nicht auf dem Mac) und hängt
  u, v (0…1, links oben 0,0; −1 = daneben) als `pointer[4]` hinten an das Posenpaket. Ältere
  Hosts lesen es nicht, ein neuer Host nimmt −1, wenn es fehlt. Die Quest zeigt dort sofort einen
  kleinen Punkt; die Maus des Spiels folgt mit dem Video.
- **Host:** `zeiger: "rechts"` setzt die Maus in das Fenster (`WindowSource.screenRect`, globale
  Punkte), `zeigerNur: "<knopf>"` nur solange der Knopf gedrückt ist (Fahren/Schießen: sonst
  dreht die Maus die Kamera), Maustasten in `knoepfe` als `maus.links`, `maus.rechts`,
  `maus.mitte` (Ziehen geht: Bewegung bei gedrückter Taste wird `leftMouseDragged`).
  `mausStick: "rechts.stick"` (+ `mausTempo` Punkte/s) bewegt die Maus relativ, mit Totzone und
  quadratischer Kurve, und setzt die Delta-Felder (Spiele mit gefangener Maus lesen nur die).
  `rad: "rechts.stick.y"` rollt bis zu 12 Rasten/s.
- **Prüfen ohne Brille:** `native/mac-host/werkzeuge/falsche-quest.py` (schickt Posen mit `pointer` und Knöpfen an
  Port 47800, wählt ein Spiel) — so wurden Zeigen und Klicken (Stardew: „LOAD“, Spielstand) und
  Laufen geprüft. Das Bild kommt erst danach in der echten Brille dran.
- **Prozesse über `proc_pidpath`:** `ps -o comm` zeigt bei relativ gestarteten Spielen nur
  `./Terraria.bin.osx` bzw. `./StardewModdingAPI` — der Host fand und beendete sie nicht.
- **`direkt`:** Programm im Spielordner selbst starten (mit `SteamAppId`/`SteamGameId` in der
  Umgebung) statt `-applaunch` — umgeht Startprogramme: Cities: Skylines (Paradox Launcher),
  ETS2 (Preflight-Fenster), Torchlight II (ModLauncher). Steam-Anbindung bleibt (Workshop, DLC).
  Borderlands 2 geht so nicht (BL2 beendet sich ohne Aspyr-Starter) — dort klickt man „Spielen“
  mit dem Zeiger (linker Griff halten).

### Die Spiele: gespielt und gemessen (14.12.2026)

Gewünscht: _„schau dass die Steuerung bei den Spielen über die Quest Controller abbildbar ist …
miss beim Spielen die fps und notiere dies pro Spiel.“_ Jedes Spiel wurde bis ins echte Spiel
gebracht und 20 s lang mit der falschen Quest gespielt (`werkzeuge/falsche-quest.py`: Laufen,
Zeigen, Klicken, Angreifen). fps = Bilder, die der Host vom Spielfenster bekommt („gerendert“ im
Host-Protokoll), Mittel/Min/Max über diese 20 s. Deckel ist 60. Alle rendern echt 1920 × 1080
(Castle Crashers 1920 × 960), nichts hochskaliert; der Encoder kodiert dieselbe Größe (HEVC,
Qualität 0,9, bis 40 Mbit/s), und die Quest legt das Bild als Zylinder-Ebene direkt in den
Compositor, ohne Umweg über einen Augenpuffer. Schärfe je Leinwand (2 m Abstand): 3,4 m breit
(≈ 93°) **20,7 px/°**, 3,8 m (≈ 103°) **18,7 px/°**, 4,2 m (≈ 115°) **16,7 px/°**: das 1,8- bis
2,2-Fache von Haunting (531 px/tan ≈ 9,3 px/°), knapp unter der Grenze des Quest-3-Displays
(≈ 25 px/°). Horror ist auf Wunsch raus (Outlast
deinstalliert, Metro: Last Light und Killing Floor ohne Profil).

| Spiel | fps Ø (min–max) | Gespielt | Eingabe | Besonderes |
| --- | --- | --- | --- | --- |
| Stardew Valley | 58 (55–61) | Spielstand, gelaufen | Zeiger + Stick laufen | SMAPI läuft mit |
| Terraria | 58 (55–60) | Welt: laufen, springen, graben | Zeiger + Stick, A springen | `config.json`: Vollbild 1920 × 1080 (Sicherung `.vor-vr`) |
| Castle Crashers | 58 (57–58) | Level 1 gekämpft | Pfeile, A/S/D | rechter Stickdruck jetzt `x` statt `tab` (Griff = Shift + Tab öffnete das Steam-Overlay). Kunststil „Frisch“ ist Kauf-DLC → „2008 klassisch“ gewählt |
| Gang Beasts | 58 (53–63) | Runde im Aufzug | Abzüge = Arme (`,` `.`) | X + Zeiger für Menüs |
| Ultimate Chicken Horse | 58 (53–62) | Lobby laufen/springen | WASD, Zeiger setzt Blöcke | |
| LIMBO | 58 (54–61) | Spielstand, gelaufen | Pfeile, Strg greift | |
| Bastion | 58 (55–61) | Level 1, laufen/zielen | Zeiger zielt | |
| Starbound | 57 (49–62) | Schiff, laufen/springen | Zeiger + WASD | lieferte erst 1 Bild/s: falsches Fenster (s. u.) |
| Kerbal Space Program | 56 (46–62) | Szenario Dynawing im Flug | Sticks fliegen, Abzüge Schub, Griff klickt | `settings.cfg` 1920 × 1080 Vollbild (Sicherung) |
| Cities: Skylines | 56 (39–63) | Stadt mit 37 000 Einwohnern, Kamera | Zeiger + Sticks Kamera | `direkt`. Nahm Klicks erst mit Klickzähler (s. u.) |
| Divinity: Original Sin 2 | 58 (54–61) | Spielstand, Gruppe per Klick gelaufen | Zeiger | Startfenster abgeschaltet (`NoLauncher = 1`) |
| Euro Truck Simulator 2 | 56 (48–61) | Kabine: gefahren, gelenkt | wie Rennen (WASD), A halten = Zeiger | `direkt`. Vorher 24 fps: `config.cfg` hatte `r_vsync "2"` (30er-Deckel) und `r_scale 0.75` (unscharf) → jetzt `1` und `1.0` (Sicherung `.vor-vr`). Läuft unter Rosetta |
| Borderlands 2 | 58 (55–62) | Neues Spiel, umgesehen, gesprungen | Stick-Maus, linker Griff = Zeiger, B bestätigt Hinweisfenster | **3D-Welt bleibt schwarz**, nur HUD und Menüs. Mac-Fassung (Aspyr) auf diesem macOS, Einstellungen ändern nichts, kein Fix gefunden |
| Batman: Arkham City | 58 (54–62) | Neues Spiel, Kampf | Stick-Maus, linker Griff = Zeiger | Feral-Starter abgeschaltet (⌘ beim Start holt ihn) |
| Torchlight II | 58 (54–61) | Echo Pass: laufen, kämpfen, zoomen | Zeiger, A/B Tränke, rechter Stick zoomt | `direkt` |
| Hitman: Absolution | – | – | – | Mac-Fassung nur 32 Bit (i386) → startet nicht, kein Profil |

Was dabei im Host repariert wurde:

- **Fensterwahl:** Vollbildspiele (Starbound) haben neben dem echten ein gleich großes Fenster
  ohne Titel, das sich nie ändert. Bei gleicher Größe nimmt der Host jetzt das mit Titel.
- **Klickzähler:** Mausklicks tragen `mouseEventClickState = 1`. Unity-Oberflächen (Cities)
  werteten Klicks ohne ihn nicht aus.
- **Spieleigene Mauszeiger (ETS2):** Solche Spiele zählen nur die Mausdeltas zusammen, die
  absolute Position ist ihnen egal. Beginnt der Zeiger neu (0,5 s nicht benutzt), schiebt der Host
  ihren Cursor mit einem großen Delta 50 ms lang in die linke obere Fensterecke und bewegt ihn dann
  um das genaue Delta zum Ziel. Ecke und Ziel brauchen getrennte Spielbilder, sonst fasst ETS2
  beide zusammen.
- **Erster Klick:** Danach hält der Host den Klick noch 40 ms zurück, damit das Menü das Element
  unter dem Zeiger sieht. Borderlands' Scaleform-Menüs schluckten sonst den ersten Klick.
- Nach fünf Minuten ohne Quest beendet der Host das Spiel (so gewollt). Bei langen Ladezeiten
  beim Prüfen die falsche Quest weiter senden lassen.

Einmalige Abfragen beim ersten Start: Cities (Paradox-Datenschutz und -Nutzungsbedingungen) und
Borderlands 2 (Take-Two-Nutzungsbedingungen) lassen sich nur nach Zustimmung spielen; beide
wurden angenommen. ETS2 legt beim ersten Start ein Profil an (Eingabeassistent: Tastatur,
einfache Automatik).

macOS fragt beim ersten Start einzelner Spiele nach Rechten (Batman: Ordner „Dokumente“ und
„Downloads“ — erlaubt, sonst keine Spielstände; Divinity: lokales Netz — abgelehnt; Starbound:
Tastatureingaben aller Apps — abgelehnt, die Steuerung geht auch ohne). Diese Fenster liegen außerhalb des Spielfensters und sind
in der Brille nicht zu sehen.

## Grenzen

- Tastatur statt Gamepad: Lenken und Gas sind gepulst; das Spiel glättet
  Tastenlenkung selbst, fein dosieren geht trotzdem schlechter als mit einem Stick.
- Ton kommt in die Brille ([Fernrendern](fernrendern.md), _Ton_), keine Haptik.
- Der Mac muss angemeldet und nicht gesperrt sein (Fenster aufnehmen, Tasten).
- Ein Host je Mac: läuft der Dienst, belegt er UDP 47800.
- Die Tafel steht im LOCAL-Raum: wer nach dem Start der App aufsteht oder sich
  setzt, richtet mit dem Meta-Knopf neu aus.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `native/mac-host/spiele.json` | die Profile und Belegungen |
| `native/mac-host/dienst.sh` | App-Hülle, Signatur, launchd-Agent |
| `native/mac-host/Sources/bgvr-host/Profiles.swift` | Profile lesen, installierte Steam-Spiele finden |
| `native/mac-host/Sources/bgvr-host/GameRunner.swift` | starten (Steam/Skript), umschalten, beenden, „ist vorne?“ |
| `native/mac-host/Sources/bgvr-host/InputMapper.swift` | Controller → Tasten (Pulsweite, Lenkrad, Neigung) |
| `native/mac-host/Sources/bgvr-host/main.swift` | `--menue`: Quelle wechseln, MENU senden, SELECT annehmen |
| `native/quest-client/src/main.cpp` | Tafel, Zeigen/Wählen, Menü-Knopf, Zylinder-Leinwand |
| `native/quest-client/src/android_util.cpp` | `drawMenu` (Canvas → Pixel) |

## Signieren und Fallen (13.12.2026)

- `dienst.sh` signiert mit dem selbst signierten Zertifikat **„BGVR Local Signing“** aus dem
  Schlüsselbund (wie WoWPad). Damit erkennt macOS die App nach jedem Neubau wieder, die Freigaben
  bleiben. Fehlt es, wird ad hoc signiert, dann gelten die Freigaben nur bis zum nächsten Neubau
  (in den Einstellungen mit – löschen und mit + neu hinzufügen, Umschalten allein reicht nicht).
  Anlegen: `openssl req -x509` mit `extendedKeyUsage=critical,codeSigning`, als .p12 mit
  `security import … -T /usr/bin/codesign` in den Anmelde-Schlüsselbund.
- Garry's Mod wird in **Punkten** aufgenommen (`WindowSource.pointsOnly`): auf dem Retina-Bildschirm
  kam das Fenster sonst als 3840 × 1920 und der Posenstreifen war unlesbar.
- Bildnummern beginnen an der Uhr (ms): nach einem Neustart des Hosts verwarf die weiterlaufende
  Quest-App sonst jedes Bild als älter als das zuletzt gezeigte (nur der zuvor laufende Prüfraum ging).
- Steam muss laufen, sonst startet `spiel-starten.sh` Garry's Mod nicht (drei Minuten Warten, dann Abbruch).

### Ende zu Ende an der echten Quest gemessen (14.12.2026)

Die fps-Tabelle oben zählt nur, was der Mac aufnimmt. Nils sah in der Brille trotzdem Ruckeln, dann
Unschärfe: Was zählt, ist, was **an der Quest ankommt** (`[quest]`-Zeilen im Host-Protokoll: `neu/s`,
`verworfen`, Mbit/s, Pose → Anzeige) und wie es dort aussieht (`adb exec-out screencap`, 1:1-Ausschnitt).
Brille lag auf dem Tisch; „Bewegung“ = `bgvr_test_neigung` 0–30° als Sinus (3 s), ganzes Bild ändert sich.

- **Engpass ist das WLAN:** Mac und Quest hängen beide per Funk an der FRITZ!Box (Mac 5 GHz, MCS 3,
  260 Mbit/s brutto), durch kommen rund 60 Mbit/s. Darüber gehen Bilder verloren.
- **Qualität 0,9** (bisher): ruhig 70–80, in Bewegung über 100 Mbit/s → 7–16 neue Bilder/s.
  Mit 10 Schlüsselbild-Anfragen je s (je ≈ 1 MB) schaukelte es sich auf 200–300 Mbit/s hoch.
  Jetzt höchstens 2 Anfragen je s.
- Qualität lässt sich in einer laufenden Sitzung nicht ändern; feste Bitrate und `DataRateLimits`
  schalten sie ab (ruhig 4 Mbit/s, sichtbar weich, Blöcke im Himmel).
- **Jetzt:** mittlere Bitrate 45 Mbit/s, `MaxAllowedFrameQP` 24, räumlich angepasste QP aus
  (`--mbps=45 --max-qp=24 --no-aq`, `dienst.sh`), Schlüsselbild spätestens alle 3 s.
- **Quest-App:** fand der Decoder 4 ms lang keinen Eingabepuffer, fiel das Bild still weg und alles
  danach war Matsch (verschmierte Wände in HL2). Jetzt 10 ms warten, sonst Schlüsselbild anfordern.

| Garry's Mod, Fenster (× Haunting) | Encoder | ruhig: neu/s, Mbit/s | Bewegung: neu/s, verworfen/s, Mbit/s |
| --- | --- | --- | --- |
| 2588 × 1398 (1,1) | Qualität 0,9 | 58, 82 | 7, 12,6, 57 (bricht ein) |
| 2588 × 1398 (1,1) | Qualität 0,8 | 73, 23 | 46, 4,7, 78 |
| 2588 × 1398 (1,1) | 45 Mbit/s, QP ≤ 22, ohne AQ | 76, 13 | 61, 0, 46 |
| **3058 × 1652 (1,3)** | **45 Mbit/s, QP ≤ 24, ohne AQ** | **79, 18** | **60, 0, 62** (mit 3-s-Schlüsselbild) |
| 3530 × 1908 (1,5) | 45 Mbit/s, QP ≤ 24, ohne AQ | 76, 25 | 53, 1,9, 74 |

Profil jetzt 3058 × 1652 (≈ 690 Pixel je tan, 1,3 × Haunting). 1,5 × geht übers WLAN nicht ohne
Verluste; mit LAN-Kabel am Mac wäre mehr drin. Garry's Mod selbst: 150 Bilder/s in gm_construct und
im HL2-Bahnhof (Startbereich) bei 1,3 ×.

### Fensterspiele in 2560 × 1440 (14.12.2026, Ende zu Ende)

`"bildschirm": "2560x1440"` im Profil: der Host legt einen virtuellen Hauptbildschirm an, solange das
Spiel läuft. Auf 3,4 m Leinwand ≈ 27 px/° (Quest-3-Display ≈ 25, Haunting 9,3). Eigene Auflösungs-
einstellungen umgestellt (Sicherung jeweils `.vor-1440`): ETS2 `r_mode_*`, KSP `settings.cfg` + Unity-
Prefs, Cities/Gang Beasts Unity-Prefs (`defaults export … *.vor-1440.plist`), BL2/Batman `ResX/ResY`,
Torchlight `local_settings.txt` (UTF-16), Starbound `fullscreenResolution`, Castle Crashers
`settings.ini` (lief im Fenster 1280 × 720; jetzt Vollbild, `vsync = false`, `maxframerate = 60`, mit
vsync nur 37/s). DOS2 nimmt die native Größe; einmalig kam „Video system failure … monitor“ (Abbrechen
geht weiter, beim nächsten Start nicht mehr).

| Spiel | an der Quest (neu/s, verworfen) | Wo gemessen |
| --- | --- | --- |
| Stardew, Terraria, UCH, LIMBO, Bastion, Gang Beasts, Starbound | 56–57, 0 | Titel/Menü |
| Castle Crashers | 54, 0 | Titel |
| KSP, Batman, Torchlight II | 55–57, 0 | Menü |
| Divinity 2 | 57, 0 (GPU 78 %) | Spielstand, Gruppe gelaufen |
| ETS2 | 54, 0, 41 Mbit/s (GPU 91 %) | Fahren in Berlin |
| Cities: Skylines | **29**, 0 (GPU 96 %) | Stadt, Kamera |

Cities ist offen: Gemessen, während ComfyUI (Port 8188, ki-comics) die GPU mitbenutzte (ohne Spiel
99 % Auslastung) — auch in 1080p kamen nur 29/s. Ohne ComfyUI neu messen, dann 1440 oder 1080 entscheiden.
Vorsicht bei allen Messungen: vorher `ioreg -r -d 1 -c IOAccelerator` (Device Utilization) ohne Spiel prüfen.
