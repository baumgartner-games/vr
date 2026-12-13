# Orbitwerk

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Ein taktischer Shooter auf einer Raumstation (`worlds/shooter/`, Kennung
`orbitwerk`, `#orbitwerk`). Gewünscht (Dezember 2026) war zuerst ein Shooter
„wie de dust 2" — die typischen Merkmale klassischer Bomben-Karten —, gebaut
als Wüstenstadt _Wüstenhof_; kurz darauf: statt Wüste ein **Weltraum-Shooter**,
aus den Regalmodellen der Station (_Space Base_, _Haunting_), mit Metallwänden,
Fenstern ins All, Lichtleisten, Containern, Terminals — und eine **eigene,
organischere Karte** statt rechtwinkliger Höfe: ein langer Gang mit weiter
Sicht zu A, eine Galerie über der Halle in der Mitte, Wartungsschächte zu B,
eine Mitte mit Schott, Treppe und Rampe, wechselnde Deckenhöhen, Knicke und
kleine Räume, Deckung auf den Plätzen, Decken über allem.

**Keine Nachbildung.** Grundriss, Namen und Aussehen sind eigen: kein fremdes
Layout, keine fremden Callouts, keine Logos. Gleich sind nur das Genre und der
Spielfluss.

**`#wuestenhof` führt hierher** (`WORLD_ALIASES`). Ein im Browser gespeicherter
Umbau des Wüstenhofs zieht **nicht** mit um, sondern wird verworfen
(`WORLD_REBUILT`, `worldStore.adoptFormer`): Er gehört zu einer anderen Karte
und sähe auf dieser aus wie Trümmer.

## Die Karte

`orbitwerkMap.ts`, reine Rechnung ohne three.js. 46 × 42 Kacheln, Norden oben
(−z). Leer ist Rumpf (dahinter das All), `.` Gang mit Decke auf 2,80 m, `:`
hoher Raum (Decke auf 5,60 m), `A`/`B` die Flächen, auf denen gelegt werden
darf, `V`/`T` die Lager der Verteidiger (Brücke) und Angreifer (Hangar), `=`
Galerie und Oberer Gang auf Etage 1, `^` Treppe oder Rampe, `#` Möbel
(`mapSketch()` druckt genau das; die ersten zwei Reihen sind leer):

```
  AAAA##AA::::     V##VV##V     B##BBBBBB##B
  AAAAAAAA:##:     VVVVVVVV     B##BBBBBBBBB
  AAAAAAAA:##:.....VVVVVVVV.....BBBBBBBBBBBB
  AAA####A::::.....VVVVVVVV.....BBBB###BBBBB
  AAA####A::::     VVVVVVVV     BBBBBBBBBBBB
  AAA####A::::        ..        #BBBBBBBBBBB
  A#A####A::::        ..        #BBBBB###BBB
  AAAAAAAA^^::        ..        BBBBBBBBBBBB
  AAAAAA#A^^::        ..        BBBBBBBBBB#B
  AAAAAAAA^^#:        ..        BBBBBBBBBBBB
  #AAAAAAA^^::        ..           ..
  ..      ==          ..       ##.......
  ..      ==    =============  .......##
  ..      ==    =============  .......##
  ..     .========:::::::::^^  .........
  ..     .========:::::#:::^^    ..
  ........##... ==:###:::::^^    ..
  ........#.....==:###:::::^^    ..
  ..     ...##..==:###:::::^^    ..
  .#     ....#. ==::::::##:^^    ..
  ..            ::::::::##:^^    ..
  ..            ::#::::::::^^    ..
  ..            :::::::::::::..#...
  ..            :::::::::::::..........
  ....               ..          ......
  ...#               ..              ..
  ....             ##....            ..
  ..               ......            ..
  ..               .....#            ..
  ..                 ..              ..
  ..                 ..              ..
  .......#.....TTT##TTT#TTTTTTT      ..
  ...........#.TTT##TTTT######T      ..
               TTTTTTTTT######T......#.
               TTTTTTTTT######T........
               #TTTTTTTT######T
               #TTTTTTTT######T
               TTTTTTTTTTTTTTTT

```

