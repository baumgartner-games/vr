/** Die Browser-Bühne für `kern.ts`: three.js + WebXR, dazu Maus und Tasten ohne Brille. */
import * as THREE from 'three';
import { emulateQuest, emulationRequested } from '../core/xrEmulator';
import { fotoBuehne } from './fotoWeb';
import { HANDDATEN } from './haende';
import { EINGABE, HAENDE, Kern, type Bemalung, type Buehne } from './kern';

const params = new URLSearchParams(location.search);
const schluessel = new URLSearchParams(location.hash.slice(1)).get('k');
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const knopf = document.getElementById('vr') as HTMLButtonElement;
const status = document.getElementById('status') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
/** Nur im Heimserver da (`tools/heim/melder.js`): letzte Schritte merken und Fehler an den Mac schicken. */
const melder = (
  window as {
    melder?: { schritt(t: string, stufe?: boolean): void; melde(t: string): void; hart: boolean };
  }
).melder;
const handy = matchMedia('(pointer: coarse)').matches && !/OculusBrowser/.test(navigator.userAgent),
  sparsam = handy || Boolean(melder?.hart);
renderer.setPixelRatio(Math.min(sparsam ? 1.5 : 2, devicePixelRatio));
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
const scene = new THREE.Scene();
const HIMMEL = new THREE.Color(0xbfd9ea);
scene.background = HIMMEL;
const camera = new THREE.PerspectiveCamera(70, 1, 0.03, 80);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
const groesse = (): void => {
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', groesse);
groesse();

// Dasselbe Licht wie im Shader der App (`main.cpp`): Himmel, Sonne, Farbe je Ecke.
const stoff = (tiefe: boolean, textur?: THREE.Texture): THREE.ShaderMaterial => {
  const m = new THREE.ShaderMaterial({
    uniforms: { ton: { value: new THREE.Vector4(1, 1, 1, 1) }, bild: { value: textur ?? null } },
    vertexShader: textur
      ? 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
      : 'attribute vec3 farbe;varying vec3 c;void main(){vec3 n=normalize(mat3(modelMatrix)*normal);float l=.74+.1*n.y+.22*max(0.,dot(n,normalize(vec3(.45,.75,.5))));c=farbe*l;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: textur
      ? 'uniform sampler2D bild;uniform vec4 ton;varying vec2 u;void main(){gl_FragColor=texture2D(bild,u)*ton.a;}'
      : 'uniform vec4 ton;varying vec3 c;void main(){gl_FragColor=vec4(c*ton.rgb,1.)*ton.a;}',
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  m.depthWrite = tiefe;
  return m;
};

const netze = new Map<number, THREE.BufferGeometry>();
const dinge = new Map<number, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>();
function haenge(id: number, m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>): void {
  m.matrixAutoUpdate = false;
  m.frustumCulled = false;
  dinge.set(id, m);
  scene.add(m);
}
function male(w: Bemalung): HTMLCanvasElement {
  const c = document.createElement('canvas'),
    x = c.getContext('2d')!;
  c.width = w.px;
  c.height = w.py;
  x.fillStyle = w.grund;
  x.beginPath();
  x.roundRect(0, 0, w.px, w.py, 22);
  x.fill();
  for (const k of w.k ?? []) {
    x.fillStyle = k.f;
    x.beginPath();
    x.roundRect(k.x, k.y, k.b, k.h, 12);
    x.fill();
  }
  for (const z of w.z) {
    x.fillStyle = z.f;
    x.font = `${z.dick ? 'bold ' : ''}${z.s}px system-ui, sans-serif`;
    x.fillText(z.t, z.x, z.y);
  }
  return c;
}

let leitung: WebSocket | null = null;
let adresse = '';
let kamera: MediaStream | null = null;
const hoerer = new AudioContext();
const foto3 = fotoBuehne(
  renderer,
  scene,
  (n) => `/foto/${n}.web.raum?k=${schluessel ?? ''}`,
  (k) => {
    kern.fotoDa(k);
    melder?.schritt('Wohnung da', true);
  },
  (t) => {
    status.textContent = t;
    // Beim Laden kommt jedes Prozent: Für die Spur reicht jedes zehnte Bild.
    if (t && !/[1-9] %$/.test(t)) melder?.schritt(t, true);
    if (t.startsWith('Die Wohnung lädt nicht')) melder?.melde(t);
  },
  melder?.hart ? [1024, 512] : sparsam ? [2048, 1024] : undefined,
);
const buehne: Buehne = {
  ...foto3,
  netz(id, v, i) {
    const g = new THREE.BufferGeometry(),
      b = new THREE.InterleavedBuffer(v, 9);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(b, 3, 3));
    g.setAttribute('farbe', new THREE.InterleavedBufferAttribute(b, 3, 6));
    g.setIndex(new THREE.BufferAttribute(i, 1));
    netze.set(id, g);
  },
  knoten(id, netz) {
    haenge(id, new THREE.Mesh(netze.get(netz)!, stoff(true)));
  },
  schild(id, b, h, bemalung) {
    const t = new THREE.CanvasTexture(male(JSON.parse(bemalung) as Bemalung));
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    t.premultiplyAlpha = true;
    const alt = dinge.get(id);
    if (alt) {
      (alt.material.uniforms['bild']!.value as THREE.Texture).dispose();
      alt.material.uniforms['bild']!.value = t;
      alt.geometry.dispose();
      alt.geometry = new THREE.PlaneGeometry(b, h);
      return;
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b, h) as THREE.BufferGeometry, stoff(true, t));
    m.renderOrder = 3;
    haenge(id, m);
  },
  matrix(id, m) {
    const o = dinge.get(id);
    if (o) {
      o.matrix.fromArray(m);
      o.matrixWorldNeedsUpdate = true;
    }
  },
  farbe(id, r, g, b, a) {
    const o = dinge.get(id);
    if (!o) return;
    o.visible = a !== 0;
    (o.material.uniforms['ton']!.value as THREE.Vector4).set(r, g, b, Math.abs(a));
    o.material.colorWrite = a > 0;
    o.material.depthWrite = a < 0 || a >= 1;
    if (o.renderOrder < 3) o.renderOrder = a < 0 ? -1 : a < 1 ? 2 : 0;
  },
  weg(id) {
    const o = dinge.get(id);
    if (o) {
      scene.remove(o);
      o.material.dispose();
      dinge.delete(id);
    }
  },
  sende(t) {
    if (leitung?.readyState === 1) leitung.send(t);
  },
  durchsicht(an) {
    scene.background = an ? null : HIMMEL;
    if (an && !renderer.xr.isPresenting) void kameraAn();
  },
  pegel: () => {
    const p = lautstaerke;
    lautstaerke = 0;
    return p;
  },
  mikrofon(an) {
    void mikro(an);
  },
  foto(wozu) {
    void foto(wozu);
  },
  ton(wav, x, y, z) {
    void hoerer.resume();
    void hoerer
      .decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer)
      .then((d) => {
        const q = hoerer.createBufferSource(),
          p = new PannerNode(hoerer, {
            panningModel: 'HRTF',
            refDistance: 1.5,
            positionX: x,
            positionY: y,
            positionZ: z,
          });
        q.buffer = d;
        q.connect(p).connect(hoerer.destination);
        q.start();
      });
  },
  oeffne(a) {
    void renderer.xr.getSession()?.end();
    location.href = a;
  },
};

