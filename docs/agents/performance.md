# Bildrate in der Brille: Leitfaden zum Schneller-Machen

Ein Kapitel des [Projektwissens](../../AGENTS.md). Gewünscht: _„Kannst du deine
Performance Verbesserungen notieren, sodass du beim nächsten Mal weist was du
machen musst?"_ Hier steht, **wie** gemessen und **was** geändert wurde
(Oktober 2026, Haunting 18 → 40 fps, Stadt 858 → 58 Zeichenaufrufe), und das
Vorgehen für das nächste Mal. Die Einzelheiten je Runde stehen in
[Haunting](haunting.md) (Abschnitte _Bildrate …_), die Messtabelle in
[`docs/quest3-referenz.md`](../quest3-referenz.md).

## Was man über die Quest 3 wissen muss

- **Jedes Bild steht eine ganze Zahl von Auffrischungen lang.** Bei 90 Hz gibt
  es nur 90 / 45 / 30 / 22,5 / 18 fps, bei 120 Hz 120 / 60 / 40 / 30 / 24.
  „30 fps" heißt also nur: das Bild braucht zwischen 22 und 33 ms. **60 fps gibt
  es nur bei 120 Hz.** Die Welt verlangt 120 Hz (`GraphicsSettings.xrRate`,
  `GraphicsQuality.applyRate`); was die Brille wirklich fährt, zeigt das Schild.
