# Zuhause mit Krabbe (Prototyp)

Ein Kapitel des [Projektwissens](../../AGENTS.md), dort stehen der Wegweiser
und die Arbeitsregeln.

Gewünscht: Eine kleine Krabbe ist Claude und wohnt in der Wohnung des
Besitzers. Sie zeigt, woran gerade gearbeitet wird, man redet mit ihr, sie
sieht durch die Kameras der Brille. Web **und** native Quest-App aus **einer**
Codebasis. _„Ich will am Ende die Wohnung wie bei 3d Rundgang repo Photo
realistisch haben“_

## Wie es gebaut ist

```
src/heim/kern.ts   alles, was entscheidet (Wege, Menü, Spiele, Sprache, Einmessen)
        foto.ts    Foto-Welt: Shader, Licht, Belichtung, Räume, Türen
        krabbe.ts wohnung.ts formen.ts spiele.ts beispiel.ts
        rundgang.ts  Ortung im Grundriss, was fehlt an Fotos, wann auslösen
   kein DOM, kein three.js, keine Zeitgeber, nur die Schnittstelle `Buehne`
        │                                   │
  web.ts + fotoWeb.ts (heim.html)     nativ.ts → kern.js in QuickJS
  three.js, WebXR                     native/heim/src/main.cpp (OpenXR, GLES 3.2)
        └──────── tools/heim/server.mjs am Mac (npm run heim) ────────┘
```

- **Der Kern kommt nach**: Speichert man eine Datei in `src/heim`, schickt der
  Server der laufenden App den neuen Kern (auch die Shader stehen darin). Neu
  installieren muss man nur nach Änderungen in `native/heim`. Startet ein neuer
  Kern nicht, nimmt die App den mitgelieferten.
- **Neue Fähigkeit der Bühne** = Methode in `Buehne`, in `web.ts` und in
  `main.cpp` (Liste `L` in `kernAn`). Danach die App neu installieren.
- Ports: 8460 https (Brille, Handy), 8461 http nur für diesen Mac, 8462 App.
  Alles nur mit Schlüssel. `~/Documents/Zuhause-Daten/adressen.txt` nennt die
  Adressen.
- **Fehlermelder in jeder Seite**: `seite()` in `server.mjs` setzt `melder.js` vor
  alles andere, neue Seiten also nur darüber ausliefern. Fehler samt letzter
  Schritte landen in `~/Documents/Zuhause-Daten/fehler.jsonl` und im Verlauf. Eine
  Marke in `sessionStorage` verrät beim nächsten Laden, dass der Browser die Seite
  hart beendet hat (Speicher voll am Handy), dafür gibt es kein Ereignis.
- **Zertifikat**: `tls.pem` und `tls.key` im Datenordner dürfen Verweise auf ein
  Zertifikat sein, dem die Geräte schon trauen. Ohne sie erzeugt der Server ein eigenes.
- **Speicher am Handy**: Die Foto-Welt lädt Bilder nacheinander und gibt sie sofort
  frei, Handys bekommen Lichtkarten mit höchstens 2048, nach einem Absturz 1024 Pixeln.
- **Privates bleibt draußen**: Wohnung, Fotos, Foto-Welten, Schlüssel liegen in
  `~/Documents/Zuhause-Daten`, nie im Repository. `beispiel.ts` ist erfunden.

## Foto-Welt

Kein Splat, sondern ein in Blender gebautes und ausgeleuchtetes Modell: Nur so
gehen Schränke auf, funktioniert der Röntgenblick und lässt sich umstellen.

```
~/Documents/GitHub/live-avatar/.venv/bin/python tools/heim/foto-backen.py <web-Ordner> <name> --astcenc <Pfad>
```

macht aus `haus.glb` + Lichtkarten zwei Dateien (`.raum` mit ASTC für die App,
`.web.raum` mit JPEG) und je Stockwerk eine Bühne in `wohnungen/`. `astcenc`
kommt von github.com/ARM-software/astc-encoder. Räume, Sonden und Lampengruppen
des Hauses stehen oben im Skript. Eine andere Wohnung bringt sie in
`raeume.json` im web-Ordner selbst mit (dazu Sichtbarkeit je Raum, Merkpunkte
für die Krabbe, Startpunkt, Zieldatei).

Die echte Wohnung entsteht außerhalb des Repositorys in
`~/Documents/Zuhause-Daten/blender`: Grundriss aus der Karte des Saugroboters
(5 cm je Pixel, Fahrspuren zeigen Türen und Möbelfüße), Werkzeuge und Stoffe aus
dem Hausrundgang. Ablauf und offene Punkte stehen dort in `STAND.md`.

Spiegelungen: je Raum eine Würfelkarte, die App rechnet eine Seite je Bild.
Lichtwechsel (Tag, Abend) rechnet sie neu.

## Rundgang: fehlende Fotos beim Herumlaufen