const video = document.createElement('video');
video.playsInline = true;
video.muted = true;
/** In der Quest ist `environment` die Kamera der Brille (Freigabe „Headset-Kameras“), am Handy die Rückkamera. */
async function kameraAn(): Promise<void> {
  if (kamera) return;
  kamera = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 } },
  });
  video.srcObject = kamera;
  await video.play();
}
async function foto(wozu: string): Promise<void> {
  try {
    await kameraAn();
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d')!.drawImage(video, 0, 0);
    buehne.sende(
      JSON.stringify({
        typ: 'bild',
        wozu,
        jpeg: c.toDataURL('image/jpeg', 0.85).split(',')[1],
        kopf: Array.from(ein.subarray(0, 7)),
        rig: Array.from(kern.rig),
      }),
    );
  } catch (e) {
    kern.sage(`Ich komme nicht an die Kamera: ${String(e)}`);
  }
}
let aufnahme: { strom: MediaStream; knoten: ScriptProcessorNode; teile: Float32Array[] } | null =
  null;
let lautstaerke = 0;
async function mikro(an: boolean): Promise<void> {
  if (an) {
    if (aufnahme) {
      aufnahme.teile.length = 0;
      return;
    }
    try {
      const strom = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      await hoerer.resume();
      const knoten = hoerer.createScriptProcessor(4096, 1, 1),
        teile: Float32Array[] = [];
      knoten.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0).slice();
        teile.push(d);
        lautstaerke = Math.max(lautstaerke, Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length));
      };
      hoerer.createMediaStreamSource(strom).connect(knoten);
      knoten.connect(hoerer.destination);
      aufnahme = { strom, knoten, teile };
    } catch (e) {
      kern.sage(`Das Mikrofon geht nicht: ${String(e)}`);
    }
    return;
  }
  const a = aufnahme;
  aufnahme = null;
  if (!a) return;
  a.knoten.disconnect();
  a.strom.getTracks().forEach((t) => t.stop());
  const n = a.teile.reduce((s, t) => s + t.length, 0),
    p = new Int16Array(n);
  let k = 0;
  for (const t of a.teile) for (const w of t) p[k++] = Math.max(-1, Math.min(1, w)) * 32767;
  const b = new Uint8Array(p.buffer);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  buehne.sende(JSON.stringify({ typ: 'audio', rate: hoerer.sampleRate, pcm: btoa(s) }));
}

