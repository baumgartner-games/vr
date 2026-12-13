/**
 * **Stardew Valley als Diorama** (`stardew.html`) — die Seite für die Brille
 * und den Schreibtisch.
 *
 * Kein Video: Der SMAPI-Mod im laufenden Spiel (`native/stardew-vr-mod/`)
 * schickt Boden, Aufsteller und Figuren als Bilder mit Lage, und hier wird
 * daraus eine kleine Welt (`diorama.ts`). Zurück geht der Controller: linker
 * Stick läuft, Abzug benutzt das Werkzeug, A tut etwas, B öffnet das Menü.
 *
 * Zwei Ansichten:
 * - **Modelltisch** — die Karte als Tisch vor einem, an den Rändern
 *   abgeschnitten, die eigene Figur immer in der Mitte; rechter Stick dreht
 *   und zoomt.
 * - **Kopfhöhe** — man steht selbst, wo die Figur steht (eine Kachel 0,8 m),
 *   und schaut sich um; rechter Stick dreht in 45°-Schritten.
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
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.02, 400);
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

/** Der Tisch: eine Kante um den Ausschnitt, damit er nicht in der Luft hängt. */
const TISCH = new THREE.Vector3(0, 0.8, -0.65);
const TISCH_RADIUS = 0.6;
const tisch = new THREE.Mesh(
  new THREE.BoxGeometry(TISCH_RADIUS * 2 + 0.06, 0.04, TISCH_RADIUS * 2 + 0.06),
  new THREE.MeshBasicMaterial({ color: 0x6b4a2b }),
);
tisch.position.set(TISCH.x, TISCH.y - 0.021, TISCH.z);
scene.add(tisch);
const tischBein = new THREE.Mesh(
  new THREE.CylinderGeometry(0.06, 0.1, TISCH.y - 0.04, 16),
  new THREE.MeshBasicMaterial({ color: 0x4a321d }),
);
tischBein.position.set(TISCH.x, (TISCH.y - 0.04) / 2, TISCH.z);
scene.add(tischBein);

const diorama = new Diorama(basis);
/** Dreht die Karte um den Mittelpunkt der Ansicht (Tisch oder Füße). */
const welt = new THREE.Group();
welt.add(diorama.karte);
scene.add(welt);

const tischSchnitt = [
  new THREE.Plane(new THREE.Vector3(1, 0, 0), -(TISCH.x - TISCH_RADIUS)),
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), TISCH.x + TISCH_RADIUS),
  new THREE.Plane(new THREE.Vector3(0, 0, 1), -(TISCH.z - TISCH_RADIUS)),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), TISCH.z + TISCH_RADIUS),
];

// --- Ansicht -------------------------------------------------------------------

type Modus = 'tisch' | 'kopf';
let modus: Modus = params.get('ansicht') === 'kopf' ? 'kopf' : 'tisch';
/** Meter je Kachel auf dem Tisch (rechter Stick zoomt). */
let tischMassstab = Number(params.get('zoom') ?? 0.04);
const KOPF_MASSSTAB = 0.8;
let gier = 0;

function setModus(neu: Modus): void {
  modus = neu;
  diorama.ichVerstecken = modus === 'kopf';
  diorama.schnitt.length = 0;
  if (modus === 'tisch') diorama.schnitt.push(...tischSchnitt);
  tisch.visible = tischBein.visible = modus === 'tisch';
  zimmer.visible = modus === 'tisch';
  if (!renderer.xr.isPresenting) {
    if (modus === 'tisch') {
      camera.position.set(0, 1.45, 0.35);
      controls.target.copy(TISCH);
    } else {
      camera.position.set(0, 1.6, 2.2);
      controls.target.set(0, 1.0, 0);
    }
    controls.update();
  }
}
setModus(modus);

/** Wo die eigene Figur gezeigt wird — weich hinter dem Mod her (20 Bilder/s → 72/90 Hz). */
const ich = new THREE.Vector2(NaN, NaN);
const ichZiel = new THREE.Vector2(NaN, NaN);

function platziere(dt: number): void {
  if (Number.isNaN(ichZiel.x)) return;
  if (Number.isNaN(ich.x) || ich.distanceTo(ichZiel) > 3) ich.copy(ichZiel);
  else ich.lerp(ichZiel, 1 - Math.exp(-dt * 18));
  const s = modus === 'tisch' ? tischMassstab : KOPF_MASSSTAB;
  diorama.karte.scale.setScalar(s);
  diorama.karte.position.set(-ich.x * s, 0, -ich.y * s);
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
    zustand = msg.kopf;
    const ichFigur = msg.kopf.figuren.find((f) => f.ich);
    if (ichFigur) ichZiel.set(ichFigur.x, ichFigur.y);
    void diorama.aktualisiere(msg.kopf.kv);
    void diorama.figurenSetzen(msg.kopf, msg.png);
    const licht = tageslicht(msg.kopf.zeit, diorama.aktuell?.draussen ?? true);
    diorama.setLicht(licht);
    // Der Himmel wird mit dunkel — sonst steht die Nacht unter einem Mittagshimmel.
    (scene.background as THREE.Color).copy(HIMMEL).lerp(NACHTHIMMEL, (1 - licht) / 0.6);
  };
}
verbinde();

// --- Eingabe -------------------------------------------------------------------

const tasten = new Set<string>();
addEventListener('keydown', (e) => {
  tasten.add(e.code);
  if (e.code === 'KeyM') setModus(modus === 'tisch' ? 'kopf' : 'tisch');
});
addEventListener('keyup', (e) => tasten.delete(e.code));

interface Pad {
  stick: [number, number];
  abzug: boolean;
  griff: boolean;
  a: boolean;
  b: boolean;
}
const leer = (): Pad => ({ stick: [0, 0], abzug: false, griff: false, a: false, b: false });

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
  if (modus === 'tisch' && Math.abs(ry) > 0.2) {
    tischMassstab = Math.min(0.25, Math.max(0.012, tischMassstab * Math.exp(-ry * dt * 1.5)));
  }
  if (links.a && !modusSperre) setModus(modus === 'tisch' ? 'kopf' : 'tisch');
  modusSperre = links.a;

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
        `${z.werkzeug ?? '–'}${z.menue ? ` · Menü im Spiel: ${z.menue}` : ''} · ${modus === 'tisch' ? 'Modelltisch' : 'Kopfhöhe'}`,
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
  hud.visible = true;
  session.addEventListener('end', () => {
    hud.visible = false;
    setModus(modus);
  });
}

$('vr').onclick = () => void enterVR();
$('ansicht').onclick = () => setModus(modus === 'tisch' ? 'kopf' : 'tisch');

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
};

if (sim) void emulateQuest();
