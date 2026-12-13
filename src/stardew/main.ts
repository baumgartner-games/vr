/**
 * **Stardew Valley als Diorama** (`stardew.html`) — die Seite für die Brille
 * und den Schreibtisch.
 *
 * Kein Video: Der SMAPI-Mod im laufenden Spiel (`native/stardew-vr-mod/`)
 * schickt Boden, Aufsteller und Figuren als Bilder mit Lage, und hier wird
 * daraus eine kleine Welt (`diorama.ts`). Zurück geht der Controller: linker
 * Stick läuft, Abzug benutzt das Werkzeug, A tut etwas, B öffnet das Menü.
 *
 * Gezeigt wird nicht nur der Ort der Figur, sondern auch die Außenorte rings
 * herum (Bushaltestelle, Wald, Stadt …) — eine zusammenhängende Landschaft.
 *
 * Zwei Ansichten:
 * - **Modelltisch** — die Landschaft als Tisch vor einem (1,2 m, 2 m oder
 *   3 m, linker Y-Knopf), an den Rändern abgeschnitten, die eigene Figur in
 *   der Mitte, bis man so weit herauszoomt, dass der Rand der Landschaft
 *   erreicht ist; rechter Stick dreht und zoomt, linken Stick drücken zeigt
 *   alles.
 * - **Kopfhöhe** — man steht selbst, wo die Figur steht (eine Kachel 0,8 m),
 *   und schaut sich um, bis zum Horizont im Dunst; rechter Stick dreht in
 *   45°-Schritten.
 *
 * Adresse des Mods: `?mod=http://<rechner>:8615`, sonst der Vite-Proxy `/sdv`
 * auf demselben Ursprung (`vite.config.ts`). Alles in
 * `docs/agents/stardew-vr.md`.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { emulateQuest, emulationRequested } from '../core/xrEmulator';
import { Diorama } from './diorama';
import { leseFiguren, tageslicht, type Eingabe, type Titel, type Zustand } from './protokoll';

const params = new URLSearchParams(location.search);
const basis = (params.get('mod') ?? `${location.origin}/sdv`).replace(/\/$/, '');
const sim = emulationRequested(location.search);

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const statusEl = $('status');
const canvas = $<HTMLCanvasElement>('scene');

// --- Bild ----------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight, false);
renderer.localClippingEnabled = true;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');

const scene = new THREE.Scene();
const HIMMEL = new THREE.Color(0x9fd4ff);
const NACHTHIMMEL = new THREE.Color(0x0b1430);
scene.background = HIMMEL.clone();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.02, 1500);
camera.position.set(0, 1.45, 0.35);
scene.add(camera);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.8, -0.65);
controls.update();

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

/** Der Fußboden des Zimmers, in dem der Tisch steht. */
const zimmer = new THREE.Mesh(
  new THREE.CircleGeometry(6, 48).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x5a6b4c }),
);
scene.add(zimmer);

/**
 * Die Tischgrößen: halbe Kantenlänge und Höhe. Der große Tisch füllt ein
 * Zimmer und steht etwas tiefer, damit man auch die hintere Kante sieht.
 */
const TISCHE = [
  { r: 0.6, y: 0.8, name: '1,2 m' },
  { r: 1.0, y: 0.75, name: '2 m' },
  { r: 1.5, y: 0.65, name: '3 m' },
] as const;
const tischWunsch = Number(params.get('tisch') ?? 1.2);
let tischStufe = Math.max(
  0,
  TISCHE.findIndex((t) => Math.abs(t.r * 2 - tischWunsch) < 0.3),
);
/** Mitte der Tischplatte; die vordere Kante steht 5 cm vor einem. */
const TISCH = new THREE.Vector3();
let tischRadius: number = TISCHE[tischStufe].r;

