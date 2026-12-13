# Wüstenhof

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Ein taktischer Shooter in einer kleinen Wüstenstadt (`worlds/shooter/`,
Kennung `wuestenhof`, `#wuestenhof`). Gewünscht (Dezember 2026): _„Ich würde
gerne zudem ein shooting spiel haben wollen wie bei de dust 2"_, und genauer:
die typischen Merkmale klassischer Bomben-Karten — ein langer Gang mit weiter
Sicht zu A, ein erhöhter Steg über der Mitte zu A, Stollen zu B, eine Mitte mit
Tor, Doppeltüren, Treppen, Kistenstapel als Deckung, Lager an
gegenüberliegenden Enden.

**Keine Nachbildung.** Grundriss, Namen und Aussehen sind eigen: kein fremdes
Layout, keine fremden Callouts, keine Logos. Gleich sind nur das Genre und der
Spielfluss.

**Ersetzt die alte Dust-Welt.** Es gab einmal `src/worlds/dust/` aus selbst
gebauten Klötzen; sie ist mit Commit `c5a86ad5` („Ganze Welten gelöscht")
gegangen, und die Wüstenfahrt in Godot (#442) ebenso. Wüstenhof ist der
Nachfolger, nicht eine zweite Karte daneben.

## Die Karte

`wuestenhofMap.ts`, reine Rechnung ohne three.js. 44 × 40 Kacheln, Norden oben
(−z). `#` Haus, `.` Gasse, `V`/`T` Lager der Verteidiger und Angreifer,
`A`/`B` die Flächen, auf denen gelegt werden darf, `=` der Steg (Etage 1),
`^` Treppe, `~` überdachter Stollen (`mapSketch()` druckt genau das):

```
############################################
##################VVVVVVVV##################
###...............VVVVVVVV...............###
###.AAAAAAAA......VVVVVVVV.....BBBBBBBBB.###
###.AAAAAAAA..####VVVVVVVV####.BBBBBBBBB.###
###.AAAAAAAA..####VVVVVVVV####.BBBBBBBBB.###
###.AAAAAAAA..#########..#####.BBBBBBBBB.###
###.AAAAAAAA..#########..#####.BBBBBBBBB.###
###.AAAAAAAA^^#########..#####.BBBBBBBBB.###
###.AAAAAAAA^^#########..#####.BBBBBBBBB.###
###.........^^#########..#####...........###
###.........^^#########..#####...........###
#####.....##======^^^^....######..##########
#####.....##======^^^^....######..##########
#####.............................##########
#####.............................##########
#####.....########........######..##########
######..##########........####~~~~~~########
######..##########........####~~~~~~########
######..#############..###########..########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..~~~~~~~~~~~~~########
######..#############..~~~~~~~~~~~~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########~~########
######..#############..###########..########
######...........TTTTTTTTTT..........#######
######...........TTTTTTTTTT..........#######
#################TTTTTTTTTT#################
#################TTTTTTTTTT#################
#################TTTTTTTTTT#################
############################################
```

- **Die Karte ist eine Liste offener Rechtecke** (`OPEN`). Was nicht offen ist,
  ist Haus; an jeder Kante dazwischen steht eine Putzwand aus dem Regal
  (`mapWalls` → `shelfWalls.wallRun`, `restaurant-bits/wall.glb`). Einen Weg
  verlegen heißt: ein Rechteck verschieben.
- **Der lange Gang** nach A im Westen: 15 Kacheln gerade, von der Weststraße bis
  in den Vorhof A, darin eine Doppeltür (`Wall_Doorway_Wide`).
- **Die Mitte**: vom Angreifer-Lager die Mittelgasse hinauf, durch zwei Tore
  auf den Torplatz. Von dort die **Treppe** (zwei breit, vier Stufen à 0,70 m)
  hinauf auf den **Steg** (`DECK`, Etage 1 auf 2,80 m, Holzdielen), der über
  den Häusern nach Westen führt und auf der anderen Seite mit einer zweiten
  Treppe auf Platz A hinunter. Das Geländer (`RAILS`) steht im Norden und
  Westen; nach Süden fällt der Steg in den Weg „Unterm Steg" ab — man darf
  hinunterspringen.
- **Die Stollen** nach B im Osten: von der Oststraße durch einen Bogen in
  einen schmalen Gang, über dem ein Dach (`ROOFS`, Boden auf Etage 1 ohne
  Zugang) liegt; ein Abzweig führt zur Mittelgasse. Über den Oberen Stollen
  und den Bogen „Eingang B" kommt man auf den Platz.
- **Querverbindungen**: „Unterm Steg" und der Färbergang verbinden Vorhof A,
  Torplatz und den Eingang B — der Weg, auf dem die Verteidiger umstellen.
- **Deckung** aus dem Katalog der Spielelemente (`SPOTS`): Kistenstapel,
  Lagerkisten und Fässer der Taverne, Kakteen, Felsen, an jedem Platz eine
  Fahne (rot A, blau B).
- **Böden** (`plateAt`): Steinplatten auf Plätzen und in Lagern, Erde in den
  Gassen, Dielen auf dem Steg, dunkle Erde in den Häusern.

## Eine Runde

`WuestenhofWorld.ts`, die Zahlen in `shooterRules.ts`.

1. **Aufstellen** (4 s): alle im Lager. Die Runde würfelt einen Plan (A oder
   B), dorthin laufen die beiden Mitspieler.
2. **Kampf** (1:55): Die fünf Verteidiger beziehen ihre Posten — zwei je
   Platz, einer am Torplatz. Wo ein Angreifer gesehen wird, rückt einer aus
   der Mitte und einer vom anderen Platz nach (einmal je Platz und Runde).
3. **Bombe legen**: Auf einem Platz macht `A` (am Schirm `E`) drei Sekunden
   lang die Bombe scharf — wer den Platz verlässt, fängt von vorn an. Solange
   man auf einem Platz steht, gehört `A` dem Legen statt dem Springen.
4. **Bombe liegt** (35 s, piept schneller): Alle Verteidiger laufen hin; wer
   fünf Sekunden ungestört daneben steht, entschärft.
5. **Entschieden**: Angreifer gewinnen mit dem Knall (6 m Radius) oder wenn
   alle Verteidiger liegen. Verteidiger gewinnen, wenn der Spieler fällt, die
   Zeit ohne Bombe abläuft oder entschärft ist. Nach 5 s die nächste Runde.

## Die Bots

`ShooterBots.ts`. Figuren aus dem Regal mit dem Pfadfinder der NPCs
(`npc/NpcDirector`, Hirn `errand`): Verteidiger der _Marksman_, Mitspieler der
_ToySoldier_.

- **Sehen** (`shooterRules.canSee`): alle 0,2 s eine Linie über das Zellgitter,
  mit Höhe — Wände decken bis 2,80 m, Kisten bis 1,45 m, der Steg und die
  Stollendächer sind Boden, durch den man nicht sieht. Vom Steg sieht man also
  über Kisten hinweg, aus der Gasse nicht über die Häuser. Sichtkegel 140°,
  38 m weit; wer näher als 5 m ist oder schießt (16 m), wird gehört.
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
- **Menü → Wüstenhof**: Runde neu, Schwierigkeit, Mitspieler an/aus, Spielstand
  auf 0 : 0, „So wird gespielt". `B`/`Y` (Neustart der Welt) startet die Runde
  neu.
- Brille und Schirm mit der üblichen Steuerung; die Welt hat keine eigene.

## Licht und Bildrate

Ein Himmel und das übliche Licht der Welt (4 Lichter, zur Laufzeit gleich):
Die Explosion ist ein `blast` ohne Blitz (`flash: 0`), weil der Blitz ein
Punktlicht dazustellt. Wände und Böden gehen durch die Bündel von
`placeModel`/`plateField`; die Leuchtstriche sind ein einziges
`LineSegments` für alle Schüsse.

## Test

`wuestenhofMap.test.ts` (Navigation, [Tests](./tests.md)): jedes Möbel auf
offenem Boden und nicht auf einer Treppe, jedes Lager erreicht jedes Lager,
jeden Posten und jeden Platz, jede Treppe landet auf dem Steg, jeder Bogen
steht über einer offenen Gasse.

## Offen

- Die Häuser haben **kein Dach**: Vom Steg sieht man in leere Hausflächen. Ein
  Dach auf Etage 1 würde an den Steg grenzen, und man liefe über die ganze
  Stadt.
- Bots gehen nicht auf den Steg (Posten und Ziele liegen unten); der Spieler
  schon. Die Sicht rechnet beide Etagen.
- Nur der Spieler legt die Bombe; fällt er, ist die Runde verloren, auch wenn
  Mitspieler leben.
- Kisten decken in der Sicht ganz bis 1,45 m, egal wie hoch sie wirklich sind.
- Kein Geld, keine Waffenwahl, kein Netzspiel: Spieler gegen Bots.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `src/worlds/shooter/wuestenhofMap.ts` | Grundriss, Wände, Treppen, Steg, Plätze, Lager, Posten, Möbel |
| `src/worlds/shooter/shooterRules.ts` | Zeiten, Schaden, Sicht, Trefferchance |
| `src/worlds/shooter/ShooterBots.ts` | Sehen, Zielen, Schießen, Laufen der Bots |
| `src/worlds/shooter/WuestenhofWorld.ts` | Runde, Bombe, Tafel, Menü |
| `src/worlds/npc/Npc.ts` | `face(yaw)`: ein NPC dreht sich, ohne zu laufen |
