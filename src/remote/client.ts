/**
 * **Fernrendern, die Brille** (`remote.html`) — Joystick und Bildschirm, mehr
 * nicht.
 *
 * Je Bild der Brille: Pose, Winkelgeschwindigkeit, Knöpfe hinaus
 * (`PoseMessage`, unzuverlässiger Datenkanal). Herein kommen kodierte Bilder
 * (H.264, WebCodecs), jedes mit der Kopfpose, mit der es gerechnet wurde.
 * Gezeigt wird je Auge eine Ebene **in der Ausrichtung dieser Pose**, die mit
 * dem Kopf mitwandert, aber nicht mitdreht: Wer seit dem Rechnen den Kopf
 * gedreht hat, sieht das Bild an der Stelle stehen, an der die Welt wirklich
 * ist (Rotations-Reprojektion), und am Rand höchstens einen schwarzen Saum.
 *
 * Die Zahlen jeder Stufe — Pose hinauf, Rendern, Kodieren, Übertragen,
 * Dekodieren, bis zur Anzeige — stehen auf der Seite, in der Brille unten im
 * Blick und gehen einmal je Sekunde an den Mac (dort im Terminal).
 */
import * as THREE from 'three';
import { emulateQuest, emulationRequested } from '../core/xrEmulator';
import {
  FrameAssembler,
  eyePlane,
  nextPoseId,
  readStrip,
  STRIP_BITS,
  type AssembledFrame,
  type ControlMessage,
  type FrameHeader,
  type HandState,
  type HostAnnounce,
  type Pose7,
  type PoseMessage,
  type StreamInfo,
} from './protocol';
import { ICE_SERVERS, PairingSignal, type SignalMessage } from './signal';

const CODE_KEY = 'bgvr:render-code';
/** So weit vor dem Auge steht die Bildebene — weit genug, dass nur die Drehung zählt. */
const DISTANCE = 20;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const codeInput = $<HTMLInputElement>('code');
const statusEl = $('status');
const hostsEl = $('hosts');
const vrButton = $<HTMLButtonElement>('vr');
const statsEl = $('stats');
const canvas = $<HTMLCanvasElement>('scene');

const params = new URLSearchParams(location.search);
const sim = emulationRequested(location.search);
/** `?predict=0`: ohne Vorhersage am Host, zum Vergleichen. */
const predictOn = params.get('predict') !== '0';

/** Ein laufender Median über die letzten Werte. */
class Median {
  private values: number[] = [];
  add(value: number): void {
    if (!Number.isFinite(value)) return;
    this.values.push(value);
    if (this.values.length > 180) this.values.shift();
  }
  get value(): number {
    if (!this.values.length) return NaN;
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)]!;
  }
}

/** Winkel zwischen Renderpose und Kopf beim Zeigen, Grad — was die Reprojektion ausgleicht. */
const reprojection = new Median();

const stages = {
  poseUp: new Median(),
  render: new Median(),
  encode: new Median(),
  wait: new Median(),
  transfer: new Median(),
  decode: new Median(),
  ready: new Median(),
  display: new Median(),
  total: new Median(),
};
const STAGE_LABELS: Record<keyof typeof stages, string> = {
  poseUp: 'Pose hinauf',
  render: 'Rendern',
  encode: 'Kodieren',
  wait: 'Warten (Host)',
  transfer: 'Übertragen',
  decode: 'Dekodieren',
  ready: 'Pose → dekodiert',
  display: 'bis Anzeige',
  total: 'Pose → Bild',
};

// --- Bild ----------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
// Eine Ebene mit Textur kostet nichts — den Rand nicht unscharf rechnen.
renderer.xr.setFoveation(0);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(
  90,
  canvas.clientWidth / canvas.clientHeight,
  0.05,
  1000,
);
camera.position.set(0, 1.6, 0);
camera.layers.enable(1);
scene.add(camera);

const texture = new THREE.VideoFrameTexture();
texture.colorSpace = THREE.SRGBColorSpace;
texture.generateMipmaps = false;
texture.minFilter = THREE.LinearFilter;