/** Der Tisch: eine Kante um den Ausschnitt, damit er nicht in der Luft hängt. */
const tisch = new THREE.Mesh(
  new THREE.BoxGeometry(1, 0.04, 1),
  new THREE.MeshBasicMaterial({ color: 0x6b4a2b }),
);
scene.add(tisch);
const tischBein = new THREE.Mesh(
  new THREE.CylinderGeometry(0.06, 0.1, 1, 16),
  new THREE.MeshBasicMaterial({ color: 0x4a321d }),
);
scene.add(tischBein);

/**
 * In Kopfhöhe: ein Boden bis zum Horizont unter der Landschaft, damit hinter
 * dem letzten Ort nicht der Himmel nach unten durchscheint; der Dunst
 * (`scene.fog`) lässt beides in der Ferne im Himmel verschwinden.
 */
const horizont = new THREE.Mesh(
  new THREE.CircleGeometry(1400, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x5a8a3c }),
);
horizont.position.y = -0.05;
horizont.renderOrder = -2;
scene.add(horizont);
const dunst = new THREE.Fog(0x9fd4ff, 60, 320);

const diorama = new Diorama(basis);
/** Dreht die Karte um den Mittelpunkt der Ansicht (Tisch oder Füße). */
const welt = new THREE.Group();
welt.add(diorama.karte);
scene.add(welt);

const tischSchnitt = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0)),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0)),
  new THREE.Plane(new THREE.Vector3(0, 0, 1)),
  new THREE.Plane(new THREE.Vector3(0, 0, -1)),
];

/** Tischgröße setzen: Platte, Bein, Schnittebenen, Blick am Schreibtisch. */
function setTisch(stufe: number): void {
  tischStufe = ((stufe % TISCHE.length) + TISCHE.length) % TISCHE.length;
  const t = TISCHE[tischStufe];
  tischRadius = t.r;
  TISCH.set(0, t.y, -(t.r + 0.05));
  tisch.scale.set(t.r * 2 + 0.06, 1, t.r * 2 + 0.06);
  tisch.position.set(TISCH.x, TISCH.y - 0.021, TISCH.z);
  tischBein.scale.set(1, TISCH.y - 0.04, 1);
  tischBein.position.set(TISCH.x, (TISCH.y - 0.04) / 2, TISCH.z);
  tischSchnitt[0].constant = -(TISCH.x - t.r);
  tischSchnitt[1].constant = TISCH.x + t.r;
  tischSchnitt[2].constant = -(TISCH.z - t.r);
  tischSchnitt[3].constant = TISCH.z + t.r;
  if (!renderer.xr.isPresenting && modus === 'tisch') {
    camera.position.set(0, TISCH.y + 0.65 + t.r * 0.5, 0.35 + t.r * 0.4);
    controls.target.copy(TISCH);
    controls.update();
  }
}

// --- Ansicht -------------------------------------------------------------------

type Modus = 'tisch' | 'kopf';
let modus: Modus = params.get('ansicht') === 'kopf' ? 'kopf' : 'tisch';
/** Meter je Kachel auf dem Tisch (rechter Stick zoomt). */
let tischMassstab = Number(params.get('zoom') ?? 0.04);
/** So weit darf man herauszoomen (m je Kachel): eine Landschaft von 600 Kacheln auf 1,2 m. */
const ZOOM_MIN = 0.002;
const ZOOM_MAX = 0.25;
const KOPF_MASSSTAB = 0.8;
let gier = 0;

function setModus(neu: Modus): void {
  modus = neu;
  diorama.ichVerstecken = modus === 'kopf';
  diorama.schnitt.length = 0;
  if (modus === 'tisch') diorama.schnitt.push(...tischSchnitt);
  tisch.visible = tischBein.visible = modus === 'tisch';
  zimmer.visible = modus === 'tisch';
  horizont.visible = modus === 'kopf';
  scene.fog = modus === 'kopf' ? dunst : null;
  if (!renderer.xr.isPresenting) {
    if (modus === 'tisch') {
      setTisch(tischStufe);
    } else {
      camera.position.set(0, 1.6, 2.2);
      controls.target.set(0, 1.0, 0);
    }
    controls.update();
  }
}
setTisch(tischStufe);
setModus(modus);