- **Die Karte ist eine Liste offener Rechtecke** (`OPEN`, Etage 0) und eine
  zweite für Etage 1 (`UPPER`). Was nicht offen ist, ist Rumpf; an jeder Kante
  dazwischen steht eine Stationswand aus dem Regal (`mapWalls` →
  `shelfWalls.wallRun`, `prototype-bits/Wall.glb` wie in _Haunting_), an der
  Außenhaut mit Fenster (`HULL_WINDOWS`, `Wall_Window_Closed`). Rechtecke, die
  sich berühren, sind ein Raum. Einen Weg verlegen heißt: ein Rechteck
  verschieben.
- **Der Fernsichtgang** nach A im Westen: 22 Kacheln gerade an der
  Außenhaut entlang, ein Fenster neben dem anderen, mit einer Nische und
  einem Druckschott darin (`ARCHES`, `Wall_Doorway_Wide`). Vom Querweg aus
  zweigt die Messe ab, ein kleiner Raum mit Tischen und Tür zur Halle.
- **Die Mitte**: vom Hangar durch den Mittelgang (Kontrollraum als Knick
  daneben) und das **Schott der Mitte** in die **Zentralhalle**, einen hohen
  Raum mit **Galerie** auf 2,80 m an Nord- und Westseite. Hinauf geht es über
  die **Rampe** an der Ostwand (zwei breit, acht Kacheln) — oder aus dem
  Reaktor über die **Treppe** in den **Oberen Gang**, der an die Galerie
  stößt. Das Geländer (`RAILS`, Absperrung aus _Platformer_) steht an der
  Hallenkante der Galerie; von der Galerie sieht man über die Kisten der Halle.
  Nach Norden führt der Brückenschacht zur Brücke der Verteidiger.
- **Die Wartungsschächte** nach B im Osten: vom Hangar durch die Luke am
  Schachtknick hinauf, durch die Luke im Schacht, in den Pumpenraum und über
  die Schleuse in den Rechenkern. Der Versorgungsgang verbindet Schacht und
  Halle — der Weg, auf dem die Verteidiger umstellen. Schächte, Hangar und
  Pumpenraum haben blauen Gitterboden (`Floor_Prototype`), alles andere
  Stahlplatten (`prototype-bits/Floor.glb`, `plateAt`).
- **Die Plätze**: A ist die hohe Reaktorhalle mit dem Wassertank als Reaktor,
  B der Rechenkern mit Spinden, Terminals und Frachtstapeln.
- **Deckung** aus dem Katalog der Spielelemente (`SPOTS`, alle aus
  `space-*`): Fracht, Container, Spinde, Terminals, Fässer, Werkbank,
  Waffenregal, im Hangar das Landungsschiff und der Laster. Fass, Werkbank und
  Waffenregal sind dafür neu im Katalog (`spaceCatalog.ts`, `proto`).
- **Decken**: Jeder Raum hat eine. Das sind die Bodenquader der Etage darüber
  (Etage 1 über Gängen, Etage 2 über hohen Räumen und der Galerie, Plan
  `orbitwerkPlan`); von unten zeichnet sie ein eigenes, leicht leuchtendes
  Material (`OrbitwerkWorld.solidMaterial`), sonst wären sie so schwarz wie
  das All.
- **Wangen an den Läufen** (`mapWalls`): Rampe und Treppe haben an jeder offenen
  Seite eine Wand, und unter dem Absatz der Rampe ist unten kein Hallenboden.
  Beides verlangt der Wegegraph: Sonst zieht er die Linie quer über die Seite
  hinauf oder hält die Kachel unter der Galerie für den Fuß der Rampe — und
  ein Bot steht unten fest. Der Test prüft das zweite.

## Eine Runde