/** Je Auge eine Ebene mit ihrer Hälfte des Bildes. */
function eyeMesh(eye: 0 | 1): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.layers.set(eye === 0 ? 1 : 2);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}
const eyes = [eyeMesh(0), eyeMesh(1)] as const;

/** UVs je Auge: linke oder rechte Hälfte, ohne Streifen oben. */
function setEyeUvs(vTop: number): void {
  eyes.forEach((mesh, eye) => {
    const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    // PlaneGeometry: (0,1) (1,1) (0,0) (1,0)
    const u0 = eye * 0.5;
    const u1 = u0 + 0.5;
    uv.setXY(0, u0, vTop);
    uv.setXY(1, u1, vTop);
    uv.setXY(2, u0, 0);
    uv.setXY(3, u1, 0);
    uv.needsUpdate = true;
  });
}

/** Die Messwerte in der Brille: eine kleine Tafel unten im Blick. */
const hudCanvas = document.createElement('canvas');
hudCanvas.width = 512;
hudCanvas.height = 320;
const hudTexture = new THREE.CanvasTexture(hudCanvas);
hudTexture.colorSpace = THREE.SRGBColorSpace;
const hud = new THREE.Mesh(
  new THREE.PlaneGeometry(0.4, 0.25),
  new THREE.MeshBasicMaterial({ map: hudTexture, transparent: true, depthTest: false }),
);
hud.position.set(0, -0.32, -0.8);
hud.rotation.x = -0.35;
hud.renderOrder = 10;
camera.add(hud);

function drawHud(lines: string[]): void {
  const ctx = hudCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  ctx.fillStyle = 'rgba(5,7,13,0.75)';
  ctx.fillRect(0, 0, hudCanvas.width, hudCanvas.height);
  ctx.fillStyle = '#dce6ff';
  ctx.font = '22px ui-monospace, monospace';
  lines.slice(0, 12).forEach((line, i) => ctx.fillText(line, 12, 28 + i * 24));
  hudTexture.needsUpdate = true;
}

// --- Verbindung ---------------------------------------------------------------

interface Link {
  peer: string;
  pc: RTCPeerConnection;
  pose: RTCDataChannel;
  video: RTCDataChannel;
  ctl: RTCDataChannel;
  mode: 'codec' | 'track';
  early: (RTCIceCandidateInit | null)[];
}

let link: Link | null = null;
let info: StreamInfo | null = null;
let hostStats: Record<string, number | string> = {};
const hosts = new Map<string, HostAnnounce>();

const signal = new PairingSignal({
  host: (peer, announce) => {
    hosts.set(peer, announce);
    paintHosts();
  },
  leave: (peer) => {
    hosts.delete(peer);
    paintHosts();
    if (link?.peer === peer) disconnect();
  },
  signal: (peer, message) => void onSignal(peer, message),
  status: (text) => (statusEl.textContent = text),
});

function paintHosts(): void {
  hostsEl.replaceChildren(
    ...[...hosts].map(([peer, host]) => {
      const li = document.createElement('li');
      const text = document.createElement('div');
      text.textContent = host.name;
      const small = document.createElement('small');
      small.textContent = `${host.width}×${host.height} · bis ${host.fps} fps · Welt ${host.world}`;
      text.append(small);
      const button = document.createElement('button');
      button.type = 'button';
      const connected = link?.peer === peer;
      button.textContent = connected ? 'Trennen' : 'Verbinden';
      button.onclick = () => (connected ? disconnect() : void connect(peer));
      li.append(text, button);
      return li;
    }),
  );
}

/** Kann diese Brille H.264 selbst dekodieren? Sonst die Videospur. */
async function pickMode(): Promise<'codec' | 'track'> {
  if (params.get('rmode') === 'track') return 'track';
  if (typeof VideoDecoder === 'undefined' || typeof VideoFrame === 'undefined') return 'track';
  try {
    const support = await VideoDecoder.isConfigSupported({
      codec: 'avc1.640034',
      hardwareAcceleration: 'prefer-hardware',
      optimizeForLatency: true,
    });
    return support.supported ? 'codec' : 'track';
  } catch {
    return 'track';
  }
}

