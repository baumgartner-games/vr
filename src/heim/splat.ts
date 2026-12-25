/**
 * Gescannte Räume ansehen (`/splat` am Mac-Server): durchlaufen am Rechner, Handy oder in der Brille (WebXR).
 * Was es gibt, steht in `Zuhause-Daten/splats/<name>.json`, gerechnet hat es `tools/heim/splat.py`.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';

interface Szene {
  titel: string;
  /** Splats in Metern, y oben. */
  teile: string[];
  orte: { name: string; ort: [number, number, number]; gier: number }[];
  /** Vergleichsmodell im selben Maß, falls es eins gibt. */
  modell?: string;
}
const P = new URLSearchParams(location.hash.slice(1)),
  k = P.get('k') ?? '',
  $ = (id: string): HTMLElement => document.getElementById(id)!,
  hole = (n: string): string => `/splat/${encodeURIComponent(n)}?k=${k}`;

/** Die Quest schafft keine halbe Million Splats für zwei Augen. Dort zählt Flüssigkeit vor Schärfe. */
const quest = /OculusBrowser/.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }),
  szene = new THREE.Scene(),
  kamera = new THREE.PerspectiveCamera(70, 1, 0.05, 100),
  ich = new THREE.Group();
renderer.setPixelRatio(quest ? 0.75 : Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
if (quest) {
  renderer.xr.setFramebufferScaleFactor(0.7);
  renderer.xr.setFoveation(1);
}
const spark = new SparkRenderer({
  renderer,
  onDirty: () => (neu = performance.now()),
  ...(quest ? { lodSplatCount: 200_000, maxStdDev: Math.sqrt(5), minAlpha: 3 / 255 } : {}),
});
/** Zuletzt hat sich etwas geändert: Als Fenster wird nur dann gemalt, sonst ruckelt in der Brille alles mit. */
let neu = 0,
  letzte = '';
document.body.prepend(renderer.domElement);
szene.background = new THREE.Color('#10151e');
ich.add(kamera);
szene.add(ich, spark, new THREE.HemisphereLight('#ffffff', '#b8b0a4', 2.6));
let gier = 0,
  nick = 0,
  augen = 1.55,
  boden = 0;
const tasten = new Set<string>(),
  splats: SplatMesh[] = [];
let modell: THREE.Object3D | null = null;

function groesse(): void {
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight);
  kamera.aspect = innerWidth / innerHeight;
  kamera.updateProjectionMatrix();
}
addEventListener('resize', groesse);
groesse();
function knopf(text: string, tu: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => tu(b);
  $('leiste').append(b);
  return b;
}
function stelle(o: Szene['orte'][number]): void {
  [ich.position.x, boden, ich.position.z] = o.ort;
  gier = o.gier;
  nick = 0;
}

addEventListener('keydown', (e) => tasten.add(e.code));
addEventListener('keyup', (e) => tasten.delete(e.code));
addEventListener('blur', () => tasten.clear());
// Ein Finger oder die Maus dreht, zwei Finger gehen.
const finger = new Map<number, [number, number]>();
renderer.domElement.addEventListener('pointerdown', (e) => {
  finger.set(e.pointerId, [e.clientX, e.clientY]);
  renderer.domElement.setPointerCapture(e.pointerId);
});
for (const t of ['pointerup', 'pointercancel'] as const)
  renderer.domElement.addEventListener(t, (e) => finger.delete(e.pointerId));
renderer.domElement.addEventListener('pointermove', (e) => {
  const f = finger.get(e.pointerId);
  if (!f) return;
  const dx = e.clientX - f[0],
    dy = e.clientY - f[1];
  finger.set(e.pointerId, [e.clientX, e.clientY]);
  if (finger.size > 1) gehe(-dx * 0.006, -dy * 0.006);
  else {
    gier += dx * 0.004;
    nick = THREE.MathUtils.clamp(nick + dy * 0.004, -1.4, 1.4);
  }
});
renderer.domElement.addEventListener('wheel', (e) => gehe(0, e.deltaY * 0.002), { passive: true });
function gehe(rechts: number, zurueck: number, g = gier): void {
  ich.position.x += Math.cos(g) * rechts + Math.sin(g) * zurueck;
  ich.position.z += -Math.sin(g) * rechts + Math.cos(g) * zurueck;
}