`OrbitwerkWorld.ts`, die Zahlen in `shooterRules.ts`.

1. **Aufstellen** (4 s): alle im Lager. Die Runde würfelt einen Plan (A oder
   B), dorthin laufen die beiden Mitspieler.
2. **Kampf** (1:55): Die fünf Verteidiger beziehen ihre Posten — zwei je
   Platz, einer auf der Galerie. Wo ein Angreifer gesehen wird, rückt einer
   aus der Mitte und einer vom anderen Platz nach (einmal je Platz und Runde).
3. **Sprengladung legen**: Auf einem Platz macht `A` (am Schirm `E`) drei
   Sekunden lang die Ladung scharf — wer den Platz verlässt, fängt von vorn
   an. Solange man auf einem Platz steht, gehört `A` dem Legen statt dem
   Springen. **Auch ein Mitspieler legt** (`stepAllyPlant`): Steht er
   ungestört an seiner Legestelle (`PLANT_SPOTS`), ist sie nach drei Sekunden
   scharf.
4. **Ladung liegt** (35 s, piept schneller): Alle Verteidiger laufen hin; wer
   fünf Sekunden ungestört daneben steht, entschärft.
5. **Entschieden**: Angreifer gewinnen mit dem Knall (6 m Radius) oder wenn
   alle Verteidiger liegen. Verteidiger gewinnen, wenn alle Angreifer liegen
   — fällt der Spieler, machen die Mitspieler weiter —, die Zeit ohne Ladung
   abläuft oder entschärft ist. Nach 5 s die nächste Runde.

## Die Bots

`ShooterBots.ts`. Figuren aus dem Regal mit dem Pfadfinder der NPCs
(`npc/NpcDirector`, Hirn `errand`): Verteidiger der Roboter aus _Mystery
Monthly_ (in _Haunting_ das Monster), Mitspieler der _Space Ranger_.

- **Etagen**: Ein Posten trägt seine Etage (`TilePoint.level`), das Ziel des
  Bots liegt auf ihrer Höhe — so läuft die Wache der Galerie über Treppe oder
  Rampe hinauf (`graph.nearest` wählt die Etage nach der Höhe).
- **Sehen** (`shooterRules.canSee`): alle 0,2 s eine Linie über das Zellgitter,
  mit Höhe — Wände decken bis 2,80 m, Möbel bis 1,45 m, Decken und Galerie
  sind Boden, durch den man nicht sieht. Sichtkegel 140°, 38 m weit; wer näher
  als 5 m ist oder schießt (16 m), wird gehört.
- **Zielen**: drehen (300°/s), nach der Reaktionszeit schießen, Treffer mit
  Streuung als Wahrscheinlichkeit (`hitChance`: Entfernung, ob das Ziel
  läuft, Schwierigkeit). Ein Treffer zieht 20 ab; ein Leuchtstrich zeigt den
  Schuss.
- **Laufen**: zum Posten oder dorthin, wo zuletzt ein Gegner war (7 s
  Gedächtnis). Zum Schießen bleiben sie stehen.
- **Schwierigkeit** leicht / normal / schwer im Menü.

## Anzeige und Steuerung

- **Pistole** am Gürtel rechts (wie im Schießstand, [Die Waffe](./waffe-und-kart.md)).
  Kopftreffer zählen vierfach (`npc/npcHit.ts`); Mitspieler trifft man nicht.
- **Tafel am Blick** (Leben, Uhr, Plan, Gegner) an der Kamera, Ebene
  `ScoreHud.LAYER_HUD`; Meldungen über `announce`.
- **Menü → Orbitwerk**: Runde neu, Schwierigkeit, Mitspieler an/aus, Spielstand
  auf 0 : 0, „So wird gespielt". `B`/`Y` (Neustart der Welt) startet die Runde
  neu.
- Brille und Schirm mit der üblichen Steuerung; die Welt hat keine eigene.

## Licht und Bildrate

