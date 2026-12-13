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

**Auf dem Gitter, als Kind des Hausbaus** (`ZuhauseWorld extends
HausbauWorld`). Ohne Gitter wäre es gegangen, aber dort kann der
[Hausbau](hausbau.md) schon alles, was ein Haus braucht: Regalwände auf den
Fugen, Tapete je Wandseite, Böden je Kachel, Etagen, eine begehbare Treppe
mit Loch und das Aufschneiden von oben. Umbauen im _Baukasten_ geht deshalb
wie dort.

- **Der Plan** (`zuhausePlan.ts`, ohne three.js): Grundstück, Böden der drei
  Etagen (`ZUHAUSE_LEVELS`: 0, 2,8, 5,6 m), die Treppe, das Tor zurück in den
  Hub, die Einrichtung (`ZUHAUSE_SPOTS`).
- **Wände** schreibt der Plan als Zeichenkette je Fuge (`WallLine.spec`: `w`
  Wand, `d` Durchgang, `n` schmales Fenster, `ff` breites, `.` nichts). Innen
  und an der Fassade die Putzwand des Restaurants, Fenster aus dem
  Prototyp-Paket, Durchgänge ohne Türblatt. Die Fassade bekommt außen die
  Tapete _Backstein_ (`HausbauWorld.paperWall`) — nicht auf Fenster und
  Türen, sonst läge der Klinker auf dem Glas.
- **Böden**: Vinyl in Eiche gibt es im Regal nicht; am nächsten ist die Diele
  des Gastraums (`dungeon/floor_wood_small`, rötlicher als das Original). Bad,
  WC und HWR die helle Küchenfliese B, Terrasse und Einfahrt Steinplatten,
  sonst Wiese (keine Platte, grüner Boden wie in der Stadt).
- **Decken**: Die Platten oben haben keine Unterseite, von unten sah man
  durch den Boden die Betten. Über dem Erdgeschoss liegt deshalb eine Masse
  (`GridPlan.mass`, wie die Decke von `GridPlan.room`) um das Treppenloch
  herum, die zum Obergeschoss zählt; über dem Obergeschoss ist es der Boden
  des Dachbodens ohne Platte. Beide weiß und leicht selbstleuchtend
  (`ZuhauseWorld.ceilingMaterial`), sonst wären sie von unten schwarz.
- **Aus den Augen bleibt die Decke** (`cutsFromEyes` = `false`): Der Hausbau
  blendet in der Brille die Etage darüber aus, hier geht man durch ein
  fertiges Haus. Von oben schneidet die Kamera wie im Hausbau, sobald man im
  Haus steht.
- **Das Dach**: zwei Keile `prototype-bits/Primitive_Slope`, schwarz
  eingefärbt und auf das Haus gestreckt (First 3,2 m über der Traufe, 35 cm
  Überstand), ohne Körper. Welche Seite der Keil hochgeht, misst die Welt an
  seinen Eckpunkten (`wedge`). Es trägt die Marke der obersten Etage und
  verschwindet von oben mit ihr.
- **Bildrate**: gemessen am Schirm (ein Bild, ein Auge) 55–77
  Zeichenaufrufe drinnen, 118 draußen mit Straße. Die Wände mit Klinker
  stehen einzeln (Tapete), alles andere ist gebündelt. Kein eigenes Licht.

## Maße und Annahmen

Die Grundrisse tragen nur Flächen, keine Maße. Abgeleitet: Im Erdgeschoss
ist eine Fläche aus Pixeln zu Quadratmetern gemessen (Essen/Kochen/Wohnen
35,67 m² ≈ 1 cm je Pixel), und die anderen Räume (WC, HWR, Abstellen) passen
dazu. Das ergibt innen etwa **10,2 × 6,7 m** je Geschoss — tiefer als die
geschätzten 9–9,5 m, aber nur so kommen die Flächen zusammen (EG 63,7 m²
Räume + Treppe + Innenwände ≈ 68 m²). Im Obergeschoss zählen die Flächen
unter der Schräge nur halb; rechnet man das zurück, passt es ebenso.

Auf dem Gitter (1 m je Kachel, Wand auf der Fuge) wird daraus **10 × 7
Kacheln**, innen 9,8 × 6,8 m. Die Räume auf ganze Meter gerundet:

| Raum | Plan | hier |
| --- | --- | --- |
| Essen/Kochen/Wohnen (L) | 35,67 m² | 37 m² |
| Abstellen/Arbeiten | 8,84 m² | 9 m² |
| Flur EG (mit Garderobennische) | 10,30 m² | 11 m² |
| HWR | 6,56 m² | 8 m² |
| WC | 2,28 m² | 2 m² |
| Eltern | 13,59 m² | 16 m² (ohne Schräge) |
| Kind II / Kind | 14,65 / 12,79 m² | 15 / 15 m² |
| Bad | 12,57 m² | 16 m² (ohne Schräge) |
| Flur OG | 3,95 m² | 5 m² |

- **Himmelsrichtungen der Welt**: Trennwand im Süden, Straße und Haustür im
  Osten, Garten im Westen, Giebel im Norden. Das Obergeschoss ist im Plan
  gegenüber dem Erdgeschoss um 90° gedreht gezeichnet.
- **Die Treppe ist halb gewendelt** (`STAIR_PATH`, `GridPlan.windingStairs`,
  Dezember 2026): Treppenhaus x 4–7 × z 5–7. Vom Flur eine Stufenkachel nach
  Süden, Absatz, eine nach Osten an der Trennwand entlang, Absatz, eine nach
  Norden hinauf; oben steht man auf (6, 4) im Flur des Obergeschosses. Je
  Stufenkachel 0,93 m (fünf Stufen). **Jede Stufenkachel wird von hinten
  betreten**, gewendet wird auf den Absätzen: Eine Stufenkachel, die man von
  der Seite betritt, ist eine Stufe von 35–50 cm, der Autostep schafft 32 —
  so hing die erste Fassung mit einer Eckstufe. Ein Treppenhaus auf 2 × 2
  Kacheln geht mit einem Meter je Kachel darum nicht; es ist 3 m breit
  (Plan 2,4 m), und der HWR wird einen Meter schmaler. Oben ringsum eine
  Brüstung aus Fensterwänden.
  Gemeldet war: _„vermutlich erdgeschoss und obergeschoss vertauscht. Und es
  wirkt nicht als wenn es wirklich maßstab getreu ist?"_ Nachgemessen, indem
  die Wände des Spiels über beide Grundrisse gelegt wurden (EG 94,7 px/m, OG
  um 90° gedreht 107,5 px/m): Außenmaß und Räume passten auf rund 30 cm, aber
  die erste Fassung hatte die Treppe quer im Flur, den HWR darunter und das
  Bad oben über Flur und Treppenhaus gezogen. Jetzt: Flur unten zwei Reihen,
  Bad oben x 7–10 × z 3–7.
- **Keine Schrägen und keine Gaube**: Die Wände oben sind volle 2,8 m, das
  Dach sitzt darauf. Dachfenster fehlen.
- **Grundstück**: 44 × 24 Kacheln — Garten im Westen mit sieben Bäumen,
  Hecke zur anderen Hälfte, Terrasse, Einfahrt mit Auto, die Straße aus zwei
  Stücken des Katalogs _Stadt_. Die andere Hälfte des Doppelhauses steht
  nicht da.

## Was fehlt

- **Das Regal hat keine Badewanne, Dusche, Toilette, Waschmaschine und
  keinen Dunstabzug** — sie fehlen. Der Waschtisch mit zwei Becken ist
  zweimal das Waschbecken der Küche, im WC und HWR steht je eines.
- **Der Hochschrank mit Backofen** ist ein Kühlschrank (neu im Katalog:
  `fridge`, `restaurant-bits/fridge_A`, ohne Zweck, unter _Restaurant →
  Arbeitsplatten_). Die Küchenfronten sind die des Restaurants, nicht weiß.
- **Wände**: Die Putzwand hat unten einen türkisen Sockel, das Original ist
  weiß; an der Fassade sieht man ihn als schmale Linie im Klinker.
- **Fenster** sind die Prototyp-Fenster, nicht anthrazit, und keine
  bodentiefen.
- **Solarmodule** auf dem Dach fehlen.

## Was wo liegt

| Datei | Was |
| --- | --- |
| `worlds/zuhause/zuhausePlan.ts` | Grundriss, Wände, Böden, Decke, Treppe, Möbel, Garten |
| `worlds/zuhause/ZuhauseWorld.ts` | die Welt: Klinker, Wiese, Decken, Dach |
| `worlds/house/HausbauWorld.ts` | die Haken `buildHouse`, `paperWall`, `cutsFromEyes`, `floors` |
| `worlds/elements/elementCatalog.ts` | das Element `fridge` |