/** Den Tisch so weit herauszoomen, dass die ganze Landschaft draufpasst. */
function allesZeigen(): void {
  const box = diorama.umriss();
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector2());
  // Um 45° gedreht braucht die Landschaft mehr Platz: die Diagonale.
  const schraeg = Math.abs(Math.sin(2 * gier)) > 0.1;
  const spanne = schraeg ? Math.hypot(size.x, size.y) : Math.max(size.x, size.y);
  tischMassstab = Math.max(ZOOM_MIN, (tischRadius * 2) / spanne);
}

/**
 * Wo die eigene Figur gezeigt wird — in Seitenkoordinaten (Kacheln), weich
 * hinter dem Mod her (20 Bilder/s → 72/90 Hz).
 */
const ich = new THREE.Vector2(NaN, NaN);
const ichZiel = new THREE.Vector2(NaN, NaN);
/** Die Mitte des Tischs in Seitenkoordinaten: die Figur, bis der Rand der Landschaft kommt. */
const mitte = new THREE.Vector2();

/** `wert` so verschieben, dass ±`halb` in [min, max] liegt — oder die Mitte, wenn das nicht geht. */
function klemme(wert: number, halb: number, min: number, max: number): number {
  if (max - min <= 2 * halb) return (min + max) / 2;
  return Math.min(max - halb, Math.max(min + halb, wert));
}

function platziere(dt: number): void {
  if (Number.isNaN(ichZiel.x)) return;
  if (Number.isNaN(ich.x) || ich.distanceTo(ichZiel) > 3) ich.copy(ichZiel);
  else ich.lerp(ichZiel, 1 - Math.exp(-dt * 18));
  const s = modus === 'tisch' ? tischMassstab : KOPF_MASSSTAB;
  mitte.copy(ich);
  if (modus === 'tisch') {
    // Herausgezoomt rückt die Mitte von der Figur weg, damit der Tisch voll bleibt.
    const box = diorama.umriss();
    const halb = tischRadius / s;
    if (!box.isEmpty()) {
      mitte.x = klemme(ich.x, halb, box.min.x, box.max.x);
      mitte.y = klemme(ich.y, halb, box.min.y, box.max.y);
    }
  }
  diorama.karte.scale.setScalar(s);
  diorama.karte.position.set(-mitte.x * s, 0, -mitte.y * s);
  welt.rotation.y = gier;
  if (modus === 'tisch') welt.position.copy(TISCH);
  else welt.position.set(0, 0, 0);
}

// --- Verbindung ----------------------------------------------------------------

let ws: WebSocket | null = null;
let zustand: Zustand | null = null;
let nachrichten = 0;

function verbinde(): void {
  const url = basis.replace(/^http/, 'ws') + '/ws';
  ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => (statusEl.textContent = 'Mit dem Spiel verbunden.');
  ws.onclose = () => {
    statusEl.textContent = `Kein Spiel unter ${url} — läuft Stardew mit dem Mod?`;
    ws = null;
    setTimeout(verbinde, 2000);
  };
  ws.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
    nachrichten++;
    if (typeof e.data === 'string') {
      const titel = JSON.parse(e.data) as Titel;
      if (titel.t === 'titel')
        statusEl.textContent = 'Das Spiel steht im Titelbild — Spielstand laden.';
      return;
    }
    const msg = leseFiguren(e.data);
    if (!msg) return;
    if (msg.kopf.t === 'fern') {
      void diorama.fernSetzen(msg.kopf, msg.png);
      return;
    }
    const kopf = msg.kopf;
    zustand = kopf;
    const ichFigur = kopf.figuren.find((f) => f.ich);
    // Die Figur in Seitenkoordinaten: Ecke ihres Orts plus Lage darin. Ist
    // der Ort (noch) nicht gelegt — durch eine Tür —, wartet sie auf die Lage.
    const ecke = ichFigur ? diorama.lage(ichFigur.o ?? kopf.ort) : null;
    if (ichFigur && ecke) ichZiel.set(ecke.x + ichFigur.x, ecke.y + ichFigur.y);
    void diorama.aktualisiere(kopf.kv);
    void diorama.figurenSetzen(kopf, msg.png);
    const draussen = diorama.aktuell?.orte.find((o) => o.name === kopf.ort)?.draussen ?? true;
    const licht = tageslicht(kopf.zeit, draussen);
    diorama.setLicht(licht);
    (horizont.material as THREE.MeshBasicMaterial).color.setHex(0x5a8a3c).multiplyScalar(licht);
    // Der Himmel wird mit dunkel — sonst steht die Nacht unter einem Mittagshimmel.
    (scene.background as THREE.Color).copy(HIMMEL).lerp(NACHTHIMMEL, (1 - licht) / 0.6);
    dunst.color.copy(scene.background as THREE.Color);
  };
}
verbinde();