_„Statt Fotos zu machen will ich rumlaufen und die soll selbst erkennen in welchem Raum ich bin und dort dann
fehlende Fotos selbst machen“_

- **Wo bin ich?** Die App schickt grobe Tiefenbilder (`XR_META_environment_depth`, 64×64, 3 je Sekunde, nach der
  Ortung alle 2 Sekunden) und den Weg. `Ortung` auf dem Mac legt Wandpunkte zwischen 1,5 und 2,2 m Höhe auf
  `Zuhause-Daten/grundriss.json`. „Sicher“ heißt: klarer Vorsprung vor jeder anderen Stelle. Ein rechteckiger
  Raum allein ist um 180° gedreht fast gleich, eindeutig wird er meist erst nach einer Tür. Hilfsweise ordnet
  Claude bis zu sechs Fotos einem Raum zu.
- **Was fehlt?** `flaechen` teilt Wände, Boden und Decke auf, `sieht` prüft Bildausschnitt, Abstand, Winkel und
  Verdeckung. Ausgelöst wird bei ruhigem Kopf, wenn etwas Fehlendes im Bild ist. Vor der Ortung wird
  gesammelt und später zugeordnet, denn jedes Foto trägt Kopflage und Linsendaten.
- **Was bleibt?** `tools/heim/rundgang.mjs` legt alles in `Zuhause-Daten/raumfotos` ab. `bildpruefung.swift`
  verwirft vorher auf dem Mac Bilder mit Menschen sowie dunkle und verwackelte.
- **Anzeige:** Rahmen (orange fehlt, gelb zu wenig, blau in Arbeit), Grundriss neben dem Menü. Wer an einem Raum
  arbeitet, schreibt `raumfotos/arbeit.json` (`{"raum":"bad","text":"Fliesen"}`) und löscht sie danach.
- **Handy:** `/rundgang` (Adresse in `adressen.txt`), ohne Ortsmessung: Den Raum erkennt Claude an jedem Bild.
- Der Tiefen-Shader braucht `precision highp int`, sonst kommen nur die unteren 16 Bit an und alles ist Rauschen.
- `LENS_POSE_ROTATION` führt vom Kopf zur Linse. Für die Blickrichtung muss sie umgekehrt werden (`blick`).

Geprüft mit einer nachgestellten Brille in einer gescannten Testszene (`apartment_1` aus
`ai-habitat/habitat_test_scenes`, CC BY-NC, nicht im Repository): nach der ersten Tür auf 6 bis 9 cm genau. Mit
echter Brille auf dem Kopf noch offen, auch ob das Tiefenbild richtig herum steht.

## Bloße Hände

_„ein menü das mit mir rum fliegt … an meiner hand mit dem ich das antippen kann“_

Handfläche zum Gesicht drehen: Das Menü schwebt neben dieser Hand mit, getippt wird mit dem Zeigefinger der anderen
(`haende.ts`, Gelenke aus `XR_EXT_hand_tracking` oder WebXR). Ist der Finger nah, steht es still. Nach einem Tipp bleibt
es zu, bis die Hand einmal weggedreht war.

- **Laufen:** Daumen und Zeigefinger zusammen und ziehen, wie an einem Seil (`Zug`, Faktor 2,6). Mit beiden Händen
  gegriffen dreht man die Wohnung. Unter 3 cm Weg zählt es als Klick.
- **Sprechen:** Daumen und Mittelfinger halten. Oder im Menü „Automatisch zuhören“ (`Lauscher`, Pause von 0,9 s
  beendet den Satz). Was verstanden wurde, steht 9 s im Bild.
- **Keine Begrenzung:** Die App ist als `BOUNDARYLESS_APP` angemeldet, sonst verlangt die Quest vor dem Scan eine
  eingerichtete Begrenzung. Dafür zeigt `gehSchutz` die echte Wohnung, sobald man virtuell mehr als 1 m vom Platz weggeht.

Beim Scan wird nicht fotografiert, solange Hände im Bild sind. Controller
gehen weiter wie bisher (B oder Y).

## Raum scannen: Gaussian Splats

_„in der App neuen Raum scannen drücken … Die Daten werden dann zum Mac gesendet“_

- **In der Brille:** Menü, „Neuen Raum scannen“, langsam herumgehen, Menü, „Scan beenden“. `scan.ts` löst bei ruhigem
  Kopf aus und merkt sich je 30-cm-Würfel, von wie vielen Standorten er gesehen wurde (drei reichen). Der Boden zeigt
  je Feld, wie viel darüber fertig ist (rot, gelb ab 30 %, grün ab 70 %), eine orange Kugel, wohin man schauen soll.
- **Am Mac:** `scan.mjs` legt Bilder, Kopflagen, Linsendaten und Tiefenpunkte in `Zuhause-Daten/scans/<Zeit>` ab und
  startet ab 30 Bildern `splat.py`. Abbruch nach 10 Minuten Funkstille, Verlauf in `SPLAT.log`.