let gedreht = false;
function brille(dt: number): void {
  const b = new THREE.Euler().setFromQuaternion(kamera.quaternion, 'YXZ').y + gier;
  for (const q of renderer.xr.getSession()?.inputSources ?? []) {
    const a = q.gamepad?.axes;
    if (!a || a.length < 4) continue;
    if (q.handedness === 'left') gehe(a[2]! * 1.6 * dt, a[3]! * 1.6 * dt, b);
    else {
      if (Math.abs(a[2]!) > 0.7 && !gedreht) gier -= (Math.sign(a[2]!) * Math.PI) / 6;
      gedreht = Math.abs(a[2]!) > 0.4;
    }
  }
}
const uhr = new THREE.Timer();
renderer.setAnimationLoop((t) => {
  uhr.update(t);
  const dt = Math.min(0.1, uhr.getDelta()),
    an = (...c: string[]): number => (c.some((x) => tasten.has(x)) ? 1 : 0),
    v = 1.8 * dt;
  if (renderer.xr.isPresenting) brille(dt);
  else {
    gehe(
      (an('KeyD', 'ArrowRight') - an('KeyA', 'ArrowLeft')) * v,
      (an('KeyS', 'ArrowDown') - an('KeyW', 'ArrowUp')) * v,
    );
    kamera.position.set(0, augen, 0);
    kamera.rotation.set(nick, 0, 0);
  }
  ich.position.y = boden;
  ich.rotation.y = gier;
  if (renderer.xr.isPresenting) passeAn(dt);
  else {
    const jetzt = [
      ich.position.x,
      ich.position.z,
      boden,
      augen,
      gier,
      nick,
      innerWidth,
      innerHeight,
    ].join();
    if (jetzt !== letzte) neu = performance.now();
    letzte = jetzt;
    if (performance.now() - neu > 600) return;
  }
  renderer.render(szene, kamera);
});

/** Zu langsam: weniger Splats, bis es flüssig ist. */
let bilder = 0,
  zeit = 0;
function passeAn(dt: number): void {
  bilder++;
  zeit += dt;
  if (zeit < 1.5) return;
  if (bilder / zeit < 60 && quest)
    spark.lodSplatCount = Math.max(50_000, (spark.lodSplatCount ?? 200_000) * 0.8);
  bilder = zeit = 0;
}

/** Video vom Handy: hochladen, der Mac rechnet, danach steht der Raum hier in der Liste. */
function hochladen(): void {
  const f = document.createElement('input');
  f.type = 'file';
  f.accept = 'video/*';
  f.onchange = () => {
    const v = f.files?.[0];
    if (!v) return;
    const x = new XMLHttpRequest();
    x.upload.onprogress = (e) =>
      ($('text').textContent = `Lädt hoch, ${Math.round((100 * e.loaded) / e.total)} %`);
    x.onload = () =>
      ($('text').textContent =
        x.status === 200
          ? 'Der Mac rechnet jetzt, bei einer ganzen Etage rund eine Stunde. Danach ist der Raum hier in der Liste.'
          : 'Das Hochladen hat nicht geklappt.');
    x.onerror = () => ($('text').textContent = 'Das Hochladen hat nicht geklappt.');
    x.open('POST', hole('video'));
    x.send(v);
  };
  f.click();
}

async function start(): Promise<void> {
  knopf('Video hochladen', hochladen);
  const namen = (await (await fetch(hole('liste'))).json()) as { name: string; titel: string }[],
    name = P.get('n') ?? namen[0]?.name;
  if (!name) {
    $('text').textContent = 'Es gibt noch keinen fertigen Raum.';
    return;
  }
  const s = (await (await fetch(hole(`${name}.json`))).json()) as Szene;
  stelle(s.orte[0]!);
  for (const [i, t] of s.teile.entries()) {
    $('text').textContent = `Lädt ${i + 1} von ${s.teile.length} …`;
    const m = new SplatMesh({ url: hole(t), lod: quest });
    await m.initialized;
    splats.push(m);
    szene.add(m);
    neu = performance.now();
  }
  $('text').textContent = s.titel;
  for (const o of s.orte) knopf(o.name, () => stelle(o));
  if (s.modell)
    knopf('Hausmodell', (b) => {
      const an = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(an));
      void zeigeModell(s.modell!, an);
    });
  for (const n of namen)
    if (n.name !== name)
      knopf(n.titel, () => {
        P.set('n', n.name);
        location.hash = P.toString();
        location.reload();
      });
  if (await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false))
    knopf('In die Brille', () => {
      void navigator
        .xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] })
        .then((x) => renderer.xr.setSession(x));
    });
}
async function zeigeModell(datei: string, an: boolean): Promise<void> {
  if (an && !modell) {
    $('text').textContent = 'Lädt das Hausmodell …';
    modell = (await new GLTFLoader().loadAsync(hole(datei))).scene;
    szene.add(modell);
    $('text').textContent = '';
  }
  if (modell) modell.visible = an;
  for (const m of splats) m.visible = !an;
  neu = performance.now();
}
start().catch((e: unknown) => ($('text').textContent = `Das hat nicht geklappt: ${String(e)}`));
// Für Bildvergleiche: Kamera frei setzen.
Object.assign(window, {
  splat: {
    THREE,
    kamera,
    renderer,
    szene,
    splats,
    spark,
    stelle: (o: Szene['orte'][number], h = 1.55) => {
      augen = h;
      stelle(o);
    },
  },
});