const kern = new Kern(buehne);

// --- Leitung zum Mac -----------------------------------------------------------------
// Vom Mac-Server ausgeliefert steckt der Schlüssel in der Adresse (#k=…). Auf der öffentlichen Seite bleibt es bei der Beispielwohnung.
function verbinde(): void {
  if (!schluessel) {
    status.textContent = 'Beispielwohnung, ohne Mac';
    return;
  }
  adresse = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/leitung?k=${schluessel}`;
  const l = (leitung = new WebSocket(adresse));
  l.onopen = () => {
    status.textContent = 'mit dem Mac verbunden';
    kern.verbindung(true);
  };
  l.onmessage = (e) => kern.nachricht(String(e.data));
  l.onclose = () => {
    if (leitung === l) {
      status.textContent = 'Mac nicht erreichbar, versuche es weiter';
      kern.verbindung(false);
      setTimeout(verbinde, 3000);
    }
  };
}
verbinde();

// --- Eingabe -------------------------------------------------------------------------
const ein = new Float32Array(EINGABE);
const tasten = new Set<string>();
let gier = 0.7,
  nick = -0.12,
  zieht = false,
  bewegt = 0,
  klick = 0,
  mx = 0,
  my = 0;
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName !== 'INPUT') tasten.add(e.key.toLowerCase());
});
addEventListener('keyup', (e) => tasten.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  zieht = true;
  bewegt = 0;
  canvas.setPointerCapture(e.pointerId);
  mx = e.clientX;
  my = e.clientY;
  void hoerer.resume();
});
canvas.addEventListener('pointermove', (e) => {
  mx = e.clientX;
  my = e.clientY;
  if (!zieht) return;
  bewegt += Math.abs(e.movementX) + Math.abs(e.movementY);
  gier += e.movementX * 0.004;
  nick = Math.max(-1.4, Math.min(1.4, nick + e.movementY * 0.004));
});
canvas.addEventListener('pointerup', () => {
  zieht = false;
  if (bewegt < 6) klick = 2;
});
const satz = document.getElementById('satz') as HTMLInputElement;
satz.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && satz.value) {
    buehne.sende(JSON.stringify({ typ: 'text', text: satz.value }));
    satz.value = '';
  }
});
document.getElementById('menue')!.addEventListener('click', () => kern.menueKnopf());

const Q = new THREE.Quaternion(),
  E = new THREE.Euler(0, 0, 0, 'YXZ'),
  V = new THREE.Vector3(),
  M = new THREE.Matrix4();
function eingabeTisch(): void {
  ein.fill(0);
  Q.setFromEuler(E.set(nick, gier, 0));
  ein.set([0, 1.6, 0, Q.x, Q.y, Q.z, Q.w]);
  camera.position.set(0, 1.6, 0);
  camera.quaternion.copy(Q);
  camera.updateMatrixWorld();
  const t = (k: string): number => (tasten.has(k) ? 1 : 0);
  ein[7] = 1;
  ein[13] = 1;
  ein[17] = t('d') - t('a');
  ein[18] = t('s') - t('w');
  // Die „rechte Hand“ zeigt vom Auge durch den Mauszeiger.
  V.set((mx / innerWidth) * 2 - 1, 1 - (my / innerHeight) * 2, 0.5)
    .applyMatrix4(M.copy(camera.projectionMatrix).invert())
    .normalize();
  Q.multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), V));
  ein.set(
    [
      0.5,
      0,
      1.52,
      0,
      Q.x,
      Q.y,
      Q.z,
      Q.w,
      klick === 2 ? 1 : 0,
      t('escape'),
      t('arrowright') - t('arrowleft'),
      t('arrowdown') - t('arrowup'),
      t(' '),
      t('m'),
      0,
    ],
    22,
  );
  if (klick) klick--;
}
function eingabeXr(f: XRFrame): boolean {
  const raum = renderer.xr.getReferenceSpace(),
    kopf = raum && f.getViewerPose(raum);
  if (!raum || !kopf) return false;
  const setze = (o: number, t: XRRigidTransform): void => {
    const p = t.position,
      q = t.orientation;
    ein.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], o);
  };
  ein.fill(0);
  setze(0, kopf.transform);
  ein[14] = 1;
  ein[29] = 1;
  for (const s of f.session.inputSources) {
    if (s.handedness === 'none') continue;
    if (s.hand && f.getJointPose) {
      // WebXR kennt die Handfläche nicht, der Ansatz des Mittelfingers liegt gleich daneben und ist gleich gedreht.
      const h = HAENDE + (s.handedness === 'left' ? 0 : HANDDATEN),
        G = [...s.hand.values()].map((j) => f.getJointPose!(j, raum));
      if (G.length >= 25 && G.every(Boolean)) {
        const q = G[10]!.transform.orientation,
          m = G[11]!.transform.position,
          n = G[10]!.transform.position;
        ein.set([1, q.x, q.y, q.z, q.w, (m.x + n.x) / 2, (m.y + n.y) / 2, (m.z + n.z) / 2], h);
        G.forEach((g, i) => {
          const p = g!.transform.position;
          if (i < 25) ein.set([p.x, p.y, p.z], h + 8 + 3 * i);
        });
      }
    }
    const o = 7 + (s.handedness === 'left' ? 0 : 15),
      l = f.getPose(s.targetRaySpace, raum),
      g = s.gamepad;
    if (!l) continue;
    ein[o] = 1;
    setze(o + 1, l.transform);
    const b = (i: number): number => g?.buttons[i]?.value ?? 0;
    ein.set([b(0), b(1), g?.axes[2] ?? 0, g?.axes[3] ?? 0, b(4), b(5), b(3)], o + 8);
  }
  return true;
}

const kopfOrt = new THREE.Vector3();
let zuletzt = 0;
renderer.setAnimationLoop((t, f?: XRFrame) => {
  const dt = Math.min(0.1, (t - zuletzt) / 1000 || 0.016);
  zuletzt = t;
  if (f && renderer.xr.isPresenting) eingabeXr(f);
  else eingabeTisch();
  const r = kern.bild(dt, ein);
  rig.position.set(r[0]!, r[1]!, r[2]!);
  rig.rotation.y = r[3]!;
  rig.updateMatrixWorld(true);
  if (hoerer.listener.positionX) {
    const k = camera.getWorldPosition(new THREE.Vector3()),
      v = camera.getWorldDirection(new THREE.Vector3());
    hoerer.listener.positionX.value = k.x;
    hoerer.listener.positionY.value = k.y;
    hoerer.listener.positionZ.value = k.z;
    hoerer.listener.forwardX.value = v.x;
    hoerer.listener.forwardY.value = v.y;
    hoerer.listener.forwardZ.value = v.z;
  }
  foto3.vorBild(kopfOrt.set(ein[0]!, ein[1]!, ein[2]!).applyMatrix4(rig.matrixWorld));
  renderer.render(scene, camera);
});

// --- Brille --------------------------------------------------------------------------
async function anfang(): Promise<void> {
  if (emulationRequested(location.search)) await emulateQuest();
  const xr = navigator.xr;
  if (!xr) return;
  const ar = await xr.isSessionSupported('immersive-ar').catch(() => false),
    vr = await xr.isSessionSupported('immersive-vr').catch(() => false);
  if (!ar && !vr) return;
  knopf.hidden = false;
  knopf.onclick = async () => {
    void hoerer.resume();
    // Immer mit Durchsicht starten, wenn es sie gibt: Der Himmel deckt sie zu, bis jemand „Echte Wohnung“ wählt.
    const s = await xr.requestSession(ar ? 'immersive-ar' : 'immersive-vr', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hand-tracking', 'anchors', 'plane-detection'],
    });
    renderer.xr.setFramebufferScaleFactor(1.1);
    await renderer.xr.setSession(s);
    s.addEventListener('end', () => setTimeout(groesse, 50));
  };
}
void anfang();
if (params.has('test'))
  Object.assign(window, {
    heim: kern,
    ein,
    zeige: (g: number, n: number, x: number, z: number) => {
      gier = g;
      nick = n;
      kern.rig[0] = x;
      kern.rig[2] = z;
    },
  });