- **Nur ein Video:** Auf `/splat` (Adresse in `adressen.txt`) hochladen, gleicher Weg ohne Lagen und Tiefe. Ein Video
  kennt keine Meter: `aufrichten` legt den Boden waagerecht und nimmt 1,5 m Kamerahöhe an. Das Maß ist also geschätzt.
- **Ansehen:** `/splat` am Rechner, Handy oder im Brillen-Browser (WebXR). Die native App zeigt noch keine Splats.
  Auf der Quest mit LoD und höchstens 200.000 Splats, bei unter 60 Bildern/s weniger. Als Fenster wird nur bei
  Änderungen gemalt: Vorher zog eine halbe Million Splats die ganze Brille auf 22 Bilder/s, jetzt sind es 72.
- **`splat.py`:** `bilder`, `merkmale` (ALIKED und LightGlue auf der GPU), `karte` (pycolmap), `training` (Spirula
  Studio, `SPLAT_SCHRITTE`, sonst 30000). Zwei Python-Umgebungen, weil torch und pycolmap je ein eigenes libomp
  mitbringen und zusammen abstürzen.

Was sich gezeigt hat:

- Bei Videos `incremental_mapping`, nicht `global_mapping`: Das legte zwei Stockwerke übereinander.
- Mehrere Stockwerke **einzeln** filmen. In einem Lauf über beide kippte das untere um einige Grad.
- Beim Scan erst frei aus den Bildern rechnen, dann auf die Lagen der Brille legen: echter Scan 0,6 cm Abweichung.
- Licht vor dem Scan anmachen und so lassen. `farben` gleicht Helligkeit an, neue Schatten nicht.
- Nachgestellter Scan (68 Bilder): Lagen im Median 0,4 cm und 0,3° daneben, 31 dB nach 3000 Schritten.
- Kahle Wände und Standorte abseits des Laufwegs werden unscharf. Dort helfen vermutlich nur mehr Standorte.
- Spirula statt Brush: Im Arbeitszimmer 26,3 statt 25,8 dB auf ungesehenen Bildern, Wände deutlich ruhiger, 34 statt 50
  Minuten. Es schätzt je Bild Tiefe und Oberfläche (weitere 3 Minuten).
- Spirula zeigt sein Training sonst jedem im Heimnetz (Port 7007) und beendet sich nie. `nur-hier.c` hält die Ansicht
  auf dem Mac, `splat.py` beendet das Programm nach „Training abgeschlossen“.
- Mit aufgesetzter Brille noch offen: Lage der Tiefenwerte und der farbigen Würfel.

## App bauen und starten

`native/heim/build.sh install` (NDK und SDK wie bei `quest-client`). Beim ersten
Start Adresse und Schlüssel mitgeben, danach merkt sie sich beides:

```
adb shell am start -n de.baumgartner.vr.heim/android.app.NativeActivity --es mac <ip>:8462 --es k <Schlüssel>
```

Weitere Angaben zum Messen: `--es mass 1.0` (Auflösung), `--es fov 0`,
`--es hz 72`, `--es frisch 1` (mitgelieferter Kern).

## Messwerte (Quest 3, 25.12.2026, Brille liegt still)

| Szene                                                | Bilder/s | GPU  |
| ---------------------------------------------------- | -------- | ---- |
| Beispielwohnung, 2096×2200 je Auge, 4× MSAA          | 90       | 28 % |
| Haus, Foto-Welt, ohne Sortierung und Randabsenkung   | 78       | 98 % |
| Haus, Foto-Welt, vorn zuerst, `mediump`, Rand gröber | 90       | 87 % |

Gemessen an **einer** Stelle im Wohnraum. Mit Kopfbewegung noch offen.

## Zum Prüfen

- `node tools/heim/bilder.mjs <adresse>/heim.html <ordner>`: Beispielwohnung.
- `node tools/heim/foto-bilder.mjs <ordner> ["Haus oben"]`: Foto-Welt.
- `POST http://127.0.0.1:8461/schicke?k=<Schlüssel>` schickt der Krabbe eine
  Nachricht: `komm`, `menue`, `xray`, `licht`, `echt`, `foto`, `ort`.
- Brille auf dem Tisch: „Ohne Tracking fortfahren“ findet `uiautomator dump
--windows`, angetippt wird auf der Anzeige des Dialogs (`dumpsys input`,
  `displayId` ungleich 0), nicht auf 0.

## Offen

- Die echte Wohnung: Grundriss aus der Saugroboter-Karte, Video je Raum, danach
  Modell und Licht in Blender.
- Mit aufgesetzter Brille prüfen: Controller, Sprechen, Durchsicht bei Licht,
  Einmessen, Fotos in Schränke, neue Spiele bauen.
- Raum-Scan und Rundgang mit aufgesetzter Brille, danach Modell nach den Fotos nachziehen.
- Änderungen erkennen, Anker, iPhone-App.
