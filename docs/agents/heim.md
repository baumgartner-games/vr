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
- Änderungen erkennen, Anker, iPhone-App.
