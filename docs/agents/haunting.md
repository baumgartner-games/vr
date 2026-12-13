# Haunting / Orbital: Raumstation für eine Quest und zwei Mobilgeräte

Ein Kapitel des [Projektwissens](../../AGENTS.md) — dort steht der Wegweiser
über alle, und dort stehen die Arbeitsregeln.

Haunting bleibt eine `GridWorld`/`PortalWorld`. Die Einsatzzentrale ist sicher;
vier getrennte Lehrzimmer liegen östlich außerhalb der Missionskarte. Der
inhaltliche Stand in README und diese Architektur müssen zusammenpassen.

## Warum Haunting mehr Zeichenaufrufe hat als die Stadt (Oktober 2026)

Gefragt: _„Bei haubting habe ich viel mehr draw calls als in der Stadt die
gröser ist und mehr Gegenstände hat?"_ — Die Stadt ist fast nur **stille
Deko mit demselben Texturatlas**, und die liegt seit #416 in einem Aufruf je
Feld. Haunting ist voller Dinge, die **einzeln** gezeichnet werden müssen:
Figuren, die sich bewegen, Werkzeuge, die man greift, Türen mit Hebeln,
Schilder mit eigenem Text (jedes eine eigene Textur), Möbel der Zentrale, die
beim Anfassen ihren Saum zeigen, Licht und Glas der Wände — und die Hände und
der Helm des Spielers. Gezählt in der Übungsrunde vor dem ersten Schrank, je
Auge: Zentrale-Möbel 20, Werkzeuge 18, Spieler 17, Türen und Kisten 13,
Schilder 10, Wände 9, Bündel 9, Rumpf 7.

- **Figuren in einem Netz** (`core/figureMerge.ts`): Ein Mannequin oder
  Roboter aus dem Regal waren sechs Netze am selben Skelett, sechs Aufrufe je
  Auge. Jetzt eines (`loadKaykitFigure(…, { merge: true })`, für NPCs und die
  Figuren der Runde; der Avatar nicht, er blendet Kopf und Hut einzeln aus).
  Der Anzug am Ständer der Zentrale ebenso (`mergeByLook` in das erste seiner
  Teile). Messstrecke: 300 → 232 Aufrufe für beide Augen.

## Schränke auf Feldmitten, Türen zwei Felder frei (Oktober 2026)

Gemeldet: _„bei haunting sollen die gegenstände wie der schutz schrank oder
die schränke mit den gegenständen drin wirklich nur 1x1 feld belegen, aber es
scheint auch welche zu geben, welche mittig stehen zwischen zwei felder? achte
bitte und prüfe jede tür, ob die 1x2 felder davor nicht zugestellt sind (einige
sind es)"_.

- **Schutzschrank und Kiste stehen auf genau einem Feld**
  (`stationLayout.onOneTile`, `wallCandidates` mit `onTile`): mittig auf einer
  Kachel in der Reihe an der Wand. Vorher rückten alle Möbel in 18-cm-Schritten
  an der Wand entlang, und keiner der 45 Schränke der Station stand auf einer
  Feldmitte. Zwei Feld-Möbel nebeneinander brauchen keinen Abstand
  (`gapBetween`).
- **Rückfall in Stufen** (`packRoom`): Geht ein enger Raum so nicht auf, darf
  ein Feld-Möbel auf eine Feldmitte frei im Raum (`tileIslandCandidates`) und
  ein großes Möbel ohne Wandplatz (die Werkbank einer engen Werkstatt) frei in
  den Raum (`islandCandidates`); erst danach rückt ein Schrank zwischen die
  Felder. In der Station keiner.
- **Vor jeder Tür bleibt die ganze Öffnung frei** (`doorClearances`): Die Türen
  der Station sind zwei Felder breit (`STATION_DOOR_SPAN`), gerechnet wurde aber
  um die Mitte der ersten Kachel — vor der zweiten blieb nur eine halbe frei.
  Jetzt von der Türmitte (`doorMiddle`) über die ganze Breite
  (`doorWidth`). Vorher waren in der Standardstation 7 von 27 Türen
  zugestellt, jetzt keine.
- **Keine Zufallsstation mehr** (`house.STATION_SEED`, `generateHouse`):
  gewünscht _„Ich will keinen zufall Station haben. Bitte das komplett raus.
  Die Position der Gegenstände ist in jeder Runde gleich."_ Das Spiel baute die
  Station schon immer mit demselben Samen; jetzt ignoriert `generateHouse` für
  eine Station jede andere Zahl — auch Tests, Bot-Training und die Rechnung
  hinter der Karte bekommen dieselbe Station, mit denselben Fenstern, Kisten,
  Schränken, Aufgaben und derselben Schalttafel.

## Schutzschrank auf einem Feld (Oktober 2026)

Gewünscht: _„kann der schutzschrank als gegenstand im katalog und bzw. auch in
haunting kleiner skaliert werden, sodass er nur maximal 1x1 feld groß ist"_.

- **Haunting**: `fixtureDimensions.LOCKER_SIZE` 0,95 × 0,7 m, 1,95 m hoch
  (vorher 1,15 × 0,8 m, 2,2 m). Plan, Kollision, Karte und Bildschirm am
  Schrank lesen alle diese eine Größe.
- **Katalog** (`spaceCatalog.SPACE_LOCKER`, `space-locker`): das Modell auf
  0,95 m Breite gebracht (`fit`, gleichmäßig) statt auf 2 m Höhe — so war er
  breiter als seine Kachel.

## Schutzschränke weg von der Tür, Hologramm nicht beim Vorbeistreifen (Oktober 2026)

Gemeldet: _„sehr gut, wir sind nun bei 40 FPS. In der haunting map stehen die
schutz schränke zu nah an der tür, in zwei räumen. Bitte wo anders
platzieren. Dazu bitte fixen, wenn ich in vr gegen das hologram laufe öffnet
sich ein menü."_

- **Der Schutzschrank sucht zuerst Stellen weit weg von jeder Tür**
  (`stationLayout.packRoom`, `LOCKER_DOOR_DEPTH` 2,4 m tief, `LOCKER_DOOR_SIDE`
  1,5 m zur Seite): ein Wunsch und keine Sperre — passt es nicht, steht er wie
  vorher. In der Station mit acht Räumen: Storage 1,8 → 4,1 m, Weapons
  2,0 → 5,2 m, Lower Engine 2,6 → 5,5 m von der Türmitte; die übrigen Räume
  unverändert.
- **Was ein Menü aufmacht, geht in der Brille nur mit Zeigestrahl und Trigger
  auf** (`stationLayer.OPENS_MENU`: Hologramm, Garderobe, Laterne tauschen) —
  nicht mehr durch Anfassen (`handTouch`). Wer am Sockel vorbeiging, streifte
  ihn mit der Hand und hatte das Modellregal offen.

## Bildrate in der Brille beim Spielen: CPU, GPU und Hz (Oktober 2026)

Gemeldet: _„120 Hz eingestellt, jetzt 30-25 hz. Können wir das noch weiter
erhöhen? Default übrigens bitte 120hz einstellung"_. 25–30 fps bei 120 Hz sind
die Stufen 120/4 und 120/5: Ein Bild braucht also 25–40 ms. Wo die Zeit
bleibt, ließ sich bisher nicht sagen — am Schreibtisch zeichnet ein
Software-Rasterizer, und die Zahl im Menü misst ein anderes Bild (mit offenem
Menü ist Foveated Rendering aus, `GraphicsQuality.setMenuOpen`).

- **Das Schild in der Brille** (`core/xrStatsBadge.ts`, mit _Grafik →
  Bildrate zeigen_ bzw. F3): unten links im Blick, beim Spielen. Zeile 1 fps,
  Bildzeit und die Rate, mit der die Brille **wirklich** läuft
  (`XRSession.frameRate`); Zeile 2 CPU (JavaScript samt Zeichenbefehlen), GPU
  und Zeichenaufrufe.
- **Die Zeit der Grafikkarte** (`core/gpuTimer.ts`):
  `EXT_disjoint_timer_query_webgl2` um das ganze Zeichnen eines Bildes, nur
  solange die Bildrate gezeigt wird. Gibt der Browser die Erweiterung nicht
  her, steht dort ein Strich. Auch im Menü (`fpsLabel`).
- **120 Hz ist die Vorgabe** (`DEFAULT_GRAPHICS.xrRate`, seit der Runde
  davor); die Zeile _Brille: Bildwiederholrate_ sagt jetzt dazu, womit die
  Brille gerade läuft.
- **So liest man es**: Ist GPU nahe an der Bildzeit und CPU deutlich darunter,
  bremst die Grafikkarte — dann helfen _Brille: Auflösung_ (Mittel/Flüssig),
  weniger Licht je Bildpunkt und weniger Durchsichtiges vor dem Auge. Ist CPU
  nahe an der Bildzeit, bremsen Rechnung und Zeichenaufrufe.

## Bildrate: 120 Hz, Matrizenlauf ohne Unsichtbares, Messstrecke (Oktober 2026)

Gemeldet: _„Wir sind nun bei 30 fps. Wir sollten festhalten wie viel fps bei
dir zu meinem sind, damit das besser sehen können. Bitte weiter optimieren,
sodass ich auf 60fps kommen kann"_.

- **Die Messstrecke** `npm run perf:haunting` (`tools/perf-haunting-vr.mjs`)
  und die Vergleichstabelle mit den fps des Besitzers in
  [`docs/quest3-referenz.md`](../quest3-referenz.md) (_Haunting: Messstrecke
  gegen die Brille_). Wer an der Bildrate arbeitet, misst damit vorher und
  nachher und trägt die Zeile ein.
- **120 Hz** (`GraphicsSettings.xrRate`, `GraphicsQuality.applyRate`): Die
  gemeldeten 18, 23 und 30 fps sind 90/5, 90/4 und 90/3 — die Brille zeigt
  jedes Bild ganze Auffrischungen lang. 60 fps gibt es nur bei 120 Hz; die
  Welt verlangt sie beim Aufsetzen (kann die Brille sie nicht, die höchste
  Rate darunter). Im Menü unter _Grafik → Brille: Bildwiederholrate_.
- **Der Matrizenlauf steigt nicht in Unsichtbares hinab**
  (`showRoom.skipHiddenMatrices` an der Wurzel der Welt): Über die Hälfte der
  6 000 Knoten ist unsichtbar (Räume hinter Wänden, ihre Türen, schlafende
  Bots, Einzelwände für die Ansicht von oben). Gemessen kostete der Lauf im
  echten Bild 3 ms — fürs Besuchen, nicht fürs Rechnen. Jetzt 1,5 ms. Wer
  übersprungen wurde, rechnet sich beim Wiederauftauchen einmal ganz neu.
  **Folge:** Die Weltmatrix von etwas Unsichtbarem steht still; wer sie
  braucht, fragt `getWorldPosition`.
- **Für immer still** (`showRoom.freezeTree`): Rümpfe und Einbauten der Räume,
  Lüftungsklappen, Wände, Tür- und Hebelgestelle rechnen keine Matrizen mehr;
  schlafende Bots halten ihre an (`pauseMatrices`). Gebündelte Wandstücke
  überspringt der Lauf ganz (`modelBatch.skipFrozen`).
- **Rechner der Zentrale als ein Netz je Aussehen** (`shared/mergeByLook.ts`):
  Tisch, Monitor, Tastatur und Maus aus dem Regal tragen je eine eigene Kopie
  desselben Texturatlas; gleich ist, was dasselbe Bild zeigt. 8 → 2
  Zeichenaufrufe je Rechner, die Ständer der Anzüge ebenso. Die Modelle sind
  gepackt (16-Bit) — gebacken wird in Fließkomma, sonst lag der Monitor flach.
- **Der Sekundendurchlauf der Grafik** (`graphicsScene.applySceneQuality`)
  überspringt Netze, die mit dieser Stufe und diesem Material schon
  eingestellt sind — vorher ein Ruckler von rund 5 ms je Sekunde.
- Gemessen (Strecke oben): CPU je Bild 9,0 → 7,3 ms, Zeichenaufrufe 350 → 312.

## Bildrate: weniger JS und weniger Zeichenaufrufe je Bild (Oktober 2026)

Gemeldet: _„wir sind bei 23 fps ungefähr"_. Gemessen in der simulierten Brille
(Übungsrunde, vor dem Schrank): die Weltrechnung je Bild von im Mittel 6,3 auf
4,7 ms, die Zeichenaufrufe an derselben Stelle von 386 auf 350.

- **Der Kopf der Brille wird je Bild einmal gerechnet**
  (`PlayerRig.updateXrHead`): `xr.updateCamera` lief bei jeder Frage nach der
  Kopfposition — Dutzende Male je Bild, samt beider Augen, Inverse und der
  Weltmatrix aller Kinder der Kamera. Neu gerechnet wird nur bei neuem Bild der
  Brille, bewegtem Rig, versetzter Kamera oder anderen Ebenen/Schnittweiten.
- **Stille Teile rechnen keine Matrix**: Platte und Griff der Türhebel (nur
  das Gelenk kippt, `DoorLever.mount`) und die gebackenen Wandstücke
  (`stationWalls`). Rund 700 Matrix-Updates je Bild weniger.
- **Greifen und Zielen prüfen erst die Kugel um die Box**
  (`grabReach.rayReach`, `reachDepth`) — über 300 Körper je Hand, die meisten
  weit weg.
- **Benutzbares**: Position aus der Weltmatrix des letzten Zeichnens statt
  `getWorldPosition` je Ding, und was außer Reichweite steht, fragt nicht mehr
  durch alle seine Netze, ob es zu sehen ist (`collectUsables`).
- **Karte und Ziele je Schritt einmal** (`HauntingWorld.perTick`): Ton, Kompass,
  Pfeil und Orter fragten jeder für sich.
- **Weniger Zeichenaufrufe**: Der Rahmen von Röntgen und Orter ist ein Netz je
  Material statt zehn Teile (`scannerModel`), und der unsichtbare Treffer der
  Türhebel wird nicht mehr gezeichnet (`visible: false` am Material statt
  Deckkraft 0).

## Teile aus dem Schrank, Orter mit Pfeil, weiter Richtung 60 fps (Oktober 2026)

- **Ein Teil aus dem Schrank nimmt in der Brille nichts aus den Händen**
  (`ShipExperience.takeLoot`, `takeDropped`): Vorher hängte es die Lampe
  links an und warf, was man hielt, weg. Gemeldet: _„wenn ich etwas aus dem
  schrank nehme, z. B. blau dann habe ich das item und direkt eine
  taschenlampe in der hand, aber nicht mehr die items die ich davor hatte.
  Das ist falsch."_ Das Teil sitzt in einer freien Hand (`choosePartHand`,
  rechts zuerst); **lässt man den Griff los, fällt es** an der Hand zu Boden
  (`dropPart`) — _„Das item kann ich auch fallen lassen, es muss nicht direkt
  in meinem gürtel sein."_
- **Der Orter piept früher schneller und ist ab 5 m am schnellsten**
  (`beepGap`, `BEEP_FASTEST`; Kurve mit Potenz 1,6). Gewünscht: _„soll bitte
  das piepen früher schneller sein (max bei 5m)"_.
- **Der Orter zeigt einen Richtungspfeil** links neben der Entfernung — oben
  ist geradeaus, gemessen gegen den Blick (`updateDisplay` mit `forward`,
  gemalt in Schritten von 1/32 Umdrehung). Gewünscht: _„zudem wäre beim orter
  auch ein richtungspfeil gut"_.
- **Bildrate** (gemeldet: _„übungsrunde läuft nun mit 21 fps"_) — die
  Rechenzeit in JS je Bild sank gemessen von etwa 9,8 auf 7,3 ms:
  - **Spiegel**: `collectMirrors` durchläuft die Szene nur noch, wenn ein
    Spiegel (`everyMirror`) in ihr hängt und sichtbar ist.
  - **Die Bots der Zentrale schlafen**, solange man nicht in ihrer Nähe ist
    (`CommandBots.setAwake`, `Npc.asleep` — `NpcDirector` überspringt sie;
    unsichtbar spart das auch etwa 27 000 Dreiecke).
  - **Feste Körper fragt das Zielen nur alle 30 Bilder** bei Rapier ab
    (`aimTargetOf`, `FIXED_AIM_FRAMES`).
  - Lampen in der Brille haben keinen Glimmschein und keine Strahlhilfe mehr.

## Blick an sich hinunter: nur der Kopf dreht (Oktober 2026)

- **Wer weiter als 40° nach unten schaut und steht, dreht nur den Kopf**
  (`AvatarBody.lookDownHold`): Der Rumpf — und mit ihm der Gürtel
  (`ToolBelt.update` nimmt `bodyYaw`) — bleibt stehen, man kann seitlich an
  die Hüfte schauen. Hebt man den Blick, holt der Rumpf weich auf
  (`catchUp`, `BODY_CATCH_UP`). Gilt für jede Figur, auch mit `turnSlack` 0
  in der Brille. Gemeldet: _„wenn der vr Spieler weit nach unten an sich
  schaut, dass er dann nur den Kopf bewegt, z.B. damit er an Seite Hüfte
  schauen kann."_
- **Beim Justieren des Gürtels steht der Körper still** (`AvatarBody.holdBody`,
  gesetzt in `PortalWorld`, solange eine Hand den Justierer `holster` hält):
  Vorher drehte der Rumpf mit dem Kopf, und der Gürtel wanderte unter der
  Hand weg.

## Bildrate, Radar als Metalldetektor, kein Visier von oben (Oktober 2026)

- **Bildrate** (gemeldet: _„in der übungsrunde eine fps von 18. Die müssen
  wir drastisch verbessern und richtung 60 bringen"_):
  - **Weniger Lichter je Bildpunkt.** Die vier Deckenlampen der Zentrale
    brennen nur in ihrer Nähe (`nearApron`, `COMMAND_LIGHT_MARGIN`), die
    Lampe auf dem Ausrüstungstisch ist aus, bis man sie nimmt
    (`placeTableTorch`, `stepGear`), und Lampen haben in Haunting kein
    Glimmlicht (`FlashlightTool.setGlow`). Draußen in der Station rechnet
    jeder Bildpunkt so 3 statt 8 Punkt-/Spotlichter und eine Schattenkarte
    statt zwei. Beide Zustände der Deckenlampen übersetzt `warmShaders` vorab.
  - **Angehaltene Räume rechnen keine Matrizen** (`showRoom.ts`): Ein
    ausgeblendeter Raum (samt Türen) schaltet `matrixAutoUpdate` seiner
    Knoten ab, beim Zeigen wieder an; die Wurzeln der Station stehen still
    (`holdStill`). Gemessen 5 235 → 4 051 Matrix-Updates je Bild.
- **Das Radar ist ein Metalldetektor** (`tools/RadarTool.ts`): Reichweite
  36 m (`RADAR_RANGE`, vorher 18), kein drehender Schirm mehr, sondern Ziel,
  Entfernung und Stärkebalken, und es **piept schneller, je näher**
  (`beepGap`). Der Trigger (am Schirm Rechtsklick/LT, am Telefon Tipp auf die
  linke Hand) öffnet **_Wonach orten?_ im großen Menü** — eine versteckte Seite
  der Welt (`haunt:radar`, `HauntingWorld.radarPage`,
  `ShipExperience.openRadarMenu`): Monster, Ziel der Zentrale (die
  Markierung), Nächstes Teil (das nächste Ziel aus `objectives`), Aus. Ein
  Tipp wählt und schließt; die Wahl gilt für jedes Radar
  (`ShipExperience.radarTarget`, `RadarTool.setTarget`, `chooser`). Zuerst
  stand die Liste auf dem Schirm des Geräts — gemeldet: _„das menü beim metall
  detector bitte wie die anderen menüs in vr. Das große mit dem X."_
- **Radar und Röntgengerät aus den Augen**: Sie stehen über der linken Faust
  und schauen den Betrachter an — aufs Fadenkreuz gedreht war der Schirm
  kantig. Die linke Bildschirmhand hat keinen eingehängten `hold`; gehalten
  wird an ihrem Griff.
- **Kein Visier-Beschlag von oben** — weder Scheibe noch Schicht über dem
  Bild (_„ich denke der atem overlay kann in "von oben" gerne weg bleiben"_).

## Jede Hand ihr Abzug, `E` nur für die Welt (Oktober 2026)

- **Aus den Augen sind die Maustasten die Abzüge der Hände**
  (`ShipExperience.handsArmed` → `PortalWorld.screenArmed` → `PlayerRig.armed`):
  Linksklick/RT benutzt die rechte Hand, Rechtsklick/LT die linke
  (`stepHandUse`, `useHand`) — Lampe an/aus, Medkit heilt, Granate zündet,
  Radar und Röntgengerät an/aus (`sensorOff`). `E` gehört dort nur der Welt:
  Türen, Kisten, Tische (`useSpecial`/`useEmpty` treten zurück). Wie die zwei
  Trigger in der Brille. Gewünscht: _„Ich kann nur items mit "E" aktivieren,
  die in Hand 2 sind, aber z. B. nicht wenn röntgen gerät in 1 liegt."_
- **Kurze Klicks gehen nicht verloren** (`FlatControls.fireCaught`,
  `sightCaught`): Ein Druck zählt bis zum nächsten Bild, auch wenn die Taste
  dazwischen schon wieder oben ist.
- **Die Hand-Knöpfe** (`.orbital-hands`, Telefon und von oben): Tippen
  benutzt, Halten (`HAND_HOLD_MS`) wechselt; `1`/`2` wechseln weiter.
- **Das Inventar sagt, in welche Hand es geht** (`ToolOption.sub`, Kachel
  `caption`), und die Lampe fragt: _In die linke Hand · 1_ / _In die rechte
  Hand · 2_ (`ToolOption.choices`, `chooseTool('flashlight@left')`).
- **Ein offenes Menü gibt jede gefangene Maus frei** — nicht nur die der
  Leinwand; vorher hing sie an einem anderen Element und blieb gefangen.

## Hände aus den Augen, Visier von oben, Schrank, Kistenbalken (Oktober 2026)

- **Aus den Augen halten die Hände, was sie zeigen** (`ShipExperience.holdInScreenHands`,
  `PortalWorld.screenHands`): Der rechte Streifen (Lampe, Medkit, Granate,
  Teil) liegt in der rechten Bildschirmhand, der linke (Radar, Röntgen,
  zweite Lampe) in der linken, aufs Fadenkreuz gedreht (`aimQuaternion`);
  die Faust trägt die eingemessene Haltung (`screenPose` →
  `PortalWorld.screenHandPose`). Von oben und in der Brille wie bisher.
- **Eine Lampe, nicht zwei**: `1` bietet die Lampe nicht an, wenn sie rechts
  liegt, `2` nicht, wenn sie links liegt; fällt sie rechts zurück, ist sie
  links weg (`updateTools`).
- **`E` ins Leere schaltet nur eine Lampe, die schon in der Hand liegt**
  (`useEmpty`) — mit freier rechter Hand bleibt die Hand frei.
- **Visier von oben auf dem Bildschirm** (`visorDom`, `.orbital-visor`): Die
  Scheibe hängt an der Augenkamera und schwebte von oben als Glasplatte vor
  der Figur; von oben zeigt jetzt eine Schicht über dem Bild Beschlag
  (`--fog`) und roten Saum (`--damage`).
- **Die eigene Figur wirft vor der eigenen Lampe keinen Schatten**
  (`stepOwnShadow`, `denyShadow` je Sekunde): Von oben stand der Helm im
  Kegel und dunkelte beim Laufen genau ab, wohin man leuchtete.
- **Der Schutzschrank wird ganz durchsichtig** (`ghostLocker` über die ganze
  Gruppe, `stepLockerGhost` für Nachgeladenes): Das Modell aus dem Regal kam
  später und stand aus den Augen als blaue Wand vor dem Gesicht.
- **Kiste öffnen**: Derselbe Knopf bricht nicht mehr ab, er sagt, wie lange
  es noch dauert; ein Abbruch nennt den Grund (losgegangen, Schrank, Runde
  vorbei); beim Start „5 s stillstehen"; am Schirm ein Balken unter dem
  Fadenkreuz (`choreDom`, `.orbital-chore`). Gemeldet: _„warum wird der
  schrank öffnen denn abgebrochen?"_
- **Ein offenes Menü gibt die Maus frei** (`FlatControls.update`): Aus den
  Augen blieb sie mit `Tab` gefangen, und das Bild drehte sich weiter.

## Ausrüstungswand, Schreibtische im Westen, Bots sitzen richtig (Oktober 2026)

- **Je Werkzeug ein Tisch, mit Schild** (`commandRoom.GEAR_TOOLS`,
  `GEAR_SPOTS`, `gearSlot(tool)`; `space-gear-table` ist jetzt **ein**
  `kitchentable_A`, 1 × 1 Kachel): Taschenlampe, Blendgranate, Röntgengerät,
  Bewegungsradar, von Nord nach Süd an der **Ostwand** mit je einer Kachel
  Luft. Über jedem hängt ein Schild, schräg nach oben gekippt wie ein Pult
  (`addSign` mit `tilt`, `GEAR_SIGN_TILT`), damit man es von oben und in der
  Brille liest: Name und _liegt bereit_ / _genommen · hier ablegen_ / _nur in
  der Übung_. Gewünscht: _„auf einem tisch soll immer nur ein werkzeug liegen,
  was ich auch dort ablegen kann (wie bei anderen arbeitsplatten). Dazu will
  ich am tisch ein schild haben, was es ist. Ich denke wir sollten die
  ausrüstungswand rechts hinstellen an die wand mit den schildern an der
  wand."_
- **Zurücklegen.** In der Brille: über dem eigenen Tisch loslassen — ein
  Werkzeug, das auf seinem Tisch liegt, gehört wieder dem Tisch, geht aus dem
  Inventar und liegt ordentlich in der Mitte (`HauntingWorld.adoptReturned`).
  Auf einem fremden Tisch bleibt es einfach liegen. Am Schirm: `E` am Tisch
  (unsichtbarer Trefferkasten `placeGearHits`, `ShipExperience.useGearTable`)
  legt zurück, was man dabei hat, oder nimmt, was daliegt
  (`returnGear`/`takeGear`).
- **Alle drei Schreibtische an der Westwand** (`commandSeats.COMMAND_DESKS`,
  `DESK_STEP` 4): Rot, Gelb, Blau von Nord nach Süd. Blau stand an der
  Ostwand, wo jetzt die Ausrüstungswand ist — gewünscht: _„Und den
  schreibtisch von rechts nach links platzieren."_
- **Bots setzen sich wie Spieler** (`commandBots.LOUNGE_SEATS`): zwei Plätze
  auf dem Sofa und die beiden Sessel, die Sitzhöhe gemessen wie beim Spieler
  (`PortalWorld.seatTop`, ein Strahl von oben in die Welt,
  `HauntingWorld.botSeatTop`), und die Figur sitzt mit dem Becken auf dem
  Polster (`Npc.hold('sit', yaw, at, seatTop)` → `NpcBody.seatTop`,
  `seatFigure`) — dieselbe Rechnung wie `AvatarBody.seat`. Vorher spielten sie
  die Sitzspur auf Bodenhöhe und standen im Sofa. Auch am Schreibtisch sitzen
  sie so. Sitzt ein Mensch auf einem Sitz, macht der Bot dort Platz
  (`seatTaken`). Gemeldet: _„die bots auf dem sofas sollen sich auch korrekt
  hinsetzen können. Dafür sollen die wie ein spieler mit dem sofa
  interagieren."_

## Schiebetüren, Schnellleiste mit zwei Händen (Oktober 2026)

- **Die Türen gleiten seitlich in die Wand** statt zu schwingen
  (`ShipExperience`, `DoorLeaf { pivot, width }`): Jedes Blatt fährt um seine
  Breite zur Seite und verschwindet dort (`visible` erst ab 98 % offen aus).
  Sie gehen **früher** auf — `DOOR_OPEN_DEPTH` (`world3d/doorButtons.ts`) ist
  jetzt 3 m statt 1,5 m vor der Wand — und **schneller**: `DOOR_SPEED` 4, also
  eine Viertelsekunde für den ganzen Weg. Gewünscht: _„in vr merkte ich, dass
  die Türen für meinen Geschmack immer noch zu spät aufgehen […] Türen sollten
  am besten zur Seite in die Wand aufsliden"_. Die automatischen Türen
  (`automaticDoors.ts`) lösen ohnehin schon bei 3,2 m aus.
- **Schnellleiste mit zwei Plätzen, Rest im Inventar.** In der Brille sind
  das die beiden Hüften; am Schirm die Tasten `1` (linke Hand: frei, Radar,
  Röntgen) und `2` (rechte Hand: frei, Lampe, Medkit, Blendgranate, Bauteil —
  nur was man hat), am Telefon zwei Knöpfe unten in der Mitte
  (`.orbital-hands`, `stepHands`, Tipp schaltet weiter). Alles Übrige steht
  in der Werkzeugliste (`Tab` / Werkzeugknopf). Die Lampe ist der Normalfall
  rechts; ein Bauteil kommt von selbst in die rechte Hand. Mit der Granate in
  der rechten Hand zündet Benutzen sie (`throwGrenade`), `G` geht immer.
  Gewünscht: _„Es sollte ja eine schnell zugriffleiste geben (vr Gürtel),
  Handy z.B. zwei Icon Buttons, Desktop 1 und 2? Für alles andere sollte es
  eine Inventar Verwaltung geben."_

## Leere Hände zum Start, Blendgranate (Oktober 2026)

- **Jede Runde beginnt mit leeren Händen** (`HauntingWorld.resetGear`, aus
  `newRound`; `PortalWorld.clearCarriedGear`): Was in den Händen und am Gürtel
  war, ist weg, und die Hüften lassen nichts nachwachsen (`BeltSlot.stored`);
  die Lampe liegt wieder auf dem Ausrüstungstisch (`placeTableTorch`), den Rest
  legt `stepGear` hin. Gewünscht: _„beim start einer runde sollen den spielern
  in haunting die werkzeuge wegenommen werden. Es muss dann geschaut werden und
  neu in die hand genommen werden wie bei der taschenlampe."_ Gilt für Übung,
  echte Runde und die Rückkehr nach dem Ende.
- **Die Blendgranate** (`tools/StunGrenadeTool.ts`, Id `stun-grenade`, nicht in
  `TOOL_IDS`; Modell `platformer/yellow/bomb_A_yellow.glb`): **eine Ladung**.
  In jeder Runde liegt eine auf dem Tisch (`TABLE_GEAR`, Platz 1 nach der
  Lampe; die Plätze sind jetzt Viertel der Platte). In der Brille greifen und
  Trigger, am Schirm `E` am Tisch und `G` zum Zünden. Gezündet wird, wo sie ist
  (`HauntingWorld.stepGrenades` → `blastGrenade` → `FlatRound.stun`): Steht das
  Monster näher als `STUN_RANGE` (7 m) und nicht im Schacht, ist es
  `STUN_SECONDS` (6 s) betäubt — es steht, nimmt nichts wahr, trifft nicht — und
  hat danach vergessen, was es wusste. Dazu Funken, Rauch und ein weißer Blitz
  vor den Augen, wer nah steht (`ShipExperience.flashAt`, `blindPlane`, kein
  Licht). Leer wird die Granate grau. Gewünscht: _„eine "blendgranate" bzw.
  betäubungsgranate gegen das monster […] um das monster zu beträuben um
  wegzurennen. die haben dann z. B. nur eine ladung?"_

## Blech im Nebenraum, Pfeil in der Brille, Abwehr der Zentrale (Oktober 2026)

- **Das Monster im Nebenraum scheppert** (`audio/soundscape.ts`,
  `NEIGHBOUR_REACH` 14 m Hörweg, `CLANG_GAP` 1,6–2,6 s, `CLANG_LOUDNESS` 3,5):
  Steht es in einem anderen Raum und ist auf dem Hörweg nah, schlägt Blech an
  (Cue `metal`), laut und aus der Richtung der Tür. Gewünscht: _„man sollte
  das monster als spieler hören, wenn es sich im nachbar raum befindet, dann
  aufjedenfall laut und deutlich (ein scheppern oder so von metall)."_
- **Der Atem bleibt leicht** (`ShipExperience.stepHelmet`), auch beim Rennen,
  und der Beschlag der Anstrengung höchstens 0,25 (`VISOR_FOG_MAX`):
  _„der atem im helm ist zu stark"_.
- **Ein Wegweiser in der Brille** (`stepPin`, `guideArrow`, `GOAL_COLOUR`):
  Ohne Markierung steht in der Brille die Säule auf dem **nächsten Ziel der
  Runde** (cyan; eine Markierung der Zentrale bleibt gelb und geht vor), und
  ein kleiner Pfeil 0,55 m vor und 0,5 m unter den Augen zeigt dorthin; unter
  1,5 m geht er weg. Ziele gibt es nur, wenn ein Archiv besetzt ist
  (`goalPrecision`, ein Bot reicht).
- **Auf dem Feld des Ziels geht alles aus** (`GOAL_NEAR` 1,5 m, waagrecht
  vom Kopf): Säule, Ring, Pfeil **und** der gelbe Saum der Zielkiste
  (`seam`). Das Ziel liegt im Schrank selbst; die Säule (ohne Tiefentest,
  immer obenauf) lief mitten durch die Tür, und der Saum des Ziels hat
  dasselbe Gelb wie der Saum beim Zeigen (`HIGHLIGHT_COLOR`) — wer mit der
  freien Hand auf die Zielkiste zeigte, sah keinen Unterschied. Gemeldet
  (Dezember 2026): _„nicht erkennbar kein highlight wenn ich daneben stehe
  und darauf zeige mit einer freien hand"_, _„Der ziel marker kann gerne
  verschwinden wenn ich auf dem feld stehe davon."_ In der nachgestellten
  Brille nachgeprüft: Zeigen aus 1,0 / 1,6 / 2,3 m wählt den Schrank (beide
  Renderer), Trigger startet das Öffnen.
- **Die Abwehr der Zentrale** (`FlatRound.stepRepel`, `REPEL_RANGE` 9 m,
  `REPEL_COOLDOWN` 20 s): Steht der Techniker in der Zentrale und kommt das
  Monster näher, vergisst es, was es wahrgenommen hat, und geht in den Raum,
  der am weitesten von der Zentrale weg ist (`repelGoal` überschreibt das
  Ziel der Routine, bis es dort ist oder der Techniker hinausgeht). Gemessen
  (Samen 7, fünf Minuten in der Zentrale): Anteil der Zeit näher als 9 m
  vorher 97 %, jetzt 1 %. Gewünscht: _„das monster chillt teilweise in der
  caferteria, weil ich in der einsatz zentrale bin. Ich bräuchte irgendeine
  art von abschreckung"_.
- **Der Ausrüstungstisch sind zwei Arbeitstische** (`kitchentable_A`, Platte
  wie vorher auf 0,5 m; seit der Ausrüstungswand einer je Werkzeug, siehe oben), und den Arbeitstisch gibt es im Katalog
  (`kitchen-table`): unter _Restaurant → Arbeitsplatten_ (neu, mit der
  Arbeitsplatte) und unter _Möbel → Tische_.
- **Die Bots der Zentrale meiden Möbel** (`commandBots.strollPoint`,
  `onFurniture`): Ihr Start- und Schlenderpunkt liegt nie auf oder einen halben
  Meter neben dem, was `commandBlocks` sperrt — einer stand auf dem
  Ausrüstungstisch.

## Ziel von der Zentrale, Kisten mit sichtbarer Beute, Ausrüstungstisch, harmloses Monster (Oktober 2026)

Gewünscht in einem Zug: der Rundenstart ruckelt noch; _„im schrank dann gerne
nur die sachen sehen wollen, die ich aufnehmen kann (und auch dann
gehighlighted)"_; _„in vr sehe ich auch nicht wohin ich muss"_ — eine
Markierung der Zentrale; ein Röntgengerät, das auch das Monster zeigt; in der
Zentrale Tische mit der Startausrüstung; und in der Übung ein Monster, das
patrouilliert und Schächte nimmt, aber nicht jagt und nicht trifft.

- **Rundenstart, zweite Runde** (gemessen mit dem CPU-Profil, SwiftShader):
  `refreshWorldMenu` rechnete den Steckbrief jedes Möbels neu
  (`elementFacts`, jetzt einmal je Element, ~250 ms → ~40 ms); die Kisten
  und Schränke bauten je zwanzig gerundete Quader (`fixtureModels.cabinet`,
  jetzt Vorlage einmal bauen, danach kopieren); das Gitter wurde bei gleicher
  Station noch einmal ausgetauscht (`newRound`, `planFor`). Übrig: drei
  Programme für Monster und Geist — die übersetzt jetzt schon die Übung, weil
  dort das Monster mitläuft. Und `warmShaders` nimmt wieder `compile` statt
  `compileAsync`; das warf an Stoffen ohne Programm `isReady` von `undefined`.
- **Kisten zeigen nur, was man nehmen kann** (`ShipExperience.lootTakeable`,
  `glowLoot`, `LOOT_GLOW`): der Frachtschrank ist der schlichte Spind
  (`stationProps.CARGO_MODEL` = `Locker.glb`, vorher der verzierte voller
  Kram), die Beute steht auf dem mittleren Boden (`lootMount`) und trägt einen
  cyanfarbenen Saum, solange die Kiste offen ist. Nicht gezeigt: Genommenes,
  ein Teil einer erledigten Reparatur oder eines, das man schon trägt, ein
  zweites Teil bei vollen Händen (außer in der Übung), ein Werkzeug, das man
  hat.
- **Die Markierung der Zentrale** (`HauntState.pin`, `net.pinMessage`/`readPin`,
  `HauntingWorld.setPin`, ohne Protokollsprung): An jedem Rechner der Zentrale
  steht unten rechts auf der Karte **„📍 Ziel markieren“** — drücken, dann auf
  die Karte tippen (`MapView.onPick`, vor allen anderen Griffen); **✕** nimmt
  sie weg. Gezeichnet als gelber Punkt mit Ring (`seatRole.paintPin`). Der
  Techniker sieht sie als **gelbe Leuchtsäule** von 6 m durch Wände und einen
  pulsierenden Ring am Boden (`ShipExperience.pinBeacon`, `MeshBasicMaterial`,
  kein Licht), und Kompass und Pfeil nehmen sie als nächstes Ziel
  („Markierung“, `goals`) — auch vor dem Start.
- **Das Röntgengerät zeigt das Monster** (`monsterProbe`): eine unsichtbare
  Kapsel in Monstergröße als Durchleuchtungsziel, jedes Bild an `state.monster`
  — auch im Schacht. Das Radar zeigt es jetzt auch in der Übung.
- **Der Ausrüstungstisch** (`spaceCatalog.SPACE_GEAR_TABLE`,
  damals `commandRoom.GEAR_SPOT`, heute `GEAR_SPOTS`): der lange Tisch aus _Furniture Bits_ vor
  dem Rechner _Verbindung_, **mit einem Körper nur so hoch wie die Platte**
  (0,5 m; ein Körper von 1,40 m schob die Werkzeuge vom Tisch). Darauf liegt
  die Lampe (vorher schwebte sie an der Fensterfront), in der Übung dazu
  Röntgen und Radar (`HauntingWorld.stepGear`, `PRACTICE_GEAR`): mit der Hand
  greifen oder am Schirm `E` (`takeGear`). Genommenes kommt erst mit der
  nächsten Runde wieder, außerhalb der Übung verschwindet, was noch liegt.
  **Offen:** Wer Röntgen oder Radar aus der Übung in der Hand hält, behält es
  in der echten Runde.
- **Das harmlose Monster der Übung** (`FlatRound.tick`, `harmless` =
  `options.test` ohne Bot-Runde; `testMission` schaltet `monsterOn` an): Es
  geht seine Runden und nimmt die Schächte, sieht, hört und riecht den
  Techniker aber nicht (für die Wahrnehmung steckt er „im Schrank“), jagt
  nicht, reißt keine Kabine auf, trifft nicht; kein Türzuschlagen und kein
  Spuk.
- **Und das Visier beschlägt wieder** (`mission.stepVitals`): Die Anstrengung
  stieg erst ab 3,6 m/s — seit es keinen Sprint mehr gibt, lief niemand so
  schnell. Jetzt ab 2,2 m/s, also beim Rennen.

## Kein Standbild bei Start und Tod, Helm in der Brille, Übung zum Ausprobieren (Oktober 2026)

Gemeldet: _„beim start von einer runde und beim tod kommt es zu einem massiven
fps drop, sogar soweit dass das bild einfriert."_ Gemessen mit Playwright
(SwiftShader; gezählt wurden neu gebundene Programme, `gl.linkProgram`):

|                        | vorher                                    | nachher              |
| ---------------------- | ----------------------------------------- | -------------------- |
| Rundenstart            | 42 Programme, ~0,75 s JavaScript          | 3–4 (Monster, Geist) |
| Tod                    | 14 Programme, ~3,5 s im Schattendurchgang | 0                    |
| Zurück in die Zentrale | 4 Programme                               | 0                    |

- **Programme über den Neubau halten** (`core/programHold.ts`,
  `HauntingWorld.programs`): `newRound` und `mountExperience` reißen die
  Station ab und stellen dieselbe wieder hin; mit dem `dispose()` der alten
  Materialien gab three.js deren Shader frei und übersetzte sie gleich wieder.
  `ProgramHold.hold(scene)` schiebt jedes `dispose()` auf, bis `warmShaders`
  das neue Haus übersetzt hat (jetzt nach **jedem** Neubau, nicht nur einmal je
  Runde), dann `release`.
- **Vorab übersetzt wird mit `renderer.compile`** — es stellt die Programme
  nur an, mit `KHR_parallel_shader_compile` wartet erst das erste Zeichnen.
  `compileAsync` war kurz drin und warf an Stoffen ohne Programm einen Fehler
  in einen Zeitgeber (`isReady` von `undefined`).
- **Dieselbe Station wird nicht neu gebaut** (`buildHouse`, `shipArt`,
  `shipArtKey`): gleicher Samen und gleiche Raumzahl → die Geometrie aus
  `buildShip` bleibt stehen. Was noch je Neubau kostet: die Kisten und
  Schränke der `ShipExperience` (~0,35 s) und `refreshWorldMenu` (~0,18 s,
  der Möbelkatalog rechnet je Element seine Belegung, `elementFacts`).
- **Der Tod ändert keine Lichter mehr.** Vorher ging die Lampe aus (−1 Spot
  mit Schatten, −1 Punkt) und ein eigener Strahler über dem Toten an (+1 Spot)
  — eine neue Lichtzahl, also jeder Shader neu. Jetzt bleibt die Lampe an,
  ohne Gehäuse (`FlashlightTool.setHousingVisible`), und schaut senkrecht
  hinunter (`ShipExperience.updateTools`, `fallen`); `lightBody` und
  `deathLight` sind weg. Der Geist (`PlayerAvatar.setSpirit`) behält seine
  Abzüge (`ghostCache`) und wird vorab übersetzt (`warmSpirit`).
- **Der Körper schaut, wohin man schaut** (`AvatarBody.turnSlack`, ab Werk
  38°, im Anzug 0): _„das „über die schultern" schauen wieder entfernen in vr,
  und einfach blickrichtung gleich richtung der charakters ändern."_ Damit
  drehen auch Gürtel und Anzug mit dem Blick.
- **Der Gürtel hängt an der Figur** (`ToolBelt.update`, `HolsterTool`):
  mindestens auf der Höhe, die er im Stehen hätte (`flatEyeHeight ×
eyeScale`), statt an der gemessenen Kopfhöhe. Im Sitzen rutschte er sonst
  auf den Schoß. Gilt für jede Welt mit Gürtel; im Stehen unverändert.
- **Im Anzug in der Brille der immersive Helm mit Atem**
  (`ShipExperience.stepHelmet`, `WorldContext.breathe`,
  `SelfHelmet.breath`): `IMMERSIVE_HAT` statt `space`, das Visier beschlägt
  ruhig (`light`) und beim Rennen oder im Schrank schnell (`strong`). Wer
  _Grafik → Visier / Atem_ selbst eingestellt hat, behält seine Stufe.
- **Übungsrunde: alles einsammeln** (`ShipExperience.active`, `carryFree`):
  Kisten, Konsolen und Medkit antworten in jeder Übungsrunde, auch vor dem
  Start, und die Regel „eine Hand, ein Ersatzteil" gilt nur in der echten
  Runde. Der Start der echten Runde nimmt alles mit dem frischen Stand weg.
- **Offen:** _„auch bei der taschenlampe in die hand passt es nicht gut. Ggf.
  sollten wir schauen, ob wir dem vr spieler einen körper geben."_ Ein
  sichtbarer eigener Körper wurde einmal gebaut und wieder entfernt (siehe
  `ShipExperience.buildSuit`); was an der Lampe nicht passt, ist noch nicht
  geklärt.

## Der Techniker am Bildschirm: weniger Tafel, ein Ende mit Uhr (Oktober 2026)

Gewünscht, vom Telefon aus, in einem Zug: das Menü des Rechners
_Spiel-Einstellungen_ unter der Uhr des Telefons, ein einstellbares
Monster-Tempo, ein Tod mit Bild und Rückkehr, und eine Tafel, die nicht mehr
die halbe Station verdeckt.

- **Das Menü ohne Kopf hält den sicheren Rand frei** (`PageMenu`, `bare`):
  Es nimmt jetzt den ganzen Schirm wie das Reitermenü (`pmenu--full`, also
  `safe-area--top`), und sein absolut gesetztes ✕ rückt um `--safe-top`
  nach unten (`pageMenu.css`, `.pmenu--bare .pmenu__top`). Vorher saß das ✕
  in der Batterie. _„Bitte Beispiel am eigentlichen Menü nehmen."_
- **Monster-Tempo** (`haunt:monster-pace`, zwischen Station und Gegner):
  `CrewSettings.monsterPace` (`rules/crewBots.ts`, `MONSTER_PACES` 1 · 1,1 ·
  1,25 · 1,5 · 1,75, Vorgabe 1 = „gleich schnell"). Das ist ein **Deckel**:
  `FlatRound.monsterPace` × `PLAYER_WALK_SPEED`, über den das Monster in
  keiner Gangart kommt (`FlatRound.capped`, gilt für die KI wie für einen
  Spieler am Monster). Warum das Gehtempo: Am Telefon gibt es keinen Sprint,
  der Techniker läuft 2,6 m/s — das Monster patrouillierte mit ~2,95 und jagte
  mit ~4,4 m/s, und genau das war _„aktuell wirkt es als wenn ich als Spieler
  langsamer wäre"_. +75 % entspricht dem Monster von vorher. Gerechnet wird
  beim Gastgeber; ein Start von einem anderen Gerät trägt die Stufe mit
  (`startCrewRound`, `setMonsterPace`). Training und Tests (`roundSim`) lassen
  den Deckel weg (`monsterPace = null`).
  **Nachgemessen** (_„Das Monster ist definitiv schneller als ich !!"_): Der
  Deckel griff — Spieler und Monster je 2,6 m/s —, aber nur bei vollem
  Ausschlag. Der Stock am Glas braucht dafür 56 Punkte bis an den Ring, und
  den geht kaum ein Daumen; mit zwei Dritteln lief man ~1,7 m/s. Jetzt gilt
  volles Tempo ab 60 % Ausschlag (das wurde gleich danach von den drei Zonen
  abgelöst, siehe unten). Und im Schacht
  kroch das Monster mit 3,5 m/s ohne Deckel; `VentTravel.speed` nimmt ihn
  jetzt mit (`FlatRound`, `capped(VENT_SPEED)`).
- **Oben links der Menüknopf** (`.orbital-menu`, `ShipExperience.menuButton`,
  `data-action="options"`): immer da, öffnet das Pausemenü (`showOptions`) mit
  Runde, Ansicht, Menü, Verbindung, VR, Ton. **Daneben bis zum rechten Rand
  der Kompass** (`.orbital-compass`, 44 px hoch); beschriftet ist dort nur
  noch das nächste Ziel, und die Beschriftung rückt am Rand zur Mitte
  (`--edge`). **Darunter die Tafel** (`.orbital-player`), oben darin der
  Streifen (`.orbital-hud`, `paintHudDom`): links die Zeit (in der Übung
  „ÜBUNGSRUNDE"), rechts der Anzug als Herzen (♥/♡), darunter der Balken
  eines Handgriffs. Weg sind: die Titelzeile, _Zuklappen_, _⚙ Optionen_, die
  Zeile der Hände (`rules/playerKeys.ts` gelöscht) und am Bildschirm die
  Auftragszeile unten (die Brille behält ihren Streifen an der Kamera mit
  Aufträgen und Bildrate). „Mission, Ausrüstung & Testdeck" bleibt als
  zugeklappte Zeile — dort stehen die Rätselknöpfe der Konsole.
- **Von oben kein Kompass, sondern ein Pfeil an der Figur** (`stepArrow`,
  `.orbital-arrow`): Figur und nächstes Ziel (`objectives`, `next`) werden
  durch `ctx.viewCamera` geworfen, der Pfeil steht 64 Punkte neben der Figur
  in Richtung des Ziels, darunter Name und Entfernung; unter 1,5 m keiner.
  Die Tafel rückt dann neben den Menüknopf in die obere Zeile. Ein Ziel, das
  die Zentrale auf ihrer Karte setzt, geht vor (`HauntState.pin`, siehe oben).
- **Das Ende** (`stepEnd`, `respawn`): Wird die Runde `lost`, fällt die Figur
  um (`AvatarBody.act('death')` → `Death_A` des Space Rangers;
  `KaykitFigure.revive` stellt sie wieder hin), die Kamera von oben fährt auf
  60 % ihres Abstands heran (`DEATH_ZOOM`) (`ctx.topDownView`, gemerkt in `viewBefore`), und in der
  Tafel steht nur noch **„Mission gescheitert"** und darunter **„Zur
  Einsatzzentrale … 5"**, das herunterzählt (`END_SECONDS`). Bei null, auf
  Druck oder mit `A`: `host.stop()` (zurück in die Übung, voller Anzug) und
  `home()` (Rückkehrpunkt der Zentrale, im Anzug). Gewonnen geht derselbe
  Weg, nur ohne Umfallen („Mission erfüllt"). Der Schirm an der Kamera
  (`status`) zeigt das Ende nur noch in der Brille. Die alte Endkarte mitten
  im Bild mit „Nochmal: echte Runde" ist weg.

- **Der Wartungskasten ist ein eigenes Menü** (`openPuzzle`, `paintPuzzle`,
  `.orbital-puzzle`): `A` an der Konsole schraubt am Bildschirm den Kasten auf
  (das prüft das Teil in der Hand) und schlägt das Rätsel als Panel über
  allem auf. Kabel: links die Stecker, rechts die Buchsen, der gewählte
  Stecker gelb, ein gesteckter zeigt seine Buchse, richtig Verbundenes grün.
  Code und Frequenzen als große Ziffernknöpfe. Gezeichnet wird nur nach einem
  eigenen Druck, nie im Takt der Tafel; zu geht es mit ✕, beim Weggehen
  (`stepPuzzle`), im Versteck, am Rundenende und kurz nach der Reparatur. In
  der Tafel steht nur noch der Weg dorthin („…: Wartungskasten"). Gemeldet:
  _„So konnte ich es zudem nicht lösen da irgendwie das Drücken nicht ging."_
  Die alten Knöpfe zeigten weder Auswahl noch Verbindung.
- **Mit einem Teil in der Hand bleibt es hell** (`holdPart`, `freePart`): Die
  rechte Hand nimmt das Ersatzteil, die brennende Lampe wandert in die linke
  (`sensorMode = 'flashlight'`), solange die frei war, und kommt zurück,
  sobald das Teil abgelegt oder verbaut ist. Vorher ging die Lampe am
  Bildschirm einfach aus — gemeldet als _„Irgendwie ist die Beleuchtung
  komplett kaputt gegangen?"_ (mit dem Wartungsschlüssel in der Hand). In der
  Brille tat sie das schon (`equip('flashlight', 'left')`).

- **Drei Zonen am Stock statt Sprint** (`mission.stickPace`, `STICK_STAND`
  15 %, `STICK_RUN` 70 %): Stehen, Schleichen (`CROUCH_FACTOR`, 1,3 m/s,
  leise — `stepLoudness` liest es am Tempo), Rennen (2,6 m/s, laut).
  Gewünscht: _„Stehen, Langsames gehen, Rennen. Beim PC […] mit wasd (soll
  direkt rennen sein). Bei den vr sticks können wir das genauso machen."_
  Gilt für Glas, Pad und Brille gleich (`HauntingWorld`, Eingabe des Kerns);
  Tasten schlagen immer voll aus, also rennt WASD, `Strg` schleicht. **Der
  Sprint des Technikers ist weg** (kein `sprint` mehr an den Kern, `rig.pace`
  liefert immer `PLAYER_WALK_SPEED`, die Puste läuft nur noch leer mit) und mit
  ihm der Ducken-Umschalter in der Tafel: Rennen ist auf jedem Gerät dasselbe,
  und daran misst sich das Monster-Tempo. Am Handy zeigt ein gestrichelter
  Ring im Stock die Grenze zum Rennen (`body.orbital-on .touch__stick::after`).

- **Von oben sinkt beim Schleichen niemand ein** (`stepCrouch`,
  `ShipExperience.sneaking`): `Strg` senkt das Gestell nur noch aus den Augen;
  von oben bleibt die Figur stehen und schleicht nur (Eingabe des Kerns,
  `crouch`).
- **Von oben leuchtet die Lampe auf den Boden** (`TORCH_TILT_TOP`, −0,5 rad):
  Lampe und linke Hand hängen an der Kamera der Augen, die von oben geradeaus
  schaut; der Kegel traf nur Wände. Jetzt neigen sie sich dort nach unten, der
  Kegel liegt 2–5 m vor den Füßen. Aus den Augen und in der Brille unverändert.
- **Der Tote als Geist im Licht** (`PlayerAvatar.setSpirit`, `lightBody`):
  halb durchsichtig und kalt leuchtend, dazu ein Spot von oben, solange die
  Endkarte zählt. Das Licht wird erst beim ersten Tod gebaut.
- **Die Bots der Zentrale sind Mannequins** (`world3d/commandBots.KINDS`,
  `Mannequin_Medium`) statt 4GTN und Kampfroboter.
- **Der Ring am Stock** steht nur im linken (Lauf-)Stock, nicht im Ziel-Stock.

## Die Einsatzzentrale zum Herumlaufen (Oktober 2026)

Gewünscht: _„Beim start screen wo ich mich eigentlich anmelden soll will ich
gar nicht erst hin, sondern ich will lieber, dass das menü in der spielwelt
ist. Auch die techniker mit dem handy bekommen ganz normal rumlaufende
charaktere wie spieler von oben, können nur mit einem computer in der
einsatzzentrale interagieren um deren plätze dort einzunehmen. Zudem spawnen
spieler nicht alle an der selben stelle in der einsatz zentrale, sondern haben
plätze (abhängig welcher spieler nummer diese sind). Der techniker muss den
techniker anzug ausrüsten der als interaktion item rumsteht, ähnlich wie die
computer bildschirme. Es gibt zu dem an der oberen wand einen Computer wo an
der wand steht Verbindung."_

- **Keine Startseite mit Anmeldung.** `#haunting` ist eine Karte der
  Weltauswahl wie jede andere; die Lobby (`#haunt-start`, `hauntLanding`,
  `startHaunting`, `ui/hauntFlow.ts`, `roundFlow.LOBBY_FLOW`,
  `lobby.arriveAs`) ist weg. Die Station verbindet sich beim Betreten selbst
  (`joinTable`: `?room=` oder `haunting`). Das Vorwärmen kennt keine Lobby
  mehr (`warmStart.WarmSignals.lobby` ist weg).
- **Jeder kommt als Figur an, niemand im Anzug** (`HauntingWorld.suited`,
  `roleCtx`). Die Rolle, mit der die Welt rechnet, folgt allein dem Anzug: im
  Anzug `vr` (der Techniker — Kern, Herzschlag, Space Ranger, Tafel), ohne ihn
  `desktop`, **auch in der Brille**. Hände, Kamera und Sitzung hängen an
  `renderer.xr` und bleiben, was sie sind; die Portalwelt fragt die Rolle nie.
  Wer den Anzug trägt, sagt nur noch der Herzschlag (`wearsSuit`); eine Brille
  ohne Anzug ist ein Mitspieler wie jeder andere (`roomHasVr`: Brille **und**
  Anzug). Der alte Name `flatTechnician` ist `suited`.
- **Ohne Anzug und ohne Platz läuft man** — am Handy von oben mit dem
  Bordstock, am Bildschirm mit WASD, in der Brille wie überall. Die Physik
  trägt (der Kern geht nur beim Techniker, `kernelLoco.active`), die Türen
  öffnen sich für Läufer nicht (`doorOccupants` zählt nur den Anzug). Die
  Tastenhilfe heißt dann _Station: Zentrale_ (`controlHints`, Rolle `crew`).
- **Die Monitore am Tisch nehmen den Platz** (`placeCommandRoom`,
  `openConsole`). `A` an einem der vier Monitore — angemeldet an der
  Vorderkante des Tischs vor dem Hocker, leuchten tut der Monitor
  (`Usable.highlight`) — setzt einen auf Rot, Gelb, Blau oder Monster: erst
  jetzt wird die Seite der Zentrale gebaut (`stationUi(ctx)`,
  `StationUi.open`), aufgeschlagen auf diesem Platz. **⏏ Aufstehen**
  (`StationHost.leave`, in beiden Kopfzeilen und im Zahnrad) baut sie wieder
  ab (`standUp`) und gibt den Platz für alle sofort frei
  (`net.releaseMessage`/`readRelease`; ohne die Ansage verfiel er erst nach
  zehn Sekunden). Im Anzug und in der Brille sagt der Monitor, warum nicht
  (`DESK_SUITED`, `DESK_IN_VR`). Gezeichnet wird bei den anderen nur noch,
  wer an einem Rechner sitzt, auf seinem Hocker (`crewPlace` →
  `commandSeats.crewPlacement`); wer läuft, steht dort, wo er steht.
- **Der Techniker-Anzug hängt am Ständer** (`space-suit-stand`,
  `elements/spaceCatalog.SPACE_SUIT_STAND`, an der Nordwand,
  `world3d/commandRoom.SUIT_SPOT`). `A` zieht ihn an (`toggleSuit`,
  `SUIT_ON`) oder wieder aus (`SUIT_OFF`); trägt ihn jemand anders, sagt der
  Ständer, wer. Solange ihn jemand trägt, ist der Ständer leer
  (`showSuitStand`). Der Reiter „Techniker" am Telefon setzt nicht mehr an den
  Stock, sondern steht auf und sagt, wo der Anzug hängt (`takeStick` →
  `SUIT_FIRST`); ebenso ein Start, der einen Techniker im Anzug bräuchte
  (`shipStart` Fall `stick`). „Rollen & Aufbau" und „Zur Einsatzzentrale"
  legen den Anzug ab und öffnen den Aufbau (`leaveSuit('setup')`,
  `pendingConsole`). Am Bildschirm bringt der Menüeintrag _Zum
  Techniker-Anzug_ vor den Ständer (`goToSuit`). Die Neustart-Taste der
  Endkarte am Telefon zieht keinen Anzug mehr an, sie startet wie jeder
  Start aus der Zentrale (`startRound('play')`); `pendingStart` und
  `pendingRestart` sind weg.
- **Der Rechner _Verbindung_** (`space-link-terminal`, Schreibtisch mit
  Monitor, Tastatur und Maus, `commandRoom.LINK_SPOT`) steht an der Nordwand
  rechts vom Titelschild, darüber das Schild „VERBINDUNG" (`shipArt.label`).
  `A` öffnet das Menü _Verbindung_ der App (`WorldContext.openNetwork` →
  `App.openNetwork`); dort gibt es jetzt auch verbunden **Raum wechseln**
  (`net:switch`).
- **Startplätze nach Spielernummer** (`commandRoom.SPAWN_SLOTS`,
  `spawnSlot`, `playerRank`): zwei Reihen zu vier östlich vom Tisch, 1,5 m
  auseinander. Die Nummer ist, wie viele in Haunting schon länger da sind
  (`NetSession.seniorityOf`); beim Aufbau gilt man selbst als der Neueste,
  weil die Leitung die neue Welt erst nach `init` ansagt. Weil die
  Mitspieler sich erst nach dem Verbinden melden, rückt man vier gespielte
  Sekunden lang auf den Platz nach, der dann stimmt — solange man noch nicht
  losgegangen ist (`settleSpawn`, in Bildern gezählt, nicht auf der Uhr).
- **Ein Fehler der Leitung, der dabei auffiel** (`NetSession`, `greeted`):
  Kam von einem Neuen zuerst eine Pose und dann sein `hello`, antwortete man
  nicht — er kannte einen nie richtig (Welt `hub`, Standzeit null). Jetzt
  zählt als begrüßt, wer sein `hello` geschickt hat.
- **Die Zellen** sperrt der Plan (`map/geometry.fixtureBlocks` enthält
  `commandRoom.commandBlocks`), den Körper stellt `placeCommandRoom` in die
  Physik (`commandHost.blockSolid`, `vanRig`), damit beides den Neubau des
  Gitters übersteht.
- Was hier über `space-link-terminal` und den Tisch mit vier Monitoren steht,
  hat die zweite Runde gleich darunter abgelöst.

### Die zweite Runde: ein Raum statt eines Schlauchs (Oktober 2026)

Gewünscht, in einem Zug: die Zentrale hell, kein Schlauch, getrennte Rechner
mit Bürostuhl, das Monster als Anzug statt als Rechner, Namensschilder über den
Anzügen, ein Rechner _Spiel-Einstellungen_, kein Testdeck mehr, der Katalog
wie in jeder Welt, Sitzen auf allen Sitzmöbeln, keine Sauerstoff-Uhr in der
Übung, kein Countdown am Rechner.

- **Die Zentrale ist 40 × 12 m** (`house.APRON_DEPTH`), nach Norden
  gewachsen; die Südwand mit Fensterfront und Schleuse zur Kantine bleibt.
  `COMMAND_HOME` steht jetzt in `house.ts` und hängt an der Südkante
  (`trainingLayout.ts` ist weg). Aufbau in `world3d/commandRoom.ts`:
  Nordwand von West nach Ost — Rechner _Spiel-Einstellungen_
  (`SETTINGS_SPOT`), Konsole, Titelschild, Rechner _Verbindung_
  (`LINK_SPOT`), Techniker-Anzug (`SUIT_SPOT`), Monster-Anzug
  (`MONSTER_SPOT`); im Westen die drei Schreibtische; im Osten die Sitzecke
  (`LOUNGE_SPOTS`: Sofa, Couchtisch, zwei Sessel, Kakteen); die Startplätze
  (`SPAWN_SLOTS`) in der Mitte vor der Fensterfront. Alles, was sperrt, steht
  in `commandBlocks` und damit in `map/geometry.fixtureBlocks`.
- **Seit der dritten Runde 16 × 14 m** (`house.APRON_WIDTH`, siehe unten).
- **Hell erleuchtet** (`buildDusk`): vier Deckenleuchten in einer Reihe statt
  des einen Abendscheinwerfers, `COMMAND_LAMP`/`COMMAND_LAMP_REACH`, und
  `stationLighting(...).command` ist immer 1 — auch in der dunklen Übung und
  in der echten Runde. Vier und nicht mehr, weil jedes Licht in der Brille
  jedes Pixel kostet.
- **Das Schild über der Schleuse**: `shipArt.closedTileX` sah nur die erste
  Kachel einer Tür als offen (Türen sind zwei breit, `doorEdges`) und hängte
  das Raumschild der Kantine über die Schleuse, auf den Wegweiser
  „EINSATZZENTRALE". Jetzt zählt jede Kachel der Tür.
- **Testdeck und Aufzug sind weg** (`trainingLayout.ts`, `trainingDeck.ts`,
  `COMMAND_LIFT`, `plan.LIFT_DOOR`, der Menüeintrag `orbital:labs`).
  `housePlan` und `StationTravelPlan.graph` haben ihren Parameter `test`
  verloren. Die Übungsrunde (`options.test`) und die Bot-Runde bleiben.
- **Getrennte Rechner** (`world3d/commandSeats.COMMAND_DESKS`): Rot, Gelb,
  Blau je ein `space-terminal` (2 × 1 Kacheln), vier Meter auseinander, davor
  ein Bürostuhl (`furniture-chair-desk-a`, `commandRoom.chairSpot`), der
  nichts sperrt. `A` an Rechner **oder** Stuhl öffnet den Platz
  (`bindDesk` → `openConsole`), und wer die Seite offen hat, **sitzt** auf
  dem Stuhl (`PortalWorld.sitOn`); ✕ oder `A` steht wieder auf (`standUp`).
  Die anderen sehen ihn dort sitzen (`crewPlacement` → Stuhl,
  `SEATED_EYE`). Tisch, Monitore und Hocker von früher sind weg.
- **Kein Countdown**: `StationHost.arriving` ist immer 0 (`MOVE_TIME` zählt
  nur noch für den Schubser).
- **Die Seite am Rechner sieht aus wie das Menü** (`stationUi.writeBar`,
  `.haunt__bar--desk`): links „Platz: Rot" und die Fähigkeiten, rechts
  Zahnrad und ein rundes ✕ (`[data-stand-up]`). Reiter gibt es dort keine —
  den Platz wechselt man, indem man an einen anderen Rechner geht. Der
  Zuschauer (`watch`) hat damit zurzeit keinen Ort in der Zentrale.
- **Rechner _Spiel-Einstellungen_** (`openSettings`): öffnet die Seite der
  Welt im Menü (`WorldContext.openMenu('welt')`, `App.openMenuAt`), für
  **jeden** — vorher nur für den Techniker. Seit der vierten Runde ohne Kopf
  und mit Rundentyp, „Runde starten" und Bots (siehe unten).
- **Schilder mit Namen** (`addSign`, `commandSignTexts`, `refreshSigns`
  zweimal je Sekunde): über den Anzügen „TECHNIKER" bzw. „MONSTER" und der
  Name dessen, der ihn trägt — sonst „Bot"; über den Rechnern
  „VERBINDUNG · Raum …", „SPIEL-EINSTELLUNGEN", und über jedem Schreibtisch
  Farbe, Fähigkeiten und wer dort sitzt (oder „frei").
- **Der Monster-Anzug** (`space-monster-stand`, Beine, Rumpf und Kopf von
  `Robot_Two` auf dem Ständer): `toggleMonsterSuit` nimmt den Platz `monster`
  (`sit`), stellt die Tafel auf „Monster: Mensch" und leiht die Figur des
  Roboters (`ctx.dress`). Vor der Runde läuft man wie jeder. **Beginnt eine
  Runde mit Monster, steht man an dessen Startplatz** (`driveMonster`): Der
  Stock geht über `NetMonsterPort` an den Gastgeber (`claim`, zehnmal je
  Sekunde über `tickNet`), die eigene Figur folgt dem Monster, `A` ist der
  Knopf des Monsters (`useForward` → `act('interact')`), ein rotes Licht
  (`monsterSight`) zeigt dem Monster-Spieler die Umgebung, und die Kreatur
  der Runde blendet sich bei ihm aus (`applyBlob`), bei den anderen seine
  Figur (`crewPlace` → `HIDDEN_POSE`). Nach der Runde geht es zurück auf den
  Startplatz (`stopDriving`). Ständer leer, solange einer den Anzug trägt
  (`showSuitStand`).
- **Der Katalog wie überall**: `HauntingWorld` erbt jetzt von
  `FurnishedWorld` — Möbelkatalog, Umstellen im Bau-Modus, Stationen der
  Küche; die Sitzecke steht über `spots()`/`furnishSpots()`.
- **Sitzen** (`ElementOpens` `'sit'`, `PortalWorld.sitOn`, `SIT_DROP`): Alle
  Möbel aus _Möbel → Sitzen_ (`furnitureCatalog.seat`) setzen einen mit `A`
  hin, in jeder Welt; `A`, `E` oder Klick steht wieder auf.
- **Übung ohne Sauerstoff-Uhr**: `RoundRules.step` verliert in der Übung
  (`options.test`) nie, und Telefon (`writeQuest`) wie Tafel des Technikers
  zeigen dort keine O₂-Uhr.

### Die dritte Runde: quadratisch, taghell, ein Hologramm (Oktober 2026)

Gewünscht, mit einem Bild einer Brücke mit Hologramm in der Mitte: _„Kann die
einsatz zentrale in haunting mehr in diese richtung gestaltet werden? Es sollte
nicht rechteckig sein, sondern eher quadratisch, einfach aktuell von der
breite kleiner machen. Dann finde ich es in dem raum immer noch düster."_

- **16 × 14 m statt 40 × 12** (`house.APRON_WIDTH`, `APRON_DEPTH`), mittig
  über der Kantine (x −8…8) — die Fensterfront geht genau über deren Breite.
- **Nordwand**: _Spiel-Einstellungen_ (x −7), Konsole, Titelschild,
  _Verbindung_ (x 2), Techniker-Anzug (x 4,5) und Monster-Anzug (x 6,5).
- **Die Schreibtische an der Westwand** (`commandSeats.COMMAND_DESKS`):
  Rot, Gelb und Blau (bis Oktober 2026 Blau im Osten), quer (`CommandDesk.face`), der
  Bürostuhl mittig davor auf halben Kacheln, mit dem Gesicht zur Wand
  (`CommandDesk.yaw`, auch für `crewPlacement`). Die Schilder hängen an der
  Wand über dem Tisch (`addSign` mit Drehung).
- **In der Mitte der Hologramm-Sockel** (`commandRoom.HOLOGRAM_SPOT`,
  `space-hologram`, siehe [Spielelemente](spielelemente.md#der-hologramm-sockel))
  mit dem Küken; er sperrt ein Kreuz (`commandBlocks` über
  `spotSolidBoxes`), die Ecken sind frei.
- **Sitzecke im Südosten**, Sofa mit Blick aufs Hologramm; Kakteen in drei
  Ecken; die Startplätze (`SPAWN_SLOTS`) südlich vom Hologramm, westlich der
  Sitzecke.
- **Taghell** (`buildDusk`): die vier Deckenleuchten als Raster 2 × 2, kühles
  Tageslicht (`COMMAND_DAYLIGHT`) mit flacherem Abfall (`COMMAND_LAMP_DECAY`).

### Die vierte Runde: der Rechner _Spiel-Einstellungen_ und die Bots (Oktober 2026)

Gewünscht: _„wenn ich beim haunting computer für die settings der runde das
menü öffne, will ich nicht den header sehen …"_ — und eine kurze Liste statt
Starts, Wegen und Unterseiten, dazu Bots in der Zentrale, die beim Start die
freien Plätze nehmen.

- **Ohne Kopf** (`openSettings` → `WorldContext.openMenu('welt', { bare: true })`,
  `GameMenu.openSubmenu`, `PageMenu.openSubmenu`, CSS `pmenu--bare`): keine
  Reiter, keine Pfeile durch die Reiter, das ✕ in der Titelzeile; _Zurück_
  erst auf einer Unterseite, und Zurück auf der Seite selbst macht zu. Beim
  nächsten Öffnen über den Menüknopf ist alles wie immer (`bareRoot` fällt
  beim Schließen weg).
- **Ausgegraute Zeilen** (`MenuEntry.disabled`): blass, ohne Wirkung — am
  Schirm `.pmenu__row.is-disabled`, in der Brille `UIPanel.drawRow` mit
  `globalAlpha` und `XRMenu.runSelect`, das sie überspringt.
- **Die Liste** (`HauntingWorld.menu`, `rules/menuPages.ts`):
  1. **Rundentyp: Übungsrunde** ⇄ **Echte Runde** (`haunt:round-type`),
  2. **Runde starten** (`haunt:start`; darunter, was gespielt wird und
     welche Plätze Bots nehmen — oder was fehlt); läuft eine echte Runde oder
     Vorführung, steht dort ihr Abbruch (`haunt:stop`),
  3. **Bots in der Einsatzzentrale: 0–4** (`haunt:bots`, Vorgabe 4),
  4. **Plätze & Fähigkeiten** (`haunt:seats`): Techniker und Monster sagen
     nur „Ziehe den Anzug an, um diese Rolle einzunehmen" — trägt ein Mensch
     den Anzug, ausgegraut mit seinem Namen; Rot, Gelb, Blau führen in ein
     Untermenü mit Späher, Schalttafel, Archiv als Schalter. Wer dort sitzt,
     stellt niemand mehr ein.
  5. ausgegraut **Station** und **Gegner** (`AFTER_SEATS`),
  6. _Ansicht & Komfort_ (nur in der Brille: der VR-Komfort), _Ton_,
     **_Entwickler-Einstellungen_** (`haunt:dev`: Grundriss-Vorlage),
     „Feststecken?" und _Zurücksetzen_.

  Weg sind „Jetzt: …", „Echte Runde starten", „Bots spielen lassen",
  „Übungsrunde", „Zum Techniker-Anzug", „Rollen & Aufbau", Übungslicht,
  _Einstellungen der Runde_, _Anzug & Ausrüstung_ (Linke Hand, Medkit,
  Schutzschrank) und aus der Welt Tageslauf, „Zur Einsatzzentrale" und
  „Nochmal" (`DROPPED`). Die Absichten (`startRound`, `rules/lobby.ts`)
  bleiben für die Seite am Telefon.

- **Rundentyp und Bots** (`rules/crewBots.ts`: `CrewSettings`, `loadCrew`,
  `saveCrew` unter `bgvr.haunting.crew.v1`, je Gerät). **„Runde starten"**
  (`startCrewRound`) füllt die Plätze mit `fillSeats`: Menschen behalten,
  was sie genommen haben (`takers`: Techniker-Anzug, Monster-Anzug oder Platz
  `monster`, belegte Farbplätze); die Bots nehmen den Rest, einer je Platz —
  **Techniker, dann Monster** (nur in der echten Runde; in der Übung ist es
  aus), **dann Rot, Gelb, Blau**. Ein Bot nimmt nie einen Platz, auf dem ein
  Mensch sitzt. Fehlt Techniker oder Monster und kein Bot ist übrig, sagt es
  `MISSING_TEXT`, und nichts startet. Ohne Anzug geht der Wunsch mit
  `startMessage(…, crew)` an den Gastgeber, der mit dem verteilt, was er sieht
  (`readStart().crew`). „Warten, bis alle gewählt haben" heißt hier: verteilt
  wird erst beim Druck auf „Runde starten".
- **Die Bots als Figuren** (`world3d/commandBots.CommandBots`, Roboter aus
  dem Regal: 4GTN und Kampf-Mech): schlendern durch die Zentrale
  (`strollPoint`, Hirn `errand`) und setzen sich aufs Sofa, wenn es frei ist
  (`LOUNGE_SEATS`, Sofa von der Seite her, Sessel von Norden; sitzt man selbst
  darauf, `seatTaken`, stehen sie auf). Sofa und Stuhl stehen auf gesperrten Zellen: Der Bot wird
  auf den Sitz versetzt (`Npc.warp`) und sitzt dort ohne Zylinder
  (`Npc.hold('sit', …, at)` → `perch`). Beim Start bekommt jeder Bot mit Platz
  seinen Auftrag (`assign`): an den Schreibtisch seiner Farbe und hinsetzen,
  oder an den Anzugständer — dann ist er in der Runde und verschwindet aus der
  Zentrale. Nach der Runde (`release`, aus `tick`) sitzen und schlendern alle
  wieder. Jedes Gerät zeigt seine eigenen; sie gehen nicht übers Netz.
- **Der Monster-Anzug geht durch die Tür** — solange keine Runde läuft
  (`monsterWalkers` in `doorOccupants`; beim Gastgeber mit Kern als
  `FlatRound.guests`). In der Runde ist er das Monster.

Was weiter unten über die Lobby der Startseite, „Web 3D", „Enter VR", den
Reiter „Techniker" als Weg an den Stock und die Brille, die den Anzug von
selbst trägt, steht, ist die Geschichte bis Oktober 2026.

**Das 1-m-Gitter und das Ende der gemalten 2D-Welt** (Paket H, September
2026, `docs/plan-haunting-1m.md`) — was seither gilt, in Zahlen und Namen:

- **Die Kachel ist ein Meter** (`nav/navTile.TILE` = 1). **Seit Oktober 2026
  ist die Station Kachel für Kachel nach der Vorlage des Besitzers gebaut**
  (`stationMap.ts`, `docs/orbital/station-vorlage.webp`), im Maßstab
  **20 Pixel = 1 m** — gewünscht: _„die Boden und Wandbekleidung passen nicht
  zum Boden Bild Rahmen von Raumschiff"_, dann _„Bitte auf 20px = 1m"_. Vorher
  war sie eine Tabelle von Rechtecken, nur ungefähr abgepaust (24 Pixel =
  1 m), und die Wände lagen neben den gelben Linien.
  - `STATION_MAP` ist ein Textbild: ein Zeichen je Kachel, `.` leer, `:` Gang,
    ein Großbuchstabe eine Kachel des Raums (`house.STATION_ROOMS` nennt Name,
    Art, Merkmal), derselbe Buchstabe klein eine **Schrägkachel**. Welche Ecke
    abgeschnitten ist, sagen die Nachbarn (`house.stationShapes`).
  - Ein Raum hat dafür eine **Form** (`HouseRoom.shape`: Kachel → `null` oder
    die abgeschnittene Ecke); `rect` ist nur das umschließende Rechteck, und
    Rechtecke zweier Räume dürfen ineinanderragen. Alles, was einen Raum
    Kachel für Kachel fragt, geht über `cutAt`, `cutOf`, `roomTiles`,
    `plainTiles`, `insideSpace`, `spaceHolds`, `roomOutline`, `cutWalls`,
    `straightWalls` und `boxInShape` — die kennen Form und Rechteck mit
    Schrägecken (`cuts`, das Haus außerhalb der Station) gleichermaßen.
  - Wandnachbarn (`roomGraph`) und Türen (`connectStation` → `sharedWith`)
    zählen Kacheln, nicht Rechtecke: Eine Nische hat Wände mitten im Rechteck.
  - **Die Gänge folgen drei Regeln des Besitzers** (September 2026,
    `stationRules.ts`, geprüft über 60 Samen in `stationRules.test.ts`):
    _„Gänge sind höchstens 4 Felder breit"_, _„zwischen zwei parallelen
    Gängen liegen ebenfalls nur 4 Felder"_, _„keine zwei Türen direkt
    hintereinander"_. **Ein Feld ist eine halbe Kachel** (`CELL` = 0,5 m) —
    so hat der Besitzer das Wort beim Zellgitter selbst eingeführt
    ([Zellgitter](zellgitter.md): _„Jede Kachel wird in vier kleine Felder
    geteilt"_), und so heißt es im Menü (_Belegte Felder_). Also:
    - **Jeder Gang ist zwei Kacheln = vier Felder breit** — so breit wie
      eine Tür (`STATION_DOOR_SPAN`), zwei Figuren nebeneinander. Gemessen
      ohne Richtung: Nirgends liegt ein Quadrat von 3 × 3 Kacheln ganz auf
      Gangboden (`corridorWidthViolations`), eine Kreuzung zweier schmaler
      Gänge ist also nicht breit. Vorher waren es meist drei Kacheln, an
      Kreuzungen bis zu acht.
    - **Parallele Gänge**: Liegt auf zwei benachbarten Zeilen (oder Spalten)
      zwischen denselben zwei Gangkacheln **nur Leere**, laufen dort zwei
      Gänge nebeneinander, und die Lücke ist genau zwei Kacheln
      (`parallelGapViolations`). Liegt ein Raum dazwischen, zählt es nicht —
      der ist so tief, wie er gezeichnet ist.
    - **Türen**: Zwei Türen eines Raums oder Gangs, die in **verschiedene**
      Nachbarn führen, liegen Mitte zu Mitte mindestens `STATION_DOOR_GAP`
      = 3 m = sechs Felder auseinander (`doorChainViolations`) — kein
      Stummelgang von ein, zwei Kacheln zwischen Gang und Raumtür, keine
      Schleuse aus zwei Schotten, keine zwei Türen genau gegenüber über
      einen Gang. Jeder Gang läuft deshalb bis an die Wand des Raums, in den
      er führt (MedBay, Communications, Electrical hatten Stummel).
      `connectStation` rechnet die Fugen zwischen Gängen zuerst und setzt
      jede Raumtür an die Stelle der Wand, die am weitesten von den anderen
      Türen weg ist (gedeckelt bei 3 m, danach zählt die Nähe zur Mitte).
      Zwei Türen in denselben Gang bekommt ein Raum nur, wenn er groß ist
      (`SMALL_ROOM_TILES`) und beide die Regel halten.
      **Nachgeprüft (zweite Runde):** Die Regel zählt je Raum und je Gang;
      zwei Türen, die sich keinen Raum teilen — zwei Raumtüren beiderseits
      der Fuge zwischen zwei Gangstücken —, fragt sie nicht. Ein Test misst
      deshalb die ganze Station gegeneinander (`stationRules.test`,
      „Raum–Gang–Raum", jeder sechste Same): nirgends zwei Türmitten unter
      sechs Feldern. Die kürzesten Gänge zwischen zwei Räumen
      (Cafeteria-Ostgang, Admin-Ostgang) sind drei Kacheln lang — Tür, drei
      Meter, Tür: genau die Grenze.
    - **Türen gibt es nur zwischen Raum und Gang** (zweite Runde,
      Nacharbeit). Bis dahin stand an jeder Fuge zwischen zwei Gangstücken
      ein Schott, und im Gang sah man Tür hinter Tür. Jetzt ist die Fuge ein
      **offener Durchgang** (`HouseDoor.passage`, `connectStation`): Der Gang
      läuft durch — keine Wand im Plan (`housePlan` räumt die Kanten mit
      `clearWall` statt `plan.door`), kein Blatt, kein Rahmen, kein Hebel,
      kein Knopf, kein Schalter der Tafel (`buildPanel` bekommt
      `leafDoors`), keine Tür auf Karte, Archiv und Papierkarte, und
      schließen kann ihn nichts (Riegel, Schlag des Monsters, Störung,
      Siegel hinter dem Techniker fragen alle `leafDoors`). **Als Eintrag in
      `spec.doors` bleibt er** — immer offen —, weil Raumgraph, Hören,
      Sicht, Lärm und Wege ihn als Verbindung brauchen; im Schnappschuss
      trägt er `MapDoor.passage` (offen, nie gesperrt). Das Schild über der
      Kreuzung (`signposts`) bleibt. `stationRules.passageDoorViolations`
      prüft: jede Verbindung zweier Gänge ist ein Durchgang, kein Durchgang
      liegt an einem Raum; `doorChainViolations` zählt nur noch Türen mit
      Blatt. In der Station mit 14 Räumen sind es drei Fugen, alle
      Einmündungen (O2-Ostgang ↔ Navigation-/Admin-Gang, Security-Westgang
      ↔ Reactor-Ostgang). Was im Gang weiterhin wie „Tür neben Tür"
      aussieht, sind die zwei Türen großer Räume in **denselben** Gang
      (MedBay: 3 m auseinander, Regel 3 lässt sie zu).
    - **Vier Felder sind breit genug** — für den 2 × 2-Block, auf dem
      Techniker der Runde, Bots und Monster gehen (`AGENT_CELLS`):
      `stationNavigation.test` („reaches every room through the four-field
      corridors") schickt ihn von der Zentrale in jeden der 14 Räume (drei
      Samen) und geht den Weg Zelle für Zelle ab. Im Bild (Ego-Sicht am
      Bildschirm, Draufsicht) ist der Gang zwei Meter breit, davon gehen die
      gelben Stoßleisten ab; man sieht bis zur Tür am Ende, die Türknöpfe am
      Boden liegen im Weg, aber flach. In der Brille selbst ist das noch
      nicht nachgeprüft.
    - Die Gänge sind in `STATION_MAP` neu gemalt; die Räume nicht, bis auf
      **Shields, eine Kachel breiter** (die Westtür liegt jetzt tiefer, und
      die Einrichtung fand bei 11 von 300 Samen keinen Platz mehr; die
      Klappe `vent-shields` wandert mit an die neue Ostwand). Die
      Grundriss-Vorlage am Boden wird seither aus dem gebauten Grundriss
      gerechnet (siehe _Die Vorlage am Boden_) und zeigt die Gänge so
      schmal, wie sie sind.
      `stationRooms` legt die `:`-Kacheln zu Rechtecken zusammen.
  - **Kein Raum berührt einen anderen** (`roomGraph.test`: keine Wandnachbarn
    ohne Tür); wo die Zeichnung zwei Schrägen dichter zusammenlegt, ist eine
    Schräge eine Kachel länger (Cafeteria unten rechts neben O2).
  - **Wo die Einrichtung nicht passt, ist ein Raum eine Kachel größer als
    gezeichnet** (O2, Navigation), und ein kleiner Raum (unter
    `SMALL_ROOM_TILES` = 45 Kacheln) bekommt nur ein Hüllenfenster
    (`stationWindows`) — geprüft über 300 Samen, beide Raumzahlen. Wer die
    Karte ändert, prüft wieder so viele (`stationLayout` wirft sonst „No safe
    station furniture layout").
  - Die Lüftungsklappen (`vents/ventNet.data.ts`) stehen auf ganzen Kacheln
    an einer Wand des Raums, nie in einer Tür.
  - `STATION_BOUNDS` ist das Rechteck der Karte (65 × 37 m ab −34/−52),
    `HOUSE` 40 × 30 m, Vorplatz `APRON` 40 × 5 m nördlich der Cafeteria,
    Aufzug `COMMAND_LIFT` 2 × 2. Lehrzimmer: `EAST` = Ostrand + 15 m.
- **Die Vorlage am Boden** (`world3d/blueprint.ts`, `blueprintArt.ts`):
  _Optionen → Grundriss-Vorlage_ (im Weltmenü _Grundriss-Vorlage: an/aus_)
  legt die Zeichnung als Bild auf den Boden, gemerkt je Gerät
  (`localStorage` `haunting:blueprint`). Eichung: **20 Pixel = 1 m**, die
  beste Deckung aller Wandlinien mit den Kachelkanten — Pixelspalte 52 ist
  `x = −34`, Pixelzeile 36,2 ist `z = −52`. Das Bild
  `public/haunting/station-outline.png` war zuerst aus der Zeichnung
  gepaust; seit die Gänge vier Felder breit sind, passte es nicht mehr
  (breite grüne Gänge unter schmalen Wänden). **Jetzt wird es aus dem
  gebauten Grundriss gerechnet** (`world3d/blueprintDrawing.ts`:
  `roomOutline` je Raum und Gang, Wände aus `map/geometry.wallSegments`
  samt Türlücken, Fenster hellblau) und mit
  `SMOKE_EXECUTABLE=/opt/pw-browsers/chromium node tools/station-outline.mjs`
  im Chromium gerastert — **wer `stationMap.ts` ändert, lässt das noch einmal
  laufen**. Dasselbe Werkzeug schreibt das Vorschaubild der Startseite
  (`public/worlds/haunting.webp`, 480 × 270, die Zeichnung vor einem
  Sternenfeld aus festem Samen). `blueprint.test` prüft, dass jede
  Raummitte höchstens 1,5 m neben der Zeichnung des Besitzers liegt,
  `blueprintDrawing.test` Fläche je Raum und Gang, Wände und Bildgrenzen.
- **Die schrägen Wände** (45°-Wände der Vorlage). Die Schrägkacheln stehen in
  der Karte (`STATION_MAP`, kleine Buchstaben); außerhalb der Station gibt es
  noch Ecken als `HouseRoom.cuts` (Ecke und Länge, `'sw2 se2'`).
  - Die Kacheln auf der Diagonale tragen eine Schräge (`GridPlan.slope`),
    die Kacheln dahinter gehören zu keinem Raum (`roomAt` → `null`).
  - `plan.stationSpace` baut Boden und Wände je Kachel. Zu den beiden
    Außenseiten der Ecke hat eine Schrägkachel keine Wand, denn die Schräge
    ist die Grenze.
  - Gegangen und gesucht wird darüber auf dem Zellgitter wie überall
    (`stationCellGrid` liest die Schrägen).
  - Gezeichnet werden alle Wände als Regalstücke (`grid/shelfWalls.ts`,
    `HauntingWorld.placeStationWalls`).
  - **Hinter der Schräge ist kein Boden** (September 2026, Wunsch des
    Besitzers): Jede Schrägkachel trägt nur ihre innere Hälfte
    (`GridPlan.halfFloor`, gesetzt in `plan.stationSpace`, gezeichnet als
    dreieckiges Stück `grid/halfFloor.ts`, nicht zu Rechtecken
    zusammengelegt in `StationPlan.solids`). Vorher lag dort eine ganze
    Platte, und ein dunkles Dreieck (`shipArt.cutCaps`, entfallen) deckte die
    äußere Hälfte zu — von außen stand es über. Gehen ändert sich nicht
    (`stationCorners.test`, `halfFloor.test`).
  - **Falle**: Die Welt räumt die Schrägen aus dem Plan (`clearPlanWalls`,
    sie stehen als Regalstücke) und tauscht den Plan bei jeder Tür aus
    (`GridPlan.replaceWith`). Beides nahm den halben Boden zuerst mit — die
    Station stand wieder auf ganzen Platten, und die äußeren Hälften schauten
    als graue Stufen unter den Schrägen hervor. Jetzt bleibt er
    (`slope(…, keepHalfFloor)`, `replaceWith` kopiert ihn; `halfFloor.test`).
  - Karte (`wallSegments`, `roomOutline`), Archiv und Papierkarte
    (`HauntingWorld.wallsOf`) zeichnen die Schräge mit.
  - Türen, Klappen, Fenster, Merkmale, Aufgaben und Sicherungskasten liegen
    nie auf einer Schrägkachel (`plainTiles`, `stationCorners.test`).
  - Möbel stehen ganz auf der Innenseite und halten von Schrägen und Nischen
    Abstand (`stationLayout.cutFree` → `boxInShape`).
- **Von oben sieht man nur, was die Figur sieht** (`stationVisibility.
topDownRooms`, `world3d/topDownFog.ts`): den eigenen Raum und **ganze**
  Nachbarräume, deren verbindende Tür gerade offen steht — **dasselbe Blatt,
  das man auffahren sieht** (`HauntingWorld.leafOpen`: die Automatik
  `openDoors` und jemand höchstens zwei Felder davor, `approachedDoors`;
  verriegelt zählt nie). Gewünscht (Oktober 2026): _„wenn der nächste raum
  sichtbar geschaltet wird (von oben) auch die tür bereits aufgehen, bzw.
  beide sind aneinander gekoppelt (für den jeweiligen spieler)"_ — vorher
  fragte die Sicht nur die Automatik, und der Nachbar stand offen da, während
  das Blatt noch zu war. Jeder Spieler rechnet beides bei sich.
  Die Wände vorn gehen von oben weg wie in jeder Welt (_Grafik → Wände
  vorn_, `grid/roomWalls.ts`); die Decke im Plan hielt das bis Oktober 2026
  auf (`roomWalls.lidLike`, siehe `docs/agents/grafik.md`). Ein Gang
  zählt samt allen Stücken, die über offene Durchgänge (`passage`) daran
  hängen, als ein Raum. Weiter reicht es nicht: Der Raum hinter dem Nachbarn
  bleibt dunkel. Die Einsatzzentrale bleibt aus der Cafeteria sichtbar (Glas).
  Wunsch des Besitzers (September 2026, vom Handy): _„Eigener Raum und der
  andere Raum, wo die Tür geöffnet ist, aber sauber eben."_ Vorher zeigte ein
  Abstand von 6 m zur Türmitte (`TOP_DOWN_REACH`, entfallen) den Nachbarn
  angeschnitten.
  - **Die Deckel sind Blöcke** (`lidPieces`): vom Boden bis knapp über die
    Wandkrone (`LID_TOP`), Kachel für Kachel genau im Umriss des Raums. Zu
    einem anderen Raum enden sie auf der Wandmitte, nach draußen reichen sie
    `LID_OUTSET` = 35 cm über die Wand (samt gelbem Sockel); eine
    Schrägkachel trägt nur ihre innere Hälfte, schräg nach außen geschoben.
    Die alten Deckel waren flache Rechtecke auf Wandhöhe, so groß wie
    `rect` — bei geformten Räumen nur das umschließende Rechteck, also über
    Nischen des Nachbarn; und weil die Kamera schräg schaut, lag der Deckel
    im Bild versetzt, und unter seiner Kante schauten Boden und Wände des
    Nachbarn als Streifen hervor. Durch die Seiten eines Blocks sieht man aus
    keinem Winkel mehr hinein, auch nicht durch eine offene Tür eines
    sichtbaren Nachbarn. `topDownFog.test` prüft Umriss, Wandmitte, Überstand,
    Schrägen und Höhe, `stationVisibility.test` die Regel.
  - **Sie sehen aus wie das Dach der Station**, nicht wie schwarze Hochhäuser
    (Rückmeldung zur ersten Fassung): oben ein dunkles Blaugrau
    (`ROOF_COLOUR`, etwas heller als der Weltraum) mit Plattenfugen alle 2 m
    in Weltkoordinaten (Canvas-Textur, ohne DOM einfarbig), die Seiten
    dunkler (`SIDE_COLOUR`), an der Oberkante ein feiner heller Rand
    (`LineSegments`). Die Höhe ist echt — `LID_TOP` = Wandhöhe + 4 cm, ohne
    Skalierung; ganz schwarz ließen sich Oberseite und Seiten nur nicht
    unterscheiden. Achtung: Das Dach ist einseitig gezeichnet, die Dreiecke
    laufen von oben gesehen gegen den Uhrzeigersinn (der Test prüft die
    Normale).
  - Vorher fragte `cullRoomArt` auch von oben, ob eine Türöffnung im
    Blickfeld liegt — von oben ist das jede —, und das Telefon des Technikers
    blendete gar nichts aus, weil `ui` gesetzt war. Ganz sehen darf nur, wer
    zuschaut (Tafel, Archiv, Bot-Runde).
- **Aus den Augen sieht man durch Türen hindurch — und nur durch das Stück
  Bild, das sie freigeben** (`stationVisibility.portalRooms`, September 2026).
  Jeder Raum trägt ein Rechteck im Bild; der Raum hinter einer Tür bekommt
  das seines Vorgängers, beschnitten auf die Türöffnung. Vorher genügte es,
  dass eine Tür **irgendwo** im Blickkegel lag, und die Einsatzzentrale zählte
  als „kein Raum", also alles: aus der Zentrale durch die Glaswand bis zu 596
  Aufrufe im Hauptbild, jetzt 378; aus der Cafeteria im Mittel 254, jetzt 157
  (`docs/agents/grafik.md`, „Die Messstrecke der Welten"). Der Vorplatz gilt
  jetzt als vor der Glaswand des Eingangsraums; von oben bleibt alles, wie es
  war (`topDownRooms`).
- **Die Station läuft auf dem Zellgitter** (September 2026, der Wunsch des
  Besitzers: „nur ein System für die Welten"; `map/stationCells.ts`,
  `docs/agents/zellgitter.md`). Ob man irgendwo gehen kann, entscheiden in
  der 2D-Runde wie im Schiff allein die halben Kacheln; die 3D-Welt ist nur
  Darstellung.
  - **Das Gitter**: `stationCellGrid(spec, graph)` über dem Graphen des
    Bauplans (`StationTravelPlan.graph`, Türen zu nach Liste), begrenzt auf
    `missionExtent` (die Lehrzimmer gehören nicht dazu). Die Einrichtung des
    Packers sperrt jede Zelle, in die sie 15 cm ragt
    (`stationFixtureCells`, wie `GridPlan.furnitureCells`).
  - **Bewegung**: Techniker und Monster der Runde (`FlatRound`) stehen auf
    Blöcken von `AGENT_CELLS` = 2 × 2 und gehen mit `moveOnCells`
    (`StationCells.move`). `geometry.walkable`/`slide` bewegen niemanden
    mehr.
  - **Wegsuche**: `stationRoute` ist A\* auf demselben Gitter
    (`CellGrid.search`, Aufschlag `dread` für `RouteAvoid`), danach ein
    Schnurzug, dessen Strecken der Block frei abgehen kann (`lineClear`).
    Das alte 0,25-m-Raster (`buildGrid`, `softenCorners`) ist weg; der
    Parameter `clearance` bleibt nur für die Aufrufer.
  - **Treffer**: Der Abstand für `CONTACT` zählt von Blockmitte zu
    Blockmitte (`blockGap`), nicht zwischen den gezeichneten Stellen.
  - **Im Schiff**: `HauntingWorld.cellBlocked` stellt die Einrichtung auf
    das Gitter des Spielers — auch wer von der Physik getragen wird
    (Mitspieler, Lehrzimmer), geht nicht durch einen Schrank.
- **Die Tür ist eine ganze Kachelkante**: `house.STATION_DOOR_W` = `TILE`
  = 1,0 m, **ohne Pfosten** (`levelBuild.doorParts` lässt den Pfosten bei
  Breite null weg; `stationNavigation.buildGrid` legt dann keine
  Pfostenkästen). Begründung (aus der Zeit vor dem Zellgitter, die Breite
  gilt weiter — ein 2 × 2-Block ist genau eine Tür breit): Auf dem 0,25-m-Raster der Wegsuche
  (`SUBDIVISIONS` = 4) passt ein Körper von `MONSTER_RADIUS` = **0,3** durch
  1,0 m (Streifen 0,4 m, Rasterpunkte bei ±0,125); mit 0,8 m und Pfosten
  läge kein Rasterpunkt mehr im Streifen. `stationRoute` nimmt 0,3 als
  Vorgabe; `PLAYER_RADIUS` bleibt 0,24. Metrische Konstanten, die vorher „eine
  Kachel" meinten, stehen jetzt in Metern: `haunt.SLAM_REACH` 3,75,
  `DOORWAY_CLEAR` 1,9, `technicianBot.DREAD_CORE` = `CONTACT` + 2,5,
  `flatNavigator.WAIT_DEPTH` 0,55, `geometry.doorPath` Tiefe 0,55.
- **Die Hülle**: `StationPlan.solids()` legt Böden je Raum und Wände in
  Läufen zusammen (`mergeFloors`, `mergeWalls`), `batchGridGeometry()` ist
  **false** — der Kern ghostet Wände vor der Figur nur je Quader. Die Decke
  bleibt als Masse auf `level + 1`; was Haunting selbst an die Decke hängt
  (Lampenscheiben, Drehleuchten), trägt `userData.level = 1`, damit die
  Kamera von oben es mit der Decke abschneidet (`core/cutaway.ts`).
- **Licht im Notfall und Lampen aus dem Regal**: Im Notfall (Notlicht oder
  Alarm der Bot-Runde, verlorene Runde) leuchten die brennenden Raumlampen rot
  und pulsieren; Lampen aus dem Regal folgen dem Board ihres Raums
  (`lampBook.controller`, `boardLit`). Ausführlich in [Lampen](lampen.md#die-station).
  `shipArt`: eine Deckplatte je Kachel (Schachbrett), ein Pfosten je Meter
  Wand, Paneele `TILE − 0,2`; an einer Ecke mit Tür lässt die Wand daneben
  0,34 m frei (`cutPlus`/`cutMinus`), Raumschilder nie breiter als die Wand.
- **Die Ansicht von oben ist die des Kerns**: `HauntingWorld.ownsFlat` ist
  **false**; _Menü → Ansicht_ schaltet wie überall (`core/TopDownCamera.ts`,
  `App.topDown`, `FlatControls`). Der Gierwinkel der Runde kommt von oben aus
  dem Gestell (`HauntingWorld.lookYaw`), sonst aus der Kamera. **Weg** sind
  `map/flatMode.ts`, `map/flatScene.ts`, `map/flatArt.ts`, `map/toolIcons.ts`,
  `map/flat.css`, `map/controls.css` (→ `map/joystick.css`, nur der Stock),
  `map/puzzleOverlay.ts`, `monster/monsterSession.ts`, `desktopControls.ts`,
  `world3d/shipControls.ts`, `rules/lobby.View`/`viewSwap`/`VIEW_LABELS`,
  `worldMenu.opensFlat`/`flatWanted`, das Häkchen „2D-Welt von oben" und der
  Eintrag `haunt:view`, `HauntingWorld.switchView`/`openFlat`/`closeFlat`/
  `enterFlat`/`leaveFlat`/`stepFlat`/`flatShared`. Geblieben ist der
  **Rechenkern** (`flatKernel.ts`, `map/flatRound.ts`, `geometry.ts`,
  `visibility.ts`, `extract.ts`, `mapSnapshot.ts`, `noise*`, Monster, Regeln,
  Audio, Schächte) und die **Karte der Telefone** (`map/mapView.ts`, `views/`).
  Absätze weiter unten, die die gezeichnete 2D-Welt beschreiben, sind
  Geschichte — was dort über Runde, Regeln und Karte steht, gilt weiter.
- **Der Techniker am Bildschirm spielt mit dem Kern**: Alles, was
  `ShipExperience.bind` bekommt, ist beim Kern als `Usable` angemeldet
  (`ShipHost.usable` → `PortalWorld.addUsable`); `A`/`E` gehen durch
  `HauntingWorld.useForward` — Sonderfälle (`ShipExperience.useSpecial`:
  Runde vorbei, im Schrank, Medkit), dann `pickUsable`, sonst der
  Lichtschalter (`useEmpty`). Vor der **offenen** Kiste nimmt `A` das Teil;
  an der Konsole öffnet `A` den Wartungskasten und klappt die Tafel mit dem
  Rätsel auf (`useConsole`). Der Werkzeug-Knopf des Kerns (`#hud-tool`,
  `HauntingWorld.toolChoice` → `ShipExperience.toolChoice`/`chooseTool`)
  wählt Lampe, Radar, Röntgen, Medkit; die Bildschirmhand des Kerns bleibt
  leer (`defaultScreenTool` → `null`). Tasten `1`/`2`/`G`, die Knöpfe „Linke/
  Rechte Hand", Kartenübersicht und Freiflug sind weg; **`Strg` duckt**
  (plus Umschalter **Ducken** in der Tafel) — die eine Taste, die die Welt
  neben dem Kern behält. Der HUD-Streifen ist am Bildschirm DOM
  (`.orbital-hud`, `paintHudDom`), in der Brille weiter der an der Kamera.
  Der Bordstock der Seite läuft, sobald jemand den Stock nimmt
  (`syncTouchStick`). In der Bot-Runde steht das Gestell von oben auf dem
  Bot (`followBotCamera` mit `ctx.topDown`); „Freie Kamera" ist die Figur,
  die läuft. Ein Monster-Telefon ohne Techniker im Raum bekommt keine Karte
  mehr, sondern den Satz `MONSTER_NEEDS_TECHNICIAN`.
- **Die Simulation geht durch die Türen** (`roundSim.move`, `portalPoint`)
  statt auf die Mitte des Nachbarn zu, und **Gefahr ist, was zu Fuß nah ist**
  (`roomGraph.walkingGap`, in `roundSim` und `rules/technicianBot.ts`): Die
  Cafeteria ist zwanzig Meter breit, ihre Mitte liegt von jeder Tür zwölf
  Meter entfernt — gemessen über die Mitten fühlte der Techniker ein Monster
  sechs Meter hinter der Tür nie. Die Gewichte (`botTuning.DEFAULT_TUNING`)
  und `botTraining.test.BOT_RATES` sind auf dem 1-m-Gitter nachgelernt.

**Die Einsatzzentrale (`APRON`) liegt nördlich an der Cafeteria**, nicht mehr
am Südrand hinter einem eigenen Andockkorridor. Die Schleuse
(`commandDoorTile`) geht mitten in die Kantinenwand, der Rest derselben Wand
ist Glas (`commandWindows`), und `spec.entryRoom` ist damit ein echter
Missionsraum statt eines Ganges. `APRON_INNER` ist die Reihe an der
Fensterfront (Tisch der Einsatzzentrale, Terminal, Rückkehrpunkt), `APRON_OUTER` die Reihe mit den
Hüllenfenstern (Abendlicht, Aufzug `COMMAND_LIFT`). Wer eine
Position auf dem Vorplatz braucht, rechnet sie aus diesen beiden Konstanten
und nicht aus `APRON.z` plus einer geratenen Zahl.

**Karte, Geometrie und Art**

- `generateHouse(seed, roomCount)` baut für Stationsaufrufe immer die feste
  Skeld-Anordnung mit 14 Räumen; alte Raumzahlen werden auf 14 normalisiert.
  Namen, Raumtypen, Rechtecke und Türen bleiben über Seeds gleich. Seeds
  verändern Aufgaben/Einrichtung. Der historische Aufruf ohne Raumzahl bleibt
  für alte Haustests erhalten. Separate `spec.passages` werden aus Gangstreifen
  ohne Überlappung erzeugt und tragen **eigene Namen** (`namePassages`: der
  Raum mit der längsten gemeinsamen Wand plus Himmelsrichtung, etwa
  „Cafeteria-Südgang"); der Name steht auch auf dem Gangboden
  (`shipArt.addCorridorName`). Manche Räume haben wie in der Vorlage nur einen
  Eingang. `stationBounds(spec)` statt `HOUSE` für Stationsbounds verwenden,
  `missionExtent(spec)` dort, wo die Einsatzzentrale dazugehört (Wegsuche).
  Die Kontur nutzt rechtwinklige Gridmodule, noch keine 45°-Wände.
  Die Lehrzimmer liegen jetzt bei x≥26 Rasterfeldern außerhalb der Karte.
- `fixtureDimensions.ts` ist der Maßkatalog. `stationLayout.ts` reserviert
  Wandabstand, Türlandungen, Bedienpunkte, Raumdurchquerung und Schachtzugänge.
  Keine separat geratenen Positionen in Art-/Interaktionscode einführen.
  **Die Gasse zu einem Bedienplatz ist breiter als der Spieler** (`LANE`):
  Zwischen zwei Modulen blieben einmal acht Zentimeter — auf dem Papier ein
  Weg, im Raster der Wegsuche keiner, und der Techniker meldete eine ganze
  Runde lang „Weg blockiert". `roomDressing` füllt die Räume darüber hinaus:
  drei Tische, Kantinenausgabe und Wasseraufbereitung in der Kantine, in fast
  jedem anderen Raum eine Insel in der Mitte.
- `fixtureModels.ts` baut abgerundete Geräte, Tanks, Leitungen, Regale, Kojen,
  Fracht und Konsolen. Geometrie wird je Material zusammengefasst; technische
  Grenzmaße bleiben testbar. `shipArt.ts` zeichnet helle Marine-Paneele,
  Raumfarben, Deckfugen, Wegmarken, doppelseitige Schilder mit Wandabstand,
  Kreaturen und den Demo-Techniker. **Boden und Wände kommen seit September
  2026 aus dem Regal** (siehe _Boden, Wände und Türknöpfe aus dem Regal_);
  Konsolen, Geräte und Schilder sind weiter gebaut. **Wer darin herumläuft,
  kommt aus dem Regal** (siehe _Wer im Schiff einen Körper hat_).
- **Boden, Wände und Türknöpfe aus dem Regal** — die Station zieht wie die
  Testwelt auf „Grundriss gebaut, Bild aus dem Regal" um:
  - **Boden**: `HauntingWorld.floorPlate` gibt jeder Kachel
    `prototype-bits/Floor.glb` (die erste der drei Bodenplatten des Pakets);
    die Bodenquader gehen aus dem Bild, sobald die Platten liegen. Die
    gezeichneten Deckplatten (`shipArt.floor`) sind weg, die Markierungen
    darauf (Kanten, Pfeile, Gangnamen, Abteilungszeichen) bleiben.
  - **Wände**: die Prototyp-Wand mit dem gelben Sockel
    (`world3d/stationWalls.ts`, `prototype-bits/Wall.glb` und `Wall_Half.glb`,
    2 × 2 m bzw. 1 × 2 m wie die grüne Restaurantwand,
    `kaykitFit.KAYKIT_FILE_SCALE`). Jeder Wandlauf des Grundrisses
    (`wallRun`: voll hoch, eine Wanddicke, ganze Kacheln, kein Türteil) wird mit
    Stücken von zwei Kacheln und am ungeraden Ende einem halben belegt
    (`runPieces`), in die Höhe auf `PLAN_WALL_H` gestreckt und je Ende um
    `WALL_REACH` verlängert (die Ecken schließen). Die Quader bleiben als
    Körper, Wegsuche und Ghosting stehen; ihr Material (`solidMaterial`, ein
    eigenes je Welt) wird unsichtbar, sobald die Wände dastehen. Von oben steht
    jeder Lauf als eigenes Netz da und wird mit seinem Quader durchsichtig
    (`GridWorld.wallGhosted` → `StationWalls.ghost`), aus den Augen sind die
    Läufe je 16-m-Feld verschmolzen (21 Netze statt 131). Tür- und
    Fensterteile bleiben gebaute Quader im Grau der Wand (`tint`). Die
    gezeichneten Pfosten, Paneele, Sturzleisten und Rohre (`shipArt`) sind weg.
    Neu in `GridWorld` dafür: `solidMaterial`, `gridSolidBuilt`,
    `gridRebuilt`, `wallGhosted`.
  - **Seit Oktober 2026 stehen die Wände aus dem Regal, wie in der Testwelt**
    — gemeldet: _„die haunting nutzt nicht die gleichen walls wie in test
    welt, da in haunting die wände nicht sauber durchgängig sind. Bitte sowas
    komplett vermeiden"_. Der Grundriss der Welt hat keine festen Wände mehr
    (`HauntingWorld.stationPlan` → `shelfWalls.clearPlanWalls`); jede feste
    Wand und jede Schräge des vollen Grundrisses wird ein Regalstück
    (`HauntingWorld.placeStationWalls` → `shelfWalls.planShelfWalls`):
    ungestreckt, ganze und halbe Stücke auf den Fugen, unter 45° ein ganzes je
    Kachel — dieselbe Rechnung wie der Wandparcours (`test/zones/wallLab.ts`).
    Sie blocken nur über das Gitter (`GridWorld.collectWalls`) und lassen sich
    im **Baukasten** verschieben und ersetzen (_Menü → Baukasten_: Regal,
    Spielmodus, Weltänderungen). Das Hören zählt sie als Wand
    (`perception.acousticField`, `GridWorld.shelfWallAt`). `stationShelf.test`
    prüft, dass sie jede Kante und Schräge genau einmal decken. Die Runde selbst
    (`StationTravelPlan`, Monster, Bots) rechnet weiter mit dem vollen
    Grundriss. Der Absatz darüber (`StationWalls`-Läufe) gilt nur noch für
    Türen und Fenster.
  - **Die Station ist fest** (`STATION_SEED`): Grundriss, Fenster,
    Sicherungskasten und Aufgaben kommen jedes Mal gleich, damit ein Umbau im
    Baukasten beim nächsten Laden wieder passt. Umbauten gehen als
    Weltänderungen heraus und werden in den Code übernommen.
  - **Türknöpfe** (`world3d/doorButtons.ts`): vor und hinter jeder Tür ein
    Knopf aus `platformer/green|red/button_base_*.glb`, grün, solange die Tür
    aufgeht, rot, solange sie gesperrt ist (`HauntingWorld.doorLocked`).
    Gewünscht: _„wenn man drauf tritt, öffnet sich die Tür (rein visuell,
    theoretisch ist die Tür immer offen) … ist eine Tür verschlossen, sind die
    Bodenplatten rot und man kann nicht durch."_ Genau so: Durchlassen tut
    weiter die Automatik (`automaticDoors.ts`, ihr Auslöser reicht über beide
    Knöpfe), die Blätter fahren aber erst auf, wenn jemand höchstens **zwei
    Felder** vor der Tür steht (`DOOR_OPEN_DEPTH` = 1,5 m von der Kante bis
    zur Mitte der Figur; gewünscht: _„die Türen müssen sich nicht ein Feld
    davor öffnen, sondern 2 Felder"_ — vorher war es die Kachel des Knopfs,
    also ein Feld Luft; `buttonPressed`, `pressButtons`, `doorOpen` in
    `mountExperience`); die Kappe sinkt erst ein, wenn jemand auf ihr steht. Vier `InstancedMesh` für
    alle Knöpfe. Die Aufzugstür (`test-bay`) hat ihre Knöpfe an der Kante, die
    der Plan setzt (`COMMAND_LIFT`, nach Westen).
  - **Draußen** ist weiter der Weltraum (`world3d/spaceBackdrop.ts`); wer im
    Baukasten eine Kachel zu Weltraum machen will, legt das leere Bodenstück
    „Empty" darauf (`prototype-bits/Empty.glb`, siehe
    `docs/agents/assetregal.md`).
- **Zweite Runde (September 2026): Türen über zwei Kacheln, alles aus dem
  Regal, Licht hält an Wänden.**
  - **Jede Tür der Station misst zwei Kachelkanten** (`house.STATION_DOOR_SPAN`,
    `HouseDoor.span`). Gewünscht: _„davon eine Breite-2x1-Version, die in der
    Space Station genutzt wird, und es dort nur 2x1-Türen gibt"_. Eine Tür
    beginnt an `x`/`z` und läuft längs der Wand weiter (`doorAlong`,
    `doorEdges`); ihre Mitte ist die Fuge (`doorMiddle`), ihre Breite
    `doorWidth`. `STATION_DOOR_W` ist weiter die Breite **einer** Kante — der
    Plan setzt je Kante eine Tür ohne Pfosten (`plan.ts`,
    `stationTravelPlan.ts`, `HauntingWorld.applyDoors`). Der Generator
    (`connectStation`) legt Raumtüren mittig über zwei Kanten und teilt
    Gangkreuzungen in Paare; die Schleuse sitzt mittig in der Kantinenwand, die
    Aufzugstür (`plan.LIFT_DOOR`) über die ganze Westseite des Schachts. Alles,
    was eine Türmitte rechnete, fragt jetzt `doorMiddle` (Karte `geometry.doorCentre`,
    `roomGraph`, `haunt`, `flatNavigator`, Wegweiser, Knöpfe, Layout), alles,
    was eine Breite brauchte, `doorWidth` (Kartenwände, `openingAlong`,
    Snapshot, Runde). Tür-Objekte ohne `span` (alte Haustests) bleiben eine
    Kante breit. Die Lüftungsklappen (`vents/ventNet.data.ts`) sind je eine
    Kachel von der Tür weggerückt, und kein Hüllenfenster sitzt mehr auf einer
    Klappe (`house.stationWindows`).
  - **Durchgänge, Fenster, Türblätter aus dem Regal**: An jeder Tür steht
    `prototype-bits/Wall_Doorway_Wide` (bzw. der schmale für eine einzelne
    Kante), an jedem Fenster `Wall_Window_Closed_Narrow` mit grauem Rahmen und
    durchsichtigem Glas (`HauntingWorld.stationFeatures`,
    `world3d/stationWalls.ts`, `StationFeature`). Die Quader, die dort im
    Grundriss stehen (Sturz, Brüstung, Pfosten), werden unsichtbar wie die
    Wandläufe (`onOpening`, `openingEdges` aus dem Graphen) und steuern das
    Ghosting ihres Stücks. Die Türblätter sind `Door_A_Metal` — zwei je
    Durchgang, die am Gelenk aufschwingen (`ShipExperience.doorLeaves`,
    `DOOR_SWING`); Statusgehäuse und Schiebesegmente sind weg, die Farbe der
    Tür zeigen die Knöpfe. Offen sieht eine Tür aus, wenn `applyDoors` sie
    geöffnet hat **und** jemand zwei Felder davor steht (`openDoors`,
    `approachedDoors`; am Schirm zählt die eigene Figur mit).
  - **Die Einrichtung kommt aus dem Regal** (`world3d/stationProps.ts`):
    Gewünscht: _„Bitte nutze keine eigenen Elemente/Möbel in Haunting außer die
    aus dem KayKit-Katalog. Z. B. für den Spind kannst du Locker nutzen."_ Jedes
    Kennzeichen hat ein Modell (`FIXTURE_MODELS`), eingepasst in seine
    Stellfläche (`fitProp`). Die vier aus _Space Base Bits_ (Dekontamination,
    Reaktor, Frachtcontainer, Hydroponik) sind seit Oktober 2026 **Elemente
    des Katalogs** (`FIXTURE_ELEMENTS`, Ordner _Weltraum_,
    `elements/spaceCatalog.ts`) und werden als solche gezeichnet
    (`fixtureSource`, `elementView.elementModel`); Spind und Frachtschrank sind `Locker` bzw.
    `Locker_Decorated`, die Modelltür hängt am fahrenden Blatt
    (`dressCabinet`); Konsolen stehen auf einem Schreibtisch, die Zentrale hat
    Tisch und Hocker aus dem Regal (die Hocker in der Farbe ihres Geräts). Das
    Gebaute bleibt nur der Ersatz, bis das Modell geladen ist. **Noch gebaut**
    sind Schilder und Bodenmarkierungen (Auskunft, kein Möbel), die
    Lüftungsklappen, Deckenleuchten, Drehleuchten und der Crawler — dafür hat
    das Regal nichts Passendes.
  - **Nur die Taschenlampe wirft Schatten** (`shared/wallLight.ts`, Karte 512,
    in jedem Bild neu). Die beiden Deckenleuchten hatten bis Welle 4 eine
    Würfel-Schattenkarte (256 je Seite), die nur viermal die Sekunde neu
    gezeichnet wurde — die Schatten bewegter Dinge sprangen sichtbar hinterher.
    Wunsch des Besitzers: _„Räume sind dann entweder beleuchtet oder nicht. Nur
    das mit der Taschenlampe ist wichtig, gibt den Horror-Vibe."_ Jetzt ist
    `castShadow` an den Deckenleuchten **wirklich aus** (eine Punktleuchte mit
    dem Schalter, aber ohne Karte, lässt WebGL jeden beleuchteten Aufruf mit
    `GL_INVALID_OPERATION` verwerfen — so stand die Station früher einmal
    unsichtbar da), und damit ihr Licht nicht durch die Wand in die Nachbarn
    fällt, endet es knapp hinter der fernsten Ecke ihres Raums
    (`stationLighting.lampReach` → `PointLight.distance`). **Türblätter werfen
    keinen Schatten** (`denyShadow` in `ShipExperience.doorLeaves`). Die
    Taschenlampe zeichnet ihre Karte in den Schattenmodi _Einfach (Kreis)_ und
    _Voll_; bei _Aus_ leuchtet sie ohne (`docs/agents/grafik.md`,
    „Schattenmodus"). Figuren (Techniker, Monster) tragen im Modus _Einfach_
    ihren Schatten-Kreis (`actorArt`, `markBlobShadow`).

    **Wo das Licht der Taschenlampe sitzt:** an der Linse der Lampe in der
    Hand, nicht am Auge (`FlashlightTool.beam`, ein Kind der Lampe). Am
    Bildschirm hängt die Lampe an der Kamera, 0,24 m rechts und 0,24 m unter
    dem Auge (`ShipExperience.buildTorch`), in der Brille am Controller. Nur
    deshalb sieht man Schatten überhaupt: Säße das Licht im Auge, fiele jeder
    Schatten genau hinter das Ding, das ihn wirft. Die eigene Hand und das
    Gehäuse werfen keinen — sie liegen hinter der Linse, und was näher als
    0,12 m an ihr ist, zählt nicht (`stopAtWalls(…, near)`). Geprüft mit
    abgeschaltetem Raumlicht und einem Brett im Kegel: in _Einfach_ fällt sein
    Schatten groß nach links oben an die Wand, in _Aus_ nicht. Vorsicht beim
    Nachprüfen mit einer einseitigen Fläche: three.js zeichnet in die
    Schattenkarte die **Rückseite** (`shadowSide`), ein zur Lampe gedrehtes
    Brett wirft deshalb nichts — ein Kasten oder `shadowSide = DoubleSide`.
- **Dritte Runde (September 2026): Knöpfe je Kachel, Wandhebel, noch mehr
  aus dem Regal.**
  - **Ein Knopf steht auf einer Kachel, nicht auf der Fuge**
    (`doorButtons.doorButtonSpots`). Gewünscht: _„Der Button auf dem Boden
    kann nicht mittig sein, sondern wie die Bodenplatte nur auf einer stehen.
    Also sollte es dann zwei geben."_ Eine Tür über zwei Kanten hat deshalb
    vier Knöpfe — je Kante einen davor und einen dahinter, jeder mitten auf
    seiner Kachel; eine Tür über eine Kante behält zwei.
  - **Wandhebel statt Schalttafel** (`world3d/doorLever.ts`, `DoorLever`):
    Über jeder Tür hängt auf beiden Seiten ein
    `platformer/green|red/lever_wall_base_A_*.glb` auf dem Rahmen
    (`DOOR_LEVER_Y`, unter den Wegweisern) — grün mit dem Griff nach oben,
    solange die Tür aufgeht, rot mit dem Griff nach unten, solange sie
    gesperrt ist; der Griff legt in einer Viertelsekunde um. Bedient wird er
    wie vorher die Tafel (`bind` auf einen unsichtbaren Treffer um den Hebel).
    Die Tafel mit „GESPERRT"/„BEREIT" ist weg.
  - **Weitere Einrichtung aus dem Regal:** Die Lüftungsklappen sind ein Gitter
    (`dungeon/floor_tile_grate.glb`, offen `…_grate_open`; `ventArt.dress`, auch
    im Testdeck), Ersatzteile sind eine Batterie (`block-bits/battery.glb`),
    das Medkit ein roter Trank (`adventurers/potion_medium_red.glb`) —
    `stationProps.dressMesh` hängt das Modell in das gebaute Kästchen, das als
    Träger für Bindung, Beschriftung und Treffer bleibt. Auf dem Tisch der
    Zentrale (`desk_large`, gestreckt) stehen `furniture-bits/monitor.glb` mit
    dem farbigen Bildschirm ihres Geräts; die gebauten Buchten, Rohre und das
    Geländer der Kommandohülle (`shipArt.buildCommandHull`) sind weg. **Noch
    gebaut** bleiben Auskunft (Schilder, Bodenmarkierungen, Bildschirmflächen),
    Leuchten und der Crawler.
  - Modellteile, die aus ihrer Kopie herausgelöst werden (Hebelgriff,
    Spindtür), tragen `userData.sharedAssets`; `disposeObject` und
    `HauntingWorld.dispose` geben dort nur Materialien frei.
- **Wer im Schiff einen Körper hat** (`actorArt.ts`, `actorFit.ts`): Techniker
  und Monster sind seit dem KayKit-Regal (`docs/agents/assetregal.md`,
  _Eine Figur, die läuft_) **Akteure** und keine Gruppen mehr —
  `buildActor(kind)` gibt ein `{ root, update(dt, moving), setGhost, dispose }`
  heraus. Jeder Akteur baut **sofort** seinen gebauten Körper
  (`shipArt.buildCrewmate` / `buildCreature`) und lädt, wenn es WebGL gibt
  (`core/chefFit.canLoadModels`, dynamisches `import()` — der Lader bringt
  Jest sonst zum Stehen), die Figur nach:
  - **crew → `character-animations/…/Mannequin_Medium.glb`, 1,75 m.** Fünf
    Zentimeter unter dem gebauten Crewmate, weil dessen 1,80 m die Kuppe eines
    Helms sind.
  - **stalker → `mystery-monthly-4/12-june-2024-robot/…/Robot_Two.glb`,
    1,90 m** — der verlassene EVA-Anzug als der schlaksigere der beiden
    Roboter.
  - **sentinel → `…/Robot_One.glb`, 1,90 m** — der „defekte
    Sicherheitsroboter" ist einer.
  - **crawler → bleibt gebaut.** Das Regal hat kein sechsbeiniges Gegenstück;
    was am nächsten käme (`mystery-monthly-6/4-october-2025-monstrosity`),
    steht auf demselben mittleren Skelett wie die Roboter — aufrecht, zwei
    Beine, 1,9 m. Er sähe aus wie der Stalker in einer anderen Farbe, und drei
    Monster, die sich nur in der Farbe unterscheiden, sind eines.
    **Der Techniker selbst ist der Space Ranger mit Helm** (`ShipExperience`,
    `ctx.dress(SPACE_RANGER)` und `ctx.wear('space')`, siehe
    `docs/agents/spielfigur.md`, _Geliehen_). Das Umfärben des eigenen Körpers
    und der gebaute Brustgurt (`EVA / 03`) sind damit weg.
    **In der Brille sieht der Techniker nur seine Hände**, wie in der
    Testwelt: Der Körper liegt auch dort ganz auf `LAYER_SELF_ONLY`
    (`ShipExperience.updateSuitVisibility`), also nur im Spiegel und durchs
    Portal. Vorher schaltete die Brille ihn auf Ebene 0 dazu, und man stand im
    eigenen Rumpf. Die anderen sehen die Figur aus dem Netz, ganz wie vorher.
    **Der gebaute Körper bleibt der Ersatz** und wird beim Eintreffen der Figur
    nur ausgeblendet, nie weggeworfen (dasselbe Muster wie `core/AvatarBody`
    mit dem Koch): Eine Runde, die erst anfängt, wenn ein Monster geladen ist,
    fängt manchmal gar nicht an, und ein Checkout ohne die gekauften Pakete ist
    ein normaler Zustand. Die Höhen sind deshalb die der gebauten Körper, die
    sie ersetzen — sonst verschöbe der Ersatz stillschweigend Sichtlinien,
    Ghost und Karte.
- **Lesbarkeit im Dunkeln**, zwei Wege, und die **Datei** entscheidet:
  Beide Roboter bringen ein Material `robot_glow` mit (`emissiveFactor`
  [1,1,1], dieselbe Atlas-Textur auch als `emissiveTexture`), und das bekommt
  die Augenfarbe der Kreatur, die es ersetzt — `SHIP.amber` für den Wächter,
  `SHIP.red` sonst, `toneMapped: false` wie die gebauten Augen. Weil die
  Textur an den Augen schon rot ist, wirkt die Farbe als **Faktor**: Der
  Wächter wird bernsteinrot. Das Mannequin hat nur `Character_Material` und
  damit keine Leuchtfläche; der Techniker bekommt deshalb ein **Visier** —
  eine 3,5-cm-Kugel in `SHIP.cyan`, eingemessen am Kopfknochen (der sitzt bei
  1,75 m Höhe auf y = 0,968, das Kopfnetz reicht bis 1,75 und vorn bis
  z = −0,43; also 33 cm darüber und 40 cm davor) und mit `attach` angehängt,
  damit sie ihre Weltgröße behält. Ein Test hält beides gegen die wirklichen
  Dateien (`actorFit.test.ts` liest den JSON-Teil der `.glb`).
- **Das Tempo kommt aus dem Schritt.** `update(dt, moving)` nimmt eine Zahl in
  m/s — Weg seit dem letzten Bild durch die Zeit — und gibt sie der Figur als
  Gang weiter (`core/kaykitFigureFit.gaitFor`: steht / geht / rennt); der
  gebaute Körper schwenkt dafür weiter seine Sinuskurve und lässt im Stehen
  gedämpft sinken. Wo es nur ein `moving: boolean` gibt (der Techniker eines
  anderen Geräts kommt so über die Leitung), wird daraus ein Gehschritt
  (`actorFit.ACTOR_PACE`). Die beiden alten Uhren — `state.time` hier,
  `performance.now()` dort — sind damit weg; der Akteur hält seine eigene und
  zählt nur hoch, solange er geht.
- **Wo Akteure stehen**: das Monster beim Zuschauer (`HauntingWorld.applyBlob`),
  seine Erinnerung (`paintGhost`), der Techniker eines anderen Geräts
  (`showTechnician`), der Techniker der Bot-Runde
  (`ShipExperience.simulated`) und die drei Attrappen im Modellzimmer des
  Testdecks (`trainingDeck.ts` → `ShipExperience.bayActors`). Die Attrappen
  bekommen je Bild einen Takt mit Tempo null — ohne ein Mischerbild stünde
  eine Figur aus dem Regal in ihrer Bindepose mit ausgestreckten Armen da —,
  und nur solange das Deck sichtbar ist.
- **Aufgeräumt wird einzeln und zuerst** (`HauntingWorld.releaseActors`,
  `ShipExperience.dispose`): Die groben `dispose`-Helfer beider Dateien
  traversieren alles und kennen die Ausnahme `userData.sharedAssets` nicht —
  wer eine Figur damit erwischt, gibt die Geometrie frei, die der Vorlage im
  Speicher und allen anderen Kopien gehört. `ShipActor.dispose` hält an der
  richtigen Stelle an, nimmt den Körper aus seiner Gruppe und wirft auch eine
  Figur weg, die **nach** dem Aufräumen noch eintrifft.
- `stationVisibility.ts` kann alle Räume **und Gänge** berücksichtigen.
  Standard-Grid-Hülle und Collider bleiben bestehen; Detailgruppen sind
  raumweise sichtbar. Emissive Schilder brauchen keinen eigenen PointLight.
- **Draußen ist Geometrie, keine Löschfarbe** (`world3d/spaceBackdrop.ts`):
  eine Kugel von innen plus Sterne mit fester Pixelgröße. `App.enterVR`
  fragt zuerst `immersive-ar` an, und in einer `alpha-blend`-Sitzung löscht
  three.js den Puffer immer durchsichtig — `scene.background` als Farbe wird
  dort übergangen. Wer draußen nur die Farbe hat, sieht durch die
  Hüllenfenster das eigene Zimmer. **Wegweiser** (`world3d/signposts.ts`)
  hängen über jeder Öffnung auf beiden Seiten und nennen, was dahinter liegt
  — bei einem Gang auch die Räume an ihm; Türen zwischen zwei Gängen fallen
  zu einem Kreuzungsschild zusammen. Namen kommen aus `map/extract.roomsOf`,
  denselben wie auf der 2D-Karte. Alle Texte liegen in einem Atlas, ein Mesh
  je Raum (`signMesh.ts`) in dessen Hüllengruppe. Die Raumschilder
  (`room-identification`) hängen deshalb auf der türfreien Kachel nächst der
  Wandmitte (`shipArt.closedTileX`), nie über einer Tür.

**Eine Wahrheit für 2D und 3D** (Paket „Eine Wahrheit")

Der Besitzer will die Runde auf dem Telefon **analysieren und einstellen** und
sich darauf verlassen, dass die Brille dasselbe Spiel spielt. Dafür muss die
Ground Truth — die Welt, die die KI sieht, und die Bewegung von Monster und
Spieler — in beiden Welten dieselbe sein. Was seit diesem Paket **geteilt**
ist, steht einmal und wird von beiden Welten gerufen:

- **Der Grundriss und die Karten**: `generateHouse`, `stationLayout`,
  `roomGraph.stationGraph`/`monsterGraph` samt `earshot`, `map/extract.ts`
  als der eine Snapshot (jetzt auch mit `noises`, mit den **gewichteten**
  Kegel- und Hörweiten des Monsters und mit `moving`/`sprinting` aus dem
  Beschluss — vorher zeigte der Späher einer Brillenrunde ein anderes Vieh
  als der einer Telefonrunde).
- **Die Augen des Monsters** (`monster/monsterSight.ts`): im Licht der Karte
  (`map/visibility.litRegions`), im Kegel mit `Profil × Gewicht`, keine Wand
  und kein Türblatt dazwischen (`geometry.lineOfSight`), oder Berührungsnähe
  `CLOSE_SIGHT` 2,5 m. Das Headset rechnet das seit jetzt **je Bild** statt
  alle 0,1 s und mit dem Snapshot statt mit einem Rapier-Strahl auf 24 m ohne
  Kegel und ohne Licht; Möbel zählen damit in keiner Welt als Sichtschutz.
  Das Gehör (`audio/hearing.ts`) war schon dasselbe, läuft in 3D jetzt aber
  ebenfalls je Bild.
- **Die Alarmleiter und das Gedächtnis** (`threat.stepAwareness`,
  `monster/monsterMemory.ts`, `monsterIntercept.ts`), **die Routine**
  (`monsterRoutine.ts`, `paceSpeed`) — mit `here`/`quarry` seit jetzt aus
  `geometry.spaceAtMetres` mit `SPACE_MARGIN`, also mit derselben Trägheit wie
  in 2D, statt von der Kachel abgelesen; die Fährte fragt `monsterGraph.spaceAt`.
- **Der Läufer** (`monster/monsterWalk.ts`, siehe unten bei „Türen und
  Navigation") und **die Türautomatik** (`automaticDoors.ts`, siehe „Die
  2D-Welt"), **der Schlag** ab `CONTACT` 1,7 m, **das Spielertempo**
  (`PlayerRig.pace`, siehe „Tempo ist eine Ungleichung").
- **Die Zahlen**: `PLAYER_RADIUS` = `physics/playerClearance.PLAYER_CAPSULE_RADIUS`
  = 0,24 m (die 2D-Figur war 0,35 m dick und hielt elf Zentimeter mehr
  Abstand zu jeder Wand), **eine Türbreite** `house.STATION_DOOR_W` =
  `TILE` = 1,0 m ohne Pfosten (seit dem 1-m-Gitter; siehe „Eine Türbreite"
  unten), der Würfel der
  Routine im Headset aus dem Samen der Station wie in 2D (`routineDice`;
  vorher eine Konstante), `MONSTER_RADIUS` **0,3** als Wegbreite (0,4 bis zum
  1-m-Gitter; der Rapier-Zylinder ist mit 0,29 m gleich breit).

**Der Rechenkern: die 2D-Runde rechnet auch im Schiff** (`flatKernel.ts`,
`kernelLocomotion.ts`, `HauntingWorld.stepKernel`)

Der Wunsch des Besitzers dahinter, wörtlich: „die 2D-Welt als Basis nehmen,
die Inputs bewegen nur den 2D-Charakter, und der 3D-Charakter wird daraus
geupdated — auch mit den ganzen Navigationen." Genau so läuft es seit diesem
Paket beim Gastgeber in der Brille:

- **Ein Stand, eine Rechnung.** `FlatKernel` baut eine `FlatRound` auf dem
  `HauntState` des Gastgebers (`FlatResume`, nicht kopiert): Was das Schiff am
  Stand ändert (Kiste, Rätsel, Schrank), sieht die Runde im selben Bild; was
  die Runde ändert (Uhr, Türen, Licht, Anzug, Phase, Treffer), sieht das
  Schiff. `ensureKernel` stellt ihn im ersten Bild und neu, sobald der Stand
  ein anderes Objekt ist oder das Haus einen anderen Samen hat (neue Runde,
  2D→3D, Übergabe) — mit den Büchern, die bis dahin warteten
  (`pendingBooks` ← `loadBooks`); `books()` liest die laufende Runde, sonst
  die wartenden Bücher, sonst Riegel und Lampen der Tafel (`this.locks`,
  `this.lampBook`, die mit Kern dessen Bücher _sind_). Die Lampen reisen
  dafür jetzt in `FlatResume.lamps` mit, und `FlatRound` meldet Flackern und
  Ausgehen über `onLamp`.
- **Der Stock geht in die Runde, nicht in die Physik.** `KernelLocomotion`
  hängt sich vor die `PhysicsLocomotion` des Gestells und hält den Wunsch nur
  fest (`wish`); `kernelInput` macht daraus den `FlatInput` der Runde —
  Richtung und Größe am Tempo des Gestells normiert (`rig.pace`), Sprint,
  Ducken (`rig.crouch > 0,15`), der Blick als `yaw` (`lookYaw`: von oben das
  Gestell, das `FlatControls` in die Laufrichtung dreht — die Kamera des
  Kerns schaut dort immer nach Norden —, sonst die Kamera) und der Schritt,
  den der Körper im Spielraum selbst getan hat, als `shift` (einmal je Bild,
  gegen Wände und Kästen geglitten). Die Runde tut den Schritt in ihren
  1/30-s-Scheiben, danach setzt `followKernel` das Gestell so, dass der Kopf
  über der Figur steht, und zieht die Rapier-Kapsel nach (`resync`) —
  Requisiten, Werkzeuge und Hände brauchen sie weiter. **Außerhalb der Karte**
  (Übungslabor, `round.canStand` falsch) und im Schrank trägt wieder die
  Physik (`KernelLocomotion.active = false`); beim Zurückkommen wird die Figur
  dorthin gestellt, wo der Kopf steht (`kernel.place`), und `movePlayerTo`
  (Zentrale, Schrank, Rettung) stellt sie ebenso um. `dash` bleibt 1: Die
  Puste rechnet die Runde, der Wunsch wird nur normiert.
- **Monster und Techniker aus Zahlen sind Figuren der Runde.** Es gibt keinen
  NPC-Körper mehr im Schiff (`Npc`, `NpcDirector`, `NpcVentRide`,
  `MissionBot`): Das Monstermodell (`blob`) steht bei allen — auch beim
  Gastgeber — dort, wo `state.monster` es nennt, mit Blick und Gangart aus
  der Runde (`round.monster.yaw`, `round.decided.pace`); getroffen wird, weil
  die Runde trifft (`hit`, `CONTACT`), das Schiff spürt es als Puls und
  Klick (`crew.hp` gefallen). Die **Bot-Runde** spielt der `TechnicianBot`
  der 2D-Welt auf dem Kern (`FlatKernel.startBot`, von `COMMAND_HOME` aus,
  mit Kollision); `ShipExperience.botPose`/`botStage` lesen ihn nur ab, und
  seine Meldungen gehen ins Funkprotokoll (`relay` → `log`). Im Test bleiben
  Anzug 3 und Monster an, wie vorher; das Gestell des Zuschauers liest der
  Kern in der Bot-Runde gar nicht erst.
- **Was das Schiff aus der Runde liest**, je Bild: `state.insight` (die
  Absicht für Zuschauer), `state.ride` und `crew.venting` (Schacht),
  `ventArt.setOpen`, Meldungen (`FlatEvent` → `relay`: `bad`/`good` als
  Ansage, alles andere als Satz), die Türen (`applyDoors` fragt
  `round.doorOpen`; nur `TRAINING_DOOR` hat noch die eigene Automatik, und die
  Störung `glitchDice` würfelt nur ohne Kern), das Flackern des Spuks
  (`round.spook`), der Lampen-Ton (`round.onLamp` → `lampSound`),
  Geräuschwellen und Monsterkopf für den Snapshot (`round.noises()`,
  `monsterYaw`, `monsterPace`), die Wege-Ebene (`kernel.botNavigation`,
  `kernel.monsterNavigation` statt eigener Läufer) und das Steuer der
  Monster-Station (`netMonster` als `round.driver`). **Die Alarmleiter ist die
  im Stand**: `FlatRound.memory` _ist_ `haunt.crew.threat` (vorher eine
  eigene Leiter je Runde), damit `ShipExperience` Absicht und Jagd daraus
  liest und sie mit dem Stand an alle Geräte geht. Neue Gewichte im Test gehen
  an `round.retune`.
- **Wer rechnet**: nur der Gastgeber im Anzug (`isHost`, Rolle `vr` — die
  Brille oder der Techniker am Bildschirm, `flatTechnician`, keine wartende
  Übergabe); ein Telefon in der Zentrale als Gastgeber lässt die Runde
  stehen. Eine Übergabe lässt den Kern los (`releaseMonster` → `kernel =
null`) und stellt ihn aus den Büchern neu; `stateMessage` und Snapshot
  ändern sich nicht.
- **Weg ist damit** aus `HauntingWorld`: `stepCrew`, `stepLocks`, `stepLamps`,
  `stepSpook`, `trackMonster`, `noticeRepairs`, `checkItems`, `stepTrail`,
  das eigene Hörmodell samt Geräuschprotokoll, `LitCache`, `MonsterWalk`,
  `MonsterRoutine`/`MonsterMemory`/`Estimator`, `StationTravelPlan`, die
  Puste (`stamina`), der Schrank, in den das Monster jemanden flüchten sah
  (`watchedLocker` — die Kabine reißt jetzt die Runde auf, `cabinStrike`),
  `missionBot.ts` und `missionBot.test.ts`. Die Rundenregeln laufen in der
  Runde (`RoundRules` in `FlatRound`); `HauntingWorld.rules` beantwortet nur
  noch `status`. Tests: `flatKernel.test.ts`, `HauntingWorld.replay.test.ts`
  (Kern statt NPC: Gastgeberwechsel, Bot-Runde, Wahrnehmung, Bücher),
  `groundTruth.test.ts`; der Browser-Smoke liest `world.kernel`.

**Eine Türbreite** (`house.STATION_DOOR_W` = `TILE` = 1,0 m, ohne Pfosten)

Bis zum 1-m-Gitter waren die Türen des Schiffs `PLAN_DOOR_W` 1,2 m breit, das
Modell der 2D-Welt (`geometry.DOOR_WIDTH`) 2,0 m, danach beide „eine Kachel
abzüglich Wandstärke" auf der 2,5-m-Kachel. Seit Paket H ist die Öffnung
**eine ganze Kachelkante** — ein Meter, kein Pfosten: `GridPlan.doorWidth()`
ist der Haken dafür — `StationPlan` (`plan.ts`) überschreibt ihn, alle
anderen Rasterwelten behalten `PLAN_DOOR_W` (`levelBuild.planSolids` lässt
den Pfosten bei Breite null weg, `slidingDoor.ts` fragt den Plan). Das Schott
hat je Seite **zwei Teleskop-Blätter** (`ShipExperience`, `DoorLeaf` mit
`rest`/`travel`); `stationNavigation`, `stationLayout` und `automaticDoors`
(`TRIGGER_CROSS`/`OCCUPIED_CROSS`) rechnen mit `STATION_DOOR_W`, die Figur
der Runde geht `DOOR_WIDTH / 2 − Radius` breit durch (`geometry.walkable`,
`openingAlong` fasst dabei benachbarte offene Türen derselben Wandlinie zu
einer Öffnung zusammen — die Kreuzung zweier Gänge hat keinen Pfosten in der
Mitte). Auf dem Blatt des Archivars bleibt der Türbogen symbolisch
(`PAPER_ARC`). `groundTruth.test.ts` prüft, dass beide Zahlen dieselbe sind.

**Ducken ist ein Tempo** (`mission.CROUCH_FACTOR` = 0,5, `PLAYER_CROUCH_SPEED`)

In beiden Welten: Geduckt geht man halb so schnell, und leiser ist man, weil
man langsamer ist — `audio/cues.stepLoudness(speed)` wählt die Stufe nach dem
Tempo (`SNEAK_LIMIT` 2 m/s → `NOISE.sneak`, über `SPRINT_LIMIT` 3,6 →
`NOISE.sprint`, dazwischen `NOISE.walk`), nicht nach einer Haltung. Sprint
schlägt Ducken. Es kommt aus `rig.crouch` (Stick, `Strg` gehalten, der
Umschalter **Ducken** in der Tafel des Technikers, körperlich) und geht als
`FlatInput.crouch` in die Runde. Das Sichtfeld des Technikers aus Zahlen ist
das der Quest 3: `perception.BOT_FOV` = 110°.

Was **weiterhin verschieden** ist — gewusst, nicht vergessen:

- **Der Körper**: Die Rapier-Kapsel läuft unter der Figur mit und trägt
  Requisiten, Werkzeuge, Stufen und Sprung; außerhalb der Karte
  (Übungslabor) trägt sie allein. Schränke sind in 3D begehbar, in 2D ein
  Kasten — die Runde weiß vom Verstecken nur über `crew.hidden`.
- **Wer nicht rechnet**: Ein Gastgeber ohne Anzug (ein Telefon in der
  Zentrale) hat keinen Kern; seine Runde steht, bis jemand mit Anzug —
  Brille oder Techniker am Bildschirm — Gastgeber wird.
- **Die Trainingssimulation** (`roundSim.ts`) bleibt die grobe Raumkarte
  ohne Wände, Licht und Türen — mit Absicht, siehe „Gewichte, Simulation,
  Training".

**Türen und Navigation**

- `state.shut` beschreibt **Sperren**. `AutomaticDoors` steuert getrennt davon
  die tatsächliche Näherungsöffnung: von beiden Seiten, für Techniker,
  Mitspieler, Monster und Demo-Bot. Nachlauf verhindert Flattern;
  ein belegter Durchgang schließt nicht um eine Kapsel herum.
- **Ab und zu fährt ein Schott von selbst auf** (`rules/doorGlitch.ts`): alle
  `GLITCH_RANGE` = 35–70 s für `GLITCH_HOLD` = 1,8–3,2 s eine beliebige
  **nicht gesperrte** Tür, gewürfelt. Der Grund ist nicht Kulisse, sondern
  Auskunft: Ein fahrendes Blatt hieß bisher immer _jemand ist da_, und wer das
  einmal begriffen hatte, las die halbe Station aus dem Augenwinkel ab — der
  Techniker die Position des Monsters, das Monster die des Technikers.
  Angewendet wird es über dieselbe Mechanik wie jedes andere Auffahren
  (`HauntingWorld.applyDoors` reicht einen Scheinbewohner an `AutomaticDoors`,
  `FlatRound.stepDoors` setzt `near`), damit zwei Regeln sicher gelten: Eine
  **gesperrte** Tür ist nie dabei — die Rechnung bekommt nur die offenen zu
  sehen und lässt eine laufende Störung fallen, sobald ihre Tür gesperrt wird
  —, und beim Zufahren fällt niemandem das Blatt auf den Kopf, weil ein
  belegter Durchgang offen bleibt (`occupants`). Die Störung **öffnet** nur;
  geschlossen wird wie immer.
- **Wer sperrt, wie lange, und wie man es aufbekommt** (`rules/doorLocks.ts`,
  `DoorLocks` beim Gastgeber, nichts davon auf der Leitung): **Gewollt
  gesperrt ist immer nur eine Tür, und sie hält, bis sie von selbst fällt**
  — Schalttafel (`applyFlip`), Techniker vor Ort (`manualDoor`) und die
  2D-Runde (`FlatRound.lockDoor`) teilen sich diesen einen Riegel. Solange
  er hält, tut der Schalter einer zweiten Tür nichts (`lockBlock` → `'busy'`),
  und die gehaltene Tür gibt er auch nicht vorher wieder her (`'held'`);
  danach ist dieselbe Tür `LOCK_COOLDOWN` lang warm (`'cooling'`). Lange gab
  die zweite Wahl die erste frei und ein zweiter Tipp öffnete sie sofort — ein
  Schalter im Takt, und das Monster stand vor einer Wand aus Riegeln, die man
  von Tür zu Tür trug; der Besitzer wollte: gehalten bis zum Ablauf, keine
  zweite Tür solange, dieselbe danach erst einmal nicht wieder, und alles
  davon sichtbar. Jeder Grund hat seinen Satz (`LOCK_BLOCK_TEXT`), und jedes
  Gerät kennt ihn: Die gehaltene Tür reist als optionales Feld
  `HauntState.held` mit (wie `cooling`, ohne Protokollsprung), damit auch ein
  Telefon, das nicht rechnet, beim Tipp „Ein Schott ist schon gesperrt" sagt
  statt einmal umsonst zu drücken (`HauntingWorld.panelSwitch` →
  `doorBooks`). **Auch im Test-Zustand mit denselben Fristen**: Vorher
  schaltete die Tafel dort ohne Buchführung (beliebig viele Türen, kein
  Balken) — wer im Test ohne Frist schalten durfte, sah nie den Balken und
  lernte ein anderes Spiel; nur die Lampen bleiben im Test ein Schalter ohne
  Budget (`flipLampPlain`). **Keine Sperre
  hält ewig:** Zugefallene Türen (der Spuk, `slamDoor`) halten `SLAM_HOLD` =
  20 s, von Hand gesperrte `HOLD_RANGE` = 8–10 s, leicht gewürfelt, damit
  niemand mitzählen kann; `stepLocks` lässt beides je Bild ablaufen, die Tafel
  darf vorher freigeben. `holdUntil` sagt, wie lange noch — daraus wird
  `MapDoor.hold` (über `MapSource.doorHold`) und der **Balken über der Tür**
  auf Karte und 2D-Szene. Eine Sperre, die für immer hielte, wäre keine
  Entscheidung mehr, sondern eine Wand.
  **Eine Tür, die gerade frei geworden ist, bleibt lange frei**
  (`LOCK_COOLDOWN` = **40 s**, `mayLock`/`coolingUntil`): Jeder Weg aus einer
  Sperre heraus — abgelaufen, von der Tafel freigegeben, vom Monster
  aufgezogen, Holz gesplittert — kühlt die Tür ab, und solange sie warm ist,
  lässt sie sich weder wählen (`chooseLock`) noch zuschlagen (`slamDoor`).
  Ohne diese Regel war der Rest eine Einladung: Der Riegel fällt, die Tafel
  legt ihn im selben Bild wieder um, oder der Spuk trifft dieselbe Tür ein
  zweites Mal — und für den, der davor wartet, ging sie nie wieder auf. Zwölf
  Sekunden waren dafür zu wenig: Sie reichten dem, der hindurch wollte, aber
  sie reichten auch der Tafel, die den Riegel gleich wieder setzte, und das
  Monster stand nach der dritten Runde immer noch vor derselben Tür.
  Freigeben darf man, was zugefallen ist — nicht, was man hält; `toggleLock`
  meldet `blocked` mit dem Grund, damit der Schalter sagen kann, warum er
  nichts tut, statt wortlos nichts zu tun.
  **Und die Abkühlung ist sichtbar, in Grün — und sie blinkt.** Vierzig Sekunden hält man sonst
  für einen kaputten Schalter. Die Liste der abkühlenden Türen geht deshalb im
  Stand mit (`HauntState.cooling`, optional, `STATION_PROTOCOL` bleibt 8 — auf
  der Empfängerseite hängt keine Regel daran, gesperrt wird beim Gastgeber);
  `MapSource.doorHold` liefert sie mit `cooling: true`, daraus wird
  `MapDoor.cooling` und derselbe Balken über der Tür wie beim Halten, nur grün
  statt rot (`map/mapView.ts` — auch bei
  zurückgefahrenem Blatt); dazu wechselt das Blatt auf der Karte im
  Sekundentakt in die Farbe der Abkühlung, aus
  der Uhr gerechnet (`Math.sin(time · 7)`), weil ein Balken allein auf einem
  Telefon leicht übersehen wird — „muss optisch gut angezeigt werden", so
  der Besitzer. Auf der Tafel der Schalttafel-Rolle
  (`views/panelRole.ts`) steht die Restzeit unter der Beschriftung, der
  Schalter ist grün und abgeschaltet („noch warm · 27 s"). In 3D brauchte es dafür nichts: `doorLocked` liest
  `state.shut`, und eine abkühlende Tür steht dort nicht drin — ihre Leuchten
  sind ohnehin grün.
  **Und niemandem fällt die Tür auf den Kopf** (`haunt.slammable` mit
  `HauntSight.occupants`, `DOORWAY_CLEAR` = 0,75 Kacheln): Der Spuk sucht sich
  die nächstgelegene Tür, und das war mit Vorliebe die, durch die das Monster
  gerade selbst ging — danach steckte es darin. Wer im Durchgang steht, wird
  nicht eingeklemmt; die Liste ist dieselbe, mit der `AutomaticDoors` einen
  belegten Durchgang offen hält (`HauntingWorld.doorOccupants`), damit nicht
  die eine aufhält, was die andere zuschlägt.
  **Das Monster kann an einem Riegel ziehen** (`pryLock`): Der erste Zug geht
  **nie** auf, jeder weitere steht besser (`pryChance`: 0,3 und dann +0,15),
  im Takt von `PRY_COOLDOWN` = 1,1 s. Im Mittel sind das gut drei Züge und
  knapp vier Sekunden — **weniger, als das Warten kostet**, und genau das ist
  die Absicht: Wer wartet, verliert Zeit; wer zieht, macht Lärm. Sowohl der
  Spieler am Steuer (`monster/monsterHelm.interact`) als auch die KI
  (`FlatRound.moveMonster`) ziehen mit denselben Zahlen. Holz splittert
  weiterhin auf einen Schlag und geht über `releaseLock`, damit die
  Buchführung stimmt.
  **Und es zieht jetzt lieber, als herumzulaufen.** Die Wegsuche umging eine
  gesperrte Tür, solange es irgendeinen Umweg gab — daraus wurde das Spiel
  „ich schließe immer die Tür vor dem Monster", und weil der Umweg oft eine
  halbe Minute kostete, war das Vieh damit festgesetzt. `FlatNavigator.aim`
  bekommt deshalb ein `detourLimit` in Metern (`FlatRound.PRY_DETOUR` = 4 s
  mal Tempo): Kostet der Umweg um die gesperrte Tür mehr als das, führt die
  Route **vor die Tür** und `FlatLeg.door` nennt sie. Verglichen wird auf der
  Raumkarte (`StationGraph.distance` gegen einen Dijkstra ohne die gesperrten
  Kanten) und nicht mit einem zweiten Rasterlauf. Zusammen mit den 40 s
  Abkühlung ist das die Antwort auf das Einsperren: Nach dem Aufziehen bleibt
  die Tür offen, und der nächste Riegel kostet eine neue Entscheidung.
  **Warten ist kein Feststecken**: Wer vor einem Riegel steht, führt seine
  Stilluhr mit (`FlatRound.hold`) — sonst ging das Monster nach dem
  Aufziehen als Erstes den Notumweg über die Raummitte. **Und wer am Ende
  seiner Route steht, auch nicht**: Beim Absuchen bleibt es in der Raummitte
  stehen, bis die Frist um ist, und die Route hat dann keinen Wegpunkt mehr
  vor ihm. Vorher galt das nach 0,6 s als festgelaufen, der Notumweg ging
  „zurück in die Raummitte" — wo es schon stand —, bewegte nichts, die
  Stilluhr lief weiter, und alle 1,2 s kam der nächste Notumweg. Die Wegsuche
  wurde nie mehr gefragt; ein neues Ziel in einem anderen Raum lief es nie an,
  und so stand es minutenlang mit Ziel im Raum, bis eine Sichtung es losriss
  (in zwölf Bot-Runden fünfmal, bis zu 480 s). Festgelaufen ist seitdem nur,
  wer noch Wegpunkte vor sich hat (`FlatNavigator.remaining`) und trotzdem
  nicht vorankommt; `rules/monsterStuck.test.ts` spielt Seed 1 nach und
  verlangt, dass kein Stillstand mit Ziel länger dauert als die Suchfrist.
- **Licht ist knapp, und es ist eine Entscheidung** (`rules/lamps.ts`, `Lamps`
  beim Gastgeber, nichts davon auf der Leitung). **Beide Welten beginnen
  dunkel**: `startMission` setzt `state.lit = []`, und die 2D-Runde tut seit
  diesem Paket dasselbe (`FlatRound`, vorher startete sie mit allen Räumen
  hell). Es geht nirgends von selbst Licht an — auch nicht beim Betreten eines
  Raums und nicht bei einer gelösten Konsole. Wer Licht will, bittet die
  Einsatzkontrolle, und die schaltet es an ihrer Tafel (`applyFlip`,
  `kind === 'light'`, über `switchLamp`); in 2D geht `FlatRound.switchLight`
  durch **dieselbe** Buchführung, damit der Prüfstand nicht ein anderes Licht
  hat als das Spiel. Es gelten dieselben drei Regeln wie bei den Türen
  nebenan: **höchstens `LAMP_BUDGET` = 2 Lampen brennen gleichzeitig** — die
  dritte macht die älteste aus; **keine Lampe brennt ewig** (`LAMP_RANGE` =
  **25–35 s**, leicht gewürfelt: „ein paar Sekunden" ist kürzer als eine
  Minute, aber ein Licht, das nach fünf Sekunden ausgeht, ist keines), und die
  letzten `LAMP_FLICKER` = 3 s davon **flackert** sie (`lampGlow`, dieselbe
  Kurve wie das Zucken des Spuks) und sirrt dabei (`ShipAudio` `'lamp'`, am Ort
  der Lampe — zweimal: beim Flackern und beim Ausgehen); und **was das Monster
  auslöscht, zählt genauso** (`lampOut`, aus `FlatRound.stepSpook` wie aus
  `FlatRound.tick`), damit für den Hacker beides gleich aussieht. `stepLamps`
  lässt die Uhr laufen. Alles, was schon hell war, ohne dass jemand geschaltet
  hat — der helle Test, die gezeichnete Station —, lässt die Buchführung in
  Ruhe. Das Grundlicht der Station ist entsprechend klein
  (`stationLighting.ROOM_BOUNCE` = 0,12, und nur in einem Raum, in dem
  wirklich eine Lampe brennt): Die Taschenlampe des VR-Spielers ist nur dann
  etwas wert, wenn es ohne sie nichts zu sehen gibt.
  **Was noch fehlt:** Die Frist einer Lampe steht nicht auf der Leitung, also
  sieht nur der Gastgeber das Flackern; alle anderen sehen den Raum einfach
  dunkel werden, sobald der nächste Stand kommt. Anders als beim Spuk lässt es
  sich nicht aus der Monsterposition nachrechnen — dafür müsste `HauntState`
  die Fristen tragen, und das wäre ein Protokollsprung.
- `ShipExperience` liest `doorOpen` für die bewegten Blätter und `doorLocked`
  für beidseitige rote/grüne Leuchten oberhalb der Tür. Die Übungsdeck-Tür
  darf niemals `host.test()` oder einen Rundenreset auslösen.
- **Das HUD des Technikers in 3D** hängt an der Kamera (`ShipExperience`,
  `mission-hud-strip`) und ist jetzt **zwei Zeilen** — dieselben zwei wie in
  der 2D-Welt: oben Sauerstoff und Anzug-Leben, darunter drei Kreise für die
  Aufträge (voll, halb, leer) und der nächste offene im Klartext. Es gibt ihn
  **in der Brille und am Desktop**; vorher gab es ihn nur im Headset und nur
  mit der Uhr. Gerechnet wird beides in `rules/roundHud.ts` (`roundHud` für
  Uhr und Anzug, `hudTasks`/`taskPips` für die Aufträge) — dieselbe Rechnung
  wie im 2D-HUD und auf den Telefonen, damit drei Anzeigen nicht drei
  verschiedene Stände zeigen. Gemalt wird nur, wenn sich der Text ändert.
  **Die zweite Zeile gibt es nur solo** (`hudTasksVisible`, gespeist aus
  `powersOf(setup).archive`): Sitzt am Archiv ein **Mensch**, ist das Wissen
  dessen Platz — der Techniker sieht nur Uhr und Anzug und holt sich den Rest
  am Funk, und der Streifen ist dann **eine** Zeile hoch statt einer halb
  leeren Tafel. Sitzt dort ein **Bot**, sagt der ohnehin an, wohin es geht
  (`ShipExperience.targetCall`, beim Aufnehmen des Teils), und was ein Bot
  ansagt, darf auch dastehen. **In der ersten Zeile steht außerdem die
  Bildrate** — dieselbe Messung wie im Grafik-Menü (`FrameStats.latest`,
  halbe Sekunden, über `WorldContext.frame()`), klein zwischen Uhr und Anzug.
  Ob die Quest stottert, sah man vorher nur mit offenem Menü, und ein offenes
  Menü stottert anders als das Spiel.
- **Die eigenen Schritte des Technikers zählen Meter, keine Uhr**
  (`audio/soundscape.ts`, `STRIDE`): Die Regie merkt sich, wo der letzte
  Schritt fiel, und wer sich einen Meter davon entfernt hat, macht den
  nächsten — abwechselnd 20 cm links und rechts neben der Mitte
  (`FOOT_OFFSET`), in der Balance auf dieselbe Seite gerückt (`FOOT_PAN`),
  damit es zwei Füße sind und nicht ein Klopfen in der Kopfmitte. Gehen und
  Rennen klingen gleich laut (`STEP_GAIN`), Geduckt leise (`SNEAK_GAIN`, das
  Verhältnis aus `NOISE`); die Brille meldet dafür `rig.crouch`. Im Schrank,
  im Schacht, in der Bot-Runde und nach einem Sprung von mehr als
  `STRIDE_JUMP` 3 m (Teleport, Rundenstart) wandert die Marke stumm mit.
  Vorher lief ein Taktgeber aus dem gemessenen Tempo, und der stolperte
  doppelt: Das Tempo aus der Kopfbewegung springt von Bild zu Bild, und die
  Uhr lief im Stand ins Negative — beim Losgehen holte sie drei Schritte in
  einer halben Sekunde nach. Rein für die Immersion, nicht für das Gehör des
  Monsters: Was das Monster hört, rechnet weiter `stepLoudness` in
  `HauntingWorld`.
- `GridWorld.setSlidingGridDoor` verändert nur Türcollider und physische
  Navkante, nicht den ganzen Level. **Wege benutzen `StationTravelPlan`:**
  funktionale automatische Türen sind dort schon vor Annäherung passierbar,
  gesperrte Türen bleiben blockiert. Ausnahme: Eine durch Belegung noch physisch
  offen gehaltene Sperrtür bleibt bis zum Verlassen der Schwelle navigierbar
  (`occupiedOpen`); sonst sperrt das Monster beim Spuken seine eigene Startposition ein. Ohne diese Trennung endet eine partielle
  Route vor einer beliebigen Wand, und die Tür bekommt nie ein Nahsignal.
- `stationNavigation.ts` rechnet auf dem Zellgitter (siehe oben, _Die
  Station läuft auf dem Zellgitter_); Kurven gibt es nicht mehr, der
  Schnurzug schneidet Ecken nur, wo der Block frei durchkommt.
  `stepAlong` verbraucht die ganze Framezeit über mehrere Wegpunkte, mit
  Beschleunigung und Abbremsen. Navigation wird bei Sperränderungen ungültig.
  **Eine Navigation für beide Welten**: Auch das Monster und der Techniker der
  2D-Welt laufen auf demselben Rasterweg (`navmesh/flatNavigator.ts` über
  `stationRoute` auf dem `housePlan`-Graphen mit denselben Sperren), nicht mehr
  Raum für Raum über Türwegpunkte. Der Cursor plant sparsam neu (Ziel
  weiter als 0,75 m gewandert, von der Route abgekommen, Sperre geändert), wartet
  vor einer gesperrten Tür ohne Umweg 0,9 m davor und splittert Holz nach
  2,5 s; die Fächerindizierung der Wandquader in `segmentClear` hat dabei jeden
  Weg von ≈ 88 auf ≈ 14 ms gebracht. Die
  Bahn darauf (Beschleunigen, Bremsen, Drehen) steht in
  `navmesh/route.ts` — der Datei, die `droneRoute.ts` hieß, solange es eine
  Drohne gab; ihre Typen (`RoutePath`, `RoutePose`) tragen heute die Wege von
  Monster und Techniker der 2D-Runde, `stepAlong` hat seit dem Rechenkern
  keinen Fahrer mehr im Schiff.
  **Das Monster wägt dabei ab** (`aim(..., detourLimit)`): Kostet der Umweg um
  eine gesperrte Tür mehr als `monsterWalk.PRY_DETOUR` = 4 s Laufzeit, führt die
  Route vor die Tür, und dort wird gezogen statt gelaufen. Der Techniker gibt
  keine Grenze mit und geht weiter jeden Umweg.
  **Und derselbe Läufer trägt das Monster in beiden Welten** (Paket „Eine
  Wahrheit", `monster/monsterWalk.ts`): Alles zwischen dem Beschluss der
  Routine und dem Schritt — Vorplatz-Riegel, Stillstand-Umweg über die
  Raummitte (0,6 s / 1,2 s), Umwegabwägung, Wartepunkt, Holz splittern, am
  Stahlriegel ziehen (`rules/doorLocks.pryLock`, derselbe Würfel wie die
  Routine) — steht dort einmal, mit `MONSTER_RADIUS` als Wegbreite. Die
  2D-Runde ruft es aus `moveMonster` und gleitet die Wegpunkte mit `slide`
  ab — und seit dem Rechenkern (`flatKernel.ts`, siehe „Der Rechenkern") ist
  das auch der Schritt im Schiff: Dort gibt es keinen NPC-Körper mehr, das
  Monstermodell steht, wo die Runde es hinsetzt, und der Schlag ist der der
  Runde (`hit`, `CONTACT` = 1,7 m). `stationNpcNavigator.ts` — der alte Cursor
  des Headsets, der alle 0,55 s neu plante, keinen Umweg abwog und **vor einer
  gesperrten Tür für immer stand** — ist weg, ebenso der NPC, an dem er hing.
- Weltreisen/Schrank-Ausgänge synchronisieren Rig und Physik über
  `movePlayerTo`. **Mit `yaw` schaut danach der Kopf dorthin**
  (`PlayerRig.turnHeadTo`, mit Test), nicht nur das Rig: In der Brille legt das
  Headset seine eigene Drehung obendrauf, und wer im Spielraum nach links
  gedreht stand, schaute nach dem Versetzen weiter nach links, egal was das
  Rig sagte. Am Bildschirm liest `FlatControls.look` den Winkel seither vom
  Rig statt aus seiner eigenen Zahl — sonst sprang die erste Mausbewegung in
  die alte Richtung zurück. `haunt.sealsOff` schützt Erreichbarkeit aller `spacesOf`.
  **Schächte sind das Lüftungsnetz** (`vents/ventNet.data.ts`: vierzehn
  Klappen, eine je Raum, neun Verbindungen in getrennten Netzen; `VentNet`,
  `VentTravel`, `VentPilot`). In 3D fährt das Monster damit wie in 2D
  (`vents/npcVentRide.ts`): einsteigen, fahren (verborgen, `crew.venting > 0`),
  aussteigen — kein Teleport über Wandpaare mehr, `ventPairs` gibt es nicht
  mehr. Die Klappen (`vents/ventArt.ts`) kippen ihre Lamellen, solange jemand
  ein- oder aussteigt. Wer das Netz ändert, ändert die Datendatei.
  `ShipExperience.inLockerRoom` prüft Raumzugehörigkeit vor Codeeingabe,
  Eintritt und Nahbereichsauswahl: kein Schutzschrankzugriff durch Nachbarwände.
  Die Schränke im Testdeck (`training-…`) setzen den passenden Trainingsraum
  und aktiven Test voraus.
  **Schutzschrank und Frachtschrank leuchten, und in der Brille gehen sie mit
  Trigger oder Greifen** (`shipHandUse.ts`, mit Test). Gemeldet war: „Die
  Trigger-Interaktion geht bei den Schutzspinden nicht." Zwei Gründe: Beim
  Kern angemeldet war nur das **Tastenfeld** (60 cm Schirm auf einem Kasten
  von 2,2 m) bzw. das Blatt der Kiste — wer auf die Schranktür zielte, traf
  nichts; und wo der Laser des Zeigers (`core/Pointer.ts`) auf einem
  Schiffsziel lag, galt die Hand als „zeigt aufs Menü" (`hoveringWith`), und
  die Hand der Welt (`PortalWorld.useByHand`) trat zurück — kein gelber Saum,
  keine Greif-Taste. Jetzt meldet `bind` den **ganzen Kasten** an
  (`BindExtra.usableOn`, Radius `LOCKER_USE_RADIUS`/`CABINET_USE_RADIUS`), mit
  der Absicht `SHIP_HAND_USE` (`press`, in der Brille `aimTrigger` + `grip`,
  **ohne** Berühren — wer vorbeigeht oder drinsteht, steckt in der Greifbox).
  Der Laser einer **freien** Hand geht hindurch (`Pointer.rayPasses`,
  `PortalWorld.handUsesFreely` über `ShipHost.handFree`); eine Hand mit Lampe
  oder Radar zielt weiter mit dem Zeiger, dann auf den ganzen Kasten und nur
  bis `PANEL_RANGE`, damit ein ferner Schrank der Lampe nicht den Trigger
  nimmt. Bewirkt wird dasselbe wie mit `A`/`E` (`useObject` → `openCabinet`/
  `takeLoot`/`enterLocker`), also derselbe Stand für alle über das Netz. Das
  Teil in der Kiste bietet sich erst an, wenn es offen daliegt. **Von innen**
  bietet der Schutzschrank keinen Saum an (`lockerInteraction`: eine
  umgestülpte Hülle wäre von innen ein gelber Kasten um den Kopf); hinaus geht
  es mit Trigger oder Greifen einer freien Hand (`stepLockerExit`,
  `lockerExitPress`) — nicht im Bild des Einstiegs (`interactionCooldown`).
  Tastenfeld antippen und `A` bleiben. Von oben und aus den Augen leuchtet
  damit auch der ganze Kasten statt nur des Tastenfelds.
  **Der Schutzschrank geht auch in der Übungsrunde auf** (`rules/roundFlow.ts`,
  `canHide`, mit Test; `ShipExperience.hideable`). Gemeldet war am Handy:
  „Ich kann in der Übungsrunde nicht in den Spind rein." Der Schrank leuchtete
  und `A` traf ihn auch (`useObject`) — aber `press`/`lockerDigit` fragten
  `active`, und das verlangt „Runde läuft oder `options.test`". Die
  Übungsrunde nach dem Beitreten ist der Stand **vor** dem Start (`briefing`,
  ohne `options.test`), also schluckte der Schrank jeden Druck stumm, und
  weil der Kern ihn als Ziel hatte, ging auch das Licht nicht um. Jetzt gilt
  `canHide(roundMode)`: in Übung und echter Runde ja, in der Vorführung und
  nach dem Ende nein. Kisten, Konsolen und Medkit bleiben bei `active` — sie
  gehören der Runde. Wer beim Start der echten Runde (oder beim Abbrechen)
  noch im Schrank steckt, verliert das Versteck mit dem frischen Stand; der
  Wechsel von `hidden` auf leer taut dann das Gestell auf und nimmt auch den
  Geist des Schranks zurück (`ghostLocker(…, false)` im `hiddenWas`-Zweig).
  **Kisten, Konsolen und Medkit sagen in der Übung vor dem Start, warum
  nicht** (`ShipExperience.roundOnly`, `rules/roundFlow.roundOnlyNote`,
  `ROUND_ONLY`: „Erst die Runde starten …", höchstens alle zwei Sekunden) —
  über `host.say` → `announce` → `ctx.notify`, statt den Druck stumm zu
  schlucken. **Am Bildschirm und am Telefon steht jede Ansage als kurze
  Einblendung im Bild** (`ui/shipToast.ts`, `.orbital-toast`, mit Test):
  `ctx.notify` allein landete dort nur im Status des Handgelenk-Menüs, das
  niemand ansieht. `HauntingWorld.announce` reicht jede Ansage an
  `ShipExperience.flash`; die neueste ersetzt die vorige, sie steht 2–3 s
  (`toastSeconds`) oder bis zu ihrem ✕ — sie ist eine Meldung wie alle am
  Schirm (`ui/ScreenMessage.ts`, [Die Seite selbst](./seite.md)), ebenso die
  Meldungen der Rollen am Telefon (`Toast` in `ui/widgets.ts`). Wo, rechnet `toastPlace`: rechts neben der Tafel bis zum
  ersten Knopf an der Seite (Desktop, Telefon quer), sonst mittig unter der
  Tafel (Telefon hochkant) — immer unter Kompass, Tastenhilfe oben und
  Werkzeugknopf. Solange sie steht, wird sie je Bild nachgerückt, denn die
  Tafel wächst oft im selben Augenblick („Schutzschrank verlassen"). In der
  Brille, bei offenem Menü und ohne Techniker-Tafel gibt es sie nicht. Die
  Ansage im Schrank nennt den Knopf des Geräts („Geschützt. A drücken …",
  am Schreibtisch `E`). **Die Tastenzeile der Tafel** (`rules/playerKeys.ts`) nennt
  „… ins Leere: Licht an/aus" nur noch mit Tastatur (`useTogglesLight`): `E`
  geht immer an die Welt, `A` am Glas und `Ⓐ` am Pad benutzen nur mit einem
  Ziel vor der Figur und springen sonst (`FlatControls.applyUse`).

**Mission, Werkzeuge und Komfort**

- `mission.ts` besitzt Optionen, drei Reparaturen, Kabel-/Folge-/Frequenzrätsel,
  Fracht, HP, simulierten Puls und Anstrengung. Drei Treffer sind
  `lost`, drei Reparaturen und Rückkehr `won`. Test, Schutzschrank und
  Schachtpassage verhindern Treffer; Medkit heilt einen. **Nach einem Treffer
  gibt es sechs Sekunden Schonfrist** (`HIT_GRACE`), und das Monster hält
  davon vier selbst inne (`HIT_LULL`, `monsterRoutine.rest`) — in beiden
  Welten; vorher klebte es dem Getroffenen an den Fersen, bis die Frist um
  war, und der nächste Schlag kam mit Anlauf. **Der Schutzschrank hat
  keinen Code mehr**: Ein Tipp auf das Tastenfeld, und man ist drin, wie in
  2D. `lockerCode` gibt es noch für den Samen der Kabinen, aber keine Akte
  und kein Panel zeigt ihn. **Hineingetippt wird mit dem Gesicht zur Tür**
  (`enterLocker`: Drehung des Schranks plus π, denn seine Front liegt auf
  lokal +z und ein Rig schaut entlang −z) — wer drinsteht, sieht durch die
  Schlitze in den Raum und das Monster kommen, statt auf die Rückwand. Von
  innen ist der Schrank ein **Geist mit
  Lüftungsschlitzen** (`ShipExperience.ghostLocker`): blasse Kopien der
  Materialien je Teil (die Originale teilen sich alle Möbel), davor sechs
  dunkle Stäbe in Augenhöhe; beim Heraustreten kommt alles zurück. In 2D
  bleibt dem Versteckten **nur der Lichtkreis um sich herum**
  (`map/visibility.ts`: Lampen weg, `self` bleibt, sichtbar ist, was in
  anderthalb Metern davor steht). Sichtbare Ergebnis-
  Panels bieten Neustart im DOM und im Headset, auch per Zeiger-Trigger.
  **Die Runde hat eine Uhr** (`rules/roundRules.ts`): der Sauerstoff, zehn
  Minuten, läuft gleichmäßig durch und wird von keiner Reparatur angehalten
  oder aufgefüllt — deshalb heißt der Auftrag `oxygen` „Nahrungsversorgung
  sichern" und nicht mehr „Lebenserhaltung". Uhr und Anzug-Leben sehen alle:
  die Telefone in der Leiste über jeder Station (`stationUi.writeQuest`, rot
  unter einer Minute), der Techniker am Desktop im Titel und in der Brille
  auf einem schmalen Streifen an der Kamera (`ShipExperience`, `rules/roundHud.ts`).
  **Kabinen gehen kaputt** (`HauntState.destroyed`, Kennung = Raum-Id, geht
  über das Netz): Eine aufgerissene Kabine wird in 3D zum Wrack
  (`fixtureModels.buildBrokenLocker`), funkt alle drei bis sechs Sekunden
  (`rules/cabinWreck.ts`), lässt niemanden mehr hinein und wird vom
  Modelltechniker gemieden.
- **Die Kisten stehen an einer Stelle** (`rules/cargo.ts`): `cargoOf(spec)`
  ist die eine Liste aller Frachtkisten einer Runde, und 2D, 3D, Netz-Snapshot
  und Archiv lesen sie, statt jeweils selbst zu würfeln. Vorher stand je Raum
  **eine** Kiste, und `ShipExperience` und `map/flatRound.ts` verteilten den
  Inhalt zweimal nach derselben Regel — was gut ging, solange „die Kiste des
  Raums" eine Kiste meinte. Jetzt stellt `stationLayout` **zwei bis drei**
  (`CARGO_PER_ROOM`, Ids `cargo-<raum>-<n>`; zwei sind Pflicht, die dritte
  fällt weg, wo der Grundriss sie nicht trägt), jede mit einem Kennzeichen aus
  Farbband und Nummer, je Raum eindeutig (`cargoLabel`: „Kiste 2 · blau"). Drin
  liegen drei Aufgabenteile — je eines im Raum aus `spec.tasks`, `taskCargo` —,
  vier Werkzeuge (radar, xray, medkit, medkit) und sonst nichts: **die leere
  Kiste ist der Preis fürs Suchen.** Sie kostet zwei Griffe, öffnen (Geräusch)
  und hineinsehen („Leer."), und gilt danach als erledigt.
  **Und Aufmachen kostet Zeit** (`rules/chore.ts`, `CARGO_OPEN_SECONDS` = 5 s):
  ein Ladebalken, während dessen man stillsteht. Umschauen ist erlaubt — gemessen
  wird die Stelle (`CHORE_LEASH` = 0,25 m), nicht der Blick —, Weggehen bricht
  ab, und derselbe Knopf bricht auch ab (ein Balken, den man nur durch Weglaufen
  loswird, wäre eine Falle). **In der Brille ist die Leine länger**
  (`CHORE_LEASH_HEADSET` = 0,6 m): Dort wird der Kopf gemessen, und wer sich zu
  einer Kiste vorbeugt, trägt ihn ohne einen Schritt gut vierzig Zentimeter weit
  — mit der kurzen Leine ging in VR keine Kiste auf. **Und die Kistentür hört
  nur auf den Trigger** (`ShipExperience.bind`, `pokeable: false`): Eine
  Berührung mit der Hand gilt dem Zeiger sonst als „Benutzen"
  (`Pointer.updatePoke`, auch mit dem Controller), und wer vor einer Kiste
  steht, hat die Hand ständig an ihrem Blatt — der Trigger fing den Balken an,
  die Hand brach ihn gleich wieder ab. Tastenfeld, Konsole und das Ersatzteil
  in der Kiste bleiben antippbar. Vorher war Aufmachen ein Knopfdruck und damit kein
  Risiko: Man nahm eine Kiste im Vorbeigehen mit, während das Monster zwei Zimmer
  weiter schon unterwegs war. Dieselbe Rechnung in beiden Welten — die 2D-Runde
  zeichnet den Balken über den Knöpfen, das Schiff malt ihn in den Streifen an
  der Kamera (also auch in der Brille) —, und **der Bot zahlt sie** in beiden
  Welten (`rules/technicianBot.ts`): Einer, der Kisten im Vorbeigehen
  aufklappt, spielt eine andere Runde als der, dem man dabei zusieht.
  **Vor einer Tür steht keine Kiste** (`stationLayout.CARGO_DOOR_DEPTH` = 2,4 m
  statt der üblichen 1,15 m, auch für die Deko-Kiste): Der übliche Türfreiraum
  hält die _Möbel_ aus der Öffnung, nicht den _Menschen_, der davorsteht und
  wühlt — in „Lower Engine" konnte man die grüne Kiste nur öffnen, indem man die
  Tür blockierte. Gewürfelt wird aus
  **eigenen Strömen** aus `spec.seed`, nie aus dem des Hauses: Die
  Wurfreihenfolge von `generateHouse` ist Vertrag. Der Archivar liest deshalb
  nicht mehr das Möbel vor („bei dem Frachtcontainer"), sondern die Kiste —
  `CargoSlot.clue`, „Kiste 2, blaues Band · Nordwand". `HouseTask.hint` bleibt
  stehen — er nennt das Merkmal des Raums („bei der Werkbank") und hängt am
  Reparaturhinweis (`mission.ts`) und an der Raumakte des Archivs
  (`views/archiveRole.ts`), die beide noch auf ihn zeigen.
- **Eine Hand, ein Ersatzteil** (`rules/archiveGoals.ts`, `carriedPart`,
  `canCarryPart`): `crew.inventory` trägt höchstens **ein** Missionsteil;
  Werkzeuge (Radar, Röntgen, Medkit) zählen nicht mit, die stecken am Gürtel.
  Eine zweite Kiste geht auf, das Teil darin bleibt liegen — mit Ansage, und
  die Kiste bleibt offen und unerledigt. Sonst sammelte man in Ruhe alle drei
  ein und klapperte danach die Konsolen ab; der halbe Weg durch das Schiff
  fiele weg. In 3D ist das Teil ein **Ding in der Hand**: am Schirm im
  Streifen neben Lampe und Medkit (`rightItem === 'part'`), in der Brille am
  Griff des rechten Controllers. **Ablegen** in der Tafel legt es ab
  (`ShipExperience.dropPart`; die Taste `G` ist mit der gemalten Karte
  gegangen), es liegt dann als Modell im Gang und wird mit Benutzen (`A`/`E`,
  ein `Usable`) wieder aufgenommen. **`taken` heißt „war einmal draußen", `inventory` heißt „ist in
  der Hand"** — die Konsole prüft seit jetzt in **beiden** Welten das Zweite:
  Wer sein Teil ablegt, sperrt damit auch die Abdeckung wieder zu.
- **Wer wissen darf, welche Kiste die richtige ist** (`rules/roundSetup.ts`,
  `goalPrecision`): Sitzt am Archiv ein **Bot**, gibt es niemanden zum
  Zurufen — dann ist das Ziel die **Kiste** (`MapGoal.kind` `'crate'`,
  `precision` `'exact'`). Sitzt dort ein **Mensch**, ist es der **Raum**
  (`room:<raum>`, Raummitte, Label = Raumname, `precision` `'room'`), und
  welche der zwei bis drei Kisten darin zählt, steht allein auf seinem Blatt.
  Kompass, Randdreieck und Zielpfad zielen unverändert auf `MapGoal.at` und
  brauchen nur das Label. **Hervorgehoben wird die Sache selbst und kein Ring
  daneben:** ein gelber Saum auf der Zielkiste (`core/outlineShell.ts`,
  `ShipExperience.seam`) — neben dem Saum des Kerns auf dem, was `A` gerade
  meint (`core/highlight.ts`); die gemalte Karte zeichnete dafür Schein,
  Umriss und Puls. **Das Kennzeichen ist immer
  sichtbar** — `MapItem.mark`, Farbband und Nummer am Modell
  (`fixtureModels.buildCargoCabinet(mark)`, Farben in
  `fixtureDimensions.CARGO_BAND_COLORS`) —, denn der Archivar spricht ja
  darüber. **Und der Snapshot trägt keinen Teilenamen mehr:** Auf einer Kiste
  steht ihr Kennzeichen (`map/flatRound.items`, `map/worldSource.ts`), und
  `MapItem.goal` wird nur bei Kistengenauigkeit gesetzt. Das dauerhafte
  amberfarbene Inhaltsschild am Frachtschrank ist **weg** — es war das größte
  Leck; was drin liegt, sagt das Röntgengerät oder die offene Kiste.
- Das vorhandene `FlashlightTool` hängt **an beiden Hüften** und kann deshalb
  nicht verloren gehen (`HauntingWorld.beltLoadout`). Lange hing nur rechts
  eine, „damit eine Hand frei bleibt" — seit der Techniker rechts ein
  Ersatzteil trägt, war genau das die Falle: Teil in der Hand, Lampe abgelegt,
  und der Weg zur Konsole ging durch ein dunkles Schiff. Eine Hüfte merkt sich
  ihre Bestückung und lässt nachwachsen, was von ihr kam
  (`PortalWorld.stowTool`), also ist auch eine hingeworfene Lampe nach dem
  nächsten Griff wieder da. Am Schirm steht sie in **beiden** Handkreisen
  (`1` links, `2` rechts); „frei" bleibt erreichbar, denn Dunkelheit ist in
  diesem Haus eine Entscheidung (`threat.ts`) und kein Verlust.
  Webhände verwenden dieselbe Toolklasse. Die schwebende Ersatzlampe ist
  im Web anvisierbar; Aufnehmen entfernt ihren echten Physikkörper.
  Haunting deaktiviert mit `setBeamGuide(false)` den geometrischen Hilfskegel;
  Spotlicht, Lichtkegelverstellung und Toolmodell bleiben erhalten. Der eigene
  Avatar ist im Web unsichtbar; nur in XR wird sein Körper ohne Kopf eingeblendet.
- `RadarTool` und `XrayTool` sind reguläre Tools mit identischem
  `scannerModel.ts`, Standardgriff und Gürtelablage. Radar zeigt Kontakte,
  Xray nahe verborgene Fracht — **Inhalte, keine Kisten**: Was leer ist, meldet
  er nicht, sonst wäre er die Antwort auf jede Suche. Er nennt dabei das
  **Kennzeichen** und den Raum, nie den Teilenamen (2D `FlatRound.useTool`, in
  3D das Schild an der Kiste, `Cabinet.scanner`) — er ist der technische
  Ausweg neben dem Archivar und nicht sein Ersatz. Kein dauerhaftes
  VR-Sensor-HUD. Nach Inventarauswahl in VR bleibt ein Tool bis zur ersten
  bewussten Griffaktion gehalten; andernfalls fällt es im nächsten
  PortalWorld-Update sofort herunter.
- **Mikrofon-Gegnerreaktion ist endgültig aus dem Spiel entfernt.** Kein
  `HauntingMicrophone`, kein Audioeingang für Gegnerwahrnehmung. Optionaler
  Sprachchat in `net/Voice.ts` bleibt unabhängig. **Gegneridentifikation ist
  vorerst entfernt:** kein EMF/Thermosensor/Audio-Logger/Anomalienjournal.
  `ENTITY_PROFILES` enthält nur verbleibende KI-/Schrittklangwerte.
- `threat.ts` prüft Bewegung, Ducken, Taschenlampe, Blickrichtung und echte Sichtlinie.
  `perception.ts` berechnet ein begrenztes akustisches Kostenfeld auf dem realen
  NavGraph: offene Kante 2,5m, geschlossene Tür zusätzlich 4m, gemeinsame Wand 9m.
  Keine Übertragung über fehlende Bodenfelder. Aktualisierung 10Hz; kein Mikrofon.
  Monster-FOV 129,6°, Techniker-FOV 111,6°/16m. Die Bot-Runde nutzt dieselbe
  Monsterwahrnehmung mit dem Bot als Signalquelle, niemals der Beobachterkamera.
  Schutzschränke unterbrechen Wahrnehmung, löschen aber nicht sofort die letzte
  Suchposition. Simulations-Snapshots bewahren Versteck und Bedrohung.
  Erinnerung verfolgt die zuletzt wahrgenommene Position, keine Hellsicht.
- Anstrengung steigt beim Sprint in 4s von 0 auf 1 und fällt in 5s ab.
  `helmetCondensation.ts` legt dafür **eine weiße Fläche** über das Visier,
  die von unten her weich einblendet — keine Punkte, kein Flackern; die
  Mitte bleibt lesbar. Kein harter Sprinttimer.
- `HauntingComfort` bietet lokale Snap-/Smooth-Drehung, Bewegungsrand und
  Haptik; reale Kopfbewegung löst keinen Rand aus. Dispose restauriert die
  gemeinsamen Rig-Einstellungen und räumt Pointer/Audio/GPU-Ressourcen auf.
- **Der Techniker am Bildschirm spielt mit dem Kern** (Paket H): Bordstock
  der Seite oder `WASD`, `A`/`E` benutzt über `HauntingWorld.useForward`
  (Sonderfälle → `pickUsable` über die angemeldeten Dinge → sonst der
  Lichtschalter, `ShipExperience.useEmpty`; ein Handgriff in der Sperrfrist
  zählt als Handgriff und legt das Licht nicht um), der Saum kommt vom Kern
  (`bind` meldet jedes Ziel als `Usable` an; sein `usePrompt` wird nicht mehr
  gezeigt, nur noch geprüft), der Werkzeug-Knopf
  (`#hud-tool`, `Tab`) wählt die Hand (`chooseTool`: Lampe/Medkit rechts,
  Radar/Röntgen links, `null` leert beide; `toolChoice.current` ist die
  letzte Wahl, solange sie noch in der Hand liegt). Eigener Stock, eigene
  Knöpfe (`world3d/shipControls.ts`) und eigene Tasten (`desktopControls.ts`:
  `1`/`2`/`G`, Freiflug) sind weg; `Strg` duckt weiter (Fensterereignis in
  `ShipExperience`, `stepCrouch`), dazu **Ducken** in der Tafel. Der
  HUD-Streifen ist am Bildschirm DOM (`.orbital-hud`), der Kompass bleibt DOM,
  der Streifen an der Kamera bleibt der Brille. `WorldContext.touchStick`
  ruht nur, solange die Zentrale über dem Bild liegt (`syncTouchStick`).
- Die **Bot-Runde im Schiff** spielt der Techniker aus Zahlen der 2D-Welt
  (`rules/technicianBot.ts`) auf dem Rechenkern (`flatKernel.ts`,
  `FlatKernel.startBot`): eine echte, schadensfreie Runde mit aktiver
  Monster-KI, mit Kollision, Furchtkern und Türpreis — dieselbe Rechnung wie
  auf dem Telefon. Das Schiff zeichnet nur nach, wo er steht
  (`ShipExperience.botPose` ← `HauntingWorld.botPose`), und schreibt seine
  Stufe (`botStage`) auf die Tafel. Der frühere Modelltechniker des Schiffs
  (`missionBot.ts`, ohne Kollision auf eigener Bahn) ist weg.
  Tempo, Puste, Vorsicht, Versteckneigung, Handgriffe und Wartezeit kommen aus
  `botTuning.ts` (`TechnicianTuning`) und werden bei jedem Zugriff neu gelesen —
  ein Regler in der Schalttafel wirkt in der laufenden Runde. Ohne Puste trabt
  er (`sprint × 0,72`) statt auf Arbeitstempo zurückzufallen: Ein Monster geht
  schneller, als er arbeitet. Nach ruhiger Phase Mission fortsetzen.
  Unterbrochene Interaktionen erfordern erneute Ankunft am Fracht-/Reparaturziel.
  Verstecke des Bots sperren die freie Beobachterkamera nicht.
  Schächte benötigen freie Zugänge/Ausgänge und führen bei Verfolgung in
  Richtung des letzten Signals.
  Gesperrte Routen warten statt zu teleportieren. Das ist keine simulierte
  menschliche Kommunikation und keine vollständige autonome Dreiercrew.
  Raumwechsel erzeugen lokale Funkmeldungen Techniker → Zentrale.
  `NavigationOverlay` liest echte Route-Cursor von Bot und Monster;
  Cyan/Rot und Zielringe sind in der Simulation sichtbar — **und beim
  Zuschauer**, sobald er im Panel „KI-Absichten" umlegt
  (`HauntingWorld.insightWanted`). Sichtflächen
  werden gegen feste Collider (inklusive Türblätter/Einrichtung) beschnitten;
  Orange zeigt das maximale akustische Feld für Sprintgeräusche. Legende und
  KI-Absichten erklären Grenzen.
  **Das Overlay „KI-Absichten"** (`NavigationOverlay.insight`) legt dazu den
  Kopf des Monsters auf den Boden: je Raum eine Fläche, so satt wie sein
  Glaubensbild (`MonsterInsight.belief`, ab 2 %), die gestrichelte Prognose des
  Technikerwegs, der Abfangring an der Tür mit beiden Ankunftszeiten
  („M 3,2 s / T 4,0 s") und der Name der Haltung am Ziel. Weltgeometrie, flach
  auf dem Boden — damit ist es auch in der Brille richtig herum. Die Zahlen
  kommen aus `RoutineOutput.insight` (`monsterRoutine.ts`) und werden nirgends
  zweimal gerechnet; auf der Karte der Telefone zeichnet dasselbe
  `map/insightOverlay.ts` (`MapViewOptions.overlay`). **Nur im Modus „Alles
  sehen"**: Ein Techniker mit
  dem Glaubensbild vor sich weiß, welche Zimmer gerade sicher sind, und die
  halbe Runde ist vorbei. **Über die Leitung geht es als optionales Feld**
  (`HauntState.insight`, `readState` stutzt Haltung, Listen und Meter zurecht,
  kein Protokollsprung): Der Gastgeber schreibt seinen Beschluss je Bild in den
  Stand, und ein Zuschauer, der das Monster nicht selbst rechnet — ein Telefon
  am Fernseher —, liest es von dort (`HauntingWorld.render`).
  Gehen/Stillstand erzeugen weniger/keinen Schall.
  Schrittanimation basiert auf Körperseite und Gliedmaßtyp statt Child-Reihenfolge:
  linkes/rechtes Bein gegensinnig, gleichseitiger Arm jeweils entgegengesetzt.
  Desktop-Demos starten mit nachgeführter Botkamera: aus den Augen schräg
  über dem Bot, **von oben steht das Gestell auf ihm** (`followBotCamera`
  mit `ctx.topDown` — die Kamera des Kerns folgt dem Gestell). **Freie
  Kamera** / **Bot folgen** wechselt die Bedienung (`setFollowBot`: frei
  heißt, die Figur läuft selbst; Freiflug und Kartenübersicht sind mit der
  gemalten Karte gegangen). `followBotCamera` läuft niemals im XR-Headset;
  dort behält der Spieler seine Blickrichtung.
- **Das Monster kennt die Einsatzzentrale nicht** (`roomGraph.monsterGraph`).
  Es gibt die Raumkarte zweimal: die ganze (`stationGraph`, mit dem Knoten
  `COMMAND` und der Schleuse) und die des Monsters, der beides fehlt. Alles,
  was für das Monster entscheidet, fragt die zweite — Routine, Gedächtnis
  (`MonsterMemory` legt seine Räume aus `world.spaces` an), Abfangrechnung,
  Reisezeiten, `FlatRound.prowl` und sein `FlatNavigator`; in 3D
  `HauntingWorld.spawnMonster`/`stepRoutine`, in der Simulation
  `roundSim.prowl`. Damit ist „das Monster geht nie in die Zentrale" keine
  Prüfung, die man an fünf Stellen vergessen kann, sondern ein Ort, den seine
  Karte nicht enthält: keine Patrouille dorthin, keine Suche, keine Vermutung,
  kein Weg — und `spaceAt` gibt für den Vorplatz `''` zurück, es kann also
  nicht einmal benennen, wo der andere da steht. Dazu zwei Riegel gegen den
  Restfall „erinnerte Stelle liegt auf dem Vorplatz": `FlatRound.moveMonster`
  läuft kein Ziel an, das auf seiner Karte in keinem Raum liegt,
  `FlatRound.stepMonster` setzt keinen Schritt auf den Vorplatz (`onApron`),
  und beides steht seit dem Paket „Eine Wahrheit" in `monster/monsterWalk.ts`,
  also auch für das Headset.
  Der Techniker läuft weiter hinein und hinaus; für ihn bleibt die Zentrale
  ein Knoten wie jeder andere. Nachgezählt wird es in hundert ausgespielten
  Runden (`RoundResult.atCommand`, `roundSim.test.ts`).
- **Die Routine des Monsters** steht in `monsterRoutine.ts` und nirgends sonst:
  vier Grundhaltungen (`patrol`, `reposition`, `stakeout`, `search`), `hunt`,
  seit M2 dazu `intercept` („Abfangen") und `ambush` („An der Tür lauern"), und
  die Kabinenkette `announce` → `breach` → `savour`. Sie ist rein — herein gehen
  Räume, Nachbarn und eine Wahrnehmung, heraus gehen Ziel, Tempo (`paceSpeed`)
  und höchstens ein Geräusch. Deshalb steuert dieselbe Datei das Monster im
  Headset **und** die Trainingssimulation.
  **Mit Gedächtnis denkt sie, ohne würfelt sie.** Bekommt `RoutineInput` ein
  `memory` (`monster/monsterMemory.ts`), einen `estimator`, das Grundtempo
  `base` und die Rundenzeit `time` — und ist die hereingereichte Welt die ganze
  Karte (`StationGraph`, erkannt an `doorsOf`/`doorPoint`) —, dann entscheidet
  nach jedem Sichtverlust `monsterIntercept.plan()`: verfolgen, abfangen,
  lauern oder absuchen, höchstens alle `REPLAN` = 1,5 s neu gerechnet. Gesucht
  wird dann im **wahrscheinlichsten** Raum statt im gewürfelten Nachbarn,
  patrouilliert wird zu den drei Räumen, in denen es am längsten nicht war
  (`leastRecentlyVisited`), der Seitenwechsel geht in den entferntesten davon,
  und `stakeout` steht an einer **Tür** statt in der Raummitte. Reicht die
  Gewissheit nicht (`FAINT` 0,15), wird gar nicht erst abgesucht — ein Monster,
  das denselben Raum dreimal durchsucht, ist das dumme Vieh von früher. Ohne
  Gedächtnis bleibt das alte Würfelverhalten stehen; das ist kein Notbehelf,
  sondern die Fassung, die ein Test aus fünf Zimmern in einer Reihe noch
  nachrechnen kann.
  **Ein Ziel, dem es nicht näher kommt, gibt es auf** (`GIVE_UP` 10 s): Die
  Routine kennt keine Wände, und ob ein Ziel erreichbar ist, weiß nur die
  Welt — eine Stelle, die auf der Karte des Monsters in keinem Raum liegt,
  läuft `FlatRound.moveMonster` gar nicht erst an, und eine Route kann vor
  einer Wand enden. Patrouille, Seitenwechsel, Absuchen und Lauern führen
  deshalb eine Uhr mit (`stranded`): Sinkt der Abstand zum Ziel zehn Sekunden
  lang nicht mehr um `HEADWAY` 0,25 m, ist das Ziel keins, und `beginPatrol`
  sucht das nächste — ohne den Raum als abgesucht zu notieren, denn erreicht
  wurde er nie. Zehn Sekunden sind länger als jeder Riegel (Holz 2,5 s, Stahl
  ein paar Züge zu 1,1 s), also wird niemand von einer Tür weggerufen; die
  Verfolgung ist ausgenommen, ihr Ziel setzt jedes Bild neu. Vorher lief eine
  Frist erst ab der Ankunft, und die Patrouille hatte gar keine: ein
  unerreichbares Ziel hieß für den Rest der Runde „unterwegs".
  **Und eine erinnerte Stelle, an der es schon steht, verfolgt es nicht mehr**
  (`monsterIntercept.CAUGHT_UP` 1,6 m): Ohne Sichtkontakt ist die Beute der
  Rechnung die Stelle aus der Prognose (`prediction.path[0]`), und wer dort
  schon steht, holt in null Sekunden auf — also war „verfolgen" jedes Bild
  aufs Neue die schnellste Wahl, die Routine trat aus `hunt` in `beginSearch`
  und von dort wieder in `hunt`, und das Vieh stand mit der Ansage
  „Verfolgung" für den Rest der Runde im Raum (Seed 7 der Bot-Runden: 560 s).
  Jetzt fällt die Entscheidung dann auf Abfangen, Lauern oder Suchen; eine
  **gesehene** Stelle bleibt Beute, auch unter den eigenen Füßen. In der
  Trainingssimulation war der stehende Verfolger ein Wachposten, der dem
  Techniker den Raum verstellte; ohne ihn stieg dessen Quote im Team von
  0,32 auf 0,38, und die Monsterseite wurde deshalb neu gelernt (wie beim
  Paket „Schalttafel": nur `'monster'`, 120 × 128 Runden mit Samen 0xbeef, 24 ×
  192 zur Feinjustage). Übernommen wurden davon **Sicht 1,7, Schub 11 s und
  Vorsprung 3 s**; das mitgelernte Grundtempo 1,2 nicht, denn einzeln
  nachgemessen treibt Tempo die Teamquote sogar hoch, und der ganze Satz stand
  mit 0,510 / 0,2975 am Bandrand. So nachgemessen 0,4825 / 0,341 — beide
  Bandmitten, das Monster läuft nicht schneller als vorher
  (`botTraining.test.ts`, dort steht die Messreihe).
  **Gefüttert wird das Gedächtnis in der Routine selbst** und nicht in den
  Welten (Abweichung von Plan M2): Sichtung, Geräusch und der eigene Raum
  gehen ohnehin durch `step`, und ein Gedächtnis, das 3D, 2D und Simulation
  jede für sich beschreiben, ist nach der ersten Änderung drei verschiedene
  Gedächtnisse. Als Sichtung zählt dabei auch Alarmstufe 3 („sicher gehört"):
  Ohne sie stand die Spur bei einer Jagd, die nur aus Geräuschen kam, still —
  und ohne Spur gibt es keine Richtung, keine Prognose und kein Abfangen. Die
  Welt besitzt das Gedächtnis, meldet ihm, was die Routine nicht sehen kann
  (`disturbed`), und liest es aus.
  **Die Fährte geht denselben Weg hinein** (`RoutineInput.scent`, seit dem
  Paket „Spuren"): Gesucht wird sie **draußen** — nur die Welt weiß, welche
  Tropfen im Raum des Monsters liegen (`rules/blood.sniff`) —, eingetragen
  wird sie **hier**, wie alles, was ins Gedächtnis geht
  (`MonsterMemory.tracked`). Sie zählt als Letztes: Wer eine Stelle hat
  (`signal`) oder gerade etwas hört, schaut nicht auf den Boden; ein Tropfen
  von vor dreißig Sekunden zöge ihn sonst von der frischen Stelle weg.
  **Blutrausch und Schub.** Je zehn Sekunden ununterbrochener Jagd steigt der
  Verfolgungsfaktor um `RAGE_STEP` 0,05, gedeckelt bei `RAGE_MAX` 0,2 und
  ohnehin bei `MONSTER_TOP_SPEED`; ein Sichtverlust setzt zurück. Dazu kommt
  `RUSH_BOOST` 0,25 für `MonsterTuning.rush` Sekunden, wenn eine Reparatur
  fertig geworden ist. Beides steht als `RoutineOutput.boost` heraus und geht
  als vierter Wert in `paceSpeed` — nur auf die Jagd, nie auf die Patrouille.
  **Was es denkt, steht als `RoutineOutput.insight`** (`MonsterInsight` in
  `map/mapSnapshot.ts`, Vertrag 4.7): Haltung, Ziel, Glaubensbild, vermuteter
  Weg und Abfangtür mit beiden Ankunftszeiten. Gezeichnet wird das noch nicht;
  `FlatRound.decided` gibt den ganzen Beschluss nach außen.
  **Wo welche Haltung wirklich vorkommt** — gemessen, damit niemand nach dem
  falschen Beleg sucht: In der **2D-Runde** mit echten Wänden ist `intercept`
  häufig (acht Bot-Runden: 293 s Abfangen gegen 201 s Verfolgen), in der
  **Trainingssimulation** dagegen fast nie (64 Runden: 98 s). Das ist kein
  Fehler, sondern die Grenze der groben Karte: Auf einem reinen Raumgraphen
  nehmen Verfolger und Verfolgter denselben kürzesten Weg, und wer denselben
  Weg nimmt, kürzt nichts ab. `ambush` bleibt überall selten (17 s auf
  64 Runden) — es verlangt ein sehr sicheres Glaubensbild in einem Raum mit
  höchstens zwei Türen, und ob eine Station so einen Raum an der richtigen
  Stelle hat, entscheidet der Bauplan. `rules/botRound.test.ts` prüft deshalb
  `intercept` über vier ganze Bot-Runden und `ambush` gar nicht.
  Nach Sichtverlust ohne Gedächtnis rät sie weiterhin
  den Nachbarraum (`guess`), sucht ihn leise ab (Klacken, manchmal der
  Schutzschrank), geht manchmal gleich weiter (`wander`) oder lauert auf
  (`stakeout`). Ein Rückzug in einen Schrank löst Schrei und Aufreißen nur aus,
  wenn er **gesehen** wurde (`HauntingWorld.watchedLocker`); die Kette danach
  läuft von selbst zu Ende, auch wenn die Meldung längst zurückgenommen ist.
  **Das Monster reißt Kabinen nur auf, in denen es jemanden vermutet**: beim
  Schnüffeln am Schrank eines verdächtigen Raums reißt es ihn auf — ob jemand
  drin ist oder nicht (`RoutineOutput.cabin`; ohne Schrei und ohne Vorsprung,
  die bleiben dem gesehenen Rückzug). Ein leerer Schrank ist danach trotzdem
  ein Versteck weniger. Kein Wissen darüber, ob der Schrank besetzt ist.
  **Was es weiß, steht daneben** — `monster/monsterMemory.ts`, seit M2
  angeschlossen: ein Glaubensbild über die Räume (je Raum eine
  Wahrscheinlichkeit, zusammen immer 1), je Raum ein Notizzettel (wann
  besucht, abgesucht, gesehen, gehört) und eine Spur der letzten sechs
  Sichtungen, aus der `track.velocity()` Richtung und Tempo schätzt. Eine
  Sichtung setzt die ganze Masse in einen Raum; ein Geräusch multipliziert die
  Likelihood aus der gedämpften Hörweite dazu (`StationGraph.earshot`, sonst
  selbst gerechnet). **`earshot` hört auch durch Wände**: Es rechnet nicht nur
  über die Türen (`DOOR_LOSS` 4 m je Türblatt), sondern auch über die
  **Wandnachbarn** aus dem Bauplan — Räume, deren Rechtecke aneinanderstoßen,
  zu `WALL_LOSS` 9 m. Vorher waren zwei Zimmer Wand an Wand ohne Tür für das
  Monster so weit auseinander wie der Umweg über den halben Gang (im
  gewürfelten Haus mit Samen 3: 100 m für 10 m Luftlinie, also taub); jetzt
  sind es 19 m. **Für die Wegsuche ändert das nichts**: `neighbours()`,
  `distance()` und `next()` bleiben Türwege, denn durch eine Wand geht
  niemand — sie dämpft nur (`roomGraph.test.ts`); ein abgesuchter Raum fällt
  auf `FLOOR` 0,01 statt auf null, damit das Monster nicht an einem Spieler
  vorbeiläuft, der hinter ihm wieder hineingegangen ist; mit der Zeit gleicht
  sich das Bild über die Türen aus (`DRIFT` 0,15/s je Tür, gesperrte Türen
  halten es auf), und nach `FORGET` 45 s ohne Sichtung oder Geräusch ist wieder alles gleich
  wahrscheinlich. Abfragen: `mostLikely`, `expected`, `certainty`, `exits`
  (die Türen eines Raums mit dem Anteil des Zuflusses dahinter),
  `leastRecentlyVisited` (Patrouille und Seitenwechsel), `snapshot` (für die
  Zuschauer, ab 2 %). Rein und deterministisch, ohne three.js und ohne Zufall.
  Dazu seit M2 `disturbed(raum, punkt, zeit)`: **ein Ereignis der Station**,
  keine Sichtung. Eine fertige Reparatur ist laut und sichtbar — die Konsole
  fährt hoch, die Sicherung fällt, im Modul flackert das Licht —, also legt sie
  die ganze Masse in diesen Raum, schreibt aber **nichts in die Spur**: Über
  die Laufrichtung sagt sie nichts, und als `seen` gebucht hätte sie der
  Prognose eine Fahrtrichtung untergeschoben, die es nie gab. Im Notizzettel
  steht sie unter `heard`. `shutPairs(spec.doors, state.shut)` übersetzt die
  Türkennungen des Bauplans (`d7`) in die Raumpaare, die der Konstruktor
  erwartet; die Haustür hängt dabei an `COMMAND`.
  Dazu seit dem Paket „Spuren" `tracked(raum, punkt, richtung, trust, zeit)`:
  **eine Blutspur auf dem Boden** (`rules/blood.ts`). Sie unterscheidet sich in
  zwei Punkten von allem anderen. Erstens landet die Masse nicht in dem Raum,
  in dem der Tropfen liegt, sondern in dem, auf den die Spur **zeigt**
  (`SCENT_LEAD` 3 m voraus über `spaceAt`, sonst der Raum des Tropfens) — ein
  Monster, das den Tropfen unter den eigenen Füßen für den Aufenthaltsort
  hält, sucht dort, wo es schon steht. Zweitens **ersetzt** sie den Glauben
  nicht, sie **mischt** sich hinein: `trust` Anteil Fährte, der Rest das alte
  Bild. Bei `trust` 1 wäre ein Tropfen so viel wert wie eine Sichtung, und ein
  einziger Treffer schenkte dem Monster den Rest der Runde; `blood.sniff`
  liefert höchstens `SCENT_TRUST` 0,55, mit dem Alter des Tropfens fallend. In
  die Spur der Sichtungen schreibt sie nichts, aus demselben Grund wie
  `disturbed`; notiert wird unter `heard`.
- **Die Blutspur** steht in `rules/blood.ts` — rein, ohne three.js, ohne DOM.
  Ein Treffer öffnet eine **Wunde** für `BLEED_TIME` 120 s (`wound`, ein
  zweiter Treffer setzt die Frist neu statt sie zu verlängern); solange sie
  offen ist, fällt alle `DROP_SPACING` 1,5 m ein Tropfen — **nach Strecke, nicht
  nach Zeit** (`stepTrail`), wer steht, blutet keinen Teppich. Ein Tropfen
  verblasst linear über `DROP_FADE` 40 s (`dropAlpha`, länger als `GHOST_TTL`
  25 s, sonst wäre die Spur nur eine umständliche zweite Erinnerung an dieselbe
  Sichtung), mehr als `DROP_LIMIT` 48 liegen nie — sonst wächst die Liste eine
  Runde lang und geht Bild für Bild über die Leitung. `stepTrail` läuft in
  **jedem** Bild, auch ohne Wunde: Nur so verschwinden die alten Tropfen.
  **Kein Hellsehen**: `sniff(spur, wo, jetzt, drin)` findet den jüngsten
  Tropfen nur in `SNIFF_RANGE` 3 m **und** unter der Prüfung des Aufrufers
  (überall: „liegt im Raum des Monsters"); die Richtung kommt aus den **zwei**
  jüngsten Tropfen derselben Auswahl, also aus zwei Punkten, die beide hier
  liegen. Geschnüffelt wird `SNIFF_EVERY` 0,5 s — eine Fährte liegt da, sie
  trifft nicht ein; deshalb hängt `SNIFF_RANGE` daran: Ein jagendes Monster
  macht in einer halben Sekunde gut zwei Meter und darf nicht über die eigene
  Fährte hinwegspringen. Angeschlossen ist sie in `map/flatRound.ts` (Wunde in
  `hit`, Spur im Schritt — seit dem Rechenkern auch für das Schiff) und in
  `roundSim.ts` — im Prüfstand, weil
  alles, was die Balance verschiebt, dort ausgespielt werden muss. **Gemessen**
  (240 Runden, acht Stationen, `DEFAULT_TUNING`): ohne Spur 79 Siege,
  589 Treffer, 881 Kontakte; mit Spur 79 Siege, 589 Treffer, 890 Kontakte. Die
  Balance bleibt also stehen, das Monster nimmt den Verfolgten aber ein Prozent
  häufiger wahr.
- **Gezeichnet wird beides** (Pakete M3b und M3c). Die Regel, **wer welchen
  Ghost sieht**, steht einmal in `rules/ghosts.ghostsToDraw` und nicht in den
  vier Zeichnern: „Realitätsnah" zeigt nur den Marker des **anderen** und nur,
  solange man den anderen nicht wirklich sieht (ein Marker neben der
  leibhaftigen Figur ist keine Erinnerung, sondern ein zweiter Gegner);
  „Alles sehen" zeigt **beide** blass (`GHOST_WATCH` 0,35) neben den echten
  Figuren. `map/mapView.ts` zeichnet auf der Karte einen gestrichelten
  Ring mit Blickstrich, und die Monster-Ansicht schreibt „Zuletzt gesehen:
  Werkstatt · vor 6 s" in ihre Kopfzeile (`ghostAgeText`). In 3D ist es
  **Weltgeometrie** und kein Bildschirmzeichen (`HauntingWorld.paintGhost`):
  ein **zweiter Akteur** derselben Sorte (`actorArt.ts`, siehe _Wer im Schiff
  einen Körper hat_), den `setGhost(deckkraft)` zur Erinnerung macht —
  `transparent`, `depthWrite: false`, kalt leuchtend (`GHOST_GLOW`), ohne
  Schatten —, an `state.ghosts.monster`. Materialien muss dafür niemand mehr
  klonen: `buildCreature` gibt jedem Aufruf eigene, und die Figur aus dem
  Regal bekommt sie je Kopie (`core/kaykitModel.freshCopy`). Die
  **Material-Flags liegen genau einmal** und je Bild wird nur noch die
  Deckkraft gesetzt — `transparent` umzustellen kostet three.js eine neue
  Übersetzung des Shaders. Trifft die Figur erst **nach** dem ersten
  `setGhost` ein, bekommt sie den Anstrich beim Einhängen: Sonst stünde ein
  leibhaftiges zweites Monster an der Erinnerungsstelle. Die Erinnerung geht
  nicht, bekommt aber trotzdem einen Takt mit Tempo null — sonst stünde sie in
  ihrer Bindepose. Sichtbar ist sie, sobald der
  Marker älter als `GHOST_LIVE` 0,5 s ist — „gerade gesehen" steht schon im
  Marker, ein zweiter Sichttest wäre eine zweite Wahrheit. Die Blutspur
  dieselbe Bauart: `drawBloodDrop` (flache Ellipse mit Spritzer, dunkelrot,
  Größe und Spritzerwinkel deterministisch aus dem Zeitstempel) in Szene und
  Karte, `HauntingWorld.paintTrail` als flache Scheiben knapp über dem Blech,
  einmal gebaut und wiederverwendet. In 2D liegen Tropfen **unter** der
  Dunkelheit: Wer nicht hinsieht, sieht auch kein Blut.
- **Prognose und Abfangen** liegen daneben in `monster/monsterIntercept.ts` und
  hängen seit M2 an der Routine. Was darin steht: `predictPlayer` verlängert die letzten
  Sichtungen geradeaus (Richtung und Tempo aus der Spur, Tempo notfalls
  `PLAYER_SPRINT_SPEED`/`PLAYER_WALK_SPEED`, Puste eingerechnet) zu einer
  Polyline über **zwei** Türen — die erste nach dem Winkel zum Kurs, die zweite
  nach dem Zufluss im Glaubensbild — mit einer Ankunftszeit je Tür. **Die
  Ankunftszeit läuft ab**: Vorgerückt wird die Sichtung höchstens `PREDICT_AGE`
  2 s, aber was seither an Sekunden vergangen ist, geht jeder Tür vom
  Vorsprung ab (`overdue`), und eine Tür ohne positiven Vorsprung ist kein
  Abfangpunkt mehr. Ohne das stand das Monster (Paket „Rechenkern",
  `monsterStuck.test.ts` Seed 1) mit einer dreißig Sekunden alten Sichtung
  vor derselben Tür, rechnete alle `REPLAN` 1,5 s dieselbe Tür aus und
  wartete bis zum Ende der Runde. `plan`
  stellt dieser Zeit die des Monsters gegenüber (`Estimator`, heute
  `graphEstimator` über `roomGraph.distance`) und entscheidet: **abfangen**, wo
  das Monster mit `SLACK` 0,8 s Luft früher an der Tür ist (der Kandidat, an
  dem es selbst am schnellsten ist); **verfolgen**, wenn schlichtes Aufholen
  schneller geht oder keine Tür passt und es überhaupt schneller ist;
  **lauern** ohne Sichtkontakt bei `certainty() ≥ 0,6` in einem Raum mit
  höchstens zwei Türen, gedeckelt auf `AMBUSH_MAX` 12 s; sonst **suchen** im
  wahrscheinlichsten Raum — nicht mehr im gewürfelten Nachbarraum. Dafür nennt
  `roomGraph.ts` jetzt auch Türen: `doorsOf(raum)` und `doorPoint(tür)` (die
  Türmitte auf der Kachel**kante**, in Metern). Das Gedächtnis, gegen das
  gerechnet wird, steht dort als Form (`TrackLike`, `MemoryLike`) und nicht als
  Import — so bleibt das Modul für sich prüfbar; die echte `MonsterMemory`
  erfüllt beide Formen.
  **Eine Tür hat zwei Namen, und daran ist die Rechnung erst einmal
  gescheitert.** Das Gedächtnis nennt sie nach den Räumen, die sie verbindet
  (`doorKey`, „flur|kombüse"), die Karte nach dem Bauplan (`d7`). Verglichen
  wurden die Zeichenketten — und damit fand `likelyDoor` **nie** eine Tür:
  Gelauert wurde immer an der ersten Tür des Raums, und die Prognose lief
  hinter der ersten statt hinter der wahrscheinlichsten weiter. M2 übersetzt
  jetzt (Raumpaar → Nachbarraum → gemeinsame Tür); `likelyExit(graph, memory,
raum)` gibt dieselbe Auskunft nach außen, und `monsterRoutine` stellt seinen
  Lauerposten damit an dieselbe Tür wie `plan()`.
- **Tempo ist eine Ungleichung und kein Geschmack** (`mission.ts`):
  `PLAYER_WALK_SPEED` 2,6 < Monstertempo (2,8/2,95/3,2) und Jagdtempo
  ≤ `MONSTER_TOP_SPEED` 4,55 < `PLAYER_SPRINT_SPEED` 4,94. Tests in
  `botTuning.test.ts` rechnen beide Enden nach, auch an den Reglergrenzen.
  **Und sie gilt seit M2 auch _getunt_** — daran war sie vorher gescheitert:
  Geprüft wurde das Grundtempo der Sorte, gelaufen wurde `Grundtempo × speed`,
  und weil das Training `speed` auf 0,75 heruntergedreht hatte, ging das
  Monster in Wahrheit mit 2,21 m/s, also langsamer als ein spazierender
  Spieler. Die Untergrenzen der Regler sind deshalb Teil der Zusage:
  `speed` ≥ 0,95 (Gehen ab 2,66 m/s), `hunt` 1,3…1,55 (Jagd rund 4,4 m/s,
  Deckel 4,55 auch mit Blutrausch und Schub).
  **Die andere Hälfte ist die Puste** (`PLAYER_STAMINA` 5 s Sprint, dann Trab
  `TROT` 0,72× = 3,56 m/s, Erholung `STAMINA_REGEN` 8 s beim Gehen, nach einem
  Treffer `HIT_BURST` 1,5 s Schub, der nichts kostet). Ohne sie war jede Jagd
  in dem Moment entschieden, in dem der Spieler den Stock nach vorn drückte:
  Wer geradeaus lief, kam immer davon, und es gab keinen Grund, eine Tür
  zuzuziehen oder eine Ecke zu brechen. Gerechnet wird sie in
  `mission.stepStamina` (rein, ohne Zustand außerhalb), angewandt in der
  2D-Runde (`map/flatRound.tick`) und in 3D über `core/PlayerRig.pace`, die
  Tempo-Regel, die `HauntingWorld.setupRole` dem Gestell für **jeden Stock**
  einhängt — Brille, Tastatur (`FlatControls`) und Bildschirmstock
  (`ShipExperience.stepStick`) fragen sie je Bild, und die Runde zehrt an der
  Puste (`FlatRound.tick`, im Schiff über den Kern), sobald jemand rennen will
  und dabei den Stock hält (`rig.sprinting`,
  `rig.wishing`). Vorher galt sie nur in der Brille: Die Tastatur ging mit
  3,2 m/s statt 2,6 und rannte 5,76 ohne Puste, der Bildschirmstock 4,94 ohne
  Puste — ein Tastaturspieler war damit schneller als jedes gehende Monster.
  Nachrechnung: Abstand 8 m,
  fünf Sekunden Sprint bringen 2,7 m Vorsprung, danach holt das Monster
  0,85 m/s auf — Kontakt nach etwa 18 s gerader Flucht, mit einem Riegel
  dazwischen etwa 22 s, mit einem Sichtabriss gar nicht.
  **Der Modelltechniker hat seine eigene Puste** (`TechnicianTuning.stamina`,
  Trab über denselben `TROT`), damit das Training sie verstellen darf.
- **Gewichte, Simulation, Training** — die drei Dateien hängen zusammen:
  `botTuning.ts` hält alle Zahlen beider Bots mit Grenzen, Namen und
  Browser-Speicher; die Verhaltensfelder dürfen nicht auf null, sonst trainiert
  sich das Monster zurück in „läuft im Kreis". `roundSim.ts` spielt eine ganze
  Runde ohne three.js/Rapier auf der Raumkarte (`roomGraph.ts`, inklusive
  gedämpfter Hörweite `earshot`) in Millisekunden aus. `botTraining.ts`
  bergsteigt darauf gegen **zwei** Ziele auf einmal (`TRAINING_TARGETS`):
  **zu zweit** (Techniker gegen Monster, sonst niemand) geht die Runde
  halbe-halbe aus, **ab drei Spielern** gewinnt das Monster zwei von drei
  Malen. Beide Zahlen gelten für **dieselben** Gewichte — was sich
  unterscheidet, ist die Besetzung und nicht die Einstellung der Bots
  (`rules/roundSetup.crewSize` zählt Techniker, Monster und jede Fähigkeit der
  Zentrale, die nicht auf „Aus" steht).
  `measure` teilt die Runden einer Messung deshalb auf beide Besetzungen auf
  statt sie zu verdoppeln, und `centreScore` bewertet den Abstand zu beiden
  Bändern zusammen; `inBand` verlangt beide. **Und keiner gewinnt öfter als
  neun von zehn Runden** (`FAIR_LIMIT` 0,9, `fair`): Die Bänder sagen, wohin
  die Suche soll, die Grenze sagt, was sie nie abliefert. Das Training in der
  Tafel fängt bei den Reglern an, wie sie gerade stehen — auch am Anschlag —,
  und das Beste aus einer aussichtslosen Lage ist nach vierzig Schritten
  immer noch eine Seite, die fast jede Runde gewinnt. `outranks` sortiert
  deshalb erst nach Fairness, dann nach Abstand, dann nach Fortschritt: Ein
  fairer Satz schlägt jeden unfairen, unter unfairen zählt weiter der Abstand,
  damit die Suche herausfindet. `TrainingState.fair` sagt es der Tafel, und
  `ShipExperience.stepTraining` spielt einen unfairen Satz **nicht** ein — die
  Regler bleiben dann, wie sie waren, und die Statuszeile sagt es.
  Dazu wie bisher: feste Stichprobe
  je Schritt (sonst klettert es auf Rauschen), Fortschritt als
  Gleichstandsbrecher mit Vorzeichen, wachsende Schrittweite in Sackgassen.
  `TrainingRun.advance(ms)` rechnet in Zeitscheiben, damit der Browser-Knopf
  den Tab nicht einfriert. `DEFAULT_TUNING` ist das Ergebnis dieses Trainings;
  `botTraining.test.ts` misst 1600 Runden nach. **Mit dem Paket „Rechenkern"
  neu trainiert**: Zwei Meter Tür in beiden Welten, Ducken als Tempo und die
  ablaufende Abfangprognose spielen eine andere Runde, und die alten Zahlen
  fielen mit 0,064 aus dem Band (0,05). Zwölf Schritte à 64 Runden von den
  alten Gewichten aus (`TrainingRun(DEFAULT_TUNING, 'both', 12, {rounds: 64},
99)`) stehen bei **0,47 / 0,31**, Abstand 0,029 — und `Schleichtempo` ist
  seither auf höchstens 0,95 gedeckelt: Der Lauf wollte 1,0, und ein
  Schleichen, das so schnell ist wie Gehen, ist keins (`botTuning.test.ts`).
  **Der Abstand zwischen Messung und Zusage ist mit M2 zu.** Die
  Vorgeschichte: Seit jeder Raum zwei bis drei Kisten hat (`rules/cargo.ts`),
  sind die Wege länger — nicht, weil der Bot die Kisten durchwühlte
  (`technicianBot` und `roundSim` gehen über `taskCargo` **direkt** an die
  richtige), sondern weil jede Kiste ein weiteres Wandmodul ist und der Packer
  daraufhin jedes Zimmer anders stellt. Gemessen fiel er dadurch von
  0,52 / 0,34 auf 0,44 / 0,25, und ein Trainingslauf, der ihn mit Gewalt ins
  Band zurückzog, tat es über Puste 2 s und Vorsicht 6 m — Zahlen, die man
  einem Bot ansieht; über beide Seiten gerechnet drückte er sogar das
  Grundtempo des Monsters unter das Gehtempo des Spielers und damit gegen die
  Ungleichung. Der Abstand gehörte also zugemacht, indem das **Spiel** besser
  wird, und genau das ist M2: Das Monster geht schneller, jagt knapp unter dem
  Sprint, sucht statt zu würfeln — und der Sprint hat eine Puste. Danach neu
  gelernt (45 Schritte à 128 Runden, `trainBots(…, 'both')`) und über
  1600 Runden nachgemessen steht `DEFAULT_TUNING` bei **0,54 / 0,315**, also
  **beide Quoten im Band**. `botTraining.test.ts` prüft weiter die Messung
  (`BOT_RATES`) _und_ jetzt zusätzlich, dass `inBand` für sie gilt — eine
  abgelesene Zahl fällt auf, wenn sie sich verschiebt, ein gerade noch
  getroffenes Band nicht.
  **Zwei Vorrichtungen im Test mussten dafür nachgezogen werden, und beide
  sagen etwas über das Spiel.** Der historische „chancenlose" Startsatz gewinnt
  mit den Kisten gemessene 0,375 und ist keiner mehr — der Test fängt bei einem
  Techniker an, der wirklich keine Chance hat. Und der „übermächtige"
  Techniker ist seit M2 nur noch **zu zweit** übermächtig: Weil die
  Untergrenzen der Tempo-Regler Teil der Ungleichung sind (`speed` ≥ 0,95,
  `hunt` ≥ 1,3), lässt sich das Monster gar nicht mehr so weit ausbremsen, dass
  es im Team chancenlos wäre — dort gewinnt selbst dieser Techniker nur 0,375.
  Im Duell räumt er mit 0,81 ab, und genau diesen Überschuss holt die Suche
  wieder herunter; das prüft der Test jetzt. Beide Vorrichtungen stehen
  ausgeschrieben statt aus `DEFAULT_TUNING` geerbt, damit ein späterer
  Trainingslauf ihnen nicht den Boden wegzieht.
  **Und eine Zusage braucht genug Runden, um überhaupt messbar zu sein**: Das
  Band ist 0,05 breit, auf 32 Runden verschiebt eine einzige Runde den
  bewerteten Mittelwert um 0,031. Der Test, der den Start im Band prüft, fährt
  deshalb 64 Runden je Schritt.
- **Die Tür hinter dem Techniker** (`rules/doorSeal.ts`) ist der Grund, warum
  aus derselben Einstellung zwei Quoten werden. Er hat gegen das Monster nur
  eines in der Hand, und das ist **eine Tür**: Wer verfolgt hindurchgeht,
  hinter dem fällt sie zu — nicht als Knopf, den man im Moment der Berührung
  findet. Verriegelt wird über denselben einen Riegel wie überall
  (`doorLocks.chooseLock`), und der Gewinn ist `SEAL_HOLD`: die **ausgerechnete**
  mittlere Zeit, die das Monster zum Aufziehen braucht (aus `pryChance`, nicht
  geraten). Der eigentliche Gewinn ist aber, dass eine Tür die **Spur abreißt**
  — kein Blick, ein gedämpftes Geräusch, und die Jagd wird wieder zur Suche.
  **Allein** macht der Techniker sie selbst zu, sofort. **Im Team** gehört sie
  der Schalttafel: Er muss es sagen, der andere muss hören und drücken, und
  das kostet `COMMAND_DELAY` = 1–2 s (`commandLag`). In der Zeit ist ein
  jagendes Monster fünf Meter weiter und manchmal schon durch — dann war der
  Riegel umsonst. Dieselbe Reibung verzögert in `roundSim.ts` auch, wann die
  Flucht überhaupt anläuft. Mehr Leute heißt hier nicht mehr Sicherheit,
  sondern mehr Reibung; die Zentrale zahlt sie mit Wissen zurück.
- **Ein Riegel im Fluchtweg ist für den Bot ein Preis, keine Wand**
  (`rules/technicianBot.ts`, `doorToll`). Auf der Flucht fällt hinter ihm eine
  Tür zu und das Monster schlägt welche zu — steht dann eine gesperrte Tür
  zwischen ihm und seiner Deckung, wartet er nicht davor, sondern **zieht sie
  auf**: derselbe Knopf, den ein Mensch dort drückt (`FlatWalker.blocked`
  meldet die Tür, vor der die Route endet; `FlatRound.lockDoor` macht sie
  auf). Bezahlt wird das bei der **Wahl der Deckung**: Jede gesperrte Tür auf
  dem Weg zählt als `DOOR_TOLL` = 6 m Umweg mit, und bis zu `1 + DOOR_HURRY`
  mal so viel, je näher das Monster schon steht — am Riegel steht er still,
  und wer hinter ihm herkommt, holt in dieser Zeit auf. Deckung ohne Tür
  dazwischen gewinnt damit von selbst; ist ringsum alles zu, geht er trotzdem.
  Unendliche Kosten wären dieselbe Ecke, in der er sonst stehen bleibt und
  stirbt — dieselbe Regel wie bei der Scheu vor dem Monster (`RouteAvoid`).
- **Die Scheu hat einen harten Kern** (`RouteAvoid.core`, `CORE_WEIGHT` = 1000
  je Rasterschritt, Radius `DREAD_CORE` = Schlagreichweite 1,7 m + 2,5 m —
  einmal „eine Kachel", seit dem 1-m-Gitter in Metern). Der weiche Trichter allein kostete vier je Schritt — einen Meter
  Umweg, und den zahlt ein Fliehender jederzeit: Der Techniker lief dem
  Monster regelmäßig durch die Arme. Tausend sind 250 m Umweg, mehr als die
  Station breit ist; hindurch geht er nur noch, wenn es gar keinen Weg daneben
  gibt (endlich teuer, nicht gesperrt — eine Wand, die sich bewegt, sperrt
  irgendwann jemanden ein). Zwei Löcher gehören dazu, ohne die der Kern nichts
  täte: Der **Schnurzug** zog den Bogen hinterher wieder gerade (er fragt nur,
  ob die Kapsel durchpasst — durch den Gang mit dem Monster passt sie), also
  ist der Kern für die Glättung eine Wand (`coreCrossed`); und eine **einmal
  geplante Route** blieb stehen, während das Monster weiterlief, also prüft der
  Navigator bei jeder Verfolgung nach, ob die laufende Route inzwischen
  hindurchführt (`navmesh/flatNavigator.crossesCore`, dazu engere Toleranzen
  `CORE_TOLERANCE`/`CORE_HOLD`).
- **Zeitraffer** (`simulationSpeed.ts`): ×1/×2/×4/×8/×12/×16 über die
  **Anzahl** der Bilder (`HauntingWorld.update` → `tick`), nie über die Länge
  eines Schritts; nur der letzte Durchgang sendet und frischt die Anzeigen
  auf. Lange echte Bilder nehmen die Stufe selbsttätig zurück. **Eingestellt
  wird sie im Optionsmenü des Schiffs** (`map/optionsMenu.speedKeys`, Reihe
  `ui-row` aus Pillen, `[data-speed]`, nur in der Bot-Runde) — der Besitzer
  wollte die Stufen einzeln wählbar, nicht einen Knopf, der reihum zählt; der
  „Tempo"-Knopf in der Test-Tafel des Schiffs ist deshalb weg. Die Stufe
  gehört der Welt (`HauntingWorld.simulationSpeed`).
- **Beleuchtung der Bot-Runde** (`botLighting.ts`): vier Stellungen, dazu
  Drehleuchten in den Gängen (`shipArt.buildCorridorBeacons`,
  `HauntingWorld.applyBeacons`). Winkel und Puls laufen im Kreis statt
  weiterzuwachsen; die Leuchten sind `MeshBasicMaterial` und keine Lichtquellen.
- `trainingLayout`/`trainingDeck` bieten getrennte Lehrzimmer. Übungspuzzles
  haben eigene Zustände; erneutes Drücken setzt nur das jeweilige Beispiel
  zurück. Dunkler Test bleibt sicher; Lampen sind tatsächlich nötig. Im
  **Modellzimmer** stehen die drei Monster als Attrappen — und zwar als
  dieselben Akteure wie im Ernstfall (`actorArt.buildActor`, siehe _Wer im
  Schiff einen Körper hat_), samt Figur aus dem Regal, wo es eine gibt. Wer
  hier nachsieht, wie ein Wächter aussieht, soll im Gang nicht etwas anderes
  treffen. Sie stehen still (das Schild sagt es: „ATTRAPPE · GEHT NICHT LOS ·
  HARMLOS"), bekommen aber über `TrainingDeckHost.actor` einen Takt aus der
  Bildschleife des Schiffs — das Deck selbst hat keine.

**Telefone und Netzwerk**

- **Das Telefon ist das Hauptgerät der Einsatzzentrale.** Die Stationen im
  Van werden von den Spielern am Handy bedient, und auch der Techniker am
  Handy spielt das Schiff (von oben oder aus den Augen, mit dem Bordstock der
  Seite). Jede UI-Entscheidung wird zuerst für ein Telefon im Hochformat
  getroffen:
  Daumenzonen unten, nichts Wichtiges in der Bildmitte, nichts unter dem
  HUD der Seite (Menü, Verbindung, VR; `z-index` 5 in `style.css`), und was
  bedienbar sein soll, ist ohne Tippen ins Leere sichtbar. Desktop und
  Querformat sind Nebenfälle, nicht der Maßstab.
- **Die gemalte 2D-Welt ist weg** (Paket H): `map/flatMode.ts`,
  `map/flatScene.ts`, `map/flatArt.ts`, `map/flat.css` zeichneten das
  Brettspiel von oben mit eigener Runde darin — Böden, Wände als Band,
  Figuren als Bohnen, Overlays für Karte, Rätsel, Akte und Menü, die Kamera,
  die beim ersten Schritt zurückkam, der Rollenstreifen über der Szene. Was
  davon **Rechnung** war, gilt weiter und steht in `map/flatRound.ts`,
  `geometry.ts`, `visibility.ts`, `noiseSpread.ts`, `automaticDoors.ts`
  (die Türautomatik: Kasten 1,8 m quer und 3,2 m vor der Tür, Nachlauf
  1,2 s, ein belegter Durchgang fällt nie um jemanden zu), `rules/` und
  `audio/`; was **Bild** war, ist das Schiff von oben (`core/TopDownCamera.ts`)
  und die Karte der Telefone (`map/mapView.ts`). Der Streifen der Seite
  (`#hud`) ist im Schiff im Browser weiter aus — über eine Klasse am `body`
  (`haunting.css`, `body.orbital-on #hud`, gesetzt von `ShipExperience`),
  weil die Seite ihr `hidden` beim Verlassen der Brille selbst wieder setzt
  (`main.ts`); Kompass und Tafel rücken dafür an den oberen Rand
  (`--orbital-top`). Der Stock der Karten-Rollen (`map/joystick.ts`,
  `map/joystick.css`: Monster, Zuschauer) hat eine **sichtbare Ruhestellung**
  unten links und springt beim Aufsetzen unter den Daumen; `.flat [hidden] {
display: none !important }` bleibt Pflicht.
- **Die Karte hat die Handschrift eines Brettspiels** (`map/mapView.ts`,
  `INK`): helle Böden mit Kachelfugen (`FLOOR_TILE` 1,25 m), Wände als dunkler
  Kern mit heller Kante, **Türen als Blätter in Pfosten** — zu ist ein Blatt
  quer (Stahl hell, Holz holzig), offen sind nur die Stummel, gesperrt ist rot
  mit Schloss —, **Möbel als Klötze** (`MapSnapshot.fixtures` aus
  `stationLayout`, `extract.fixturesOf`, mit Kennzeichen je `MarkId`), Figuren
  als kleine Astronauten mit Visier, Rucksack, Händen und Beinen, die beim
  Gehen schwingen, das Monster als Klumpen mit Augen und Klauen. **Geräusche
  sind Wellen über die Kacheln** (`map/noiseWaves.ts`;
  `MapSnapshot.noises`, `MapNoise` mit Urheber, Reichweite `reachOf`,
  Zeit; `WAVE_SPEED` 9 m/s): eigene blau, die des Monsters rot, alles andere
  orange — **die Urheberfarbe aber nur im Modus „Alles sehen"**; wer mitspielt,
  bekommt für alles Fremde dieselbe Farbe — die 2D-Runde führt sie fünf Sekunden
  (`FlatRound.wave`: Schritte als Pulse, Türen, Zufallen, Splittern, Schrei,
  Schacht). Sie laufen über die **Felder** und nicht über die Luftlinie
  (`map/noiseSpread.ts`): Kachel für Kachel, nie über den leeren Weltraum
  neben der Station — und durch die **Schächte**, in beide Richtungen.
  **Wände dämpfen, sie schneiden nicht ab**: Ein Schritt durch eine Wand
  kostet `WALL_LOSS` 9 m, durch Glas `GLASS_LOSS` 6 m, durch ein
  geschlossenes Türblatt `DOOR_LOSS` 4 m, durch einen Schacht seine Länge
  plus `VENT_LOSS` 3 m — die Zahlen stehen **einmal**, in `audio/hearing.ts`,
  und `noiseSpread`, `perception.acousticField` und `roomGraph.earshot`
  holen sie sich dort. Was `spreadNoise` je Kachel zurückgibt, sind deshalb
  **effektive** Meter (Weg plus Dämpfung), und die Front braucht für eine
  Wand bei `WAVE_SPEED` eine knappe Sekunde länger und kommt blasser drüben
  an. Bis Herbst 2026 war das anders: Die Welle hörte an jeder Wand hart auf
  und eine geschlossene Tür sperrte sie ganz — der Spieler sah sein Geräusch
  im Zimmer bleiben, während das Monster es nebenan längst hörte. Jetzt
  zeigt das Bild dasselbe, was `audio/hearing.ts` rechnet. Gezeichnet werden
  sie **ganz hinten**, direkt auf den Böden: Eine Welle über Möbeln und
  Figuren nähme genau das Bild weg, für das sie da ist. **Wer das Monster
  spielt, sieht seine eigenen Wellen nicht** — man hört sich nicht selbst zu, weder auf der
  Karte noch auf den Ohren (`audio/soundscape.selfMonster`). Über einer
  gesperrten Tür steht ein **Balken**, wie lange die Sperre noch hält
  (`MapDoor.hold`). **Ziele** (`MapViewOptions.objectives`, `FlatRound.objectives`:
  erst Ersatzteil, dann Konsole, zuletzt Zentrale) als gelbes Dreieck am
  Bildrand mit Entfernung — und am Ort als das Ding selbst: der Kasten der
  Kiste, der Umriss des Raums, ein Ring nur noch bei Konsole und Zentrale;
  **Schächte** (`layers.vents`) als Bögen zwischen verbundenen Klappen mit dem
  Zielraum daran — in der 2D-Welt im
  Modus „Alles sehen", in der Monster-Ansicht immer. `overlay` malt zuletzt,
  was eine Ansicht selbst noch braucht. Im Modus „Realitätsnah"
  bleiben Möbel und Items im Dunkeln weg (`seen`).
- **Die Tafel der Runde hat fünf Plätze** (`rules/roundSetup.ts`, `SEATS`):
  **Techniker, Rot, Gelb, Blau, Monster**. Jeder Platz sagt, wer ihn hält
  (`SeatWho`: Mensch / Bot / Aus — der Techniker kennt kein „Aus", und mit
  Brille im Raum steht er auf **VR**, `lockTechnician`), und jeder Platz außer
  dem Monster trägt die **drei Fähigkeiten** (`Ability`: Späher, Schalttafel,
  Archiv) als Lampen, die man je Platz an- oder ausschaltet (`withPower`).
  Die Tafel liegt in `localStorage` (`bgvr.haunting.setup.v2`; v1 und die
  noch ältere `seats:[{role,who}]`-Form übersetzt `readSetup` beim Lesen) und
  ist überall dieselbe: `roundSetupPanel.ts` (`SetupPanel`) im Van, die
  Einträge `haunt:seat-<platz>` und das Untermenü `haunt:powers` in der
  Brille — so stellt auch der VR-Spieler ein, ob ein Monster mitspielt und
  ob Bots das Archiv und die anderen Posten halten.
  **Und die Tafel, die gilt, ist die des Gastgebers** (`net.setupMessage`,
  `net.readSharedSetup`, `HauntingWorld.applySetup`/`adoptSetup`): Jeder Tipp
  auf einem Gerät, das die Runde nicht rechnet, geht als ganze Tafel an den
  Gastgeber, der übernimmt sie (nur den Anzug lässt er der Brille,
  `lockTechnician`), und mit dem nächsten Stand kommt sie als Feld `setup` an
  alle zurück — ohne Protokollsprung, weil ein Gerät ohne das Feld einfach
  seine eigene behält, wie bisher. Vorher lag die Tafel **nur** im Browser
  jedes Geräts: Was ein Telefon in der Lobby einstellte, sah die Brille nie,
  und der Gastgeber prüfte Schaltbefehle gegen eine Tafel, die nur er kannte.
  Gegen das Zurückspringen — der eigene Tipp ist noch unterwegs, der alte
  Stand kommt viermal je Sekunde — hält jedes Gerät nach einem Tipp
  `SETUP_GRACE` = 1,5 s lang seine eigene Tafel (`setupTouchedAt`), und
  übernommen wird nur, was sich unterscheidet (`sameSetup`), sonst baute sich
  die Seite viermal je Sekunde neu und verschluckte jeden Tipp dazwischen.
  Wer später dazukommt, sieht so die Verteilung, die gilt, und nicht seine
  von gestern. **Wer ich bin, ist keine
  Spalte auf der Tafel mehr**, sondern die Wahl der Lobby (`LobbyChoice.me`,
  `MyRole` = ein Platz oder `watch:technician` / `watch:all`), je Gerät. Die
  **Reiterzeile** des Telefons ist diese Wahl (`stationUi.choose`): Wer einen
  Platz antippt, sitzt dort, der Platz wird „Mensch", der alte wird frei
  (Farben → Aus, Techniker/Monster → Bot) — „das Wegschubsen ist nur eine
  Metapher". Wer allein ist, sitzt als **Zuschauer: Einzeln** in der
  Zentrale (`defaultLobby` auf dem Telefon), und die Runde läuft mit Bots.
  **Wie eine Mischung heißt, rechnet `roleName`:** Späher / Schalttafel /
  Archiv einzeln; Späher + Schalttafel = **Einsatzkontrolle**, Archiv +
  Späher = **Aufklärung**, Archiv + Schalttafel = **Leitstand**, alle drei =
  **Zentrale** (`seatTitle` je Platz). `powersOf` sind die Fähigkeiten des
  **Technikerplatzes** (Späher auch, wenn ein Bot-Platz ihn hält, denn der
  funkt ihm die Punkte); ohne Archiv sieht der Techniker **keine Ziele** —
  keinen Kompass, keinen Saum auf der Karte, keine Liste
  (`goalPrecision === 'none'`, `FlatRound.objectives` und
  `HauntingWorld.objectives` geben `[]`); er hört, wo es liegt, wenn am
  Archiv ein Bot rechnet (`botArchivist`, `rules/archiveRadio.ts`), oder
  sucht. Ohne Schalttafel schaltet er keine Tür und keine Lampe per Tipp;
  Schaltbefehle nimmt die Welt nur von Farbplätzen an, die die Fähigkeit auf
  der Tafel des Gastgebers halten (`applyFlip`).
  **Die Stühle heißen Farben** (`stations.StationId` = `red | yellow | blue |
watch | monster`, `COLOUR_STATIONS`); Archiv, Schalttafel und Späher sind
  seither **Ansichten** (`ABILITY_VIEWS`: `archive`, `hack`, `scout` in der
  Registry), die ein Stuhl je nach seinen Lampen aufschlägt — **alle
  zusammen auf einer Karte** (`views/seatRole.ts`, `mountSeatView`): Die
  drei Ansichten bekommen die eine `MapView` gereicht statt je eine zu bauen,
  zeichnen sie nicht selbst und verstecken ihr Kästchen; oben steht eine
  Zeile (`.role__bar`) mit Name und Meldung je Fähigkeit. Türen und Lampen
  hört die Schalttafel (`tapDoor`, `tapLight`), Zimmer der Archivar
  (`open`), der Späher malt seine Peilung (`paint`); Fracht hat auf dieser
  Karte keinen eigenen Griff, weil sie vor den Türen geprüft würde und an
  vielen Türen eine Kiste im Fangradius steht — der Tipp fällt ins Zimmer
  und öffnet dessen Akte. Gezeigt wird die Vereinigung (Lampen mit
  Schalttafel, Fracht mit Archiv) und **nie ein Wesen**: ein heller Raum,
  aber nicht, ob das Monster darin steht. Für die Welt zählt das Archiv, wenn
  es dabei ist (`StationUi.shownView` → sein Loch für die Raumakte), sonst die
  erste Fähigkeit. Eine Zeile zum Blättern (`data-sub`) gibt es nicht mehr;
  der Besitzer wollte die Fähigkeiten nicht wechseln, sondern haben.
  `crewSize` zählt Techniker, Monster und jede Fähigkeit eines Platzes, der
  nicht auf „Aus" steht.
  **„Monster: Mensch" heißt: Wer den Platz nimmt, steuert es.** Auf der
  Tafel steht, wem der Platz gehört; wer ihn über den Reiter nimmt, sitzt an
  der Station `monster` und schickt sein Steuer (`monster/netMonsterPort.ts`)
  — auch als **Gastgeber**, dessen Port die eigene Runde speist (`receive`).
  Ist keine Brille im Raum, spielt er das Monster **auf der Karte von oben**
  (`startRound`: `flatRoleOf(setup, 'monster')`), denn im Schiff rechnet der
  Modelltechniker nur auf dem Gerät des Technikers, und ein Monster allein im
  Schiff hätte niemanden zu jagen. Sitzt niemand dort, rechnet beim Gastgeber
  die Routine weiter (`monster/netMonsterControl.ts`, `occupied`), und ein
  Satz beim Start sagt es.
  **Die Spalte „Ich" verbindet Platz und Gerät**: Ein Tipp darauf macht die
  Zeile zum Menschen _und_ setzt dieses Telefon an das Gerät, das dazugehört
  (Archiv → Archiv, Schalttafel → Schalttafel, Späher → Späher, Monster →
  Monster; `stationUi.claimSlot`, `ABILITY_STATIONS`) — ohne dabei die Seite zu
  wechseln. Seit #93 ist jede Fähigkeit eine eigene angemeldete Rolle mit
  eigener Karte; „Einsatzkontrolle" ist deshalb kein Gerät mehr, sondern nur
  noch der **Name** dafür, beide zugleich zu halten. Unter jeder Fähigkeit steht, wer sie wirklich hält (Name aus dem
  Netz, „Bot" oder „niemand"). Über das Netz sagt ein Telefon weiterhin **ein
  Gerät** an (`Claim.station`); die Fähigkeiten sind lokal — die feinere Ansage
  gehört in `net.ts` und damit in ein eigenes Paket.
  **Wer mitten in der Runde wechseln darf, rechnet `switchRights`:** in einer
  Test-Runde jeder alles; sonst nur, wer in der Zentrale sitzt (am Telefon
  also, und nicht als Monster), und den Techniker in der Brille rührt niemand
  an (`lockTechnician`, `technicianLabel` → „VR", der Knopf ist dann gesperrt).
  Verteilt wird nicht mehr mit drei Kacheln, sondern mit der Absicht
  (`lobby.applyIntent`, siehe unten); `presetFor` bleibt als Rechnung für die
  alten Namen. `flatRoleOf` sagt, wen der Spieler in 2D spielt — ein
  Mensch als Techniker gewinnt gegen ein Mensch als Monster (ein Stock, ein
  Spieler), und niemand von beiden heißt **`watch`**: zusehen, während der
  Techniker aus Zahlen läuft (`flatRoleOf` ist mit der gemalten Karte
  gegangen). `roundKindOf` sagt die Rundenart im Schiff (dort rechnet das
  Monster immer die Routine). **Ein Bot auf einem Platz gibt dem Techniker die
  Fähigkeit selbst** (`powersOf`, `SoloPowers`): Archiv heißt Kistengenauigkeit
  des Ziels (`goalPrecision`), der Saum auf der Zielkiste, die Auftragszeile
  im Streifen (`hudTasksVisible`) und der Funk des Archivars aus Zahlen
  (unten); Späher und Schalttafel wirken heute nur über die Karte der
  Telefone — das Horchbild (`SCOUT_PERIOD` = 3,5 s, eine Probe der Geräusche
  statt der Stelle des Monsters: Eine Peilung alle drei Sekunden nahm ihm jede
  Möglichkeit, sich zu verstecken) und die Tür- und Lampen-Tipps hingen an der
  gemalten Karte des Technikers und sind mit ihr gegangen. Ein Mensch am
  Platz nimmt ihm die Fähigkeit wieder ab — und mit ihr die Kistengenauigkeit
  des Ziels.
  **Und der Archivar aus Zahlen funkt jetzt auch** (`rules/archiveRadio.ts`):
  Bis hierher bekam der Techniker dessen Auskunft _still_ — die Zielkiste
  leuchtete, ein Tipp aufs Zimmer schlug die Akte auf. In der Brille schaut aber
  niemand auf eine Karte, während hinter ihm eine Tür knarrt; der Besitzer wollte
  „die Hilfe-Kommunikation vom Archivar" ausdrücklich auch dort. Gesprochen
  werden die zwei Sätze, die ein Mensch am Archiv ohnehin sagen würde: **wo es
  liegt**, und sobald das Teil in der Hand ist, **wohin damit und welche Liste
  dafür aufzuschlagen ist** (`SHEET_NAMES`: Kabelplan, Frequenzliste, Codetafel).
  Gelesen wird dabei dasselbe Blatt wie auf dem Telefon des Archivars
  (`archiveGoals`) — also gilt dieselbe Verschwiegenheit: die Konsole erst mit
  dem Teil in der Hand, ein abgelegtes Teil erst nach `DROPPED_SEEN`. Gefunkt
  wird nur bei Lagewechsel (`ArchiveCall.key`) und nur dort, wo am Archiv
  wirklich ein Bot rechnet: Sitzt ein Mensch, ist das Sagen sein Platz, und eine
  Stimme daneben nähme ihm seinen einzigen Beitrag weg. Die Wege von
  Techniker und Monster (`FlatRound.playerRoute`, ein eigener `FlatNavigator`
  mit `PLAYER_RADIUS`; `monsterRoute`, `navigator.remaining`) liegen im Schiff
  als `NavigationOverlay` auf dem Boden (Bot-Runde, „KI-Absichten"); **beim
  Zuschauen ist der Weg des Technikers der seines Bots** (`TechnicianBot.route`
  über `FlatWalker.remaining`).
- **Das Kabelrätsel zeigt Symbole** (`WIRE_SYMBOLS` in `ShipExperience`, an
  der Konsole und in der Tafel des Technikers): Stecker `i` gehört in die
  Buchse mit demselben Symbol, richtig Verbundenes leuchtet grün. Ohne die
  Symbole war das Rätsel ein Raten unter 24 Wegen. Von oben öffnet `A` an der
  Konsole den Wartungskasten und klappt die Tafel mit den Rätselknöpfen auf
  (`useConsole`); das frühere Rätsel-Overlay der gemalten Karte
  (`map/puzzleOverlay.ts`) ist weg — offen ist ohnehin immer nur eines
  (`FlatOverlay`, oben).
- **Der Kompass am oberen Bildrand** (`objectiveCompass.ts`) gehört dem
  Desktop-Techniker: Himmelsrichtungen und die Ziele (`HauntingWorld.objectives`,
  dieselbe Regel wie in 2D) als gelbe Dreiecke mit Entfernung, was hinten
  liegt klebt am Rand. `compassMarks` ist reine Rechnung mit Test; in der
  Brille gibt es ihn noch nicht (DOM ist dort unsichtbar) — ein Streifen an
  der Kamera wie `ShipExperience.status` wäre der nächste Schritt.
- **Der Ablauf einer Runde — Übungsrunde oder echte Runde** (September 2026,
  `rules/roundFlow.ts`, `roundFlow.test.ts`). Der Befund des Besitzers: das
  Menüsystem sei _„absolut wirr (wie, wann mit Test, wann echt)"_. Die
  **Bestandsaufnahme** davor:
  - „Test" hieß vier Dinge: der helle Stand nach **„Rollen testen"**
    (`phase: 'briefing'`), der Start **„Test starten"** / **„Trainieren"**
    (`testMission`: läuft, ohne Monster, `options.test`), das **„Testlicht"**
    und das Häkchen `options.test` selbst.
  - Die echte Runde hieß **„Spielen"** (Brille, Tafel am Bildschirm),
    **„Mission starten"** (Aufbau, Zahnrad), **„Runde neu starten"** (Ende am
    Bildschirm) und **„Neue Runde starten"** (Ende am Telefon); zurück ging es
    über **„Mission stoppen"** oder **„Zurück in den Test"**.
  - Wege zum selben Ziel: im ⚙-Menü des Schiffs „Zentrale" **und** „Zurück zu
    den Rollen" (beide `host.stations()`); in der Brille während der Runde
    „Trainieren" **und** (nur am Telefon) „Mission stoppen" — beides endet in
    der Übung.
  - Nirgends stand dauerhaft, **in welcher Runde man gerade ist**; am Telefon
    nur „Test · keine Runde" statt der Uhr, am Bildschirm
    „TEST / SICHERE BOT-RUNDE / MONSTER" in der Titelzeile.
  - Die Einstellungen der Brille (Testlicht, Station, fünf Plätze,
    Fähigkeiten, Gegner) standen zwischen den Starts.

  **Jetzt gilt ein Ablauf mit festen Worten** (`FLOW`, `MODE_TEXT`), auf
  Telefon, Bildschirm und in der Brille gleich:
  1. **Lobby** (Startseite, `#haunting`: Name, Raum, Verbinden, Beitreten).
     Seit der zweiten Runde steht in der Lobby über _Beitreten_ **„So läuft
     eine Runde"** (`#haunt-flow`, gefüllt von `ui/hauntFlow.ts` aus
     `roundFlow.LOBBY_FLOW`): die zwei Schritte aus `FLOW_STEPS` und zwei
     Schilder nebeneinander (Telefon: untereinander) — **ÜBUNGSRUNDE** blau
     („Hier landest du nach dem Beitreten …" + `FLOW.practiceHint`) und
     **ECHTE RUNDE** rot („„Echte Runde starten" im Aufbau oder im
     Pausemenü …" + `FLOW.realHint`), Farben wie `.haunt__mode`. Ein Test in
     `roundFlow.test` hält die Worte an `FLOW`/`MODE_TEXT`.
  2. **Rollen** — im Aufbau unter der Überschrift „1 · Rollen verteilen".
  3. **Modus** — „2 · Übungsrunde oder echte Runde": zwei Knöpfe
     nebeneinander (Telefon: untereinander), **„Übungsrunde"** blau
     (`[data-test-roles]`, auf die Karte, hell, keine Uhr, keine Treffer) und
     **„Echte Runde starten"** rot (`[data-start-setup]`). Der Startknopf
     startet **immer** die Absicht `play` (`HauntingWorld` → `startSetup`:
     `startRound('play')`); ein Monster auf „Aus" holt er zurück, denn die
     Übung ist der Knopf daneben und kein zweiter Start. Hält ein Bot den
     Anzug und niemand das Monster, heißt er ehrlich „Bots spielen lassen"
     (`startLabel(applyIntent(…, 'play', me))`).
  4. **Im Spiel ein Pausemenü** — das Zahnrad am Telefon (`writeMenu`), ⚙
     Optionen am Bildschirm (`ShipExperience.shipOptions`): oben
     **„Pause · Übungsrunde"** und der Satz „Du bist in einer Übungsrunde …",
     zuerst **„Weiterspielen"** (grün), dann **genau ein** Rundenknopf
     (`pauseActions`): in der Übung „Echte Runde starten", in der echten
     Runde „Echte Runde abbrechen" (→ `stopRound`, zurück in die Übung; am
     Bildschirm über den neuen `ShipHost.stop`), nach dem Ende „Nochmal:
     echte Runde" und „Zurück in die Übungsrunde"; in der Vorführung ist es
     der Schalter „Zuschauen". Unten **„Rollen & Aufbau"** — der Eintrag
     „Zentrale" daneben ist weg.
  5. **Sichtbarer Zustand**: vorn in der Leiste über der Karte ein Schild
     `.haunt__mode` (**ÜBUNGSRUNDE** blau, **ECHTE RUNDE** rot,
     **VORFÜHRUNG**, **RUNDE VORBEI**), im Aufbau „Jetzt: …" über der Tafel,
     am Bildschirm in der Titelzeile („ORBITAL · ECHTE RUNDE · ANZUG …"), in
     der Brille als erster Eintrag **„Jetzt: Übungsrunde"** (`haunt:status`),
     im HUD-Streifen an der Kamera (Brille) und `.orbital-hud` statt der Uhr
     (`paintHud`: in der Übung zählt keine) und oben auf der Konsole der
     Zentrale („ORBITAL · JETZT: …", neu gezeichnet bei jedem Wechsel,
     `paintedMode`).
     Das Menü wird neu gebaut, sobald der Modus wechselt (`shownMode` in
     `tick`) — vorher stand nach dem Start noch der alte Stand darin.

  `roundMode` legt den Stand vor dem Start (`briefing`) und den sicheren Test
  (`options.test`) zusammen: für den Spieler beides **Übungsrunde**. Die
  Absichten heißen jetzt `INTENT_LABELS` = „Echte Runde starten" · „Bots
  spielen lassen" · „Übungsrunde" (Kennungen `haunt:play`/`watch`/`train`
  unverändert). In der Brille steht während einer echten Runde statt
  „Übungsrunde" deren Abbruch (`haunt:stop`), und die Einstellungen liegen im
  Untermenü **„Einstellungen der Runde"** (`haunt:settings`: Übungslicht —
  vorher Testlicht —, Station, Plätze, Fähigkeiten, Gegner).
  „Als Techniker am Desktop testen" heißt „Als Techniker spielen". **Wo weiter
  unten noch „Rollen testen", „Mission starten/stoppen", „Test starten",
  „Spielen/Trainieren" oder „Testlicht" steht, ist das die Geschichte dieser
  Knöpfe** — sie heißen jetzt wie hier.

- **Die Seite „Haunting / Orbital" im Menü — wenige Unterseiten**
  (zweite Runde, `rules/menuPages.ts`, `menuPages.test.ts`). Im Bereich
  _Diese Welt_ (`ui/menuGroups.ts`) standen gut zwanzig Zeilen gleichen
  Gewichts — dazu ein leerer _Baukasten_, dessen Zeilen die Tabelle längst
  nach _Bauen & Gestalten_ geholt hatte. `HauntingWorld.menu` baut die Zeilen
  jetzt flach (der Baukasten als `...super.menu()`, ohne eigenen Eintrag), und
  `pageHauntMenu` verteilt sie nach der Tabelle `HAUNT_PAGE_OF`:
  - **oben**, ohne Umweg: „Jetzt: …", die drei Starts (in der echten Runde
    statt „Übungsrunde" der Abbruch), nach dem Ende „Nochmal: echte Runde"
    (`orbital:restart`, vorher „Runde neu starten"), „Rollen & Aufbau"
    (nicht in der Brille) und „Zur Einsatzzentrale";
  - **fünf Unterseiten** (`HAUNT_PAGES`): _Plätze & Fähigkeiten_
    (`haunt:seats`: fünf Plätze, Fähigkeiten), _Einstellungen der Runde_
    (`haunt:settings`: Übungslicht, Station, Gegner), _Anzug & Ausrüstung_
    (`haunt:gear`: Linke Hand, Medkit, Schutzschrank), _Ansicht & Komfort_
    (`haunt:display`: Grundriss-Vorlage und die drei Zeilen des VR-Komforts
    ohne eigene Stufe) und _Ton_ (`haunt:sound`: Ton, Ambiente);
  - **unten** die Rettung „Feststecken?" (und das _Zurücksetzen_ der
    Tabelle).
  - **In die Werkstatt** (`MENU_PLACEMENT`): Testdeck (`orbital:labs`),
    Testbesuch (`orbital:visits`) und die Bot-Runde des Testdecks
    (`orbital:simulation`) — alle drei gibt es nur in der Übungsrunde.
    Was `HAUNT_PAGE_OF` nicht kennt, bleibt oben stehen und geht nicht
    verloren. Das ⚙-Menü des Technikers am Bildschirm
    (`ShipExperience.shipOptions`) ist davon unberührt.
- **Die Konsole der Zentrale rechnet mit Namen, nicht mit Nummern**
  (`rules/commandConsole.ts`, mit Test). Der Bildschirm an der Wand hat
  sechs Zeilen — Modus, „ECHTE RUNDE STARTEN", „ÜBUNGSRUNDE · OHNE MONSTER",
  Station, Gegner, Übungslicht. Vorher war ein Tipp
  `Math.floor((1 − uv.y) · 6)` und `commandAction(3)` hieß „Station
  weiterschalten"; dieselben Zahlen standen in den Knöpfen der Tafel
  (`rooms` → 3, `monster` → 4, `light` → 5). Jetzt baut `commandRows` die
  Zeilen samt `CommandAction` (`status` · `real` · `practice` · `rooms` ·
  `monster` · `light`), `commandActionAt` findet die getroffene aus der Höhe,
  und `ShipExperience.commandAction` schaltet nach Namen. Die Modus-Zeile
  sagt beim Antippen den Satz des Modus; das Übungslicht außerhalb der
  Übungsrunde sagt, warum es nichts tut (vorher still), und heißt dort
  „ÜBUNGSLICHT: NUR IN DER ÜBUNGSRUNDE" statt „TESTLABOR: …".
- **Eine Runde in der Brille starten** (`HauntingWorld.menu()`,
  `rules/worldMenu.ts`): Handgelenk-Knopf drücken, im Panel unter den fünf
  Einträgen der Engine (Welten, Verbindung, Bewegung, Aussehen, Grafik) stehen
  **zuerst** die drei Absichten der Lobby — _Spielen_, _Zuschauen_,
  _Trainieren_, die aktive mit einem Punkt davor —, dann „Zur Zentrale /
  Rolle wechseln", die feste _Ansicht: 3D Schiff_ und die Einstellungen
  (Testlicht, Station, Techniker, Monster, **je ein Eintrag für Späher,
  Schalttafel und Archiv** mit Bot / Mensch / Aus, Gegner). Ein Druck genügt, es gibt kein Untermenü, und das Panel klappt
  zu — **nur wenn wirklich etwas losgeht**: Eine Absage muss offen bleiben,
  weil `App.notify` in der Brille die Statuszeile _des Panels_ schreibt und die
  Meldung mit ihm verschwände. Danach läuft die Runde
  (`phase === 'running'`); beim Spielen ist das Monster an, Zuschauen und
  Trainieren sind der sichere Stand mit Testlicht (`startedRound`).
  **Was dabei schiefgeht, sagt der Eintrag jetzt selbst.** Die Rechnung
  darüber, welcher Eintrag dasteht, was er startet und welcher Satz an die
  Stelle einer Runde tritt, die nicht losgeht, liegt ohne three.js in
  `rules/worldMenu.ts` und wird von `worldMenu.test.ts` nachgerechnet — drei
  Hürden waren es, und jede endete vorher in einem Eintrag, der nichts tat und
  nichts sagte:
  1. **Die Ansicht ist keine Sache dieser Welt mehr.** Bis Paket H entschied
     ein Häkchen „2D von oben" (`opensFlat`), ob eine gemalte Karte aufging —
     und in der Brille stieg das wortlos aus; seither ist _Von oben_ oder
     _Aus den Augen_ das Menü des Kerns, und diese Hürde gibt es nicht mehr.
  2. **Ein fremder Gastgeber** (`mayCompute`, `HOST_BUSY`): Rechnet ein anderes
     Gerät die Runde — ein zweites Fenster, das noch als Techniker im Raum
     steht, reicht —, dann sagt der Eintrag das, statt still zu bleiben.
     Dieselbe Meldung kommt beim Druck.
  3. **Die falsche Rolle** (`NOT_TECHNICIAN`) und **ein belegter Raum**
     (`ROOM_BUSY`, nur für „Zuschauen" im Schiff: es setzt den Stand zurück).
     Auch der Startknopf im Van läuft durch dieselbe Prüfung — **aber erst,
     nachdem er den Anzug verteilt hat**, siehe den nächsten Absatz.

  **Und der Startknopf im Aufbau ist selbst der Weg an den Stock**
  (`shipStart`, `HauntingWorld.startRound`, `pendingStart`). Der vierte Befund
  war: „Der Knopf ‚Mission starten' scheint die Mission nicht zu starten." Er
  stimmte für **jedes** Gerät, das nicht schon am Stock stand — also für jedes
  Telefon und für jeden Desktop beim ersten Aufschlagen: `startMission` fragt
  `startBlocker`, das fragt `ctx.role`, und das ist dort `desktop`. Heraus kam
  `NOT_TECHNICIAN`, und der Satz dazu ging in die Statuszeile des
  Handgelenk-Menüs — ein Panel in der 3D-Szene, über dem die Einsatzzentrale
  liegt. Der Knopf tat also nichts und sagte nichts. Jetzt rechnet
  `shipStart({atStick, mine, occupied})` vier Fälle:
  `start` (steht schon am Stock), `stick` (die Tafel sieht dieses Gerät als
  Techniker: `flatTechnician = true`, die Absicht wartet in `pendingStart`
  und läuft im nächsten Bild noch einmal durch — dann mit `ctx.role === 'vr'`),
  `others` (`SHIP_OCCUPIED` — im Schiff gibt es einen Techniker je Raum) und
  `nobody` (`SHIP_NEEDS_TECHNICIAN` — wer in der Zentrale sitzt, startet keine
  Schiffsrunde ohne einen Menschen im Anzug; der Satz sagt beide Auswege).
  Die Bot-Runde geht wie bisher vorher ab (`requestBotRound`): Sie macht das
  Gerät selbst zum Techniker ihrer Vorführung.

  **Und steckt der Techniker in der Brille, startet ihn die Zentrale**
  (`net.startMessage`, `START_SENT`): Ein Gerät, das nicht der Gastgeber ist,
  während eine Brille im Raum den Anzug trägt, schickt Absicht und Tafel als
  Startwunsch hinüber statt in `others` zu enden; der Gastgeber übernimmt die
  Tafel und läuft durch dasselbe `startRound` — für ihn ist es `start`. Eine
  **laufende** Runde bricht der Wunsch nicht ab (`ROUND_RUNNING`): Ein Tipp
  aus der Zentrale ist kein Notschalter; der Knopf am Telefon ist dann auch
  gesperrt (`StationUi.shipBusy`: Brille im Raum, Ansicht Schiff, **und** die
  Runde läuft — vorher reichte die Brille allein, und genau das war der Fall,
  in dem drei Leute in der Zentrale warteten, während der Techniker am
  Handgelenk nach dem Knopf suchte). Ein Platz der Zentrale bleibt nach dem
  Wunsch an seiner Karte und sieht dort die Runde, die läuft.

  **Was die Welt sagt, steht auf dem Telefon** (`StationUi.say`,
  `.haunt__say`, `HauntingWorld.say`): eine Zeile zwischen Auftragsstreifen
  und Seite, die der nächste Tipp wieder ablöst. `ctx.notify` allein genügte
  nicht — es schreibt in die Statuszeile des Handgelenk-Menüs, und die liegt
  hinter der Einsatzzentrale. Jede Absage eines Starts geht deshalb an beide
  Stellen.

  **Die Einträge heißen jetzt überall gleich**: `startEntries` baut aus
  `INTENTS` die drei Zeilen `haunt:play` · `haunt:watch` · `haunt:train` mit
  den Worten aus `INTENT_LABELS` (Spielen · Zuschauen · Trainieren), markiert
  die aktive (`active`, aus `intentOf`) und sagt in der Zeile darunter, wenn
  eine laufende Runde damit endet. Die alten Einträge `haunt:flat` („2D-Welt
  von oben: an/aus") und `haunt:view` gibt es nicht mehr — die Ansicht ist das
  Menü des Kerns.

- **Der Aufbau ist eine Tafel und ein Knopf** (`rules/lobby.ts`,
  `LobbyChoice` = Absicht und Platz, in `localStorage` unter
  `bgvr.haunting.lobby.v1`; ein gemerktes Feld `view` aus alten Ständen wird
  beim Lesen fallen gelassen). Die **Absicht** (`Intent`) sagt, _was_
  passiert; wie man dabei zusieht — von oben oder aus den Augen — ist seit
  Paket H das Menü des Kerns und kein Häkchen mehr (`[data-check="view"]` ist
  weg, ebenso `View`, `viewSwap`, `VIEW_LABELS` und der alte Schlüssel
  `bgvr.haunting.flat.v1`). Das Häkchen „Testen" ist ebenfalls weg — ohne
  Monster spielt man, indem man den Platz **Monster auf „Aus"** stellt
  (`applyIntent('train')` tut genau das), und **in einer Runde ohne Monster
  darf jeder jederzeit jede Rolle wechseln**. Die drei Kacheln _Spielen ·
  Zuschauen · Trainieren_ sind weg: „Zuschauen" baut man nicht auf, man
  schaltet es mitten in der Runde an (Optionsmenü des Schiffs); die Absicht
  `watch` bleibt als Datum und im Brillenmenü.
  `applyIntent(setup, intent, me)` kennt dabei, wer fragt: Ein Monster-Mensch
  bleibt beim „Spielen" das Monster, und der Techniker gehört dann den Zahlen.
  Die Absicht ist keine zweite Wahrheit neben der Verteilung: `applyIntent`
  schreibt sie in die `RoundSetup` (die Fähigkeiten bleiben dabei stehen),
  `intentOf` liest sie wieder heraus, und `startLabel` beschriftet daraus den
  **einen** Startknopf — „Mission starten", „Test starten", „Zuschauen",
  **ohne Ansicht in Klammern**. Jede Runde läuft im Schiff
  (`HauntingWorld.startRound`); ein Monster-Telefon ohne Techniker im Raum
  bekommt statt einer Karte den Satz `MONSTER_NEEDS_TECHNICIAN`.
  **Alle Oberflächen zeigen denselben Aufbau**, in derselben Reihenfolge und
  mit denselben Worten:
  - **Startseite der Runde** (`index.html` `#haunt-start`, `main.ts`, unter
    `#haunting`), in zwei Schritten. **Erst die Lobby**: Name, Raum-Code,
    **Verbinden** — und dann eine Liste, wer im Raum steht (ich zuerst, dann
    jeder andere mit Name und Gerät: Brille, Bildschirm, Handy; „schon drin",
    wer die Welt schon betreten hat). Hinein geht es mit **einem Knopf**
    (`#haunt-enter`, nur in der Lobby, sichtbar erst mit der Verbindung), und
    welcher der drei Wege das ist, hat die Startseite schon entschieden
    (`core/screenView.startOptions`): mit Brille **Enter VR** (der Techniker im
    Anzug), sonst **Beitreten** — und dort, je nach „Am Bildschirm: 2D oder
    3D?", die **2D Einsatzzentrale** oder **Web 3D** (Techniker am Bildschirm,
    im Schiff). Die Zeile unter dem Knopf (`#haunt-enter-hint`) schreibt jede
    Änderung mit (`main.ts`, `showStart`); der Browser-Smoke wählt „2D" und
    drückt dann den Knopf. Und wer Haunting nicht über diese Seite, sondern aus
    dem Menü betritt, bekommt dieselbe Wahl als Voreinstellung der Lobby
    (`rules/lobby.defaultLobby(role, view)` über `storedScreenView`), solange
    die Lobby selbst noch nichts gemerkt hat.
    Alle drei bleiben im Raum: `joinHaunting` läuft vor jedem noch einmal —
    wer schon im richtigen Raum steht, bekommt höchstens den Namen
    nachgetragen (`App.setPlayerName`), wer den Code inzwischen geändert hat,
    zieht um. Der Raum kommt aus der Adresse (`net.hauntRoomFrom`: `?room=`
    oder `HAUNT_ROOM`), und ein getippter Code wandert beim Verbinden als
    `?room=` in die Adresse zurück — dieselbe Zeile, die die Welt selbst liest.
    **Die Welt lädt erst mit dem Knopf**: `joinTable` verbindet beim Betreten,
    wenn noch keine Verbindung steht, und zwei gleichzeitige
    Verbindungsaufbauten (Seite und Welt) räumten sich gegenseitig den
    Transport weg — also sammelt die Seite erst alle in der Lobby und lädt
    dann. Die zwei Web-Wege sagen der Lobby vor dem Laden, was dieses Gerät
    ist und wie es sieht (`rules/lobby.arriveAs`): „Web 3D" heißt Techniker
    und Schiff; „2D Einsatzzentrale" heißt Karte von oben, ein gemerkter Platz
    bleibt stehen, nur aus einem gemerkten Techniker wird der Zuschauer des
    Technikers. Für **Enter VR** wird die XR-Sitzung noch aus dem Klick heraus
    angefragt — ein Browser gibt sie nur auf eine frische Geste. Der Rest der
    Startseite (Spielwiese-Knopf, „Zusammen spielen") ist dann
    versteckt, nicht abgebaut (`only-generic`/`only-haunting` in `style.css`):
    `NetPanel` hängt an den Feldern. Der alte Block „In der Zentrale
    mitspielen" (nur der Name, fester Raum `haunting`) ist damit weg — eine
    zweite Gruppe braucht einen eigenen Raum, und der Techniker am Bildschirm
    einen eigenen Knopf.
  - **Wer den Anzug trägt, zählt — auch am Bildschirm** (`HauntingWorld.wearsSuit`,
    `roomHasTechnician`, `suitPeer`). Bis hierher hieß „ein Mensch ist
    Techniker" an vier Stellen `peer.role === 'vr'`: Wer über „Web 3D" kam,
    stand zwar im Schiff, war für die Zentrale aber unsichtbar — ihr Start
    (`startRound`) fing eine eigene Runde mit einem Techniker aus Zahlen an,
    die Tafel ließ „Techniker: Bot" stehen, und Späher wie Zuschauer sahen
    ihn nicht. Jetzt gilt: Brille **oder** frischer Herzschlag
    (`receive`, `kind: 'technician'`, drei Sekunden). `roomHasTechnician`
    entscheidet `lockTechnician` und ob der Start zum Gastgeber geht;
    `suitPeer` liefert die Pose des Technikers für `technicianEyes`,
    `technicianFocus` und die Karte (`worldSnapshot().player`, mit Gierwinkel
    aus der Kopfpose). `roomHasVr` bleibt die engere Frage — nur der Brille
    nimmt niemand den Anzug ab (Sperre der Techniker-Zeile, `switchRights`).
    **Und „Web 3D" steht sofort am Stock**: `init` setzt `flatTechnician`,
    wenn die Lobby Techniker + 3D sagt und keine Brille im Raum ist — vorher
    musste man erst den Reiter „Techniker" antippen, und bis dahin war man
    ein Telefon mit Schiff im Hintergrund.
  - **Kein „Ich" auf der Tafel** (`roundSetupPanel.ts`). Es stand zweimal
    dort — als Spalte, dann als Knopf je Zeile — und ist zweimal wieder weg,
    zuletzt auf ausdrücklichen Wunsch des Besitzers: „Oben die Tabs, unten
    das ‚Ich'-Feld" war dieselbe Frage an zwei Stellen. Die Tafel sagt nur
    noch, **wer** die Plätze hält und **was** jeder darf; welcher Platz der
    eigene ist, nimmt man über die Reiter — und die stehen erst über der
    Karte, nach **„Rollen testen"** (siehe „Van / Telefon"). `SetupPanelHost.me`
    bleibt nur zum Lesen („du · im Anzug"); `choose` gibt es nicht mehr.
    **Und der Anzug hat einen Namen** (`SetupPanelHost.technician`,
    `[data-setup-suit]`, aus `HauntingWorld.suitName` über `link().technician`):
    Brille und „Web 3D" kommen als Techniker herein, also zeigt die Zeile des
    Technikers dann den Namen des Menschen im Anzug („du · im Anzug" bei sich
    selbst) statt „Ich · Mensch · Bot" — nur die Lämpchen der Fähigkeiten
    bleiben. Trägt ihn niemand, stehen die Knöpfe wie bei jedem Platz.
  - **Ein Stuhl, eine Karte** (`views/seatRole.ts`, siehe oben bei den
    Fähigkeiten). Der Weg dahin: Die Zeile zum Blättern lag erst unter der
    absolut gesetzten Karte (jeder Tipp traf die Leinwand — Rot mit drei
    Fähigkeiten sah nur den Späher), dann darüber; der Besitzer wollte sie
    gar nicht: „Die Fähigkeits-Ansichten sollen nicht wechselbar sein,
    sondern direkt auf der Karte." Also liegen die drei Rollen als
    durchsichtige Schichten über der einen Karte (`views.css`,
    `.role--seat > .role { pointer-events: none }`, ihre Knöpfe und Blätter
    fangen wieder), ein Blatt nimmt die Karte wie bisher aus dem Bild, und der
    Knopf „Tafel" oben rechts hat wieder Platz (`.has-corner`).
  - **Die Zentrale sitzt im Schiff am Tisch, nicht am Spawn**
    (`world3d/commandSeats.ts`, `HauntingWorld.crewPlace`,
    `RemoteAvatars.placement`). Ein Telefon oder Bildschirm in der Zentrale
    bewegt im Schiff kein Rig; seine Pose über die Leitung ist die Stelle vom
    Betreten (`COMMAND_HOME`), und dort stand er für die Brille als Spieler
    mitten auf dem Vorplatz — mit jedem weiteren Telefon einer mehr in
    derselben Stelle. Der Wunsch des Besitzers: „nicht als Spieler gespawnt,
    sondern direkt an die Sitzplätze". Also rechnet der **Empfänger** die
    Pose: Wer kein Anzugträger ist (`wearsSuit`), ist die Zentrale; der
    Besitzer eines Geräts (`stations.seatOf`) sitzt auf dem Hocker dieses
    Geräts (`COMMAND_STOOLS` — Rot, Gelb, Blau, Monster, in den Farben der
    Reiter; dieselben Zahlen baut `buildVan`), mit dem Gesicht zum Tisch und
    sitzender Augenhöhe; wer vor dem Fernseher steht, weggeschubst ist oder
    noch kein Gerät hat, steht in der Reihe dahinter, nach Kennung sortiert.
    Vom Empfänger und nicht vom Sender, weil nur er den Tisch kennt und ein
    älteres Telefon sonst wieder am Spawn stünde; alle 250 ms neu gerechnet
    (`CREW_PLACE_RATE`), nicht je Bild. `RemoteAvatars.placement` ist der
    Haken dafür: Eine Welt gibt je Mitspieler eine Pose zurück oder `null`
    (die eigene), eine Pose mit `hidden` nimmt ihn aus dem Bild — so
    verschwindet der Avatar des **2D-Technikers**, den `showTechnician` aus
    `state.technician` ohnehin als Körper zeichnet; vorher stand er zweimal da.
    Haunting hängt den Haken in `init` ein und in `dispose` wieder aus.
  - **Ein Monster, nie zwei.** Seit dem Rechenkern (`flatKernel.ts`) gibt es
    im Schiff keinen NPC mehr: Das Monster ist eine Figur der Runde, und
    Gastgeberwechsel, 2D→3D und ein zweiter Start lassen nur den Kern los
    (`releaseMonster`) und stellen ihn neu — ein Geist, der weiterläuft und
    weiter zuschlägt, kann so nicht mehr entstehen. (`NpcDirector.update`
    läuft trotzdem über eine Abschrift der NPC-Liste, für die Welten, die
    noch NPCs haben.)
  - **Feststecken? Zurück auf den Boden** (`HauntingWorld.unstickPlayer`,
    Eintrag `haunt:rescue` in jeder Lage des Weltmenüs, Brille wie
    Bildschirm): misst, wo die Füße stehen — in einem Zimmer der Station geht
    es in dessen freie Mitte (`safeRoomSpawn`), überall sonst in die
    Einsatzzentrale (`COMMAND_HOME`); die Höhe misst `movePlayerTo` gegen
    den Boden, und ein Schutzschrank wird vorher verlassen
    (`ShipExperience.leaveLocker`, deshalb öffentlich). Die automatische
    Fallrettung der `PortalWorld` (`rescuePlayer`) bleibt daneben bestehen;
    dieser Eintrag ist für den Fall, dass man drin steckt, ohne zu fallen.
    **Versetzt werden die Füße, nicht der Ursprung des Rigs**
    (`PlayerRig.placeFeetAt`, benutzt von `PortalWorld.movePlayerTo`,
    `teleportPlayerTo`, `rescuePlayer` und dem Spawn beim Betreten): In der
    Brille ist der Ursprung die Mitte des Spielraums, und der Kopf samt
    Physik-Kapsel steht so weit daneben, wie man von dieser Mitte entfernt
    steht. `placeAt` setzte nur den Ursprung — beim Missionsstart
    (`newRound` → `movePlayerTo(spawnPoint)`) landete der Kopf damit einen
    Meter neben der Einsatzzentrale, in Wand oder Konsole, die Kapsel steckte
    fest, und die Rettung tat dasselbe noch einmal: „bugge ich im Boden fest,
    auch der Knopf hilft nicht" (Befund des Besitzers). Der Versatz wird nach
    dem Drehen zurückgerechnet, weil er sich mitdreht; am Bildschirm sitzt die
    Kamera über dem Ursprung, und nichts ändert sich. Auch `unstickPlayer`
    misst das Zimmer jetzt unter dem Kopf und nicht am Ursprung. Das Kart
    setzt weiter den Ursprung (`placeAt`, jedes Bild in den Sitz): Dort soll
    man sich im Sitz noch vorbeugen können.
  - **Van / Telefon** (`stationUi.ts`, Hochformat zuerst): **zwei Seiten,
    ein Kopf.** Der Ablauf, den der Besitzer wollte: Lobby beitreten, im
    **Aufbau** die Rollen einstellen, unten **„Rollen testen"** drücken —
    dann die Karte, und darüber genau ein Kopf.
    - Der **Aufbau** (`vanPage`, `data-page="setup"`): oben nur eine
      Überschrift („Aufbau · Rollen") und rechts drei kleine Knöpfe für
      Spielmenü, Verbindung und VR — **keine Reiter**; darunter ein Statuschip,
      die Tafel (fünf Zeilen, je Mensch/Bot/Aus und die drei Fähigkeitslampen,
      **ohne „Ich"**),
      dann **„Rollen testen"** (`[data-test-roles]`: auf die Karte, ohne dass
      etwas losgeht — **läuft im Raum schon eine Mission, heißt derselbe Knopf
      „Zur laufenden Runde"** (`[data-join]`): Wer die Seite mitten in der
      Runde neu lädt, landet hier im Aufbau, und der Weg zurück auf die Karte
      soll nicht „hell, ohne Uhr" versprechen; ein Start aus der Zentrale
      sagt dann `ROUND_RUNNING` gleich am Telefon, statt ihn an den Gastgeber
      zu schicken, der ihn nur sich selbst abwies) und **der Startknopf** (`[data-start-setup]`, beschriftet
      aus `startLabel`, darunter `describeSetup` — für den, der nicht erst
      testen will), zuletzt „Hilfe: Wer sieht was?" — ein Satz je Rolle aus
      `RoleFacts.sees`, und ein Absatz, was Test und Mission unterscheidet.
    - Die **Karte** (`data-page="live"`): erste Zeile **die Rollen als
      Reiter** (`writeBar`, `[data-me]`, gebaut aus `views/roleTabs.ts` —
      **dieselben Knöpfe im selben Panel wie im Kopf der 2D-Welt**,
      `.role-strip`) — Techniker, Rot, Gelb, Blau, Monster, _Zuschauer:
      Techniker_, _Zuschauer: Alles_, immer alle, in dieser Reihenfolge,
      zweizeilig (Platz, darunter klein, was er hält) und umbrechend statt
      scrollend — und am Ende **das Zahnrad** (`[data-options]`);
      zweite Zeile die Leiste mit Systemen, Anzug und Uhr (`writeQuest`),
      dieselbe wie beim Techniker in der 2D-Welt; darunter die Rolle aus der
      Registry. **Die Uhr läuft nur in der Mission**: Sonst steht dort
      „Test · keine Runde" (`[data-idle]`) oder „Runde vorbei" — eine Uhr, die
      vor dem Start herunterzählte, war der Befund („Aktuell zeigt er an
      ‚noch keine Runde', aber oben läuft der Timer"). Das **Zahnrad-Menü**
      (`writeMenu`, `.haunt__menu`) hat, was sich über der Karte ändert:
      **Mission starten** (`[data-start-setup]`, solange keine läuft) oder
      **Mission stoppen** (`[data-stop-round]` → `StationHost.stopRound`),
      **Zurück zu den Rollen** (`[data-setup]`: der Aufbau), und die drei
      Knöpfe der Seite (Menü, Verbindung, VR). `StationUi.goSetup()` holt den
      Aufbau von außen — die 2D-Welt ruft es, wenn sie mit „Zurück zu den
      Rollen" zugeht.
    - Weg sind: der Reiter _Aufbau_, das „Ich" der Tafel, die zweite Reihe
      Werkzeugknöpfe über der Karte, der Titel „ORBITAL / EINSATZZENTRALE",
      die Geräteliste `.lobby__seats`, das Segment 2D|3D, die
      Absichts-Kacheln und die Hilfe „Eure Dreiercrew". Die **Kopfzeile der
      Seite** (`index.html`, `#hud`) ist auf dem Telefon ausgeblendet
      (`haunting.css`, `body.haunt-on #hud`) — nur versteckt, nicht abgebaut:
      Die Knöpfe im Aufbau und im Zahnrad drücken ihre Knöpfe stellvertretend.
  - **Rollenwechsel über die Reiter**: Ein Tipp auf einen Platz **nimmt**
    ihn (`stationUi.choose`) — die Lobby merkt sich `me`, der Platz wird
    „Mensch", man sitzt an seiner Station, der alte Platz wird frei; der Name
    der Mischung seiner Fähigkeiten steht in `StationUi.roleLabel`
    (`seatTitle`). „Rollen testen" ist derselbe Tipp mit dem gemerkten Platz.
    **Der Reiter „Techniker" setzt an den Stock** (`StationHost.technician` →
    `HauntingWorld.takeStick`): Auf der Karte von oben öffnet sich sofort die
    2D-Welt — **im Test-Zustand** (unten) —, im Schiff wird man der
    Desktop-Techniker; die Brille rührt niemand an (`VR_KEEPS_TECHNICIAN`).
    **Läuft im Raum schon eine Mission, steigt der Reiter in sie ein**: Der
    Stand, den der Gastgeber ansagt (`adopt`), reist als `FlatResume` in die
    2D-Runde — derselbe Weg wie von 3D nach 2D —, und die Bücher (Riegel,
    Spuk, Wunde, Gedächtnis) kommen mit der Übergabe des alten Gastgebers
    nach (`flatResumed`, `takeFlatHandover` → `FlatRound.loadBooks`; das
    Lampenbudget führt weiter die Welt). Bis hierher machte der Reiter aus
    einer laufenden Mission einen frischen Test auf derselben Station, der
    als neuer Stand an alle ging — wer mitten in der Runde die Seite neu
    geladen hatte, konnte nicht zurück, sondern nur allen die Runde nehmen.
    Trägt schon jemand anders den Anzug, gibt es dieselbe Absage wie beim
    Öffnen (`FLAT_OCCUPIED`), bevor das Monster losgelassen wird.
    Mitten in der Mission entscheidet `switchRights`, ob das geht;
    wer nicht darf, bekommt den Grund als Meldung. **Gesperrt ist nur, wer im
    Schiff den Anzug trägt** (`inShip`: der Techniker am Bildschirm in der
    Ansicht 3D, `SHIP_KEEPS_ROLE`) — die Zentrale, das Monster am Telefon und
    der Techniker auf der Karte wechseln immer; bis hierher wechselte mitten
    in der Mission nur die Zentrale, und der Besitzer wollte es anders: „Wenn
    ich nicht VR oder 3D bin, will ich die Rollen immer wechseln können."
    Wer nichts hält, liest
    „Bitte wähle über den Tab oben deine Rolle aus." (`NO_ROLE_HINT`). Fernseher und Monster sind keine Fähigkeiten — wer dorthin geht, legt die
    Zentrale ab.
  - **Der Test-Zustand** — vor der Mission und nach dem Stopp
    (`FlatOptions.phase` `'briefing'`, `FlatRound.live`, in 3D
    `HauntState.phase === 'briefing'`): Der Techniker läuft in einer
    **hellen** Station herum (2D: jede Lampe steht in `lit`; 3D:
    `applyLights` behandelt `briefing` wie Testlicht), die Schalttafel
    schaltet Türen und Lampen — die **Türen mit denselben Fristen wie in der
    Mission** (`rules/doorLocks.ts`: ein Riegel, gehalten bis zum Ablauf, die
    nächste wartet, danach Abkühlung mit Balken und Blinken), die **Lampen
    ohne Budget** (`FlatRound.switchLight`, `HauntingWorld.flipLampPlain`)
    —, ein Mensch am Steuer darf das Monster
    bewegen (`FlatRound.driver`), aber die **Routine steht still**, niemand
    wird getroffen, kein Spuk, keine Uhr, und jeder darf jede Rolle
    (`RoleStripHost.rights`). Die Uhr des Standes (`time`) läuft trotzdem
    weiter — Wellen und Spuren hängen an ihr —, gezeigt wird sie nur in der
    Mission. **„Mission starten"** (Zahnrad auf dem Telefon, Tafel des
    Technikers oder der Knopf im Aufbau) baut die Runde **auf derselben
    Station** neu (`HauntingWorld.startMission`, `phase: 'running'`: Uhr null,
    Licht aus, Monster am anderen Ende); **„Mission stoppen"**
    (`HauntingWorld.stopRound`, `net.stopMessage`/`readStop` für den, der
    nicht rechnet) führt zurück in den Test.
    **Kein Bot auf einem Menschenplatz** (`shipStart` → `SHIP_NEEDS_TECHNICIAN`):
    Steht auf der Tafel „Techniker: Mensch" und niemand hat den Reiter
    genommen, läuft kein Techniker aus Zahlen, und die Mission startet nicht,
    bis jemand den Stock nimmt oder die Tafel den Platz einem Bot gibt; der
    Satz nennt beides. Der Schalter „Zuschauen"
    gibt den Stock dagegen ausdrücklich ab und schreibt dafür „Techniker:
    Bot" auf seine Tafel (`setWatching`).
  - **Brille** (`HauntingWorld.menu`): dieselben drei Absichten zuerst, dann
    „Zur Zentrale / Rolle wechseln", dann „Ansicht: 3D Schiff" (fest), dann die
    Einstellungen (Testlicht, Räume, die fünf Plätze `haunt:seat-<platz>`,
    das Untermenü _Fähigkeiten der Plätze_ `haunt:power-<platz>-<fähigkeit>`,
    Gegner).
  - **Techniker am Desktop** (`ShipExperience.paintDom`, `.orbital-player`):
    dieselben drei Absichten als Knöpfe (`data-action="intent:…"`), darunter
    `describeSetup`, dann Karte und Gegner. Das Panel sitzt oben links am
    oberen Rand (`--orbital-top`), unter dem Kompass, solange es ihn gibt
    (`.has-compass`, `--orbital-head`), und weicht dem offenen Weltmenü
    (`dom.hidden`). **Es ist so hoch wie sein Inhalt**: Bis hierher stand dort
    `bottom: 16px`, und der Kasten reichte auch mit drei Zeilen darin bis zum
    unteren Bildrand — auf dem Telefon lag die halbe Station hinter dunklem
    Glas. Jetzt begrenzt ihn `max-height` nach unten (`--orbital-gap`: 16 px,
    212 px über Stock und Knöpfen). **Und er lässt sich zuklappen**
    (`data-action="fold"`, `ShipExperience.folded`, `.is-folded`): Zu bleiben
    die Titelzeile — Anzug, Systeme, Sauerstoff — und die zwei Knöpfe, die
    wieder hinausführen; welche Klappen darin offen standen, merkt sich das
    Panel (`mainOpen`, `testsOpen`). Oben im Panel stand **⚙ Optionen**
    (seit Oktober 2026 der Menüknopf oben links, `.orbital-menu`, siehe oben;
    _Zuklappen_ ist ebenfalls weg) und klappt das
    Optionsmenü des Schiffs auf — nur im Browser, nie in der Brille. Wo es
    liegt, sagt `haunting.css` (`.flat.orbital-options`, `.flat__panel`,
    `.flat__note`; bis Paket H stand das in `map/flat.css`).
  - **Das Optionsmenü** (`map/optionsMenu.ts`): Was ein Optionsmenü _ist_ —
    Überschriften, Hinweise, Knöpfe mit `data-*`-Schlüssel (`OptionItem`) —
    und wie es gezeichnet wird (`renderOptions`, aus den Bausteinen `ui-head`
    und `ui-option` in `ui/widgets.ts`), steht einmal dort; die festen Namen
    in `SHARED` (`watchKey`, `soundKeys`, `leaveKeys`). Das Schiff
    (`ShipExperience.shipOptions`) baut daraus: Zuschauen an/aus (= Bot-Runde),
    in der Bot-Runde das Tempo, Aufmachen (Zentrale, Menü, Verbindung, **VR**),
    Ton, Runde verlassen, Weiterspielen. Menü, Verbindung und VR drücken die
    Knöpfe der ausgeblendeten Kopfzeile (`pressPageButton`) — seit sie im
    Schiff aus ist, ist dieses Menü der einzige Weg dorthin. Die losen Knöpfe
    „Rolle wechseln", „2D von oben" und „Missionsmenü" sind darin aufgegangen;
    „Ansicht: 2D ↔ 3D" (`switchViewKey`) ist mit der gemalten Karte gegangen.
- **Knöpfe und Panels sind Bausteine, keine Handarbeit** (`ui/dom.ts`,
  `ui/widgets.ts`, `ui/widgets.css`). Haunting hat viele davon — das
  Zahnrad-Menü der 2D-Welt, das der Zentrale, die Linse des Zuschauers, die
  Tafel der Verteilung, die Rollenreiter, die Raumakte, das Rätsel, die Tafel
  des Technikers im Schiff —, und lange baute jede Stelle ihren Knopf selbst:
  sechs Kopien derselben `el()`-Hilfe, fünfmal `strong` + `small` + `data-*`
  - `is-active` + `aria-pressed` von Hand, drei Toasts mit eigener Uhr, und im
    CSS derselbe Kasten fünfmal. Jetzt steht jedes davon **einmal**:
  * `ui/dom.ts`: `el(tag, klasse, text)` (immer `textContent`, nie
    `innerHTML` — hier gehen Spielernamen durch), `clickedKey(event)` (der
    `<button>` über dem Klickziel) und `setData(node, { watch: '' })`.
  * `ui/widgets.ts`: `key(klasse, spec)` — ein Knopf, entweder `{ text }` als
    eine Zeile oder `{ label, sub }` als Name groß und Zeile klein, dazu
    `data`, `active`, `pressed`, `disabled`, `title`, `ariaLabel`;
    `optionKey` (der Listenknopf `ui-option`, mit `tone: 'go' | 'leave'` für
    den grünen und den roten Rand) und `pillKey` (die Pille `ui-pill`);
    `captioned(caption, value)` / `labelled(label, sub)` für die Knöpfe unter
    dem Daumen (`monster__key`); `note(ton, titel, text)` (die
    Kachel `ui-note`, drei Töne), `fact(begriff, wert, { warn, valueClass })`
    (die Zeile `ui-fact`), `head(titel, beisage)` (die Überschrift `ui-head`)
    und `Toast` (`say(text, ton)`, `step(dt)`, leer unsichtbar).
  * `ui/widgets.css`: die **Form** — `ui-panel`, `ui-head`, `ui-option`,
    `ui-pill`, `ui-note`, `ui-fact`, `ui-toast`. Die **Lage** und der Ton einer
    Stelle stehen weiter in ihrem Blatt, als zweite Klasse neben der von hier
    (`ui-panel flat__panel`, `ui-toast monster__toast`); jedes dieser Blätter
    (`views.css`, `monster.css`, `haunting.css`) bindet
    `widgets.css` per `@import` **zuerst** ein, damit bei gleicher Spezifität
    die Zeile der Stelle gewinnt. Die Kachel nimmt in der Zentrale die Farben
    der Station über `var(--haunt-*, fallback)`.

  Die Regel daraus: Wer in Haunting einen Knopf, eine Kachel oder einen Kasten
  braucht, nimmt ihn von hier und gibt ihm seine Lage-Klasse mit — und legt
  keinen neuen `el()` und keinen neuen `.xy__option` an. Was im Test steht
  (`ui/widgets.test.ts`): die beiden Bauweisen des Knopfs, dass ohne Zeile kein
  leeres `small` entsteht, Schlüssel und Zustände, die Klassenlisten von
  `optionKey`/`pillKey`, die Reihenfolge von `captioned`/`labelled`, und dass
  der Toast nach `TOAST_SECONDS` Text **und** Ton wieder ablegt.

- **Jede Rolle meldet sich selbst an** (`registry/roles.ts`,
  `views/*.register.ts`, `monster/monster.register.ts`). `stations.ts` ist
  seither nur noch die **Sitzordnung** — welche Stühle es gibt, wem einer
  gehört, wie lange der Weg zum nächsten dauert; Name, Zeile und „Sieht:"
  stehen bei der Rolle. `stationUi.ts` zeichnet nur den Rahmen (Kopfzeile,
  Auftragsstreifen, Geräteübersicht) und hängt die Ansicht aus der Registry
  darunter; ein `if (station === …)` je Rolle gibt es dort nicht mehr. Eine
  neue Rolle braucht **keine Zeile** in `stationUi.ts`, `stations.ts` oder
  einer Union — nur eine eigene Datei.
- **Die drei Nicht-VR-Rollen sind Karten** (`views/`), dieselbe `MapView`
  (`map/mapView.ts`), jede mit eigenen Schichten. Was eine Rolle
  **nicht** sieht, steht deshalb nicht in einem Kommentar, sondern in ihren
  Layern — mit Test:
  - **Archiv** (`views/archiveRole.ts`): die ganze Station mit Fracht,
    Konsolen und Möbeln, `entities: false` — und `lights: false`: Ob es
    irgendwo hell ist, sieht der Techniker selbst. **Was er wann sehen darf,
    rechnet `rules/archiveGoals.ts`**: die **Kiste immer**, mit dem Namen des
    Teils daran; das **Ziel erst, wenn der Techniker das Teil trägt** — dann,
    und nur dann, gibt es die gestrichelte Linie, das „hierher" an der Konsole
    und den Freigabecode in der Akte; ein **abgelegtes Teil** erst nach
    `DROPPED_SEEN` = 5 s (`HauntState.dropped`). Vorher zog die Karte von
    jeder Kiste eine Linie zu ihrer Konsole, und der Archivar sagte die ganze
    Runde in einem Satz an. Ein Tipp auf ein Zimmer schlägt die **Raumakte**
    auf — **ganzseitig, ohne Karte dahinter** (`is-sheet`, „Karte" bringt sie
    zurück), und sie rollt: Codes groß, Fundhinweis, Türen — dazu ein Bild des
    Raums. In 3D ist das ein **Loch**, in das `HauntingWorld.render` die
    Draufsicht der wirklichen Welt zeichnet, mit Zoom und Wisch
    (`views/archiveDesk.ts` über `RoleHost.extra`, `archiveView.ts` für die
    Anschläge). Die Missionsliste ist
    weg: Sie zählte auf, was die Karte zeigt.
  - **Schalttafel** (`views/panelRole.ts`, Kennung `hack`): der Grundriss
    ohne Wesen. **Tür antippen** sperrt oder gibt frei, **Lampe antippen**
    schaltet Licht — die Lampe ist ein Kreis in der Zimmermitte, gelb
    ausgefüllt, wenn sie brennt, sonst ein grauer Ring (`map/mapView.ts`,
    mindestens fünf Punkte Radius, damit der Daumen ihn trifft). Einen
    Schallköder gibt es nicht mehr. **Und keine Schalterliste mehr**: Das
    Blatt „Tafel" mit den Kippschaltern ist gestrichen — der Besitzer wollte
    es nicht („diese Ansicht direkt löschen"); wer die Fähigkeit hat, tippt
    direkt auf die Karte. Was die Liste sagte, sagt jetzt der Tipp: Ein
    **abkühlendes Schott** antwortet „Der Riegel ist noch warm."
    (`rules/doorLocks.ts`, `LOCK_COOLDOWN` = 40 s), und wofür es keinen
    Schalter gibt, sagt die Ansicht ebenfalls. Geschaltet wird weiterhin über
    die Tafel aus `panel.ts` (`HauntingWorld.panelSwitch` sucht den Schalter
    mit diesem Ziel; die Liste gibt der Wirt über `RoleHost.switches`) — **und
    die Tafel ist vollständig**: Jede Tür und jede Lampe hat ihren Schalter
    von Anfang an. Die Hälfte lag lange hinter dem Sicherungskasten
    (`hideHalf`, `visibleSwitches`, `HauntState.fuse`); in der 2D-Welt legte
    ihn nie jemand um, im Schiff erst die erste Reparatur, und wer die
    Fähigkeit hielt, bekam für das Licht im Upper Engine oder das Schott zum
    Reaktor-Ostgang „dafür gibt es keinen Schalter". Der Besitzer nannte das
    einen Fehler, und die Verzahnung ist weg: Knapp halten die Tafel jetzt
    Riegel und Lampenbudget, nicht eine fehlende Hälfte. `HauntState.fuse`
    bleibt im Protokoll stehen (die Sicherung ist weiter ein Gegenstand auf
    der Karte), nur hängt kein Schalter mehr daran.
  - **Späher** (`views/scoutRole.ts`): alle `PING_PERIOD` = 3,5 s **eine
    Peilung** — ein grüner Punkt für den Techniker, ein roter für das Monster,
    genau dort, wo sie in dem Moment waren. Dazwischen verblassen sie und
    **wandern nicht mit**: Ein interpolierter Punkt wäre eine Verfolgung, und
    damit wäre Verstecken kein Mittel mehr, sondern ein Umweg. Der alte
    Radarschirm mit dem laufenden Punkt ist genau deshalb weg.
    Der **Zuschauer** (`views/watchRole.ts`) ist die einzige Rolle ohne eigene
    Karte: `surface: '3d'`, sein Bild ist das Puppenhaus aus der 3D-Welt. Über
    seine **Linse** (`watchLens.ts`) schlüpft er in jede andere Rolle — Deck,
    Archiv, Schalttafel, Späher, Monster (keine Drohne) —, und zwar in **deren**
    angemeldete Ansicht, nicht in einen Nachbau: Er schlägt sie aus der Registry
    auf, mit einem Wirt, dessen `door`
    und `light` `''` zurückgeben und nichts tun. Dazu „wem folgen?" (Techniker /
    Monster / frei, nur über dem Deck) und **KI-Absichten** an/aus — das Overlay
    aus Paket M4, das es nur hier gibt (`HauntingWorld.insightWanted` fragt
    `StationUi.watchLens`). `StationUi.shownStation` sagt der Welt, welche
    Kamera sie ausrichten soll.
- **Die Reiter der Rollen** (`views/roleTabs.ts`, `views/roleStrip.ts`)
  bleiben der Kopf über der Karte des Telefons: sieben Reiter, gelb umrandet,
  wer man ist; **gewechselt wird immer** (`RoleStripHost.rights` →
  `switchRights`: gesperrt ist nur, wer im Schiff den Anzug trägt — der
  Techniker am Bildschirm mitten in der Mission, `inShip`). Der Streifen über
  der gemalten 2D-Szene ist mit ihr gegangen.
- **Die Drohne ist gestrichen** — Rolle, Ansicht, Körper, Kamera, Flug,
  Netznachricht (`kind: 'drone'`) und CSS. Übrig geblieben sind die
  **Wegtypen**: `droneRoute.ts` heißt heute `navmesh/route.ts` (Paket `nav`)
  und trägt `RoutePose`/`RoutePath` samt `stepAlong` für den Modelltechniker
  und das Monster. Was nur sie hatte — Flughöhe, Öffnungswinkel, Lampenladung,
  Wechselsperre, `DRONE_PROFILE` —, ist weg.
- Stationen: Archiv, Schalttafel (`hack`), Späher (`scout`), Zuschauer
  — und **Monster** (`stations.ts`, `monster/`): ein Telefon spielt das
  Monster, während der Techniker im Schiff spielt. Die Ansicht
  ist `monster/monsterView.ts` (Karte aus Monstersicht, Stock, **ein** Knopf);
  das Telefon schickt `{kind:'monster'}` (Stock, Zähler für Interagieren,
  Klappenziel; das Feld `attack` steht nur noch für alte Gastgeber im
  Protokoll) zehnmal je Sekunde an den Gastgeber
  (`monster/netMonsterPort.ts`), der sie über `monster/netMonsterControl.ts`
  als `MonsterDriver` in derselben `decide`-Form wie die Routine ausführt —
  in 3D über `HauntingWorld.monsterDriver` (der NPC läuft dann geradeaus auf
  das Ziel, kein Rasterweg je Bild), in 2D als `FlatRound.driver`. Zähler
  statt Tastenzustände, damit bei 10 Hz kein Druck verloren geht oder doppelt
  wirkt; das erste Paket ist nur Abgleich, ausstehende Drücke ≤ 3; ohne
  Nachricht seit 3 s übernimmt die KI. Die gemeinsame Übersetzung von Stock
  und Knopf liegt in `monster/monsterHelm.ts`.
  **Zuschlagen ist kein Knopf.** Wer in Reichweite steht, wird getroffen — von
  der KI wie von einem Spieler am Steuer (`FlatRound.tick`, `CONTACT`). Der
  Knopf davor verlangte, im Moment der Berührung zu tippen, und in diesem
  Moment schaut niemand auf seine Knöpfe. **Der eine verbliebene Knopf gilt
  immer dem nächsten Ding** (`monsterHelm.nearestTarget`): Klappe, Kabine oder
  gesperrte Tür, nur eines auf einmal — und genau dieses hebt die Karte als
  pulsierenden Ring hervor (`MapViewOptions.highlight`), damit man weiß, was
  der Knopf tut, bevor man ihn drückt. Kabinen darf das Monster überall
  aufreißen, nicht nur die, in der der Techniker steckt.
  Sichtbarer Header für Rollenwechsel; keine Navigation über die FPS-Anzeige.
- Archiv hat **Räume & Codes** und **Aufträge** — und **zwei Ebenen statt zwei
  Größen**: oben die _Karte_ (die Draufsicht des aufgeschlagenen Zimmers als
  Kachel, darunter die Räume zum Antippen und die Liste „Gesucht"), und ein
  Tipp auf einen Raum **ersetzt** die Karte durch dessen Akte, ganzseitig, mit
  einem Knopf zurück. Vorher lag die Akte als Überbau über einem Vollbild —
  und unter `.is-view` ist der Überbau ausgeblendet, bis der Menüknopf ihn
  holt, den der Archivar nicht hat: Er saß vor einem Grundriss **ohne
  Rollbalken** (Befund des Besitzers). Die Kachel hängt jetzt an `.is-chart`,
  `viewport()` gibt es **nur auf der Karte**, `headroom()`=0.
  Ein Raum zeigt echte orthografische 3D-Geometrie ohne Decke als 2D-Draufsicht,
  dazu Sci-Fi-Farbton, Codes, Fundorte und Reparaturhinweise — **aber keine
  Lampen**: Die Deckenscheiben liegen knapp unter der Schnittebene und werden
  für den Archivar ausgeblendet (`HauntingWorld`, `lamps`), denn ob es hell
  ist, sieht der Techniker selbst. **Das Blatt
  führt alle Kisten des Raums** mit Kennzeichen und Wand (`CargoSlot.clue`),
  die richtige als „Fundort" markiert — den Inhalt der anderen nennt es
  nicht, sonst hätte das Suchen kein Risiko mehr.
  **Was er wann weiß, ist eine Regel** (`rules/archiveGoals.ts`,
  `archiveGoals(spec, state)`): Die **Kiste** steht von der ersten Sekunde an
  auf dem Blatt, die **Konsole** — Raum, Reparaturhinweis, Freigabecode —
  **erst, wenn der Techniker das Teil in der Hand hat**. So gibt es zweimal
  etwas zu funken statt einmal, und das zweite Mal ist genau der Moment, in
  dem der Techniker fragt. Im Reiter **Aufträge** steht
  der Fundort in einer Zeile (Raum · Kennzeichen · Wand): Sitzt hier ein
  Mensch, sieht der Techniker nur den Raum leuchten (`goalPrecision`), und
  diese Zeile ist das, was er ansagen muss. Das Kennzeichen ist auch in der
  Draufsicht zu sehen — Farbband und Nummer stehen am Modell selbst.
  **Ein abgelegtes Ersatzteil meldet das Blatt erst nach `DROPPED_SEEN` = 5 s**
  (`HauntState.dropped`) — wer es im Vorbeigehen umgreift, hat es nicht
  verloren; wer es stehen lässt, schon.
  **Keine Gesamtkarte, keine Live-Kreaturen und kein Journal.**
  Masken grenzen Nachbarräume aus.
  `archiveMap.ts` bleibt ein unbenutztes Altmodul und darf nicht wieder in die
  Archiv-UI eingebaut werden.
- Kontrolle hat **Radar & Anzug** und **Schalttafel**; Radar berücksichtigt
  die echten Stationsbounds/Gänge. DOM/Canvas aktualisiert gedrosselt.
  **Die Tafel kennt zwei Sorten Schalter: Licht und Schott** (`panel.ts`). Die
  dritte — **Schallköder**, ein Radio je zwei Zimmer, das das Monster anlockte
  — ist weg, samt `HauntState.loud` und allem, was es las. Sie war der einzige
  direkte Griff der Tafel an das Monster und genau deshalb falsch: Wer den
  richtigen Knopf gefunden hatte, parkte das Vieh in einer Ecke, und der Rest
  der Runde fand ohne es statt. `STATION_PROTOCOL` bleibt trotzdem **8** — ein
  altes Gerät, das `loud` noch mitschickt, wird gelesen wie eines, das es
  weglässt: Der Leser kennt das Feld nicht mehr, und keine Regel hängt daran.
  **Die Schalter sind doppelt so groß** (`views/views.css`, `.role__switch*`):
  eine ganze Zeile je Schalter statt zwei Spalten, ≥ 64 px hoch, Kippschalter
  58 × 32 px — das Maß ist ein hochkant gehaltenes Telefon und ein Daumen, der
  im Dunkeln nicht den Nachbarn treffen soll. Die Regeln stehen bei der Rolle
  (`views/`) und nicht mehr im Telefon-Rahmen (`stationDashboard.css`): Die
  Tafel läuft auch über der 2D-Welt, wo es keine Einsatzzentrale gibt.
- **Der Zuschauer ist ein Platz und kein Fenster mehr** (`watchLens.ts`,
  `views/watchRole.ts`). Er war das ganze Deck von schräg oben und sonst
  nichts; jetzt stehen dort zwei Fragen und ein Schalter:
  - **Wessen Platz?** — Deck, Archiv, Schalttafel, Späher, Monster (die
    **Drohne ist gestrichen**). Gewechselt wird **mitten in der Runde**, und
    gewechselt wird nur das _Bild_: `StationUi.shownStation` sagt der Welt,
    welche Kamera das Fenster füllt (`HauntingWorld.render`), der Platz bleibt
    `watch`. Gezeigt wird dabei **die angemeldete Ansicht dieser Rolle** aus
    der Registry und kein Nachbau — es gibt keine zweite Schalterliste und kein
    zweites Archivblatt, die auseinanderlaufen könnten. Bedienbar ist davon
    nichts: Der Wirt, den sie bekommt, gibt auf `door` und `light` `''`
    zurück, und das Steuer des Monsters bleibt `null` — ein Stock, der nichts
    bewegt, ist eine Zusage, die das Spiel nicht einhält. Wie viel von der
    Linse über dem fremden Bild liegt, entscheidet der Knopf „Blick" oben
    rechts.
  - **Wem folgen?** — Frei, Techniker, Monster (`aimShow`,
    `WATCH_FOLLOW_SPAN` = 9 m). „Frei" ist das ganze Deck wie bisher; sonst
    zieht die Kamera weich nach (`showFocus`, `lerp` 0,18), weil der Stand nur
    zehnmal je Sekunde ankommt.
  - **Fliegen und Zoomen** (`WatchLens.zoom`, `WatchLens.pan`, `zoomedLens`,
    `pannedLens`, `homedLens`): Über dem Deck fliegt der **Stock** links
    unten (`map/joystick.ts`, `FLY_SPEED` = 14 m/s bei Zoom 1, herangezoomt
    langsamer) oder **ein Finger** auf dem Loch, **zwei Finger** und das
    **Mausrad** zoomen (`ZOOM_MIN` 1 = das ganze Deck bis `ZOOM_MAX` 8 = ein
    Zimmer), „Zurück über das Deck" vergisst beides. Wer jemandem folgt,
    fliegt neben ihm her und bleibt an ihm hängen. Die Gesten liegen auf dem
    Loch (`role__hole`), die Knöpfe daneben behalten ihre Klicks.
  - **Durch seine Augen** (`WatchLens.eyes`, `throughEyes`,
    `HauntingWorld.technicianEyes`): das Live-Bild des Technikers, dem man
    folgt — die Kamera steht in seinem Kopf. Drei Quellen wie bei
    `technicianFocus`: die Brille schickt ihre ganze Kopfpose
    (`PeerPose.head`, Ort **und** Drehung), Modelltechniker und 2D-Techniker
    nur Ort und Gierwinkel (Augenhöhe `EYES_HEIGHT` 1,6 m, geradeaus). Dabei
    bleibt die Decke dran, der Nebel an und das Tageslicht des Puppenhauses
    aus — man sieht, was er sieht (`EYES_FOV` 78°). „Zuschauer: Einzeln"
    fängt damit an (`stationUi`: `{ follow: 'technician', eyes: true }`),
    „Zuschauer: Alles" frei über dem Deck.
  - **KI-Absichten** — das Overlay aus M4, siehe oben. Nur hier, nie für einen
    Spieler.
    **Der Techniker aus der 2D-Welt bekommt dabei einen Körper**
    (`HauntingWorld.showTechnician`, `shipArt.buildCrewmate`): Seine Pose steht
    seit Protokoll 7 im Stand (`HauntState.technician`), gezeichnet wurde sie in
    3D nie — am Fernseher sah man eine leere Station, in der Türen von selbst
    aufgingen. Er steht dort, wo der Stand ihn hinsetzt, läuft die
    Schrittanimation nur bei `moving` und verschwindet im Schutzschrank und im
    Schacht.
- **STATION_PROTOCOL=8**: der Stand trägt jetzt die zerstörten Kabinen
  (`destroyed`, seit 6), die Fahrtphase des Monsters (`ride`) und den
  2D-Techniker (`technician`, seit 7); dazu die Nachricht `monster`. **Seit 8
  auch die Ghost-Marker** (`ghosts`, `rules/ghosts.ts`): wo jede Seite die
  andere zuletzt gesehen hat — Stelle, Blick und Zeitpunkt, gesetzt beim
  Sichtkontakt und danach stehenbleibend, bis der nächste ihn versetzt. Sie
  stehen im Stand und nicht bei dem, der gerade hinsieht, weil jedes Gerät sie
  braucht: der Techniker den des Monsters, das Monster-Telefon den des
  Technikers, der Zuschauer beide. Ein Stand ohne `ghosts` wird als „noch
  niemand hat jemanden gesehen" gelesen, nicht als Fehler; die Deckkraft
  rechnet für alle Darstellungen dieselbe Formel (`ghostAlpha`, voll bis
  `GHOST_TTL` − `GHOST_FADE`, dann linear aus, ab `GHOST_TTL` = **10 s** weg —
  es waren einmal 25, und das war ungefähr die Zeit, in der jemand die halbe
  Station durchquert: Der Punkt zeigte einen Gegner an einer Stelle, an der
  schon zwei Zimmer lang keiner mehr war, und man gewöhnte sich an, ihm zu
  glauben). **Gezeichnet wird er über der Dunkelheit**, nicht darunter: Eine
  Erinnerung steht im Kopf dessen, der hinsieht, und der weiß auch im Finstern
  noch, wo der andere zuletzt stand — vorher lag sie unter dem Dunkelfeld und
  war genau dann unsichtbar, wenn sie gebraucht wurde.
  **Die Blutspur reist als optionales Feld mit** (`blood`, `rules/blood.ts`) —
  **ohne** Versionssprung, und das ist eine Entscheidung und kein Versehen: Die
  Version steigt für ein Feld, von dem die Gegenseite _abhängt_. Bei `ghosts`
  war das so; an der Blutspur hängt beim Empfänger **keine Regel**. Der
  Gastgeber sucht die Fährte in seiner eigenen Spur und entscheidet daraus das
  Verhalten des Monsters, alle anderen **malen** sie nur. Ein Gerät der
  Version 8 ohne das Feld sieht keine Tropfen und spielt ansonsten dieselbe
  Runde — ein fehlendes Bild, kein Auseinanderlaufen. Über die Leitung gehen
  nur Ort und Zeit je Tropfen, höchstens `DROP_LIMIT` 48 Stück.
  Alte Clients werden abgewiesen; nach Update **alle Geräte neu laden** —
  ein Telefon der Version 7 sieht sonst gar nichts mehr.
  **Die Übergabe beim Gastgeberwechsel hat die Version nicht bewegt**
  (`net.handoverMessage`, siehe „Spielhost"): Sie ist eine eigene
  Nachrichtensorte und kein Feld im Stand — ein Gerät, das sie nicht kennt,
  liest sie schlicht nicht und erbt wie bisher eine Runde ohne Buchführung.
  Das ist eine fehlende Erinnerung, kein Auseinanderlaufen.
  **`dropped` kam ohne Sprung dazu** (`rules/archiveGoals.DroppedPart`): die
  Ersatzteile, die im Gang liegen, je mit Ort und Zeitpunkt. Ein Stand ohne
  das Feld heißt „es liegt nichts" — das ist die Wahrheit, die ein älteres
  Gerät ohnehin annimmt, und kein Grund, es auszusperren. Die Schwelle
  (`DROPPED_SEEN`) rechnet jedes Gerät selbst aus `state.time`, damit alle zur
  selben Sekunde zum selben Schluss kommen.
  Nur Host-Snapshots übernehmen, endliche begrenzte Werte validieren.
  Schalter nur vom Besitzer der Schalttafel, Monstersteuer nur vom Besitzer
  der Monster-Station. **Die Tafel und der Start dagegen von jedem im Raum**
  (`setup`, `start` — `net.readSetupMessage`, `net.readStart`; beide gehen
  durch `rules/roundSetup.readSetup`, denselben Leser wie der
  Browser-Speicher): Wer in der Lobby sitzt, darf die Verteilung stellen und
  die Runde anwerfen, das ist der Sinn der Lobby. Der Gastgeber wendet an, und
  sein Stand trägt die Tafel als optionales Feld `setup` zurück
  (`stateMessage(state, setup)`, `readSharedSetup`) — ohne Protokollsprung,
  denn wer das Feld nicht kennt, behält seine eigene Tafel wie bisher.
  **Später dazukommen geht immer**: Der Gastgeber sagt den ganzen Stand
  viermal je Sekunde an alle, ein neues Gerät baut daraus Haus, Runde und
  jetzt auch die Tafel und nimmt sich über die Reiter einen freien Platz
  (`switchRights`: aus der Zentrale heraus jederzeit, den Techniker in der
  Brille nie). Eine Brille, die später dazukommt, wird Gastgeber und bekommt
  die Übergabe (`handover`).
- **Spielhost: Gastgeber ist, wer Techniker ist** (`net.pickGameHost`) — in der
  Brille, am Desktop oder auf der Karte von oben, das ist dieselbe Rolle in drei
  Ansichten; unter mehreren Technikern entscheidet die Standzeit, ohne jeden
  Techniker der älteste Peer. Die Regel hieß lange „VR-Techniker", weil es ihn
  nur dort gab; seit er die Ansicht **mitten in der Runde** wechseln darf, wäre
  ein Gastgeber, der an der Ansicht hängt, einer, der beim Umschalten wegfällt.
  Desktop-Techniker meldet sich im Haunt-Channel.
  **Wechselt der Techniker, wird übergeben** (`net.handoverMessage`,
  `HauntingWorld.handOver` / `takeHandover`): Der alte Gastgeber schickt dem
  neuen — an ihn gerichtet, `to` — den ganzen Stand **und die Buchführung, die
  sonst nie auf der Leitung liegt** (`HauntBooks`: `DoorLocks`, `Lamps`, Spuk,
  die offene Wunde aus `rules/blood.ts` und das Gedächtnis des Monsters als
  kompaktes `MonsterBook` — die letzten Sichtungen und die abgesuchten Räume,
  nachgespielt über `loadMemory`, nicht in die Innereien geschrieben). Eine
  **eigene** Nachricht und kein größeres `state`: Sie geht einmal beim Wechsel
  und nicht viermal je Sekunde an alle. Der neue Gastgeber rechnet
  `HANDOVER_WAIT` = 2 s lang **nicht**, bis sie da ist (`waitingHandover`) —
  sonst rechnen für einen Augenblick beide —, und ein Stand mit **älterer Zeit**
  als der eigene wird verworfen (`stale`: gleicher Seed, beide `running`).
  Bleibt die Übergabe aus (zugeklappter Laptop), läuft die Runde nach der Frist
  trotzdem weiter. **`STATION_PROTOCOL` bleibt 8**: `handover` ist eine neue
  Nachrichtensorte, die ein älteres Gerät schlicht nicht liest — es erbt dann
  wie bisher eine Runde ohne Buchführung, läuft aber nicht auseinander.
  `?net=local` ist BroadcastChannel zwischen Tabs; WLAN/
  Internet verwenden öffentliche Signalisierung/STUN, kein garantierter TURN.
- **Die Ansicht wechselt der Kern, mitten in der Runde** — _Menü →
  Ansicht_, ohne dass diese Welt etwas tut: Der Stand ist ein Datenobjekt
  (`HauntState`), der Kern rechnet weiter, nur die Kamera ist eine andere
  (`core/TopDownCamera.ts` über dem Gestell, `KernelLocomotion` fängt den
  Wunsch aus `FlatControls` genauso ab wie den aus der Brille). Bis Paket H
  war das `HauntingWorld.switchView('2d' | '3d')` mit `enterFlat`/`leaveFlat`
  — die 2D-Runde wurde aus dem laufenden Stand aufgebaut (`FlatResume`), die
  Bücher (`HauntBooks`) gingen als Abschrift hinüber und zurück; dieselbe
  Naht (`books`, `loadBooks`, `FlatRound` mit `resume`) ist heute die der
  **Übergabe** zwischen Gastgebern und wird als solche geprüft
  (`HauntingWorld.replay.test.ts`, „Die Bücher zwischen Welt und Runde").
  `rules/lobby.viewSwap` ist weg.

**Budget und Prüfung**

- Raumweise Batches, zwei Raumlichter, drei wiederverwendete Effekt-Emitter
  mit maximal48Partikeln und acht Audio-Kanäle begrenzen den Aufwand.
  Haunting-Web-DPR≤1,25, Telefon-3D≤15Hz. FrameStats misst JS/Frames/DrawCalls,
  keinen GPU-Timer. Spiegel rendert nur in Reichweite und Blickrichtung.
  **Die Türen gehen mit ihren Räumen** (`ShipExperience.setVisibleRooms`,
  `Door.rooms`): Eine Tür ist ein Dutzend eigener Zeichenaufrufe — Gehäuse,
  zwei Blätter mit Griffen, zwei Tafeln —, und gut zwei Dutzend davon wurden
  bisher in jedem Bild gezeichnet, auch die hinter drei Wänden; sie tragen
  kein `userData.roomId` wie ein Schrank, weil sie zu zwei Räumen gehören, und
  stehen, solange einer der beiden steht (die Übungsdeck-Türen immer). Die
  Deckenleuchte des Übungsdecks (`bayLight`) ist außerhalb der Lehrzimmer
  unsichtbar statt nur auf null — eine unsichtbare Lampe kostet keinen
  Bildpunkt (siehe „Die Brille rechnet kleiner"). Und das Desktop-Panel wird
  in der Brille nicht mehr achtmal je Sekunde durchgerechnet
  (`ShipExperience.paintDom`, `dom.hidden`): Wer es nicht sieht, malt es nicht.
  **Was noch keiner gemessen hat:** eine Bildrate auf einer Quest. Die Zeile
  dafür steht jetzt im Grafik-Menü; die nächsten Kandidaten, wenn sie nicht
  reicht, stehen im Code: `Pointer.castAll` wirft je Hand und Bild einen
  Strahl auf jedes angemeldete Ziel (Tafeln, Kisten, Konsolen — gut hundert),
  `ShipExperience.mesh` baut je Klotz ein eigenes Material, und die Schilder
  sind je eines eine 768 px breite Leinwand.
  `stationLighting` erlaubt im normalen eingeschalteten Deck `ambient=0.28`,
  stromlos und im dunklen Test `0`. Heller Test (`0.78`) und Simulation (`0.55`)
  haben eigene Werte; Trainingsräume verwenden lokale Beleuchtung.
- **Das Ruckeln (September 2026).** Gemeldet: _„Haunting ruckelt /
  Performance leidet extrem."_ Gemessen im Container (Chromium, SwiftShader;
  Zählwerte und die JavaScript-Zeiten gelten, Bildraten nicht), mit laufender
  Mission und einem Gang durch alle Räume. Sieben Posten, alle behoben:
  1. **Der Umriss jedes Raums wurde je Bild zweimal neu gerechnet**
     (`house.roomOutline` über `map/extract.roomsOf`, gefragt vom Hörweg
     `ShipExperience.stepSound` und von `FlatRound.snapshot`): 4,3 ms je
     Kartenstand, also rund 9 ms je Bild auf einem Desktop-Prozessor. Die
     Form ändert sich nie; jetzt einmal je Form (`shapeOutlines`) — 0,1 ms.
  2. **Die 338 Wände aus dem Regal waren fallende Körper**, dicht an dicht
     und an jeder Ecke in Berührung, also nie schlafend: 1,4–3,2 ms je
     Physikschritt. Was die Welt selbst aufstellt (`PortalWorld.placeModel`,
     `ownByWorld`), steht jetzt fest: 0,006 ms.
  3. **Und jedes weitere Gerät baute sie noch einmal.** Angesagt (`spawn`) und
     im Schnappschuss mitgeschickt, standen zu zweit 676 Wände da, zu dritt
     1 014 — doppelt gezeichnet, doppelt gerechnet. Solche Stücke gehen nicht
     mehr über die Leitung (`PortalSyncOptions.local`), und „Zurücksetzen"
     räumt sie nicht mehr als Beutelware weg.
  4. **Jede Wand ein Zeichenaufruf** — jetzt Bündel je 16-m-Feld und Aussehen
     (`shared/modelBatch.ts`, `PortalWorld.stepWorldBatch`), aus den Augen;
     von oben steht alles einzeln, weil dort geghostet wird. Wer in der Hand
     liegt oder aufleuchtet, steht einzeln, ohne Neubau. In einem
     beleuchteten Raum: 138 → 88 Aufrufe im Hauptbild (in der Brille ×2),
     55 → 32 im Schattendurchgang.
  5. **Beide Deckenleuchten zeichneten ihre sechs Schattenseiten im selben
     Bild, viermal die Sekunde, auch dunkel** — ein Bild mit 418 statt 193
     Aufrufen im Takt von 4 Hz. Jetzt abwechselnd und nur, wenn sie brennen
     (`LampShadowTurns`, `lampShadowDue`), und mit den Bündeln 221 statt 418.
     **Eine Ausnahme, und sie ist wichtig:** Eine Leuchte _ohne_ Karte zeichnet
     einmal, auch dunkel (`lampShadowDue(…, hasMap)`). Sonst bindet three.js
     an den `samplerCubeShadow` jedes beleuchteten Materials eine leere
     Farbtextur, WebGL verwirft den Zeichenaufruf (`GL_INVALID_OPERATION:
Mismatch between texture format and sampler type`), und die Station stand
     in der Übungsrunde über das Menü unsichtbar da — Sterne, Schilder, sonst
     nichts —, bis eine Lampe anging. **Seit Welle 4 erledigt sich beides:**
     Die Deckenleuchten haben gar keine Schattenkarte mehr (`castShadow` aus,
     `stationLighting.lampReach`), `LampShadowTurns` und `lampShadowDue` sind
     entfernt.
  6. **Shader wurden beim ersten Betreten eines Raums übersetzt** (zehn
     Programme beim Gang durch die Station, je eines ein Stocken). Jetzt eine
     Sekunde nach Rundenstart vorab für alle Materialien der Szene
     (`HauntingWorld.warmShaders`, `renderer.compile`); beim Gang bleiben zwei
     Schattenvarianten. Nicht früher: Im Startbild brennen für einen
     Augenblick Lichter, die gleich wieder ausgehen, und ein Programm gilt nur
     für seine Zahl an Lichtern.
  7. **Kleinzeug je Bild:** `PortalGhosts.update` zog ohne ein offenes Portal
     die Matrizen jedes Stücks nach (1,25 ms), `GridWorld.refreshWallSlopes`
     sammelte alle Wände neu ein, auch wenn keine sich bewegt hatte (gut
     1 ms, jetzt `wallsMoved`), und gebündelte Wände sind aus dem
     Matrizenlauf genommen (`modelBatch.freeze`).
     Zusammen, dieselbe Messstrecke vorher/nachher: `world.update` im Mittel
     19,1 → 4,0 ms. **Noch offen**, falls die Quest weiter klemmt:
     `MirrorRenderer.render` läuft jedes Bild über die sichtbare Szene
     (`collectMirrors`, ~0,5–0,9 ms), sobald irgendwo ein Spiegel existiert —
     in der Station hängt einer im Übungsdeck; und jeder Wechsel der
     Taschenlampen (an/aus, aufheben) ändert die Zahl der Lichter und damit
     einmal je Kombination alle Programme (beim Tod nicht mehr, siehe oben).
- Generator-/Platzierungs-/Route-Tests prüfen viele Seeds und Raumzahlen,
  maßhaltige Modelle, Türfreiheit, Kurven, Schachtwände und sichere Spawns.
  Ganze Botrunden werden auch gegen tatsächliche automatische Türen getestet.
  XR-Zeiger-Tests prüfen Schutz-Ausgang und Tod-Neustart mit ControllerState.
- `npm run test:browser` startet echte Chromium-/Firefox-Smokes gegen einen
  laufenden Vite- oder Previewserver. Standard sind **sichtbare Fenster** und
  normale Browsergrafik; kein SwiftShader-Zwang. Optionen: `--browser=chromium`
  oder `--browser=firefox`, `--loops=3`, `--bot-seconds=120`,
  `--url=http://127.0.0.1:5173/`, `--output=.artifacts/browser-smoke/review`.
  `--headless` nur bei Bedarf (in CI automatisch), `--software` als ausdrücklicher
  Chromium-Fallback. Diese Läufe nicht als native Leistungsmessung ausgeben.
  Browser einmalig via `npm run test:browser:install` installieren; Playwright
  und Browserrevision müssen zusammenpassen.
- **Am Ende jedes Lauf steht die Eingabeseite** (`result.inputsPage`), und sie
  ist der einzige Schritt, der sein Gerät mitbringt: `navigator.getGamepads`
  wird vor dem Laden ersetzt — ein DualSense mit drei gedrückten Knöpfen —,
  denn Playwright kann kein Pad vortäuschen, und im Container steckt keines.
  Geprüft wird dabei nicht die Rechnung (die prüft Jest), sondern die
  Verdrahtung: dass die Kennung erkannt wird, dass `gamepad.buttons[10]` im
  Panel steht, dass im Bild genau die drei gedrückten Stellen leuchten und der
  Stickknopf mit der Achse wandert. Der Vollbildknopf wird an seiner Zusage
  geprüft und nicht an diesem Browser: Er ist genau dann da, wenn
  `document.fullscreenEnabled` gilt — ein „er ist sichtbar" wäre eine
  Behauptung über Chromium, die in einer Einbettung grundlos rot würde.
  Danach läuft **der Fall des Backbones** durch: Die Karte wird so gestellt,
  dass `buttons[1]` unten sitzt, und geprüft wird, dass daraufhin die
  leuchtende Stelle im Bild **und** die Zeile _Benutzen_ umschwenken — die
  ganze Kette von der Einstellung bis zu dem, was das Spiel daraus macht. Zum
  Schluss _Alles auf Standard_, und der Speicher muss wieder leer sein: Eine
  Einstellung ohne Rückweg ist eine Falle, und ein Test, der seinen Zustand
  liegen lässt, vergiftet den nächsten Durchlauf.
- CI verwendet `--no-screenshots`: Alle Funktionsprüfungen bleiben aktiv,
  aber weder Pflicht- noch Fehlerbilder werden aufgenommen. Der JSON-Report
  bleibt das CI-Artefakt; `screenshots: false`, `screenshot: null` und
  `captureMode: 'disabled'` machen den Modus ausdrücklich erkennbar.
  Lokale Läufe nehmen ohne dieses Flag weiterhin Screenshots auf.
- Browser-Smoke-Screenshots pausieren nur für die Aufnahme die WebGL-
  Animationsschleife und setzen sie in `finally` fort. So kann SwiftShader
  ein frisches Einzelbild abarbeiten, ohne ständig neue Frames zu erhalten. Bewegung
  und Frame-Samples laufen danach regulär weiter. Pflicht-Screenshots bleiben
  harte Fehler (30s); das Fehlerbild hat 10s Budget. Reports nennen den aktiven
  Schritt, die Aufnahmedauer und Fehler beim zusätzlichen Diagnosebild.
  Bewegungsprüfungen warten bei niedriger Software-Framerate bis zu 90s auf
  echte >0,5m Bewegung beider Akteure; die Distanzanforderung bleibt erhalten.
  (Einen Freiflug gibt es seit Paket H nicht mehr; ein Smoke, der ihn prüft,
  ist zu streichen.)
- `.artifacts/browser-smoke` enthält Screenshots und JSON-Reports. Entscheidend
  sind `passed`/`failure`, nicht das Vorhandensein von Bildern. `botStart`/
  `botEnd` erfassen Positionsänderung und Reparaturstand, `botText` das Protokoll;
  bei mindestens zehn Beobachtungssekunden werden >0,5m Bewegung gefordert.
  `webgl` enthält Kontext/Renderer/Gerät; `frameTiming` erfasst rAF-Abstände
  (Dauer, Frames, mittlere FPS und p95), keine GPU-Zeit und keine Quest-Framerate.
  Während Vergleichsläufen keine HMR-Edits oder parallelen schweren Tests.
  Der lokale Mac-Browserlauf ersetzt keine Quest-/Mehrgeräteabnahme; Details
  und jeweils belegte Ergebnisse stehen in `docs/orbital-qa.md`.
- `.github/workflows/browser.yml` baut bei main-Push/PR/manuellem Start einen
  Produktions-Preview und prüft ihn mit Chromium (`--software`, in CI headless).
  Das Artefakt **orbital-browser-review** enthält den JSON-Report auch bei
  Fehlern, Aufbewahrung 14 Tage. Kein nativer Leistungsbenchmark.
- Die lokale Generation `acceptance/` hat vier erfolgreiche Produktions-Smokes
  (zweimal Chromium, zweimal Firefox), jeweils ohne Browser-/Konsolenfehler oder
  Kontextverlust. E-Lampenaufnahme nutzt nach Debug-Positionierung echte Eingabe;
  der Verlustzustand wird gezielt gesetzt, der Neustart dann per UI geprüft.
  Botbewegung ist belegt; die kurze Browserbeobachtung ist kein Missionssieg.
  Drei geprüfte Screenshots ohne Personen-/Kontodaten liegen in `docs/orbital/`.
  Frame-Samples auf dem Mac unter paralleler Jest-Last nicht als Quest- oder
  isolierte FPS-Abnahme darstellen. Finale Zahlen: `docs/orbital-qa.md`.
- Typecheck, ESLint, Prettier, gesamte Tests und Produktionsbuild vor Push.
  Aktuelle Ergebnisse und verbleibende Hardwaretests: `docs/orbital-qa.md`.
  Keine Produktionsreife oder Quest-Framerate ohne echte Hardwaremessung
  behaupten; P2P und Haptik benötigen physische Geräte.