// --- Eingabe -------------------------------------------------------------------

const tasten = new Set<string>();
addEventListener('keydown', (e) => {
  tasten.add(e.code);
  if (e.code === 'KeyM') setModus(modus === 'tisch' ? 'kopf' : 'tisch');
  if (e.code === 'KeyT') setTisch(tischStufe + 1);
  if (e.code === 'KeyG') allesZeigen();
});
addEventListener('keyup', (e) => tasten.delete(e.code));

interface Pad {
  stick: [number, number];
  abzug: boolean;
  griff: boolean;
  /** Stick gedrückt. */
  klick: boolean;
  a: boolean;
  b: boolean;
}
const leer = (): Pad => ({
  stick: [0, 0],
  abzug: false,
  griff: false,
  klick: false,
  a: false,
  b: false,
});

function pads(frame: XRFrame | undefined): { links: Pad; rechts: Pad } {
  const out = { links: leer(), rechts: leer() };
  if (!frame) return out;
  for (const source of frame.session.inputSources) {
    const gp = source.gamepad;
    if (!gp || (source.handedness !== 'left' && source.handedness !== 'right')) continue;
    const pad = source.handedness === 'left' ? out.links : out.rechts;
    pad.stick = [gp.axes[2] ?? 0, gp.axes[3] ?? 0];
    pad.abzug = (gp.buttons[0]?.value ?? 0) > 0.5;
    pad.griff = (gp.buttons[1]?.value ?? 0) > 0.5;
    pad.klick = !!gp.buttons[3]?.pressed;
    pad.a = !!gp.buttons[4]?.pressed;
    pad.b = !!gp.buttons[5]?.pressed;
  }
  return out;
}

const vorne = new THREE.Vector3();
const rechtsV = new THREE.Vector3();
let gesendet = '';
let zuletztGesendet = 0;
let drehSperre = false;
let modusSperre = false;
let tischSperre = false;
let allesSperre = false;
/** Für Skripte (CDP, Playwright): ein Stick, der wie der linke wirkt. */
const fern = { stick: [0, 0] as [number, number], werkzeug: false, aktion: false };