async function connect(peer: string): Promise<void> {
  disconnect();
  const mode = await pickMode();
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const next: Link = {
    peer,
    pc,
    mode,
    // Posen und Bilder: lieber verloren als verspätet.
    pose: pc.createDataChannel('pose', { ordered: false, maxRetransmits: 0 }),
    video: pc.createDataChannel('video', { ordered: false, maxRetransmits: 0 }),
    ctl: pc.createDataChannel('ctl'),
    early: [],
  };
  link = next;
  next.video.binaryType = 'arraybuffer';
  next.video.onmessage = (event) => onVideo(event.data as ArrayBuffer);
  next.ctl.onmessage = (event) => onControl(event.data);
  next.ctl.onopen = () => sendCtl({ t: 'key' });
  if (mode === 'track') {
    const transceiver = pc.addTransceiver('video', { direction: 'recvonly' });
    const caps = RTCRtpReceiver.getCapabilities('video');
    if (caps) {
      const h264 = caps.codecs.filter((c) => c.mimeType === 'video/H264');
      transceiver.setCodecPreferences([
        ...h264,
        ...caps.codecs.filter((c) => c.mimeType !== 'video/H264'),
      ]);
    }
    pc.ontrack = (event) =>
      startTrack(event.receiver, event.streams[0] ?? new MediaStream([event.track]));
  }
  pc.onicecandidate = (event) =>
    signal.signal(peer, { t: 'ice', candidate: event.candidate?.toJSON() ?? null });
  pc.onconnectionstatechange = () => {
    statusEl.textContent = `Verbindung: ${pc.connectionState} (${mode === 'codec' ? 'WebCodecs' : 'Videospur'})`;
    if (pc.connectionState === 'connected') vrButton.disabled = false;
  };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  signal.signal(peer, { t: 'offer', sdp: offer.sdp ?? '', mode });
  paintHosts();
}

function disconnect(): void {
  const old = link;
  link = null;
  if (!old) return;
  signal.signal(old.peer, { t: 'bye' });
  old.pc.close();
  assembler.reset();
  paintHosts();
}

async function onSignal(peer: string, message: SignalMessage): Promise<void> {
  const current = link;
  if (!current || current.peer !== peer) return;
  if (message.t === 'answer') {
    await current.pc.setRemoteDescription({ type: 'answer', sdp: message.sdp });
    for (const candidate of current.early.splice(0)) {
      await current.pc.addIceCandidate(candidate ?? undefined).catch(() => undefined);
    }
  } else if (message.t === 'ice') {
    if (!current.pc.remoteDescription) current.early.push(message.candidate);
    else await current.pc.addIceCandidate(message.candidate ?? undefined).catch(() => undefined);
  }
}

function sendCtl(message: ControlMessage): void {
  if (link?.ctl.readyState === 'open') link.ctl.send(JSON.stringify(message));
}

// --- Uhren vergleichen --------------------------------------------------------

/** Uhr des Hosts minus Uhr des Clients — aus dem Ping mit der kürzesten Laufzeit. */
let clockOffset = NaN;
const pings: { rtt: number; offset: number }[] = [];
let rttMs = NaN;

setInterval(() => sendCtl({ t: 'ping', c: performance.now() }), 500);

function onControl(data: unknown): void {
  if (typeof data !== 'string') return;
  let message: ControlMessage;
  try {
    message = JSON.parse(data) as ControlMessage;
  } catch {
    return;
  }
  if (message.t === 'info') {
    info = message;
    setEyeUvs(eyePlane(message, DISTANCE).vTop);
  } else if (message.t === 'config') {
    configureDecoder(message.codec);
  } else if (message.t === 'pong') {
    const now = performance.now();
    const rtt = now - message.c;
    pings.push({ rtt, offset: message.h - (message.c + rtt / 2) });
    if (pings.length > 20) pings.shift();
    const best = pings.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    clockOffset = best.offset;
    rttMs = best.rtt;
  } else if (message.t === 'stats' && message.from === 'host') {
    hostStats = message.values;
  }
}