- **4 Lichter, zur Laufzeit gleich** — das übliche Licht der Welt, etwas
  gedämpft (`lightIntensity` 0,75). Kein Punktlicht je Lampe: Die
  **Lichtleisten** unter den Decken sind ein einziges Mesh aus
  zusammengeführten Kästen mit `MeshBasicMaterial` (`buildLightStrips`), das
  leuchtet, ohne zu beleuchten; von oben geht es aus dem Bild. Die Explosion
  ist ein `blast` ohne Blitz (`flash: 0`), weil der Blitz ein Punktlicht
  dazustellt ([Bildrate](./performance.md), die Falle mit der Lichtzahl).
- **Das All**: die Sternenkugel aus _Haunting_ (`spaceBackdrop.buildStarDome`)
  und ein Planet — eine Kugel mit eingebackenen Farben und ein Dunstschleier,
  beide `MeshBasicMaterial`, Matrizen eingefroren. Zwei Zeichenaufrufe.
- Wände, Böden und Möbel gehen durch die Bündel von
  `placeModel`/`plateField`/`gridBatch`; die Leuchtstriche der Schüsse sind ein
  einziges `LineSegments`.
- **Gemessen** (Desktop, Metal): aus den Augen 25–120 Zeichenaufrufe je nach
  Blick, rund 70–140 k Dreiecke; von oben über die ganze Station rund 450.
  In der Brille noch nicht gemessen.

## Test

`orbitwerkMap.test.ts` (Navigation, [Tests](./tests.md)): jedes Möbel auf
offenem Boden und nicht auf einem Lauf; jedes Lager erreicht jedes Lager,
jeden Posten (den auf der Galerie über die Rampe), jede Legestelle und mehr
als ein Drittel jedes Platzes; jeder Lauf hat die richtige Länge, steht auf
offenem Boden, landet auf Galerie oder Oberem Gang und hat unter dem Absatz
keinen Hallenboden; jedes Schott steht über einem offenen Gang.

## Offen

- **In der Brille nicht gemessen** — die Zahlen oben sind vom Desktop. Von oben
  sind es viele Zeichenaufrufe (die ganze Station auf einmal); aus den Augen
  bleibt es deutlich darunter.
- Die Mitte ist ein **gerader Blick** vom Hangar durch Mittelgang, Halle und
  Brückenschacht bis zur Brücke; Kisten in der Halle unterbrechen ihn nur
  teilweise. Wer das enger will, setzt im Mittelgang oder am Schacht einen
  Knick.
- Die Galerie hat an der Ecke neben dem Rampenkopf (x 26) kein Geländer —
  man kann dort in die Halle springen.
- Der blaue Gitterboden in Schächten und Hangar ist kräftig; ein ruhigerer
  Boden aus dem Regal wäre eine Geschmacksfrage.
- Möbel decken in der Sicht ganz bis 1,45 m, egal wie hoch sie wirklich sind.
- Kein Geld, keine Waffenwahl, kein Netzspiel: Spieler gegen Bots.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `src/worlds/shooter/orbitwerkMap.ts` | Grundriss, Wände, Fenster, Schotts, Läufe, Galerie, Böden, Plätze, Lager, Posten, Möbel |
| `src/worlds/shooter/shooterRules.ts` | Zeiten, Schaden, Sicht, Trefferchance |
| `src/worlds/shooter/ShooterBots.ts` | Sehen, Zielen, Schießen, Laufen der Bots |
| `src/worlds/shooter/OrbitwerkWorld.ts` | Runde, Sprengladung, Decken, Lichtleisten, All, Tafel, Menü |
| `src/worlds/elements/spaceCatalog.ts` | Fass, Werkbank, Waffenregal (neu) |
| `src/worlds/haunting/world3d/spaceBackdrop.ts` | `buildStarDome`, die Sternenkugel |
| `src/worlds/npc/Npc.ts` | `face(yaw)`: ein NPC dreht sich, ohne zu laufen |