function eingabe(dt: number, frame: XRFrame | undefined): void {
  const { links, rechts } = pads(frame);
  let sx = links.stick[0] + fern.stick[0];
  let sy = links.stick[1] + fern.stick[1];
  if (tasten.has('KeyW') || tasten.has('ArrowUp')) sy -= 1;
  if (tasten.has('KeyS') || tasten.has('ArrowDown')) sy += 1;
  if (tasten.has('KeyA') || tasten.has('ArrowLeft')) sx -= 1;
  if (tasten.has('KeyD') || tasten.has('ArrowRight')) sx += 1;

  // Der Stick zeigt, wohin der Kopf schaut — in Kartenrichtung umgerechnet.
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  cam.getWorldDirection(vorne);
  vorne.y = 0;
  if (vorne.lengthSq() < 1e-6) vorne.set(0, 0, -1);
  vorne.normalize();
  rechtsV.set(-vorne.z, 0, vorne.x);
  const d = rechtsV.multiplyScalar(sx).addScaledVector(vorne, -sy);
  d.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -gier);
  const len = Math.min(1, Math.hypot(d.x, d.z));
  const lx = len > 0.25 ? d.x / Math.hypot(d.x, d.z) : 0;
  const ly = len > 0.25 ? d.z / Math.hypot(d.x, d.z) : 0;

  // Rechter Stick: drehen; auf dem Tisch hoch/runter zoomen.
  const [rx, ry] = rechts.stick;
  if (Math.abs(rx) > 0.7 && !drehSperre) {
    gier += (rx > 0 ? -1 : 1) * (Math.PI / 4);
    drehSperre = true;
  } else if (Math.abs(rx) < 0.3) drehSperre = false;
  let zoom = Math.abs(ry) > 0.2 ? ry : 0;
  if (tasten.has('Equal') || tasten.has('NumpadAdd')) zoom = -1;
  if (tasten.has('Minus') || tasten.has('NumpadSubtract')) zoom = 1;
  if (modus === 'tisch' && zoom !== 0) {
    tischMassstab = Math.min(
      ZOOM_MAX,
      Math.max(ZOOM_MIN, tischMassstab * Math.exp(-zoom * dt * 1.5)),
    );
  }
  if (links.a && !modusSperre) setModus(modus === 'tisch' ? 'kopf' : 'tisch');
  modusSperre = links.a;
  // Linker Y: Tischgröße; linken Stick drücken: die ganze Landschaft auf den Tisch.
  if (links.b && !tischSperre && modus === 'tisch') setTisch(tischStufe + 1);
  tischSperre = links.b;
  if (links.klick && !allesSperre && modus === 'tisch') allesZeigen();
  allesSperre = links.klick;

  const msg: Eingabe = {
    t: 'eingabe',
    x: Math.round(lx * 100) / 100,
    y: Math.round(ly * 100) / 100,
    werkzeug: rechts.abzug || tasten.has('Space') || fern.werkzeug,
    aktion: rechts.a || links.abzug || tasten.has('KeyF') || fern.aktion,
    menue: rechts.b || tasten.has('KeyE') || tasten.has('Escape'),
    links: links.griff || tasten.has('KeyQ'),
    rechts: rechts.griff || tasten.has('KeyR'),
  };
  const text = JSON.stringify(msg);
  const jetzt = performance.now();
  // Bei Änderung sofort, sonst alle 200 ms (der Mod lässt nach 500 ms los).
  if (ws?.readyState === WebSocket.OPEN && (text !== gesendet || jetzt - zuletztGesendet > 200)) {
    ws.send(text);
    gesendet = text;
    zuletztGesendet = jetzt;
  }
}

// --- Anzeige in der Brille -----------------------------------------------------

const hudCanvas = document.createElement('canvas');
hudCanvas.width = 512;
hudCanvas.height = 128;
const hudTextur = new THREE.CanvasTexture(hudCanvas);
hudTextur.colorSpace = THREE.SRGBColorSpace;
const hud = new THREE.Mesh(
  new THREE.PlaneGeometry(0.32, 0.08),
  new THREE.MeshBasicMaterial({ map: hudTextur, transparent: true, depthTest: false }),
);
hud.position.set(0, -0.28, -0.7);
hud.rotation.x = -0.4;
hud.renderOrder = 10;
hud.visible = false;
camera.add(hud);
let hudText = '';

function uhr(zeit: number): string {
  const h = Math.floor(zeit / 100) % 24;
  return `${h}:${String(zeit % 100).padStart(2, '0')}`;
}

function zeigeHud(fps: number): void {
  const z = zustand;
  const zeilen = z
    ? [
        `${z.ort} · Tag ${z.tag} ${z.saison} · ${uhr(z.zeit)} · ${fps} fps`,
        `${z.werkzeug ?? '–'}${z.menue ? ` · Menü im Spiel: ${z.menue}` : ''} · ${modus === 'tisch' ? `Tisch ${TISCHE[tischStufe].name}` : 'Kopfhöhe'}`,
      ]
    : [statusEl.textContent ?? '', ''];
  const text = zeilen.join('\n');
  statusEl.dataset['hud'] = text;
  if (text === hudText) return;
  hudText = text;
  const ctx = hudCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(20,16,10,0.7)';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '26px system-ui, sans-serif';
  zeilen.forEach((line, i) => ctx.fillText(line, 14, 46 + i * 44));
  hudTextur.needsUpdate = true;
}

