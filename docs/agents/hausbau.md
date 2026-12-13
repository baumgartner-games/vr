# Hausbau

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Die dritte Welt im Ordner _Test_ (`worlds/house/`, Kennung `hausbau`,
`#hausbau`). Gewünscht (September 2026): _„Ich würde gerne eine weitere Test
Welt haben: Hausbau, in der wir genau die Wände und co aufbauen und anpassen
können. In der Welt können vorratskisten von den Tapeten sein, sodass man
unendlich viele davon hat."_

## Was darin steht

- **Ein kleines Haus** aus den Wänden des Katalogs (`housePlan.houseWalls`):
  10 × 6 Kacheln, zwei Zimmer (Wohnzimmer im Westen, Küche im Osten), dazwischen
  die schmale Innentür, im Süden die breite Haustür, im Norden zwei
  Fensterwände. Alles Regalwände auf den Fugen, hingestellt wie aus der Hand
  (`placeModel`) — neue zieht man im _Baukasten_ wie in _Die Sims_
  ([Bauen](./bauen.md#wand-ziehen-wie-in-die-sims)).
- **Sechs Tapetenkisten** vor der Haustür (`HOUSE_SPOTS`,
  `elementCatalog.WALLPAPER_CRATES`): Backstein, Putz weiß, Tapete beige,
  Tapete grün gestreift, Holzvertäfelung, Fliesen blau. Eine Kiste ist eine
  Station der Art `crate` und wird nie leer; wer mit derselben Tapete davor
  steht, legt sie zurück. Darin liegt die Bahn **mit dem Muster ihrer
  Tapete** (`ElementPart.wallpaper`, `wallpaperSkin.paintWallpaper`: flache
  Texturkoordinaten über die langen Seiten, die Bahn aus dem Regal zeigt
  sonst nur einen Fleck ihres Farbatlas) — auf 80 cm gebracht
  (`ElementPart.fit`), denn die Bahn aus dem Regal ist 1,6 m lang und lag
  über die Kiste hinaus. Im Katalog nimmt man eine Tapeten- oder Bodenkiste
  über die Kiste oben links auf der Kachel des Belags (`MenuEntry.markRun`).
- **Sechs Bodenkisten** rechts daneben (`elementCatalog.FLOORING_CRATES`,
  `house/flooring.ts`): Prototyp-Boden, Küchenfliesen, Küchenfliesen B,
  Dielen Gastraum, Dielen dunkel, Steinplatten — darin die Platte selbst,
  80 cm breit, damit der Rand der Kiste zu sehen bleibt, und alle **bündig**
  3 cm unter dem Rand (`ElementPart.flush`): Die Platten sind verschieden
  dick, gelegt sieht man davon aber nur die Oberseite.
- **Die Treppenkiste** ganz rechts (`elementCatalog.STAIR_CRATE`).
- **Das Tor zurück** in die Sandbox, links vorn.

`HausbauWorld` erbt vom [Test Restaurant](./testrestaurant.md): Kisten,
Stationen und das Getragene in der Hand sind dieselben. Die Tapeten sind
deshalb Dinge der Küche (`KitchenItem` `wallpaper-*`), die keine Regel der
Küche annimmt, und ihr Bild ist ein Banner aus dem Verlies
(`itemModels.ITEM_MODELS`, klein: `dishView.ITEM_SCALE`).

## Tapezieren wie in _PlateUp!_

Gewünscht: _„Wenn ich dann in einem Raum bin, und das Item in der Hand halte
der Tapete werden alle Wände die es betrifft gehighlithed, mit interagieren
wird dann die Tapete angewandt und das Item in der Hand aufgebraucht."_

1. **Nehmen**: aus der Kiste (`A`, am Schirm `E`) — oder aus dem **Katalog**,
   Ordner _Wände_, die ersten sechs Kacheln (_In die Hand_,
   `PortalWorld.catalogItem`/`takeCatalogItem`, `FurnitureFolder.items`). Das
   ist der Weg mit dem **Kran** im _Baukasten_: _„Beim Kran Modus können wir
   das gleiche Prinzip anwenden, also einfach über den Katalog."_
2. **Zeigen**: Je Bild sucht die Welt den Raum in Blickrichtung
   (`roomTrace.traceRoom`, siehe unten). Die Seiten, die die Tapete bekäme,
   zeigen sie schon als **Vorschau** und leuchten dazu (`wallpaperSkin.glow`).
3. **Kleben**: `A` (am Schirm `E` oder Klick) — alle diese Seiten bekommen die
   Tapete, und die in der Hand ist aufgebraucht. Eine Kiste oder Station vor
   einem geht vor (`PortalWorld.hasUsePick`); geprüft wird **vor**
   `super.update`, damit der Kran den Druck nicht als Anheben liest.

**Was ein Raum ist** (`house/roomTrace.ts`), wörtlich nach dem Wunsch: _„in
Blickrichtung des Spielers auf erste Wand treffen, dann in beide Richtungen
der Wand weiter gehen, bis die Wände sich wieder treffen (Türen und Fenster
sind in dem Sinne auch Wände). Wenn eine Wand keinen Nachbar hat, dann wird
nicht auf die Rückseite gesprungen."_

- Die Wände sind Strecken zwischen Ecken des Gitters, zerlegt in Einheiten je
  Kachel — so ist die Mitte einer zwei Kacheln langen Wand eine Ecke, an die
  eine andere stoßen kann. `PortalWorld.standingWalls` liefert sie aus den
  stehenden Regalwänden, gerade und unter 45°.
- An jeder Ecke geht es in die Wand, die am weitesten **zum Raum hin**
  abbiegt. Draußen weiterlaufende Wände bleiben so draußen, und ein Stummel
  im Raum wird von beiden Seiten genommen.
- Schließt sich der Kreis, ist der Raum fertig; eine Wand ohne Nachbarn beendet
  diese Richtung.

## Bodenbeläge

Gewünscht: _„Ich will nun auch noch neben Tapeten vorratskisten für Boden
Beläge haben wollen für Räume. Z.B. den Küchen Boden oder prototype floor oder
für Gäste. Gleiches Prinzip."_

- **Dasselbe Prinzip wie die Tapete**: aus der Kiste oder aus dem Katalog
  (Ordner _Böden_, `FurnitureFolder.items`) in die Hand (`KitchenItem`
  `floor-*`), im Raum leuchten die Kacheln, `A` legt den Belag, und der in
  der Hand ist aufgebraucht.
- **Keine Ausnahme von der Regel**: Die Beläge sind die Platten aus dem Regal,
  die die Welten ohnehin legen. Gelegt wird über `GridWorld.floorPlate` — die
  Welt merkt sich je Kachel die Platte (`HausbauWorld.floors`, sonst der
  Prototyp-Boden) und baut den Boden neu (`GridWorld.rebuildFloor`, derselbe
  Weg wie nach jedem Umbau).
- **Welche Kacheln zum Raum gehören** (`roomTrace.roomTiles`): von der Kachel
  unter dem Spieler über jede Kante ohne Wand. Türen und Fenster sind auch
  hier Wände, der Boden bleibt also im Zimmer. Eine Kachel mit einer Wand unter
  45° gehört dazu, darüber hinaus geht es nicht. Mehr als 400 Kacheln sind kein
  Raum (`ROOM_TILES_MAX`).
- **Auch ohne Wände und auch, wo noch kein Boden liegt**
  (`flooring.flooringAim`, `HausbauWorld.flooringAhead`) — gemeldet: _„Ich will
  den Boden legen können, auch wenn noch keine Wände gesetzt sind. Wenn ich
  erst eine Treppe setze und dann die Wände, fehlt mir der floor."_ Eine Treppe
  im Freien legt oben nur ihren Stand; die Wände, die man danach zieht, machen
  keinen Boden. Deshalb legt der Belag im Raum auch auf Kacheln, auf denen der
  Etage noch keiner liegt (`GridPlan.floor`), und ohne Raum leuchtet die
  **Kachel vor einem** (in Blickrichtung auf ein Viertel gerundet, wie der Fuß
  der Treppe). `A` legt sie, und der Belag **bleibt in der Hand** — Kachel für
  Kachel, sonst ginge es oben nach jeder die Treppe hinunter zur Kiste. Im Raum
  ist er wie bisher aufgebraucht. Nicht belegt werden leerer Boden über einer
  Treppe und, auf der untersten Etage, alles jenseits des Grundstücks.
- **Unter einer Wand unter 45° nur die eine Hälfte** (September 2026) —
  gemeldet: _„beim setzen des boden gibt es bei diagonalen wänden noch ein
  problem. In der welt haunting haben wir das gelöst, dass auch nur diagonale
  bodenteile eingefärbt werden können."_ Vorher lag der Belag auf der ganzen
  Schrägkachel und schaute auf der anderen Seite der Wand heraus. Jetzt
  bekommt eine Kachel, durch die eine Wand unter 45° geht
  (`roomTrace.slantedTiles`), im Raum nur die Hälfte, an deren Kanten der Raum
  liegt, ohne Raum die Hälfte zum Spieler hin (`flooring.halveSlanted`). Die
  andere Hälfte behält ihren Belag. Gezeichnet wird die **Platte aus dem
  Regal, diagonal geschnitten** (`shared/plateCut.cutPlate`, an der Geometrie,
  nicht mit einer Schnittebene), drei Millimeter über der ganzen darunter
  (`GridWorld.halfPlates`, `HALF_PLATE_LIFT`; je Datei, Etage und Ecke ein
  Bündel, `PlateFloor` mit `cut`). Gemerkt in `HausbauWorld.halves`; legt man
  danach den Raum jenseits der Wand, bekommt die ganze Platte darunter dessen
  Belag. Anders als in Haunting (`GridPlan.halfFloor`) bleibt keine Hälfte
  leer — draußen liegt ja Boden.
  **Die Vorschau zeigt dasselbe** (gemeldet: _„auch bitte bei der vorschau
  korrekt anpassen"_): Eine halbe Kachel leuchtet als Dreieck
  (`GridTile.empty`, `PlaceGrid.show` → `triangleGeometry`).
- **Das Leuchten** ist das Gitter des Bauens (`portal/placeGrid.ts`) über den
  Kacheln des Raums.

## Treppen und Etagen

Gewünscht: _„Eine Treppe ist 2xL lang, wobei ich bei l glaube es es 6 sind
(siehe Test Navigation Welt oder sandbox) also eigentlich 8, damit ich bei der
Ebene darüber auf einem normalen Feld stehen kann. Die Treppe belegt aber nur 2
weniger, also da wo die Treppen Elemente stehen kann man nicht gehen, das
letzte 2x2 Feld ist der Stand der oberen Etage. Wenn ich eine Treppe platziere
kann ich auf die obere Etage eines Haus, auch wenn ich das Dach aus vr/First
Person und von oben nicht sehe, die oberen Ebenen, wenn ich im Haus bin. Von
außen sehe ich dann die Ebene des Hauses komplett. Ich kann damit beliebig viele
Ebene anlegen durch eine 2x8 Treppe."_

- **Gezählt in Zellen** (eine Kachel = 2 × 2): 2 × 8 Zellen sind eine Kachel
  breit und vier lang (`stairPlan.STAIR_TILES`). Drei Kacheln Stufen
  (`STAIR_STEPS`, 0,93 m je Kachel bei 2,8 m Etagenhöhe), die vierte ist der
  Stand oben — Boden der Etage darüber. Die Stufen sperrt der Plan von der Seite
  wie jede Treppe (`planeMove.flightSides`): hinauf nur von unten. Ebenso
  ihren Kopf von hinten — unter die Stufen läuft man auf der Etage darunter
  nicht ([Zellgitter](zellgitter.md)).
- **Nehmen** wie Tapete und Boden: aus der Treppenkiste oder dem Katalog
  (Ordner _Treppen_, Item `stair`). In der Hand liegt sie **mit Süden zu
  einem** — der Fuß bei einem, sie steigt von einem weg, wie sie hingestellt
  wird. Das ist die Vorgabe für alles Getragene (ungedreht, +z zur Figur);
  nur wessen Modell anders gezeichnet ist, steht in `dishView.ITEM_YAW` — die
  Treppe steigt im Modell nach −x und bekommt −90°.
- **Zeigen**: Die vier Kacheln vor einem, in Blickrichtung auf ein Viertel
  gerundet (`stairTiles`, `stairDir`), leuchten **grün**, wenn alle Boden sind
  und keine Treppe tragen, sonst **rot** (`PlaceGrid.tint`). Steht man in
  einem Zimmer, müssen sie darin liegen (`stairFits`). **Einen Raum braucht
  sie nicht** — gewünscht: _„Ich würde Treppen gerne setzen wollen, auch ohne
  einen Raum dafür haben zu müssen. Die sollen nur dafür da sein um die Ebenen
  zu wechseln."_
- **In der Brille zählt `A`/`X` der Hand, die sie trägt**
  (`HausbauWorld.carryingHandPressed`, `usePressed`, September 2026 —
  gemeldet: _„das ablegen einer treppe geht da nicht mit A"_). Über
  `rig.takeUse` kam nur das `A` der rechten Hand an, ein Bild verspätet und
  nur ohne Kiste oder Station vor dem Kopf; der Trigger legte sie derweil in
  eine Station, statt sie zu bauen. Dasselbe gilt für Tapete und Boden.
- **Stellen** (`A`, `HausbauWorld.placeStair`):
  - Gibt es die Etage darüber noch nicht, kommt sie dazu, eine Etagenhöhe
    (`STOREY`, 2,8 m) höher (`graph.levels`). Eine Treppe oben legt die nächste
    an — so viele, wie man will.
  - Ihr Boden liegt über dem **ganzen Haus** (`houseTiles`): dem Zimmer der
    Treppe und jedem, in das man durch eine Tür kommt, solange es geschlossen
    ist. Die Haustür führt ins Freie, und das Freie ist kein Zimmer.
  - Steht sie nicht in einem Zimmer (im Freien, oben ohne Wände), kommt auf
    der Etage darüber nur ihr Stand dazu.
  - **Wände danach ziehen reicht auch** — gemeldet: _„Wenn ich erst eine
    Treppe setze und dann die Wände, fehlt mir der floor."_ Das erledigt
    inzwischen die Decke (unten): Schließen die Wände einen Raum um die
    Treppe, liegt über ihm der Boden der Etage darüber. Was schon liegt,
    bleibt; das Loch bleibt leer.
  - Die Treppe baut der Plan (`GridPlan.stairs`, drei Kacheln): Stufen, das
    Loch darüber und die Verbindung für die Wege.
  - **Das Loch ist leerer Boden** (`GridPlan.setEmpty`, `emptyAt`,
    `fillEmpty`). Gemeldet: Zwei Treppen, und das Loch der ersten war zu —
    die zweite legte den Boden über dem Haus noch einmal. Gewünscht: _„Wenn
    ich eine Treppe platziere soll in der Ebene darüber über der Treppe die
    „empty" floor Teile gesetzt werden als Boden (und die werden auch erstmal
    nicht überschrieben wenn ich neuen Boden lege)."_ `GridPlan.floor` lässt
    leeren Boden liegen und merkt sich nur, was dort gelegt würde; der Boden
    von vorher bleibt als Auskunft, zählt aber für Wege und Stehen nicht, bis
    `fillEmpty` ihn zurücklegt (für das Abbauen einer Treppe). Ein Bodenbelag
    lässt leeren Boden ebenso aus und behält dort den alten.
  - **Unter der Treppe bleibt der Boden** (`editor/levelBuild.planSolids`):
    Die Platte einer Stufenkachel lag auf der Höhe ihres Fußes, unter der
    zweiten und dritten Kachel also in der Luft, und darunter war es dunkel.
    Jetzt liegt sie auf der Etage.
- **Im Haus sieht man die Etage darüber nicht**, draußen das ganze Haus:
  - Von oben schneidet die Kamera (`TopDownCamera`, `core/cutaway.ts`) — die
    Welt meldet draußen die oberste Etage als die, auf der man steht
    (`HausbauWorld.viewLevel`), dann ist nichts darüber.
  - **Außer man steht hinter dem Haus** (`house/roofSight.ts`,
    `HausbauWorld.roofHides`): Kreuzt ein Strahl aus der Figur (Beine, Kopf)
    zur Kamera die Bodenhöhe einer höheren Etage über einer ihrer Kacheln,
    schneidet die Welt draußen wie drinnen. Gewünscht: _„wenn ich hinter einem
    Haus stehe, sollte so viel unsichtbar oder abgeschnitten werden, dass man
    sieht, wo ich bin"_. Die Wand davor nimmt _Grafik → Wände vorn_ weg
    (`wallGhost.wallsCovering`).
  - Im _Baukasten_ wählt man die Etage an der Ebenen-Leiste rechts
    (`grid/levelBar.ts`, [Bauen](bauen.md#ebenen-wie-in-die-sims)); dann gilt
    sie und nicht drinnen/draußen, und _⌂ Außen_ zeigt das ganze Haus.
  - Aus den Augen und in der Brille schneidet die Welt selbst (`cutAbove`),
    solange über der eigenen Kachel die Etage darüber Boden hat
    (`underRoof`).
  - Wände und Möbel oben tragen ihre Etage (`userData.level`,
    `GridWorld.markModelLevels`), Wände stehen für sich (`looseWalls`,
    `markWallLevels`), damit sie mit ihr verschwinden.
- Tapete und Boden gelten auf der Etage, auf der man steht (`wallsOn`, der
  Belag je Kachel **und** Etage).
- **Wände gehören der Etage, auf der man steht** — gemeldet nach dem ersten
  Obergeschoss: _„Wände werden immer auf der Etage gesetzt wo wir uns
  befinden"_ und _„einfach so tun, als wenn wir in der Luft bauen könnten"_.
  Gezogene Wände stehen deshalb **fest** auf dem Boden der Etage
  (`PortalWorld.buildFloorY`, in der Gitterwelt die Höhe von `rigLevel`, auch
  mitten auf der Treppe) und fallen nicht mehr: Vorher fielen sie über dem
  Loch der Treppe auf die Stufen (`y` 4,16 statt 4,2 in der Liste). Und eine
  Wand oben ersetzt nicht mehr die darunter auf derselben Fuge
  (`wallsUnder`, `WALL_STOREY_GAP`).
- **Seitlich von der Treppe** (`GridPlan.stepOffFlight`,
  `PhysicsLocomotion.walkDrop`): Aus der Mitte des Laufs fällt man nach dem
  Gitter auf die Etage der Treppe — vorher steckte die Kapsel mit dem Kopf im
  Boden der Etage darüber fest (`stuckAtStep`). Von der **letzten** Kachel
  Stufen geht es nach beiden Seiten auf die Etage darüber
  (`physics/stairStepOff.test.ts`).
- **Der Kopf des Laufs gehört der Etage darüber** (`planeMove.cellPlaneWalls`)
  — gemeldet: _„bei der unteren treppe komme ich leider nicht auf das dach.
  Bei der oberen treppe klappt das korrekt."_ Stand der Stand auf der Decke
  eines Raums, lag die Wand des Raums (Etage 0) genau auf der Kante zwischen
  oberster Stufe und Stand, und die Ebene hielt einen dort fest. Auf dieser
  Kante zählt jetzt nur eine Wand der Etage darüber; von unten hält weiter der
  Kopf des Laufs als Einbahnwand.

## Die Decke über jedem Raum

Gewünscht (September 2026): _„wenn ich einen raum schließe soll direkt die
decke drauf gesetzt werden (wie wenn ich eine treppe setze). Ich weiß nicht wie
ich damit umgehen soll, wenn ich einen raum aufbreche, was dann mit den oberen
stockwerken passiert"_

- **Schließen** (`house/ceiling.ts`, `HausbauWorld.coverRooms`): Sobald sich
  die Wände ändern, sucht die Welt auf jeder Etage alle geschlossenen Räume
  (`roomTrace.closedRooms`, von den Kacheln an den Wänden aus,
  `wallSideTiles`) und legt über jeden den Boden der Etage darüber. Fehlt die
  Etage, kommt sie dazu wie bei der Treppe (`STOREY`). Das Haus der Welt hat
  darum von Anfang an eine Etage 1 über beiden Zimmern. Was dort schon liegt,
  bleibt; neu gelegter Boden merkt sich als **Decke** (`HausbauWorld.ceiling`).
- **Aufbrechen**: Die Decke geht mit dem Raum (`GridPlan.unfloor`) — aber nur,
  wo oben nichts auf ihr steht. Sie hält: eine Wand an ihrer Kante, ein
  geschlossener Raum oben, ein Bodenbelag, ein Baustein oder Einbau des
  Plans (`blocksOn`, `fixturesOn`), eine
  Treppe, der Stand einer Treppe (`landings`) und das Loch über einer. Dann
  bleibt die Kachel als Boden (wie ein Balkon), und **das Stockwerk darüber
  ändert sich nicht** — es stürzt nicht ein, weil unten eine Wand fehlt. Wird
  oben später abgeräumt und der Raum ist noch offen, geht die Decke beim
  nächsten Umbau der Wände.
- **Über einer Wand unter 45° liegt die Decke nur halb** (`ceiling.ceilingCuts`,
  `GridWorld.plateCut`) — gemeldet im Oktober 2026: _„dass die ebenen der
  boden der ebene darüber bei einem hausbau rechteckig sind, statt wie
  eigentlich gewünscht halbiert (dreiecke)"_. Die Platte der Kachel verliert
  das Dreieck jenseits der Schräge (dieselbe Hälfte wie beim Belag,
  `flooring.halveSlanted`) und deckt ihren Quader wie jede Platte. Ganz bleibt
  sie, wenn auf beiden Seiten ein Raum liegt, und **oben gilt, was oben
  steht**: Gehört die Kachel dort zu einem geschlossenen Raum, zählt dessen
  Teilung; stößt eine Wand an sie oder liegt ein Belag darauf, ist sie ganz.
  Nur Bild — Gehen und Zellgitter bleiben, wie beim halben Boden des Plans.
- **Ein Zaun schließt keinen Raum** (Oktober 2026, `isFenceModel`): Die
  Zäune und Tore aus _Halloween_ stehen auf der Fuge und sperren wie Wände,
  zählen für die Decke aber nicht (`coverRooms` filtert sie heraus, bevor
  `ceilingChange` die Räume sucht). Gewünscht: _„Ich brauche nur bei denen
  wenn die einen raum umschließen keine Decke automatisch."_ Ein Raum aus
  Wand und Zaun gemischt ist damit offen.
- **Selbst gelegter Boden ist nie Decke**: der Stand einer Treppe im Freien,
  ein Belag Kachel für Kachel. Er geht nie von allein.
- Die Etagen selbst bleiben, auch wenn keine Kachel mehr darauf liegt.
- **Wände abreißen** geht über den Katalog: _Haus_ → _Wand abreißen_ (die
  Wand mit dem Verbotszeichen) zieht eine Linie wie eine Wand und nimmt die
  Wände darauf weg ([Bauen](./bauen.md#wand-ziehen-wie-in-die-sims)). Ein so
  aufgebrochener Raum verliert seine Decke wie oben.

## Die Tapete auf der Wand

**Die Ausnahme von „nur Modelle aus dem Regal"** ist ausdrücklich gewünscht:
Das Regal hat keine Backsteinfläche und keine Tapete. Eine Tapete ist deshalb
ein **Muster aus ein paar Zahlen** (`house/wallpaper.ts`,
`wallpaperPixels`, 64 × 64, ohne Leinwand — läuft auch im Test), und die Wand
bleibt das Modell aus dem Regal.

**Gezeichnet wird im Shader, je Seite** (`house/wallpaperSkin.ts`): Jedes Netz
der Wand bekommt einen Zwilling seines Materials, der auf Flächen, die zur
Vorderseite zeigen, das eine Muster zeichnet, auf denen zur Rückseite das
andere. Kanten, Oberseite und die Leibung einer Tür bleiben, wie sie sind —
darum braucht ein Fenster oder eine Tür keine eigene Form. Gemessen wird in
der Welt, längs der Wand und in der Höhe; zwei Stücke derselben Tapete stoßen
ohne Sprung aneinander. Ein Programm für alle Wände (`customProgramCacheKey`),
was sich unterscheidet, steht in den Uniforms.

Eine tapezierte Wand steht **für sich** (`PortalWorld.looseWalls`): Aus den
Augen bündelt die Welt ihre Stücke (`ModelBatch`), und das Bündel zeichnete sie
mit den Materialien des Regals.

## Offen

- **Gespeichert werden Tapete, Boden und Etagen noch nicht** und gehen auch
  nicht übers Netz: Nach dem Neuladen sind die Wände nackt, der Boden ist
  Prototyp, und Treppen und Etagen sind weg.
- Eine Treppe lässt sich noch nicht wieder abbauen.
- Oben gibt es erst Wände, wenn man sie zieht, und Boden über den Stand der
  Treppe hinaus erst, wenn man ihn legt oder darunter einen Raum schließt;
  über den Rand der Etage fällt man hinunter. Was oben steht, ohne im Plan
  zu sein (aus der Hand, `placeModel`), hält die Decke nicht. Sie hängt am Stück — reißt man es ab
  oder ersetzt es, ist sie weg.
- Von oben blendet die Welt Wände vor der Figur durchsichtig
  (`grid/modelGhost.ts`); der durchsichtige Zwilling kennt die Tapete nicht.
- In der Brille ist es derselbe Weg (`A`, Blick der Hand), aber noch nicht
  ausprobiert.

## Was wo liegt

| Datei                           | Was                                                            |
| ------------------------------- | -------------------------------------------------------------- |
| `worlds/house/HausbauWorld.ts`  | die Welt: Katalog, Raum suchen, kleben, Wände bemalen          |
| (Haken für Kinder)              | `buildHouse`, `paperWall`, `cutsFromEyes` — genutzt von [Unser Haus](zuhause.md) |
| `worlds/house/housePlan.ts`     | Boden, Haus, Kisten, Tor, Ankunft                              |
| `worlds/house/roomTrace.ts`     | welche Wandseiten zu einem Raum gehören                        |
| `worlds/house/wallpaper.ts`     | die Tapeten und ihre Muster                                    |
| `worlds/house/wallpaperSkin.ts` | das Muster auf einer Seite des Modells, das Leuchten           |
| `worlds/house/flooring.ts`      | die Bodenbeläge (Platten aus dem Regal)                        |
| `worlds/house/stairPlan.ts`     | die Treppe: Kacheln, Richtung, das Haus durch die Türen        |
| `worlds/house/ceiling.ts`       | die Decke: über geschlossenen Räumen legen, beim Öffnen nehmen |
| `elements/elementCatalog.ts`    | `WALLPAPER_CRATES`, `FLOORING_CRATES`, `FurnitureFolder.items` |
| `test/zones/kitchenRecipes.ts`  | die Dinge `wallpaper-*` und `floor-*`                          |
