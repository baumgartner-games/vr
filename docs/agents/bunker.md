# Bunker Kobalt

Ein Kapitel des [Projektwissens](../../AGENTS.md). Dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Ein Einsatz-Shooter in einer geheimen Forschungsanlage tief im Berg
(`worlds/shooter/`, Kennung `bunker`, `#bunker`). Gewünscht (Dezember 2026):
_„Könnten wir die golden eye map oder so haben? Ggf mit bots und
Schwierigkeit bei dem Shooter?"_

**Keine Nachbildung.** Grundriss, Namen und Aussehen sind eigen: keine
fremde Karte, keine fremden Namen, keine fremden Texturen. Gleich ist nur
die Art: eine graue Anlage im Stil der Shooter aus den Neunzigern, ein
Einsatz mit Ziel und Rückweg, Wachen, die Streife gehen und Alarm schlagen.

## Die Karte

`bunkerMap.ts`, reine Rechnung ohne three.js, gebaut wie die Karte des
[Orbitwerks](./orbitwerk.md): eine Liste offener Rechtecke auf Etage 0
(`OPEN`), eine zweite auf Etage 1 (`UPPER`), an jeder Kante zwischen offen
und Fels eine Wand aus dem Regal (`prototype-bits/Wall.glb`). Fenster gibt es
keine. 44 × 38 Kacheln, Norden oben. `mapSketch()` druckt: ` ` Fels, `.`
Raum oder Flur, `:` Halle, `=` Galerie und Leitstand (Etage 1), `^` Treppe,
`~` Lüftungskanal, `E` Lastenaufzug, `#` Möbel.

```


  ##.......##                   ...#.....#
  ...........   ==============  .....##...
  .....##.......==============.......##...
  ..............==============............
  ..##...####   ==============  ........##
  .......####   ==============  ..##....##
  #......####   ==::::::::::^^  ..##......
  #......####   ==::####::::^^  ....#.....
  ...........   ==::####::##^^  ##........
   ..           ==::####::##^^  ..........
   .. ........  ==::####::::::        ..
   .. .##.##..  ==::::::::::::        ..
   .....#..#..  ==:#::::::::::        ..
   ...........  ==:::::####:::  ....##..##
   .. .......#  ==:::::####:::............
   ..           ==:::::####:::............
   .............:::::::####:::  ..........
   .............::##::::::::#:  ..###..###
   ..           ::##:::::#::::  ..........
   ..           ::::::::::::::  ..........
   ..                ..         ..........
   ..                ..          ..   ~~
   ..                ..          ..   ~~
   ..                ..          ..   ~~
   ..       ........................  ~~
   ..       ........................  ~~
   ..        ..                       ~~
   ..        ..                       ~~
   ..     .....###                    ~~
   EEEE#  ...#....                    ~~
   EEEEE  ..##....                    ~~
   EEEEE....#.....~~~~~~~~~~~~~~~~~~~~~~
   EEEEE..........~~~~~~~~~~~~~~~~~~~~~~
   #EEEE  #......#


```

- **Lastenaufzug** im Südwesten: Start und Ziel. Daneben die **Wachstube**
  mit Spinden, Tisch und Waffenständer.
- **Die langen Flure**: Westkorridor (vom Aufzug nach Norden zum Labor),
  Südkorridor (von der Wachstube nach Osten zum Serverflur), Nordkorridor
  (Labor bis Lager), Querflur (Westkorridor in die Halle).
- **Labor** und **Büro** im Westen, **Lager** und **Serverraum** im Osten.
  Im Serverraum steht der **Hauptrechner** (`s-ziel`, `OBJECTIVE`).
- **Die Tankhalle** in der Mitte ist zwei Etagen hoch, mit zwei großen Tanks.
  Eine **Treppe** an der Ostwand führt in den **Leitstand** über dem
  Nordkorridor, der offen auf die Halle schaut. Von dort geht die **Galerie**
  an der Westwand entlang. Geländer an der Hallenkante (`RAILS`), eine Wange
  an der offenen Seite der Treppe.
- **Der Lüftungskanal** (blauer Gitterboden) ist der Schleichweg: hinter der
  Wachstube nach Osten, dann nach Norden, hinein in den Serverraum. Tore und
  Gitterluken (`ARCHES`, `Wall_Doorway_Wide`) an den Übergängen.
- **Decken** überall, leicht selbstleuchtend (`BunkerWorld.solidMaterial`),
  darunter Neonröhren in einem Netz ohne Licht (`buildLightStrips`).