// --- Schleife ------------------------------------------------------------------

const uhrwerk = new THREE.Timer();
let bilder = 0;
let fps = 0;
let fpsZeit = performance.now();
const blick = new THREE.Vector3();

renderer.setAnimationLoop((_t, frame) => {
  uhrwerk.update();
  const dt = Math.min(0.1, uhrwerk.getDelta());
  eingabe(dt, frame);
  platziere(dt);
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  cam.getWorldPosition(blick);
  diorama.dreheFiguren(blick);
  bilder++;
  const jetzt = performance.now();
  if (jetzt - fpsZeit > 1000) {
    fps = Math.round((bilder * 1000) / (jetzt - fpsZeit));
    bilder = 0;
    fpsZeit = jetzt;
    zeigeHud(fps);
  }
  renderer.render(scene, camera);
});

// --- Knöpfe --------------------------------------------------------------------

async function enterVR(): Promise<void> {
  if (!navigator.xr) {
    statusEl.textContent = 'WebXR fehlt in diesem Browser.';
    return;
  }
  const session = await navigator.xr.requestSession('immersive-vr', {
    optionalFeatures: ['local-floor'],
  });
  await renderer.xr.setSession(session);
  // Die Quest fängt mit 72 Hz an; 90 Hz, wenn sie es kann (`?hz=72` zum Vergleich).
  const hz = Number(params.get('hz') ?? 90);
  if (session.supportedFrameRates?.includes(hz)) {
    await session.updateTargetFrameRate?.(hz).catch(() => undefined);
  }
  hud.visible = true;
  session.addEventListener('end', () => {
    hud.visible = false;
    setModus(modus);
  });
}

$('vr').onclick = () => void enterVR();
$('ansicht').onclick = () => setModus(modus === 'tisch' ? 'kopf' : 'tisch');
$('tisch').onclick = () => setTisch(tischStufe + 1);
$('alles').onclick = () => allesZeigen();

(globalThis as { bgvrStardew?: unknown }).bgvrStardew = {
  enterVR,
  setModus,
  fern,
  get zustand() {
    return zustand;
  },
  /** Zum Nachsehen: die Netze der Karte. */
  diorama,
  get ms() {
    return zustand?.ms;
  },
  get fps() {
    return fps;
  },
  get nachrichten() {
    return nachrichten;
  },
  get version() {
    return diorama.version;
  },
  zoom(s: number) {
    tischMassstab = s;
  },
  setTisch,
  allesZeigen,
  /** Ansicht drehen (Grad), wie der rechte Stick in 45°-Schritten. */
  setGier(grad: number) {
    gier = (grad * Math.PI) / 180;
  },
  /** Kamera am Schreibtisch: Lage und Blickziel. */
  kamera([x, y, z, tx, ty, tz]: number[]) {
    camera.position.set(x, y, z);
    controls.target.set(tx, ty, tz);
    controls.update();
  },
  /** Orte, Aufsteller und Texturspeicher (MB) der Landschaft. */
  get statistik() {
    return diorama.statistik();
  },
  get massstab() {
    return tischMassstab;
  },
  /** Wo die eigene Figur gezeigt wird (Seitenkoordinaten, Kacheln) — springt beim Ortswechsel nicht. */
  get ich() {
    return { x: ich.x, y: ich.y };
  },
  /** Bildrate der XR-Sitzung (Hz) und welche die Brille anbietet. */
  get xr() {
    const s = renderer.xr.getSession();
    return s ? { hz: s.frameRate, angeboten: s.supportedFrameRates } : null;
  },
};

if (sim) void emulateQuest();