// --- Dekodieren (WebCodecs) ---------------------------------------------------

const assembler = new FrameAssembler();
let decoder: VideoDecoder | null = null;
let decoderCodec = '';
const decoding = new Map<number, AssembledFrame>();
let lastKeyAsk = 0;

interface Shown {
  frame: VideoFrame;
  header: FrameHeader | null;
  poseId: number;
  completeAt: number;
  decodedAt: number;
}
/** Das neueste dekodierte Bild, das noch nicht gezeigt wurde. */
let pending: Shown | null = null;
/** Das Bild, das gerade in der Textur steht. */
let current: Shown | null = null;

const counts = { xr: 0, shown: 0, decoded: 0, bytes: 0, dropped: 0 };

function configureDecoder(codec: string): void {
  decoder?.close();
  decoderCodec = codec;
  decoding.clear();
  assembler.reset();
  decoder = new VideoDecoder({
    output: (frame) => {
      const meta = decoding.get(frame.timestamp);
      decoding.delete(frame.timestamp);
      counts.decoded++;
      if (!meta) {
        frame.close();
        return;
      }
      if (pending) {
        pending.frame.close();
        counts.dropped++;
      }
      pending = {
        frame,
        header: meta.header,
        poseId: meta.header.poseId,
        completeAt: meta.completeAt,
        decodedAt: performance.now(),
      };
    },
    error: (error) => {
      console.warn('[fernrender] Decoder', error);
      configureDecoder(decoderCodec);
      askKey();
    },
  });
  decoder.configure({ codec, hardwareAcceleration: 'prefer-hardware', optimizeForLatency: true });
  askKey();
}

function askKey(): void {
  const now = performance.now();
  if (now - lastKeyAsk < 200) return;
  lastKeyAsk = now;
  sendCtl({ t: 'key' });
}

function onVideo(buffer: ArrayBuffer): void {
  counts.bytes += buffer.byteLength;
  const frame = assembler.push(buffer, performance.now());
  if (assembler.needKey) askKey();
  if (!frame || !decoder || decoder.state !== 'configured') return;
  const timestamp = frame.header.frame * 1000;
  decoding.set(timestamp, frame);
  decoder.decode(
    new EncodedVideoChunk({
      type: frame.header.key ? 'key' : 'delta',
      timestamp,
      data: frame.data,
    }),
  );
}

// --- Rückfall: Videospur ------------------------------------------------------

const stripCanvas = document.createElement('canvas');
stripCanvas.width = STRIP_BITS * 4;
stripCanvas.height = 1;
const stripCtx = stripCanvas.getContext('2d', { willReadFrequently: true })!;

