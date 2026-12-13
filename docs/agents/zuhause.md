# Unser Haus

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Eine eigene Welt (`worlds/zuhause/`, Kennung `zuhause`, `#zuhause`, kein
Ordner): die Doppelhaushälfte des Besitzers nach Grundriss, zum
Hindurchgehen. Gewünscht (Dezember 2026): _„Zudem will ich dass du das haus
hier mit den maßen als 3d welt einbaust mit den existierenden assets gerne.
Da muss nicht zwingend das grid genutzt werden für. Einfach als weitere
welt."_

**Datenschutz**: Das Repository ist öffentlich. In Code, Doku und
Commit-Nachrichten stehen keine Adresse, keine Orts- oder Straßennamen, keine
Personen und keine Fotos — die Vorlagen (Grundrisse, Fotos) wurden nur
angesehen, nicht abgelegt. Die Welt heißt neutral _Unser Haus_.

## Wie es gebaut ist

**In echten Metern, nicht auf dem Gitter** (Dezember 2026, gewünscht: _„Kannst
du bei unserem haus von der grid abweichen und es lieber maßstab getreu
bauen? Nur für diese welt"_). Die Welt erbt weiter vom Hausbau
(`ZuhauseWorld extends HausbauWorld`) — wegen der Etagen, des Aufschneidens
von oben, der Spielelemente und des Gitters draußen —, aber das Haus selbst
steht frei in Metern. Gemeinsamer Code ist dafür nicht geändert worden; die
Welt überschreibt nur Haken (`buildHouse`, `playerPlane`, `floorPlate`).

- **Die Maße** (`zuhauseBau.ts`, ohne three.js): ein Haus-Koordinatensystem
  mit dem Ursprung in der inneren Nordwestecke (Welt x 17, z 8,22), innen
  **10,18 × 6,78 m**. Jede Wand ist ein Lauf (`WallRun`: Lage, Dicke, von–bis,
  Öffnungen); `wallPieces()` zerlegt die Läufe in Wandstücke, Stürze über
  Türen (ab 2,1 m) und Fensterstücke. Außenwände 0,45 m (Plan ~0,4 + Klinker),
  Haustrennwand 0,2 m, innen 0,1–0,24 m wie gezeichnet. Etagen 0 / 2,8 / 5,6 m,
  Decke 0,2 m, lichte Höhe 2,6 m.
- **Wände** sind der Würfel des Prototyp-Pakets (`Primitive_Cube`), je Stück
  auf genau Länge × Höhe × Dicke gestreckt und je Etage und Seite gebacken
  (`mergeByLook`). Die Putzwand des Restaurants ist raus: Ihr türkiser Sockel
  und ihre Fasen zeichneten Linien in Klinker und Weiß. **Innen weiß**
  (`WALL_WHITE`, umgefärbt mit `tintedMaterial`, leicht selbstleuchtend statt
  einer Lampe). Die Fassade außen **Klinker dunkelrot** (Tapete `klinker`,
  `skinWall`, ein Zug je Seite), der Kern im Ton des Klinkers; innen liegt eine
  dünne weiße Schicht davor (`innerLining`), Laibungen innen weiß
  (`revealLinings`) mit Fensterbank. Wandstücke greifen 3 mm über ihre Fugen
  (`SEAM`), sonst blitzen Haarrisse.
- **Fenster** anthrazit: Rahmen, Pfosten ab 1,5 m Breite, äußere Fensterbank
  (`windowBars`), Glas getönt (`windowPane`). Brüstungen wie im Plan: im
  Wohnen bodentief, im Arbeitszimmer und WC 0,87 m, im Bad 1 m; Sturz bei
  2,3 m (`WINDOW_HEAD`).
- **Türen** haben Türblätter (`prototype-bits/Door_A`, weiß, die Haustür
  anthrazit), offen um 90° an der Angel, die `door(a, b, hinge, into)` im Lauf
  nennt (`doorLeaves()`). Sie stehen an der Wand, nie im Durchgang.
- **Bad** halbhoch gefliest (1 m, in der Dusche 2,6 m), anthrazit 60 × 60
  mit Fuge (`BATH_TILES`, `tileGrid`); der Boden dort auch.
- **Der Spieler** läuft in der Ebene wie auf dem Gitter, aber an den
  Umrissen der Wände in Metern: `ZuhauseWorld.playerPlane` sammelt
  `planeWalls(level)` um den Spieler, dazu `cellPlaneWalls` des Gitters
  (Möbel), und schiebt mit `slideCircle` (Radius 0,35 — jede Tür ist darum
  mindestens 0,78 m breit). Welche Etage gilt, sagt die Fußhöhe
  (`planeLevel`: ab 1,4 m oben).
- **Böden**: die Regalplatten (Diele, Küchenfliese B, Steinplatte), je Meter
  eine, am Rand auf den Rest gekürzt (`FLOOR_AREAS`), je Etage gebacken. Die
  Gitterplatten im Haus sind abgeschaltet (`zuhauseFloor` gibt dort `null`,
  `ZuhausePlan.solids` lässt die oberen weg). Die Diele ist **helle Eiche**
  (`OAK_FLOOR`), die Fliesen anthrazit, beide umgefärbt (`tintModel`).
- **Decken**: über dem Erdgeschoss um das Treppenloch (`UPPER_FLOOR`) — ein
  Netz, weiß und leicht selbstleuchtend, Marke Etage 1; darunter dieselben
  Rechtecke unsichtbar in `GROUP_WORLD` als Boden oben. Über dem
  Obergeschoss der Dachboden, ganz.
- **Die Treppe** ist halb gewendelt wie im Plan: **17 Steigungen à 16,5 cm,
  Auftritt an der Lauflinie 25 cm**, Treppenhaus 2,29 × 2,18 m (Plan
  ~2,4 × 2,1). Vom Flur nach Süden, um die Spindelwand nach Osten, nach Norden
  hinauf; oben steht man im Flur des Obergeschosses. Die Höhe folgt dem
  Lauf (`stairFloor`: Wert entlang der Lauflinie, in den Ecken radial um die
  Enden der Spindel), geliefert über `flightFloor` — keine Physik, kein
  Autostep. Gezeichnet: 16 Prismen bis zum Boden, ein Netz. Oben ringsum
  eine Brüstung (1 m).
- **Aus den Augen bleibt die Decke** (`cutsFromEyes` = `false`). Von oben
  schneidet die Kamera wie im Hausbau, sobald man im Haus steht.
- **Das Dach** mit **Kniestock** (1 m über dem Boden oben, Traufe 3,8 m,
  Neigung wie im Plan, First mittig über der Breite). Dachflächen sind
  schräg gedrehte Würfel (`slopeBox`), schwarz, innen verkleidet in der Farbe
  der Decke. **Gaube** zur Straße (Osten) über dem Bad, flach gedeckt, Front
  in Klinker, Wange in Stehfalz anthrazit. Auf der Ostfläche **Solarmodule**
  (1,0 × 1,7 m), im Westen drei **Dachfenster** (`ROOF_WINDOWS`). Giebel N/S
  sind Klinker-Keile (`zuhause-giebel-*`). Rinnen und ein Fallrohr. Die Wände
  oben sind unter die Schräge gekürzt (`underRoof`, quer in 0,2-m-Streifen),
  die Decke oben liegt nur über dem flachen Teil (`TOP_CEILING`).
- **Küche und Bad** sind neue Spielelemente aus Regal-Teilen, umgefärbt
  (`elements/homeCatalog.ts`, Ordner _Küche & Bad_): Landhaus-Unterschrank,
  Spüle, Hochschrank, Hochschrank mit Backofen, Kochinsel mit Haube,
  freistehende Wanne, Doppelwaschtisch mit Spiegel, Regendusche, Hänge-WC.
  Ein Teil färbt über `ElementPart.tint`/`finish`/`contrast`/`glow`
  (`shared/recolor.ts`: Helligkeit des Atlas auf die neue Farbe, gemerkt je
  Aussehen und Farbe, damit gleiche Farben gebündelt bleiben).
- **Möbel** bleiben Spielelemente des Katalogs. Ihre Lage steht in Metern
  (`FURNITURE` in `zuhausePlan.ts`); `inside()` rechnet sie in Kachel plus
  `offset` um. Gesperrt wird weiter die Kachel — darum fehlen Garderobe und
  der Schrank vor dem Kinderzimmer, deren Kacheln Türen zugesperrt hätten.
- **Bildrate**: am Schirm (Dezember 2026, nach dem Umbau der Optik) aus den
  Augen in der Küche ~70, im Bad ~47, von der Straße ~92, von oben ~121
  Zeichenaufrufe (vorher 45 / 36 / 72 / 83). Mehr Züge kommen von Türblättern,
  Rahmen, Glas, Fliesen, Dach (Module, Fenster, Wange) und den Farben der
  neuen Elemente — je Etage und Material gebündelt. Kein eigenes Licht.
- **Test** (`zuhauseTreppe.test.ts`): die Treppe ist schon zweimal kaputt
  gewesen (Eckstufe, zu groß fürs Treppenhaus) — geprüft wird, dass man vom
  Flur bis oben läuft, ohne an einer Wand zu hängen, keine Stufe über 35 cm,
  und dass über dem Lauf kein Boden liegt.

## Maße und Annahmen

Die Grundrisse tragen nur Flächen und Treppenangaben (17 Stg. 18/26), keine
Längen. Abgeleitet aus Pixeln: Erdgeschoss **94,7 px/m** (aus 35,67 m² des
Wohnraums, WC und Abstellen passen auf 1 %). Das Obergeschoss ist gegenüber
dem Erdgeschoss um 90° gedreht gezeichnet (gegen den Uhrzeigersinn drehen)
und in einem etwas anderen Maßstab: mit 107,5 px/m wäre es einen halben Meter
schmaler als das Erdgeschoss; auf dieselbe Hülle gelegt sind es
102,5 × 103,1 px/m, und dann liegen Treppenhaus und Brüstung übereinander.
Oben zählt der Plan die Fläche unter 2 m Raumhöhe nur halb; zurückgerechnet
passen die Zimmer.

| Raum                | Plan     | Spiel                                                                          |
| ------------------- | -------- | ------------------------------------------------------------------------------ |
| Essen/Kochen/Wohnen | 35,67 m² | 35,4 m²                                                                        |
| Abstellen/Arbeiten  | 8,84 m²  | 8,9 m²                                                                         |
| WC                  | 2,28 m²  | 2,3 m²                                                                         |
| HWR                 | 6,56 m²  | 4,8 m² (Plan zählt den Platz unter der Treppe mit; hier steht eine Wand davor) |
| Flur EG             | 10,30 m² | 8,6 m² (ohne Treppenhaus und Nische)                                           |
| Kind II             | 14,65 m² | 14,4 m² (Schräge halb)                                                         |
| Kind                | 12,79 m² | 12,8 m² (Schräge halb)                                                         |
| Eltern              | 13,59 m² | 13,65 m² (Schräge halb)                                                        |
| Bad                 | 12,57 m² | 13,0 m² (keine Schräge abgezogen, vermutlich Gaube)                            |
| Flur OG             | 3,95 m²  | ~3,5 m² (ohne Treppenloch)                                                     |

- **Himmelsrichtungen der Welt**: Trennwand im Süden, Straße und Haustür im
  Osten, Garten im Westen, Giebel im Norden.
- **Keine Schrägen und keine Gaube**: Die Wände oben sind volle 2,8 m, das
  Dach sitzt darauf. Dachfenster fehlen.
- **Grundstück**: 44 × 24 Kacheln (Gitter wie bisher) — Garten im Westen,
  Hecke zur anderen Hälfte, Terrasse, Einfahrt mit Auto, die Straße aus zwei
  Stücken des Katalogs _Stadt_. Ankunft vor der Haustür, das Tor zurück in
  den Hub daneben.
- **Nachmessen**: die Läufe aus `zuhauseBau.ts` als JSON ausgeben und mit
  den Faktoren oben über die Grundrisse malen (Wand blau, Sturz lila,
  Fenster grün, Brüstung gelb, Stufen orange) — so ist die Tabelle entstanden.
  Die Vorlagen liegen nicht im Repository.

## Was fehlt

- **Waschmaschine und Trockner** im HWR (das Regal hat keine).
- **Lampen** sind nur Eigenleuchten (Haube mit Lichtleiste), keine Leuchten.
- Die **Wanne** ist eine gestreckte Schüssel, das **WC** ebenso — von nah
  erkennbar grob.
- Das Nachbarhaus (die andere Hälfte) steht nicht; die Haustrennwand ist
  außen Klinker.
- Die Gaubenwange ist glatt anthrazit, ohne einzelne Falze.

## Was wo liegt

| Datei                                  | Was                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `worlds/zuhause/zuhauseBau.ts`         | das Haus in Metern: Wandläufe, Öffnungen, Böden, Treppenmathematik, Umrisse für die Ebene |
| `worlds/zuhause/zuhausePlan.ts`        | das Gitter drumherum: Grundstück, Tor, Möbel in Metern, Garten                            |
| `worlds/zuhause/ZuhauseWorld.ts`       | die Welt: Wände/Böden/Decken/Treppe/Dach bauen, `playerPlane`                             |
| `worlds/zuhause/zuhauseTreppe.test.ts` | die Treppe ist begehbar                                                                   |
| `worlds/house/HausbauWorld.ts`         | die Haken `buildHouse`, `cutsFromEyes`, `floors`                                          |
| `worlds/elements/homeCatalog.ts`       | Küche & Bad als Spielelemente (umgefärbte Regal-Teile)                                    |
| `worlds/shared/recolor.ts`             | `tintedMaterial`, `tintModel`: Regal-Modelle umfärben, gebündelt je Farbe                 |
| `worlds/house/wallpaper.ts`            | die Tapete `klinker`                                                                      |
