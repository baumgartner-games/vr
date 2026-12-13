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
- **Wände** sind die Putzwand des Restaurants und die Fensterwände des
  Prototyp-Pakets, je Stück auf genau Länge × Höhe × Dicke gestreckt
  (Umriss mit `Box3` gemessen) und je Etage und Seite gebacken
  (`mergeByLook`): innen, Fassade N/O/S/W, Glas. Die Fassade bekommt außen
  Klinker (`skinWall`, ein Zug je Seite). In der Physik stehen die Wände als
  unsichtbare Kästen in `GROUP_CELL` (für Kisten und Hände).
- **Der Spieler** läuft in der Ebene wie auf dem Gitter, aber an den
  Umrissen der Wände in Metern: `ZuhauseWorld.playerPlane` sammelt
  `planeWalls(level)` um den Spieler, dazu `cellPlaneWalls` des Gitters
  (Möbel), und schiebt mit `slideCircle` (Radius 0,35 — jede Tür ist darum
  mindestens 0,78 m breit). Welche Etage gilt, sagt die Fußhöhe
  (`planeLevel`: ab 1,4 m oben).
- **Böden**: die Regalplatten (Diele, Küchenfliese B, Steinplatte), je Meter
  eine, am Rand auf den Rest gekürzt (`FLOOR_AREAS`), je Etage gebacken. Die
  Gitterplatten im Haus sind abgeschaltet (`zuhauseFloor` gibt dort `null`,
  `ZuhausePlan.solids` lässt die oberen weg).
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
- **Das Dach**: zwei Keile `prototype-bits/Primitive_Slope`, schwarz, auf
  den Umriss gestreckt (First 3,2 m über der Traufe, 35 cm Überstand),
  ohne Körper, Marke der obersten Etage.
- **Möbel** bleiben Spielelemente des Katalogs. Ihre Lage steht in Metern
  (`FURNITURE` in `zuhausePlan.ts`); `inside()` rechnet sie in Kachel plus
  `offset` um. Gesperrt wird weiter die Kachel — darum fehlen Garderobe und
  der Schrank vor dem Kinderzimmer, deren Kacheln Türen zugesperrt hätten.
- **Bildrate**: am Schirm von oben mit Straße 103 Zeichenaufrufe, 56 000
  Dreiecke. Wände, Böden, Decken, Treppe sind je Etage und Seite gebacken.
  Kein eigenes Licht.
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

- **Das Regal hat keine Badewanne, Dusche, Toilette, Waschmaschine und
  keinen Dunstabzug** — sie fehlen. Der Waschtisch mit zwei Becken ist
  zweimal das Waschbecken der Küche, im WC und HWR steht je eines.
- **Der Hochschrank mit Backofen** ist ein Kühlschrank (neu im Katalog:
  `fridge`, `restaurant-bits/fridge_A`, ohne Zweck, unter _Restaurant →
  Arbeitsplatten_). Die Küchenfronten sind die des Restaurants, nicht weiß.
- **Wände**: Die Putzwand hat unten einen türkisen Sockel, das Original ist
  weiß; an der Fassade sieht man ihn als schmale Linie im Klinker. Ein Sturz
  ist dieselbe Wand, gestaucht — der Sockel liegt dann oben über der Tür.
- **Türen** sind Durchgänge ohne Türblatt.
- **Fenster** sind die Prototyp-Fenster, nicht anthrazit, und keine
  bodentiefen.
- **Solarmodule** auf dem Dach fehlen.

## Was wo liegt

| Datei                                  | Was                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `worlds/zuhause/zuhauseBau.ts`         | das Haus in Metern: Wandläufe, Öffnungen, Böden, Treppenmathematik, Umrisse für die Ebene |
| `worlds/zuhause/zuhausePlan.ts`        | das Gitter drumherum: Grundstück, Tor, Möbel in Metern, Garten                            |
| `worlds/zuhause/ZuhauseWorld.ts`       | die Welt: Wände/Böden/Decken/Treppe/Dach bauen, `playerPlane`                             |
| `worlds/zuhause/zuhauseTreppe.test.ts` | die Treppe ist begehbar                                                                   |
| `worlds/house/HausbauWorld.ts`         | die Haken `buildHouse`, `cutsFromEyes`, `floors`                                          |
| `worlds/elements/elementCatalog.ts`    | das Element `fridge`                                                                      |