- **Zeichenaufrufe sind die wichtigste Stellschraube.** Vom Besitzer gemessen:
  300 Aufrufe ≈ 35–40 fps, 1 200 Aufrufe ≈ 20 fps, also gut **0,03 ms je
  Aufruf**. Ohne Multiview zeichnet die Brille **jedes Auge einzeln**, jeder
  Aufruf zählt doppelt. Multiview gibt es in three r185 nur im
  `WebGPURenderer` — seit Oktober 2026 zum Ausprobieren unter _Grafik →
  Renderer: Multiview_ ([Wie schön es aussieht](grafik.md#der-renderer-webgl-oder-multiview)).
  Nachgestellte Brille, Haunting-Messstrecke: 232 → 90 Zeichenaufrufe,
  7,9 → 4,1 ms JavaScript in `render()`; am Schirm ohne Multiview aber
  +24 bis +64 % Bildzeit; die fps der Quest stehen noch aus.
  Eigene Shader müssen dafür als Knotenmaterial nachgebaut werden
  (`core/nodeLooks.ts`), was fehlt, ist dort unsichtbar.
- **Mit offenem Menü misst man ein anderes Bild**: Foveated Rendering ist dann
  aus (`GraphicsQuality.setMenuOpen`). Die fps beim Spielen stehen auf dem
  Schild unten links im Blick, nicht im Menü.
- **Lichter je Bildpunkt kosten die Grafikkarte**: Jedes sichtbare Punkt- oder
  Spotlicht rechnet jeder beleuchtete Bildpunkt mit, und eine andere Zahl
  Lichter übersetzt die Shader neu. 18 → 21 fps kamen allein daher.

## Messen — immer zuerst

1. **In der Brille**: _Grafik → Bildrate zeigen_ (F3). Das Schild
   (`core/xrStatsBadge.ts`) zeigt fps · Bildzeit · Hz und CPU · GPU · Draws.
   GPU kommt aus `EXT_disjoint_timer_query_webgl2` (`core/gpuTimer.ts`);
   ohne die Erweiterung ein Strich. **GPU ≈ Bildzeit** → Grafikkarte bremst
   (Auflösung, Licht, Durchsichtiges). **CPU ≈ Bildzeit** → Rechnung und
   Zeichenaufrufe.
2. **Hier im Container**: `npm run perf:haunting -- --runs=3`
   (`tools/perf-haunting-vr.mjs`): simulierte Brille, Übungsrunde, vor dem
   ersten Schrank. Misst `world.update`, den Matrizenlauf und die
   Zeichenaufrufe. `--lamp` mit eingeschalteter Taschenlampe. Für alle Welten
   gibt es `npm run perf:worlds` und `npm run fps`. Absolute Millisekunden
   gelten nur für diesen Rechner — vorher und nachher auf derselben Maschine
   messen, mit mehreren Läufen (die Streuung ist groß).
3. **Wer kostet?** Bewährte Sonden (Playwright, `?xr=sim`, `bgvr.enterVR()`):
   - **Zeichenaufrufe zählen und zuordnen**: `renderer.renderBufferDirect`
     umwickeln, je Aufruf den Pfad der Elternnamen sammeln. Zeigt sofort, ob
     viele gleiche Dinge einzeln gezeichnet werden.
   - **JS-Profil**: CDP `Profiler.start`, `renderer.render` durch eine leere
     Funktion ersetzen (sonst dominiert SwiftShader), inklusive Zeit je Funktion.
   - **Matrizenlauf**: `scene.updateMatrixWorld()` im echten Bild zeitmessen —
     eine enge Schleife täuscht (1 ms statt 3 ms: kalter Speicher).
4. **Eintragen**: neue Zeile in die Tabelle in `docs/quest3-referenz.md`, die
   fps des Besitzers nachtragen, sobald er sie meldet.

## Was schon gemacht ist — und wo es steht

**Zeichenaufrufe**

| Mittel | Wo | Wirkung |
| --- | --- | --- |
| Gleiche Stücke instanziert | `shared/modelBatch.ts` (Wände, `PortalWorld.stepWorldBatch`) | ein Aufruf je Feld, Geometrie und Aussehen |
| Verschiedene Modelle, ein Aufruf | `modelBatch.batchedOf` (`THREE.BatchedMesh`, nur mit `WEBGL_multi_draw`, `allowMultiDraw` im `App`; `?batch=instanced` zum Vergleich) | ein Aufruf je Feld und Aussehen — Stadt 270 → 58 |
| Editor ohne Ruck | `ModelBatch.rebuild` baut nur die Felder neu, in denen etwas kam, ging oder rückte (`Placed.stale`) | Stadt: 20 ms statt 45–80 ms, und kein Zurückfallen auf über tausend Einzelstücke |
| Element-Bilder gebündelt | `FurnishedWorld.decorBatch` | Stadt 858 → 270 |
| Möbel in sich verschmolzen | `shared/mergeByLook.ts` (Rechner der Zentrale) | Rechner 8 → 2 |
| Unsichtbare Treffer nicht zeichnen | `MeshBasicMaterial({ visible: false })` statt Deckkraft 0 (Türhebel) | 2 Aufrufe je Tür und Auge |
| Teile eines Geräts zusammengebacken | `tools/scannerModel.ts` | 10 → 3 je Gerät |
| Figuren in einem Netz | `core/figureMerge.mergeFigureParts` (`loadKaykitFigure(…, { merge: true })` für NPCs und Haunting-Figuren, nicht für den Avatar) | 6 → 1 je Figur; Haunting 300 → 232 |
| Räume hinter Wänden ausblenden | `HauntingWorld.cullRoomArt`, `showRoom` | |
| Portalsichten nur im Ausschnitt | `portal/portalView.ts`, `PortalRenderer.measure/prepareView` (siehe unten) | Haunting mit zwei Portalen 1 258 → 356, beide im Blick 1 460 → 570 (ohne Portal 232) |
| Handschuh-Nähte ein Netz | `core/gloveMesh.buildSeams` (drei Röhren, `mergeGeometries`) | 3 → 1 je Hand und Auge, in jeder Welt; Haunting 232 → 224 |
| Schilder der Zentrale auf einer Leinwand | `haunting/signAtlas.ts` (ein Feld je Schild, nur das geänderte Feld wird neu gemalt) | 11 → 1 je Auge; Zentrale in der Brille 122 → 104 (mit den Nähten) |
| Durchsichtig + doppelseitig in einem Durchgang | `core/threeFixes.ts` (`forceSinglePass` ab Werk an, `twoPass` für Ausnahmen) | −4 Aufrufe in Haunting, keine Programmsuche je Bild mehr dafür |

**Rechnung je Bild (CPU)**

| Mittel | Wo | Wirkung |
| --- | --- | --- |
| Matrizenlauf überspringt Unsichtbares | `showRoom.skipHiddenMatrices` an der Weltwurzel | 3,4 → 1,5 ms |
| Stilles für immer einfrieren | `showRoom.freezeTree`, `holdStill`; `modelBatch.freeze/skipFrozen`; `GridWorld.freezeBatched` | |
| Die Szene selbst steht still | `App`: `scene.matrixAutoUpdate = false` — vorher erzwang die Wurzel jedes Bild `force` für alle rund 2 500 sichtbaren Knoten, `holdStill` und `skipFrozen` wirkten darunter nicht | Matrizenlauf 0,37 → 0,19 ms (Mac, `perf:haunting`) |
| Leere Hüllen im Bündel ausblenden | `modelBatch.coversOf`: unter einem Stück im Bündel wird ausgeblendet, was nur Gebündeltes trägt | sichtbare Knoten 2 316 → 1 358 (Haunting vor dem ersten Schrank) |
| Portal-Geister ruhen ohne offenes Paar | `PortalWorld.updateGhosts`: ohne ein offenes Portalpaar wird nichts angemeldet (vorher jedes Bild alle Körper samt Schlüssel-String) | gut 0,2 ms (Quest-Profil, Haunting) |
| Ausgeblendetes unter dem Rig rechnet nicht | `core/restWhileHidden` an den Bildschirm-Werkzeugen (`ShipExperience.buildTorch`) und an Kopf und Rumpf des Kochs (`AvatarBody`); `NpcBody.seatFigure` rechnet nur die Kette vom Becken | Matrizen je Bild 2 104 → 1 558 (simulierte Brille) |
| Shader vorab, auch im Multiview | `core/warmHidden` (in `HauntingWorld.warmShaders`): alles Ausgeblendete kurz aufdecken, Lichtsatz einfrieren, `compileAsync`; `appRenderer.stableBufferNames`: Uniform-Puffer heißen nach ihren Daten | längstes Bild beim Laufen 2 300 → 75 ms, im Bild übersetzt 200+ → 0 (Quest) |
| Schlafendes anhalten | `showRoom.pauseMatrices`, `CommandBots.setAwake`, `Npc.asleep` | |
| Brillen-Kopf einmal je Bild | `PlayerRig.updateXrHead` | fast 1 ms |
| Teure Fragen einmal je Bild | `HauntingWorld.perTick` (Karte, Ziele) | |
| Grobtest vor dem Genauen | `grabReach.rayReach/reachDepth` (Kugel um die Box), `collectUsables` (Entfernung vor `usableShows`) | |
| Physik nicht dauernd fragen | `aimTargetOf` (feste Körper alle 30 Bilder) | |
| Sekundendurchlauf nur für Neues | `graphicsScene.applySceneQuality` (Netz + Stufe + Material gemerkt) | Ruckler je Sekunde weg |
| Spiegel nur, wenn einer zu sehen ist | `Mirror.collectMirrors` | |
| `BatchedMesh` sucht sein Programm nicht mehr je Aufruf | `core/threeFixes.ts` (three r185 fragt `colorTexture`, das Feld heißt `_colorsTexture`) | Haunting `render()` 4,3 → 3,8 ms JavaScript; 18 Programmsuchen je Bild weg |

**Grafikkarte**: weniger Lichter (Deckenlampen nur nahe der Zentrale, kein
Glimmlicht an Lampen, Lampe auf dem Tisch aus), 120 Hz, Auflösungsregler
_Brille: Auflösung_.

## Portale (Oktober 2026)

Gemeldet: _„Leider scheinen die Portale massive fps Einbrüche zu führen. Bitte
schau nach einer Option, wie wir das vermeiden können, bzw wie das in dem Spiel
Portal gelöst wurde oder anderen wie dem minecraft Portal mod. Miss die fps
auch bitte z.B. in haunting"_.

**Warum es so teuer war**: Jedes Portal zeichnete je Ebene (_Portale in
Portalen_, ab Werk 2) die **ganze Szene** in ein Ziel von Bildgröße — mit dem
vollen Kegel der Kamera, also ohne dass three.js etwas aussortieren konnte,
und auch dann, wenn das Portal hinter einem hing. Zwei Portale × zwei Ebenen
waren vier volle Durchgänge zusätzlich. Und Haunting zeichnete in der Brille
gar keine Portalsicht (`HauntingWorld.render` gab `false` zurück) — ein Portal
dort war nur ein Wirbel; jetzt zeichnet es wie jede Welt (`super.render`).

**Wie es die anderen lösen**:

- **_Portal_ (Valve, Source)**: Die Sicht durch ein Portal wird mit dem
  Stencil-Puffer direkt ins Bild gezeichnet, nur dort, wo das Portal auf dem
  Schirm liegt; der Kegel der virtuellen Kamera wird auf das Rechteck des
  Portals zugeschnitten (Scissor + engerer Kegel zum Aussortieren), die
  Nahebene liegt schräg auf dem Ausgang. Unsichtbare Portale (außerhalb des
  Kegels, abgewandt, verdeckt) kosten nichts; die Tiefe ist klein (2), und die
  letzte Ebene zeigt nur noch ein festes Bild.
- **_Immersive Portals_ (Minecraft-Mod)**: dasselbe Prinzip — je Portal ein
  eigener, enger Kegel, aus dem nur die Chunks gezeichnet werden, die
  hineinfallen; Portale außerhalb des Blicks, zu weit weg oder zu klein werden
  übersprungen; Tiefe und Anzahl als Einstellung; Verdeckungsabfragen.

**Was hier gemacht ist** (`portal/portalView.ts`, `PortalRenderer`):

1. **Je Portal, Ebene und Auge ein Rechteck** (`portalRect`): die Ecken der
   Öffnung durch die Kamera auf den Schirm, hinter dem Auge abgeschnitten.
   Hinter einem, abgewandt oder neben dem Bild → leer, die Sicht entfällt.
   Tiefere Ebenen: das Portal, wie es in der Sicht der Ebene darüber liegt,
   geschnitten mit deren Rechteck — wird es dort nicht gesehen, entfällt auch
   die Ebene.
2. **Nur dort zeichnen**: Viewport und Schere auf das Rechteck, die Projektion
   so zugeschnitten (`cropProjection`, nach der schrägen Nahebene), dass
   dieselben Pixel herauskommen — aber three.js sortiert mit dem engen Kegel
   aus. Darum werden die Augen einzeln gezeichnet und nicht mehr als
   `ArrayCamera` (die sortiert mit dem gemeinsamen Kegel beider Augen).
3. **Geprüft**: Bilder vorher/nachher an derselben Stelle, am Schirm und in
   der simulierten Brille, pixelgleich (größte Abweichung 2 von 765).

**Gemessen** (`npm run perf:haunting -- --portals` bzw. `--portals=both`,
Zeichenaufrufe je Bild, beide Augen, alle Durchgänge):

| Szene | vorher | nachher |
| --- | ---: | ---: |
| ohne Portal | 232 | 232 |
| zwei Portale, eines im Blick, eines im Rücken | 1 258 | 356 |
| zwei Portale nebeneinander im Blick | 1 460 | 570 |

Bei gut 0,03 ms je Aufruf in der Brille sind das etwa 31 → 4 ms bzw.
37 → 10 ms für die Portale. SwiftShader hier: 0,6 → 0,9 bzw. 0,4 → 0,8
Bilder/s (ohne Portal 0,9) — nur als Verhältnis.

**Was noch ginge**, falls es nicht reicht: die innerste Ebene nicht neu
zeichnen, sondern das Bild des letzten Bildes zeigen (wie Valve); Portale über
einer Entfernung nur jedes zweite Bild; ein Stencil-Weg ohne Renderziele (spart
Speicher und Auflösungswechsel, ist aber ein großer Umbau).

## Als App verpackt (Dezember 2026)

Gefragt: _„die aktuelle Web-App als native Quest-App bauen (mit OTA später über
GitHub), ob das einen Unterschied macht von den fps aktuell."_

**Gebaut: eine Trusted Web Activity** (`native/quest-pwa/`), so wie Meta PWAs
für die Quest verpackt (`@meta-quest/bubblewrap-cli` 1.24.1, hier ohne
Rückfragen über `bubblewrap-core` in `generate.mjs`). Die APK enthält keinen
Spielcode: Sie öffnet `https://baumgartner-games.github.io/vr/` im Quest
Browser als eigenes Fenster mit eigenem Symbol, ohne Adressleiste.

**Welche Engine?** Auf der Quest gemessen: In der App meldet die Seite
`OculusBrowser/157 … Chrome/157`, `display-mode: standalone`, `navigator.xr`
vorhanden. Es ist also **derselbe Chromium des Quest Browsers**, dieselbe
WebXR-Umsetzung, dieselben Renderer (WebGL, WebGPU mit Multiview) — nur ohne
Tabs und Browser-Rahmen. Mehr fps sind davon nicht zu erwarten: Die Bildzeit
entsteht in Seite, GPU-Prozess und Compositor, und die sind in beiden Fällen
dieselben Prozesse (`com.oculus.browser:privileged_process0`,
`:sandboxed_process0`). Die App selbst (`de.baumgartner.vr.app`) ist nur ein
Starter-Prozess daneben. Einzige Messung bisher, ohne VR (Tracking fehlte,
siehe unten): `am start` bis Haunting geladen 8,9 s (kalt, App und Browser vorher beendet);
gesehen habe ich das App-Fenster nicht, der Tracking-Dialog lag davor.

**Gemessen** (Quest 3, `adb logcat -s VrApi`, Ablauf wie
`tools/perf-haunting-vr.mjs` über CDP, Skripte siehe unten):

| Szene | Renderer | Browser | App |
| --- | --- | --- | --- |
| Haunting, vor dem ersten Schrank | WebGL | _aussteh._ | _aussteh._ |
| Haunting, vor dem ersten Schrank | WebGPU (Multiview) | _aussteh._ | _aussteh._ |
| Orbitwerk, Startpunkt | WebGL | _aussteh._ | _aussteh._ |
| Orbitwerk, Startpunkt | WebGPU (Multiview) | _aussteh._ | _aussteh._ |

Am 13.12.2026 abends ging es nicht weiter: Die Brille lag im dunklen Zimmer,
das Raum-Tracking fand nichts (`Tracking: Too few stereo matches`), und
**ohne Tracking verweigern Browser _und_ App die VR-Sitzung**
(`isSessionSupported('immersive-vr')` → `false`, `requestSession` →
`NotSupportedError`); der Dialog „Position im Raum wird gesucht" kam nach jedem
Wegtippen beim nächsten Start wieder. Die native Fernbild-App lief unter
denselben Umständen, weil sie kein 6DoF verlangt — WebXR verlangt es. Zum
Nachholen: Licht an, dann die Tabelle mit den Skripten füllen.

**Andere Wege, bewertet:**

- **Eigene Android-Hülle mit WebView**: Das Android-WebView hat kein WebXR
  (Chromium baut es dort nicht ein, Meta führt WebXR-Apps nur über Quest
  Browser und PWA/TWA); eine Hülle wäre ein 2D-Fenster ohne VR. Nicht gebaut
  und auf der Brille nicht eigens geprüft — die TWA ist genau die Hülle, die
  WebXR behält.
- **GeckoView/Wolvic**: Wolvic bringt WebXR über OpenXR mit, als eingebettete
  Engine aber ein eigener Browser-Bau (Gecko, ~100 MB), ohne WebGPU und mit
  einem WebXR-Weg, der auf der Quest nicht schneller ist als Metas eigener.
  Viel Aufwand für eine vermutlich langsamere Engine. Nicht gebaut.
- **Echte Portierung** (three.js → Unity/Godot/OpenXR in C++): Das wäre der
  einzige Weg zu mehr fps. Was es bringen würde: kein JavaScript je Bild (heute
  4–8 ms `render()` plus Matrizenlauf und Spiel-Logik), Zeichenaufrufe zu einem
  Bruchteil der heutigen ~0,03 ms, Multiview, feste Foveation und
  Application SpaceWarp (Bilder mit halber Rate rechnen, die Brille rechnet
  die Zwischenbilder) ab Werk. Bei Haunting realistisch 90–120 fps statt
  60–67 (Multiview). Der Preis: alles neu — Welten, Netz, Menü, Werkzeugseite,
  und das Spielen im Browser ohne Installation fiele weg oder liefe doppelt.

**Bauen, installieren, aktualisieren**

```
native/quest-pwa/build.sh                         # → native/quest-pwa/build/bgvr-app.apk
ANDROID_SERIAL=<Seriennummer> native/quest-pwa/build.sh install
adb shell am start -a android.intent.action.VIEW -d "'https://baumgartner-games.github.io/vr/?world=haunting#haunting'" de.baumgartner.vr.app
```

Braucht dasselbe wie die Fernbild-App (Java 17, Android-SDK in
`~/Library/Android/sdk`), dazu Node; Gradle kommt über den Wrapper und holt
fehlende SDK-Teile (Build-Tools 35, Platform 32) selbst. Signiert wird mit
`~/.android/debug.keystore`; Schlüssel liegen nie im Repository
(`.gitignore`: `*.keystore`, `*.jks`, `native/quest-pwa/build/`). In der
Brille steht die App unter _Unbekannte Quellen_ als „BG VR".

- **Updates kommen von selbst**: Die App lädt immer die Seite von GitHub Pages,
  jeder Deploy ist zugleich das Update (mit denselben Regeln für den Service
  Worker wie im Browser, siehe [Deployment](deployment.md)). Das „OTA über
  GitHub" ist damit schon erfüllt, ohne Update-Mechanismus in der APK.
- **Neu bauen** nur, wenn sich Name, Symbol, Paket oder Modus ändern; dann
  `PWA_VERSION_CODE` hochzählen (`PWA_VERSION_CODE=2 native/quest-pwa/build.sh`)
  und mit demselben Schlüssel signieren, sonst lässt sich nicht drüber
  installieren.
- **Ohne Adressleiste auch auf anderen Geräten** und für den Modus
  `immersive` (`PWA_MODE=immersive`: startet direkt in VR, dafür muss die Seite
  beim Laden selbst `requestSession` rufen) verlangt Meta eine
  Digital-Asset-Links-Datei an der Wurzel der Domain:
  `https://baumgartner-games.github.io/.well-known/assetlinks.json` — das wäre
  das Repository `baumgartner-games.github.io`, nicht dieses. Den
  SHA-256-Fingerabdruck druckt `build.sh` am Ende aus. Im Modus `2D` lief die
  App auf der Quest auch ohne die Datei als eigenes Fenster
  (`display-mode: standalone`).
- **Für den Store** bräuchte es einen eigenen Release-Schlüssel (nicht den
  Debug-Schlüssel) und eine App-ID im Meta-Dashboard.

**Messen**: `ANDROID_SERIAL=<Seriennummer> node native/quest-pwa/measure.mjs
<browser|app> <webgl|webgpu> <haunting|orbitwerk> [bild.png]` — beendet
App und Browser (`am force-stop`), startet die Adresse im gewählten Paket,
holt die Seite über `adb forward tcp:9333 localabstract:chrome_devtools_remote`
(die Seite der App erscheint dort wie ein Tab des Browsers), spielt den Ablauf
aus `perf-haunting-vr.mjs` per `Runtime.evaluate` (`userGesture: true`),
wartet 10 s und liest 20 s `logcat -s VrApi` (FPS, `App=` ms, `GPU%`, `CPU%`,
`Stale`), dazu Speicher aus `dumpsys meminfo -s` (alle
`com.oculus.browser*`-Prozesse plus `de.baumgartner.vr.app`) und die Startzeit
von `am start` bis die Welt da ist. Den Tracking-Dialog tippt es selbst weg.
Browser und App **abwechselnd** messen (die Brille wird warm, siehe Fallen).

## Vorgehen für das nächste Mal

1. **Fragen, wo der Besitzer misst** (Welt, Stelle, Lampe an?) und die Zahlen
   vom Schild holen lassen: fps, Hz, CPU, GPU, Draws.
2. **Hier nachstellen und zählen**: Zeichenaufrufe nach Elternpfad. Viele
   gleiche Namen → bündeln (`ModelBatch`) oder verschmelzen (`mergeByLook`).
   Ein Paar aus Geometrie und Material je Aufruf heißt: Materialien sind
   Kopien — dann nach Aussehen gruppieren (`lookOf`, `sameLook`).
3. **CPU profilieren** (siehe oben) und die drei größten Posten angehen.
   Typische Muster: etwas wird je Frage statt je Bild gerechnet; ein Lauf über
   alle Dinge statt über die nahen; Matrizen von Dingen, die sich nie bewegen.
4. **Vorher/Nachher-Bild an derselben Stelle** — das Bild muss gleich bleiben.
5. **Messen, eintragen, dem Besitzer die erwartete Wirkung nennen** und um
   seine neue Zahl bitten.

## Fallen, in die schon jemand getreten ist

- **Ruckeln beim Laufen ist fast immer Übersetzen.** Der Mittelwert sagt
  dazu nichts (70 fps), das längste Bild alles (2,3 s). Messen mit
  simuliertem Stick in der Brille (`XRInput.update` umwickeln und
  `thumbstick` setzen) und Bildabständen aus `session.requestAnimationFrame`;
  `backend.createRenderPipeline` umwickeln zeigt, was im Bild übersetzt wird.
  Drei Ursachen waren es im Multiview (Dezember 2026): `compileAsync` sieht
  nur Sichtbares im Blickfeld, der Lichtsatz der Szene ist beim Übersetzen im
  Hintergrund schon wieder ein anderer (`setLights` merkt sich das Array, keine
  Kopie), und three benennt Uniform-Puffer nach der Knotennummer, sodass jeder
  Lichtwechsel neuen Shader-Text ergab. Jede Änderung der **Lichtzahl**
  (Lampe `visible` an/aus) baut alle beleuchteten Materialien neu.

- **Die Brille wird warm, und dann sinkt alles.** Vier Läufe von 45 s
  hintereinander (Dezember 2026, Haunting, Multiview) fielen von 67 auf
  61 fps, ohne dass sich am Code etwas änderte; auch die reine GPU-Zeit stieg
  von 9,9 auf 10,6 ms. Wer zwei Stände vergleicht, misst sie **abwechselnd**
  (A, B, A, B) und vergleicht Nachbarn, nie einen kalten Morgenlauf mit
  einem warmen Nachmittagslauf. Und: Im Quest-Browser nur **einen** Tab offen
  lassen, alte Tabs mit laufender Seite rechnen mit.

- **Gepackte Geometrie**: Die Modelle aus dem Regal haben 16-Bit-normierte
  Positionen. `applyMatrix4` darauf kappt alles über 1 — der Monitor lag flach.
  Vor dem Verschmelzen in Fließkomma umwandeln (`mergeByLook.asFloat`).
- **Jede Regaldatei bringt ihre eigene Kopie desselben Texturatlas mit**: Nach
  der Textur-ID sieht nichts gleich aus. `mergeByLook.textureKey` vergleicht
  den Bildinhalt.
- **Was den Saum (Umriss) bekommt, muss einzeln stehen**: Leuchtende Elemente
  (`elementLit`) nicht bündeln; was trotzdem gebündelt ist, steht frei, solange
  es leuchtet (`PortalWorld.isHighlighted` als `loose`).
- **Eingefroren heißt: wer es bewegt, muss es wieder auftauen.** Nur einfrieren,
  was sich wirklich nie rührt; Gelenke (Türblatt, Hebelgriff) bleiben lebendig.
  Unsichtbares hat eine stehende Weltmatrix — wer sie braucht, fragt
  `getWorldPosition`.
- **`matrixWorldAutoUpdate` hält den Lauf in three r185 nicht an** — er besucht
  trotzdem jedes Kind. Wirklich spart nur, nicht hinabzusteigen
  (`skipHiddenMatrices`, `skipFrozen`).
- **Die Messung im Menü** lügt (Foveation aus), **SwiftShader-Bildzeiten**
  sagen nichts über die Brille — nur Verhältnisse und Zählwerte tragen.
- **`BatchedMesh` ohne `WEBGL_multi_draw`** zerlegt three in einen Aufruf je
  Stück — schlechter als Instanzen. Darum entscheidet `App` beim Start
  (`allowMultiDraw`), und das Schild zeigt „MD", wenn es an ist. Alle
  Geometrien eines `BatchedMesh` müssen dieselben Spalten haben;
  `modelBatch.plainOf` macht sie gleich (Fließkomma, mit Index).
- **Jedes Teil einer Figur hat sein eigenes Knochenverzeichnis** — dieselben
  Knochen, andere Reihenfolge, und eine Bindepose, die je Teil um einen festen
  Versatz verschoben ist. Zusammenlegen heißt: ein gemeinsames Verzeichnis
  (`unionSkeleton`), die Knochennummern umrechnen und die Ecken jedes Teils um
  seinen Versatz in den gemeinsamen Raum bringen. Ohne den Versatz fallen die
  Arme ab.
- **three r185 prüft bei `BatchedMesh` ein Feld, das es nicht gibt** (`object.colorTexture`): Jedes Bündel galt in jedem Aufruf als geändert und lief durch `getProgram`. Gefunden mit einem Zähler in `setProgram` (Grund je `needsProgramChange`). Behoben in `core/threeFixes.ts`; beim nächsten three-Update prüfen, ob es dort behoben ist, und dann die Zeile entfernen.
- **Prettier auf Markdown** formatiert ganze Kapitel um (`spielelemente.md`,
  README) — nur `src/` formatieren, Doku von Hand.