## Der Einsatz

`BunkerWorld.ts`.

1. **Einstieg** (3 s): im Lastenaufzug, die Wachen gehen schon Streife.
2. **Hinein**: zum Serverraum, über die Flure, durch die Halle oder durch
   den Kanal.
3. **Daten ziehen**: am Hauptrechner `A` (am Schirm `E`), vier Sekunden
   in 2,2 m Nähe bleiben. Das Piepen holt Wachen im Umkreis von 14 m.
4. **Hinaus**: mit den Daten zurück in den Lastenaufzug. Wer fällt, fängt
   nach 8 s von vorn an. Das Menü zählt geschafft, gescheitert und die
   Bestzeit.

## Die Wachen

`ShooterBots.ts`, dieselben Bots wie im Orbitwerk, mit drei Dingen mehr, die
dort nicht eingeschaltet sind:

- **Streife** (`setPatrol`): Punkte der Reihe nach ablaufen, an jedem kurz
  stehen und sich umsehen (`GUARD_ROUTES`, der erste Punkt ist der Start).
  Zwei Wachen gehen oben (Leitstand, Galerie).
- **Alarm und Verfolgen**: Sieht eine Wache den Spieler, gibt es Alarm
  (Sirene, Tafel), und jede Wache im Umkreis von 22 m bekommt seine Stelle als
  `lastSeen` und läuft hin. Ein Schuss des Spielers holt die im Umkreis von
  12 m.
- **Deckung** (`underFire`, `BotHost.cover`): Getroffen oder knapp verfehlt
  (1,4 m an der Brust vorbei), geht eine Wache mit der Wahrscheinlichkeit der
  Stufe zur nächsten Kachel im Umkreis von 6 m, von der aus der Schütze sie in
  Hockhöhe nicht sieht (`BunkerWorld.findCover`, über `canSee`). Dort bleibt
  sie 1,6 bis 3 s, schießt nicht, und kommt danach heraus, um nachzusehen.
  Danach 3 s Pause, bevor sie wieder in Deckung darf.

## Schwierigkeit

`shooterRules.SKILLS`, Menü → Bunker → _Schwierigkeit_ (gilt ab dem nächsten
Einsatz):

| Stufe | Wachen | Leben | Zielen | Reaktion | Takt | Schaden | Deckung |
| --- | --- | --- | --- | --- | --- | --- | --- |
| leicht | 6 | 60 | 0,6 | 1,0 s | 1,2 s | 20 | 25 % |
| normal | 9 | 100 | 1,0 | 0,65 s | 0,9 s | 20 | 50 % |
| schwer | 12 | 130 | 1,3 | 0,35 s | 0,7 s | 20 | 70 % |
| Elite | 14 | 160 | 1,5 | 0,25 s | 0,55 s | 25 | 85 % |

Das Orbitwerk liest daraus nur Zielen, Reaktion, Takt und Schaden der drei
alten Stufen, und die sind unverändert.

## Test

`bunkerMap.test.ts` (Navigation, [Tests](./tests.md)): jedes Möbel auf
offenem Boden, keines auf einem anderen oder auf der Treppe. Vom Aufzug aus
erreichbar: das Ziel, jeder Punkt jeder Streife (oben über den Fuß der
Treppe) und überhaupt jede offene Kachel. Die Treppe endet im Leitstand,
ohne Hallenboden unter dem Absatz. Jedes Tor steht über offenem Gang.

## Offen

- **In der Brille nicht gemessen.**
- Keine Schutzweste, keine Munition, keine zweite Waffe: Pistole gegen alle.
- Wachen auf Galerie und Leitstand suchen keine Deckung (`findCover` sucht
  nur auf Etage 0).
- Der Lüftungskanal ist zwei Kacheln breit und so hoch wie ein Flur, kein
  Kriechgang.
- Kein Netzspiel.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `src/worlds/shooter/bunkerMap.ts` | Grundriss, Wände, Tore, Treppe, Galerie, Leitstand, Böden, Ziel, Ausgang, Streifen, Möbel |
| `src/worlds/shooter/BunkerWorld.ts` | Einsatz, Alarm, Deckungssuche, Tafel, Menü, Neonröhren |
| `src/worlds/shooter/ShooterBots.ts` | Streife, Deckung, Verfolgen (mit dem Orbitwerk geteilt) |
| `src/worlds/shooter/shooterRules.ts` | Schwierigkeitsstufen |