function startTrack(receiver: RTCRtpReceiver, stream: MediaStream): void {
  // So wenig Puffer wie möglich — beide Namen, der alte und der neue.
  const tuned = receiver as RTCRtpReceiver & {
    jitterBufferTarget?: number;
    playoutDelayHint?: number;
  };
  try {
    tuned.jitterBufferTarget = 0;
  } catch {
    /* ältere Browser */
  }
  try {
    tuned.playoutDelayHint = 0;
  } catch {
    /* neuere Browser */
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  void video.play();
  const onFrame = (): void => {
    video.requestVideoFrameCallback(onFrame);
    if (!info || !video.videoWidth) return;
    const frame = new VideoFrame(video, { timestamp: performance.now() * 1000 });
    // Die Mitte des Streifens, Block für Block.
    const y = Math.floor(((info.strip / 2) * video.videoHeight) / info.height);
    stripCtx.drawImage(frame, 0, y, video.videoWidth, 1, 0, 0, stripCanvas.width, 1);
    const pixels = stripCtx.getImageData(0, 0, stripCanvas.width, 1).data;
    const luma: number[] = [];
    for (let i = 0; i < STRIP_BITS; i++) luma.push(pixels[(i * 4 + 2) * 4]!);
    const id = readStrip(luma);
    counts.decoded++;
    if (id === null) {
      frame.close();
      return;
    }
    if (pending) {
      pending.frame.close();
      counts.dropped++;
    }
    const now = performance.now();
    pending = { frame, header: null, poseId: id, completeAt: now, decodedAt: now };
  };
  video.requestVideoFrameCallback(onFrame);
}

// --- Je Bild der Brille -------------------------------------------------------

let poseId = 0;
/** Gesendete Posen: Nummer → Sendezeit und Pose. */
const sent = new Map<number, { at: number; pose: Pose7 }>();
let lastHead: { q: THREE.Quaternion; p: THREE.Vector3; at: number } | null = null;

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _offset = new THREE.Vector3();

function pose7(transform: XRRigidTransform): Pose7 {
  const p = transform.position;
  const o = transform.orientation;
  return [p.x, p.y, p.z, o.x, o.y, o.z, o.w];
}

function handState(
  frame: XRFrame,
  space: XRReferenceSpace,
  source: XRInputSource,
): HandState | null {
  if (!source.gamepad) return null;
  const pose = frame.getPose(source.targetRaySpace, space);
  if (!pose) return null;
  return {
    p: pose7(pose.transform),
    b: Array.from(source.gamepad.buttons, (b) => b.value),
    a: Array.from(source.gamepad.axes),
  };
}

function sendPose(frame: XRFrame, space: XRReferenceSpace, viewer: XRViewerPose): void {
  if (link?.pose.readyState !== 'open') return;
  const now = performance.now();
  const head = pose7(viewer.transform);
  // Winkel- und Ortsgeschwindigkeit: von der Brille, wenn sie sie hergibt,
  // sonst aus dem letzten Bild.
  const pose = viewer as XRViewerPose & {
    angularVelocity?: DOMPointReadOnly;
    linearVelocity?: DOMPointReadOnly;
  };
  let w: [number, number, number] = [0, 0, 0];
  let v: [number, number, number] = [0, 0, 0];
  _q.set(head[3], head[4], head[5], head[6]);
  _v.set(head[0], head[1], head[2]);
  if (pose.angularVelocity) {
    w = [pose.angularVelocity.x, pose.angularVelocity.y, pose.angularVelocity.z];
  } else if (lastHead && now > lastHead.at) {
    const dt = (now - lastHead.at) / 1000;
    _q2.copy(_q).multiply(lastHead.q.clone().invert());
    const angle = 2 * Math.acos(Math.min(1, Math.abs(_q2.w)));
    const s = Math.sqrt(Math.max(1e-12, 1 - _q2.w * _q2.w));
    const sign = _q2.w < 0 ? -1 : 1;
    w = [
      ((sign * _q2.x) / s) * (angle / dt),
      ((sign * _q2.y) / s) * (angle / dt),
      ((sign * _q2.z) / s) * (angle / dt),
    ];
    if (angle < 1e-5) w = [0, 0, 0];
  }
  if (pose.linearVelocity) {
    v = [pose.linearVelocity.x, pose.linearVelocity.y, pose.linearVelocity.z];
  } else if (lastHead && now > lastHead.at) {
    const dt = (now - lastHead.at) / 1000;
    v = [(_v.x - lastHead.p.x) / dt, (_v.y - lastHead.p.y) / dt, (_v.z - lastHead.p.z) / dt];
  }
  lastHead = { q: _q.clone(), p: _v.clone(), at: now };

  const views = viewer.views;
  const ipd =
    views.length >= 2
      ? Math.hypot(
          views[0]!.transform.position.x - views[1]!.transform.position.x,
          views[0]!.transform.position.y - views[1]!.transform.position.y,
          views[0]!.transform.position.z - views[1]!.transform.position.z,
        )
      : 0.063;
  let left: HandState | null = null;
  let right: HandState | null = null;
  for (const source of frame.session.inputSources) {
    if (source.handedness === 'left') left = handState(frame, space, source);
    if (source.handedness === 'right') right = handState(frame, space, source);
  }
  poseId = nextPoseId(poseId);
  const total = stages.total.value;
  const message: PoseMessage = {
    t: 'p',
    i: poseId,
    h: head,
    ipd,
    l: left,
    r: right,
    w,
    v,
    pr: predictOn && Number.isFinite(total) ? total : 0,
  };
  sent.set(poseId, { at: now, pose: head });
  sent.delete((poseId - 600) & 0xffff);
  try {
    link.pose.send(JSON.stringify(message));
  } catch {
    /* Kanal zu */
  }
}

/** Ein neues Bild in die Textur, und die Stufen messen. */
function takeFrame(): void {
  const next = pending;
  if (!next) return;
  pending = null;
  // Die Textur wird beim nächsten `render` hochgeladen — das alte Bild erst danach schließen.
  retire = current;
  current = next;
  texture.setFrame(next.frame);
  counts.shown++;

  const now = performance.now();
  const sentAt = sent.get(next.poseId)?.at;
  if (sentAt === undefined) return;
  stages.total.add(now - sentAt);
  stages.ready.add(next.decodedAt - sentAt);
  stages.display.add(now - next.decodedAt);
  const h = next.header;
  if (!h || !Number.isFinite(clockOffset)) return;
  stages.poseUp.add(h.poseAt - clockOffset - sentAt);
  stages.render.add(h.renderMs);
  stages.encode.add(h.encodeMs);
  stages.wait.add(h.sentAt - h.poseAt - h.renderMs - h.encodeMs);
  stages.transfer.add(next.completeAt - (h.sentAt - clockOffset));
  stages.decode.add(next.decodedAt - next.completeAt);
}
let retire: Shown | null = null;

/** Die Pose, mit der das gezeigte Bild gerechnet wurde. */
function renderPose(): Pose7 | null {
  if (!current) return null;
  return current.header?.pose ?? sent.get(current.poseId)?.pose ?? null;
}

renderer.setAnimationLoop((_time, frame) => {
  const presenting = renderer.xr.isPresenting;
  if (presenting && frame) {
    counts.xr++;
    const space = renderer.xr.getReferenceSpace();
    const viewer = space ? frame.getViewerPose(space) : null;
    if (space && viewer) {
      sendPose(frame, space, viewer);
      takeFrame();
      placeEyes(viewer);
    }
  } else {
    takeFrame();
    placeFlat();
  }
  renderer.render(scene, camera);
  if (retire) {
    retire.frame.close();
    retire = null;
  }
});

/** In der Brille: je Auge die Ebene in der Ausrichtung der Renderpose, am Ort des Auges jetzt. */
function placeEyes(viewer: XRViewerPose): void {
  const pose = renderPose();
  if (!pose || !info) {
    eyes.forEach((mesh) => (mesh.visible = false));
    return;
  }
  const plane = eyePlane(info, DISTANCE);
  _q.set(pose[3], pose[4], pose[5], pose[6]);
  // Wie weit die Reprojektion drehen muss: Renderpose gegen Kopf jetzt.
  const o = viewer.transform.orientation;
  reprojection.add((_q2.set(o.x, o.y, o.z, o.w).angleTo(_q) * 180) / Math.PI);
  for (const view of viewer.views) {
    const mesh = view.eye === 'right' ? eyes[1] : eyes[0];
    const p = view.transform.position;
    _offset.set(0, plane.centerY, -DISTANCE).applyQuaternion(_q);
    mesh.position.set(p.x, p.y, p.z).add(_offset);
    mesh.quaternion.copy(_q);
    mesh.scale.set(plane.width, plane.height, 1);
    mesh.visible = true;
  }
}

/** Am Schirm: nur das linke Auge, vor der Kamera — zum Nachsehen, ob Bild kommt. */
function placeFlat(): void {
  eyes[1].visible = false;
  if (!info || !current) {
    eyes[0].visible = false;
    return;
  }
  const plane = eyePlane(info, DISTANCE);
  camera.fov = info.fovY;
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
  eyes[0].position.copy(camera.position).add(_offset.set(0, plane.centerY, -DISTANCE));
  eyes[0].quaternion.identity();
  eyes[0].scale.set(plane.width, plane.height, 1);
  eyes[0].visible = true;
}

// --- Zahlen -------------------------------------------------------------------

let lastBytes = 0;
setInterval(() => void report(), 1000);

async function report(): Promise<void> {
  const c = { ...counts };
  counts.xr = counts.shown = counts.decoded = counts.dropped = 0;
  const mbps = ((c.bytes - lastBytes) * 8) / 1e6;
  lastBytes = c.bytes;
  const values: Record<string, number | string> = {
    mode: link?.mode ?? '–',
    xrFps: c.xr,
    shownFps: c.shown,
    decodedFps: c.decoded,
    dropped: c.dropped,
    lost: assembler.lost,
    mbps: +mbps.toFixed(1),
    rttMs: +rttMs.toFixed(1),
    reprojDeg: +reprojection.value.toFixed(2),
  };
  for (const key of Object.keys(stages) as (keyof typeof stages)[]) {
    values[key] = +stages[key].value.toFixed(1);
  }
  if (link?.mode === 'track') {
    const stats = await link.pc.getStats().catch(() => null);
    stats?.forEach((r: Record<string, unknown>) => {
      if (r['type'] === 'inbound-rtp' && r['kind'] === 'video') {
        values['decoder'] = String((r['decoderImplementation'] as string | undefined) ?? '');
        const emitted = Number(r['jitterBufferEmittedCount'] ?? 0);
        if (emitted)
          values['jitterMs'] = +((Number(r['jitterBufferDelay']) / emitted) * 1000).toFixed(1);
      }
    });
  }
  if (link) sendCtl({ t: 'stats', from: 'client', values });
  const lines = [
    `Modus ${values['mode']} · XR ${c.xr} fps · Bild ${c.shown} fps · ${values['mbps']} Mbit/s`,
    ...(Object.keys(stages) as (keyof typeof stages)[]).map(
      (key) => `${STAGE_LABELS[key].padEnd(14)} ${values[key]} ms`,
    ),
    `Host: ${hostStats['rendered'] ?? '–'} Bilder/s · ${hostStats['encoder'] ?? hostStats['mode'] ?? ''}`,
  ];
  statsEl.textContent = `${lines.join('\n')}\n\nHost: ${JSON.stringify(hostStats)}\nClient: ${JSON.stringify(values)}`;
  drawHud(lines);
  (globalThis as { bgvrRemote?: unknown }).bgvrRemote = { values, hostStats };
}

// --- Seite --------------------------------------------------------------------

async function search(): Promise<void> {
  const code = codeInput.value.trim().toLowerCase();
  if (!code) {
    statusEl.textContent = 'Bitte den Kopplungscode eintippen.';
    return;
  }
  localStorage.setItem(CODE_KEY, code);
  signal.leave();
  hosts.clear();
  paintHosts();
  await signal.join(code, params.get('net') ?? 'nostr');
}

$('search').onclick = () => void search();
codeInput.value = params.get('code') ?? localStorage.getItem(CODE_KEY) ?? '';

vrButton.onclick = () => void enterVR();

async function enterVR(): Promise<void> {
  if (!navigator.xr) {
    statusEl.textContent = 'WebXR fehlt in diesem Browser.';
    return;
  }
  const session = await navigator.xr.requestSession('immersive-vr', {
    optionalFeatures: ['local-floor'],
  });
  await renderer.xr.setSession(session);
  canvas.classList.add('full');
  session.addEventListener('end', () => canvas.classList.remove('full'));
}

(globalThis as { bgvrRemoteApi?: unknown }).bgvrRemoteApi = { connect, enterVR, hosts, search };

void (sim ? emulateQuest() : Promise.resolve()).then(() => {
  if (codeInput.value) void search();
});
