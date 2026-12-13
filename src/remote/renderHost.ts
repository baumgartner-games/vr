/**
 * **Der Render-Host** — die ganze App auf dem Mac, mit nachgestellter Brille
 * (IWER, `core/xrEmulator.ts`), deren Kopf und Hände die echte Brille setzt.
 *
 * Gestartet mit `?renderhost=<Kopplungscode>` (am bequemsten über
 * `npm run renderhost`, `tools/renderhost.mjs`). Ablauf je Bild:
 *
 * 1. Eine Pose kommt über den Datenkanal (`ordered: false, maxRetransmits: 0`).
 * 2. Sie wird um die gemessene Latenz vorhergesagt (`predictPose`) und an die
 *    nachgestellte Brille gegeben.
 * 3. **Sofort gerendert** — nicht im Takt des Bildschirms: Solange ein Client
 *    verbunden ist, sammelt `PoseClock` alle `requestAnimationFrame`-Rückrufe
 *    (auch den von IWER, der das XR-Bild treibt) und ruft sie auf, wenn eine
 *    Pose da ist.
 * 4. Gleich nach dem Bild (`App.afterFrame`) wird die Leinwand ein
 *    `VideoFrame`, der Hardware-Encoder (WebCodecs, `latencyMode: 'realtime'`)
 *    macht daraus H.264, nur auf Bitte ein Schlüsselbild.
 * 5. Das kodierte Bild geht in Stücken (`packFrame`) über einen zweiten
 *    unzuverlässigen Datenkanal hinaus — kein Jitter-Puffer, kein Warten.
 *
 * **Nativer Weg** (`&rnative=<Port>`, `npm run renderhost -- --native`): Statt
 * WebRTC verbindet sich die Seite per WebSocket mit dem nativen Host auf dem
 * Mac (`native/mac-host`, Bildquelle `chrome`). Der schickt die Posen der
 * nativen Quest-App als dieselbe `PoseMessage`, die Seite schickt jedes Bild
 * mit WebCodecs kodiert zurück, der Host verteilt es per UDP. (Rohbilder statt
 * kodierter wären 8 MB je Bild über den WebSocket — gemessen 32 ms, verworfen.)
 * Siehe `docs/agents/fernrendern.md`, Abschnitt „Native App“.
 *
 * Als Rückfall, falls die Brille WebCodecs nicht kann, gibt es den alten Weg:
 * eine WebRTC-Videospur aus `canvas.captureStream`, die Posennummer im
 * Bildstreifen oben (`stripBits`). Den wählt der Client beim Verbinden.
 */
import type { App } from '../core/App';
import {
  packFrame,
  parsePose,
  predictPose,
  stripBits,
  type ControlMessage,
  type HostAnnounce,
  type Pose7,
  type PoseMessage,
  type StreamInfo,
} from './protocol';
import { ICE_SERVERS, PairingSignal, type SignalMessage } from './signal';

/** Was die nachgestellte Brille dafür hergeben muss (`iwer`, nur die benutzten Teile). */
interface IwerVec {
  set(...values: number[]): unknown;
}
interface IwerController {
  position: IwerVec;
  quaternion: IwerVec;
  connected: boolean;
  updateButtonValue(id: string, value: number): void;
  updateAxes(id: string, x: number, y: number): void;
}
interface IwerDevice {
  position: IwerVec;
  quaternion: IwerVec;
  ipd: number;
  fovy: number;
  stereoEnabled: boolean;
  controllers: { left?: IwerController; right?: IwerController };
}

/** Knopf-Ids in der Reihenfolge von `gamepad.buttons` (xr-standard, Quest Touch). */
const BUTTONS = {
  left: ['trigger', 'squeeze', null, 'thumbstick', 'x-button', 'y-button', 'thumbrest'],
  right: ['trigger', 'squeeze', null, 'thumbstick', 'a-button', 'b-button', 'thumbrest'],
} as const;

export interface RenderHostOptions {
  code: string;
  /** Höchstens so viele Bilder je Sekunde — Posen darüber werden zusammengefasst. */
  fps: number;
  /** Senkrechtes Sichtfeld je Auge in Grad. */
  fovY: number;
  /** Ziel-Bitrate in Mbit/s. */
  mbps: number;
  /** `avc` (H.264) oder `hevc`. */
  codec: 'avc' | 'hevc';
  strategy: string;
  /** `prefer-hardware` (Vorgabe) oder `prefer-software`. */
  hardware: boolean;
  name: string;
  /** Port des nativen Hosts auf 127.0.0.1 (0 = WebRTC wie bisher). */
  native: number;
}

export function hostOptions(search: string): RenderHostOptions | null {
  const params = new URLSearchParams(search);
  const code = params.get('renderhost');
  if (!code) return null;
  const number = (key: string, fallback: number): number => {
    const value = Number(params.get(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
  return {
    code,
    fps: number('rfps', 90),
    fovY: number('rfov', 100),
    mbps: number('rmbps', 40),
    codec: params.get('rcodec') === 'hevc' ? 'hevc' : 'avc',
    strategy: params.get('net') ?? 'nostr',
    hardware: params.get('rhw') !== '0',
    name: params.get('rname') ?? 'Mac',
    native: number('rnative', 0),
  };
}

/** Höhe des Nummernstreifens im Rückfall-Weg (Videospur). */
const STRIP = 16;

/**
 * **`requestAnimationFrame` auf Abruf.** Solange `driven`, laufen die
 * Rückrufe nicht im Takt des Bildschirms, sondern wenn `tick()` gerufen wird
 * — bei jeder Pose. Damit die App nicht einschläft, wenn keine Pose kommt,
 * tickt ein Wächter nach 100 ms von selbst.
 */
class PoseClock {
  private readonly raf = window.requestAnimationFrame.bind(window);
  private readonly caf = window.cancelAnimationFrame.bind(window);
  private queue = new Map<number, FrameRequestCallback>();
  private nextId = 1e9;
  private lastTick = 0;
  driven = false;

  constructor() {
    window.requestAnimationFrame = (callback) => {
      if (!this.driven) return this.raf(callback);
      const id = this.nextId++;
      this.queue.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (!this.queue.delete(id)) this.caf(id);
    };
    setInterval(() => {
      if (this.driven && performance.now() - this.lastTick > 100) this.tick();
    }, 50);
  }

  tick(): void {
    this.lastTick = performance.now();
    const callbacks = [...this.queue.values()];
    this.queue.clear();
    const now = performance.now();
    for (const callback of callbacks) {
      try {
        callback(now);
      } catch (error) {
        console.error('[fernrender] Fehler im Bild', error);
      }
    }
  }

  /** Zurück in den Takt des Bildschirms. */
  release(): void {
    this.driven = false;
    const callbacks = [...this.queue.values()];
    this.queue.clear();
    for (const callback of callbacks) this.raf(callback);
  }
}

/** Ein laufender Mittelwert über die letzten Werte — für die Zeile je Sekunde. */
class Window {
  private values: number[] = [];
  add(value: number): void {
    this.values.push(value);
    if (this.values.length > 240) this.values.shift();
  }
  median(): number {
    if (!this.values.length) return 0;
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)]!;
  }
  clear(): void {
    this.values = [];
  }
}

interface Session {
  peer: string;
  pc: RTCPeerConnection;
  mode: 'codec' | 'track';
  pose: RTCDataChannel | null;
  video: RTCDataChannel | null;
  ctl: RTCDataChannel | null;
  track: CanvasCaptureMediaStreamTrack | null;
  early: (RTCIceCandidateInit | null)[];
}

export class RenderHost {
  private readonly signal: PairingSignal;
  private readonly clock = new PoseClock();
  private session: Session | null = null;
  private encoder: VideoEncoder | null = null;
  private encoderKey = '';
  private wantKey = true;
  private frameNo = 0;
  /** Die Pose, die beim nächsten Bild gilt, und was dazu gehört. */
  private pending: {
    msg: PoseMessage;
    at: number;
    pose: Pose7;
    predict: number;
    used: boolean;
  } | null = null;
  /** Bilder im Encoder: Zeitstempel → was in den Kopf des Bildes gehört. */
  private inFlight = new Map<
    number,
    {
      poseId: number;
      pose: Pose7;
      poseAt: number;
      renderMs: number;
      encodeAt: number;
      predict: number;
      ipd: number;
    }
  >();
  /** Verbindung zum nativen Host (`&rnative=`), sonst `null`. */
  private native: WebSocket | null = null;
  private lastRender = 0;
  private readonly device: IwerDevice;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;

  // Zahlen je Sekunde.
  private counts = { poses: 0, rendered: 0, encoded: 0, sent: 0, skipped: 0, bytes: 0 };
  private readonly renderMs = new Window();
  private readonly encodeMs = new Window();
  private clientStats: Record<string, number | string> = {};

  constructor(
    private readonly app: App,
    private readonly options: RenderHostOptions,
  ) {
    const device = (globalThis as { bgvrXr?: IwerDevice }).bgvrXr;
    if (!device) throw new Error('Render-Host braucht die nachgestellte Brille (IWER).');
    this.device = device;
    device.stereoEnabled = true;
    device.fovy = (options.fovY * Math.PI) / 180;
    this.canvas = app.renderer.domElement;
    this.gl = app.renderer.getContext() as WebGL2RenderingContext;
    this.signal = new PairingSignal({
      join: (peer) => this.signal.announce(this.announce(), peer),
      signal: (peer, message) => void this.onSignal(peer, message),
      leave: (peer) => {
        if (this.session?.peer === peer) this.close();
      },
      status: (text) => console.info(`[fernrender] ${text}`),
    });
    app.afterFrame = () => this.afterFrame();
    setInterval(() => void this.report(), 1000);
    if (!options.native) setInterval(() => this.signal.announce(this.announce()), 3000);
  }

  async start(): Promise<void> {
    if (this.options.native) {
      this.connectNative(this.options.native);
      return;
    }
    await this.signal.join(this.options.code, this.options.strategy);
    console.info(`[fernrender] Host bereit, Code ${this.options.code}`);
  }

  private announce(): HostAnnounce {
    return {
      name: this.options.name,
      width: this.canvas.width,
      height: this.canvas.height,
      fps: this.options.fps,
      world: this.app.currentWorldId,
    };
  }

  private info(): StreamInfo {
    return {
      t: 'info',
      width: this.canvas.width,
      height: this.canvas.height,
      fovY: this.options.fovY,
      fps: this.options.fps,
      strip: this.session?.mode === 'track' ? STRIP : 0,
    };
  }

  // --- Verbinden -----------------------------------------------------------

  /** Zum nativen Host auf diesem Mac — und nach dem Trennen immer wieder. */
  private connectNative(port: number): void {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      this.native = ws;
      this.wantKey = true;
      console.info(`[fernrender] nativer Host verbunden (Port ${port})`);
    };
    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      if (event.data.includes('"t":"key"')) this.wantKey = true;
      else this.onPose(event.data);
    };
    ws.onclose = () => {
      if (this.native === ws) {
        this.native = null;
        this.clock.release();
        this.pending = null;
        this.inFlight.clear();
        console.info('[fernrender] nativer Host getrennt');
      }
      setTimeout(() => this.connectNative(port), 1000);
    };
  }

  private async onSignal(peer: string, message: SignalMessage): Promise<void> {
    if (message.t === 'offer') {
      this.close();
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const session: Session = {
        peer,
        pc,
        mode: message.mode === 'track' ? 'track' : 'codec',
        pose: null,
        video: null,
        ctl: null,
        track: null,
        early: [],
      };
      this.session = session;
      pc.onicecandidate = (event) =>
        this.signal.signal(peer, { t: 'ice', candidate: event.candidate?.toJSON() ?? null });
      pc.onconnectionstatechange = () => {
        console.info(`[fernrender] Verbindung: ${pc.connectionState}`);
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (this.session === session) this.close();
        }
      };
      pc.ondatachannel = (event) => this.onChannel(session, event.channel);
      await pc.setRemoteDescription({
        type: 'offer',
        sdp: boostBitrate(message.sdp, this.options.mbps),
      });
      for (const candidate of session.early.splice(0)) {
        await pc.addIceCandidate(candidate ?? undefined).catch(() => undefined);
      }
      if (session.mode === 'track') await this.attachTrack(session);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.signal.signal(peer, { t: 'answer', sdp: pc.localDescription?.sdp ?? answer.sdp ?? '' });
      if (session.mode === 'track') await this.tuneSender(session);
      console.info(`[fernrender] Client ${peer.slice(0, 6)} verbindet (${session.mode})`);
    } else if (message.t === 'ice') {
      const session = this.session;
      if (session?.peer !== peer) return;
      // Kandidaten können vor dem Ende von `setRemoteDescription` ankommen.
      if (!session.pc.remoteDescription) {
        session.early.push(message.candidate);
        return;
      }
      await session.pc
        .addIceCandidate(message.candidate ?? undefined)
        .catch((error: unknown) => console.warn('[fernrender] ICE', error));
    } else if (message.t === 'bye') {
      if (this.session?.peer === peer) this.close();
    }
  }

  private onChannel(session: Session, channel: RTCDataChannel): void {
    channel.binaryType = 'arraybuffer';
    if (channel.label === 'pose') {
      session.pose = channel;
      channel.onmessage = (event) => this.onPose(event.data);
    } else if (channel.label === 'video') {
      session.video = channel;
      channel.bufferedAmountLowThreshold = 256 * 1024;
    } else if (channel.label === 'ctl') {
      session.ctl = channel;
      channel.onopen = () => this.sendCtl(this.info());
      if (channel.readyState === 'open') this.sendCtl(this.info());
      channel.onmessage = (event) => this.onControl(event.data);
    }
    channel.onclose = () => {
      if (this.session === session && channel.label === 'pose') this.close();
    };
  }

  private sendCtl(message: ControlMessage): void {
    const ctl = this.session?.ctl;
    if (ctl?.readyState === 'open') ctl.send(JSON.stringify(message));
  }

  private onControl(data: unknown): void {
    if (typeof data !== 'string') return;
    let message: ControlMessage;
    try {
      message = JSON.parse(data) as ControlMessage;
    } catch {
      return;
    }
    if (message.t === 'key') this.wantKey = true;
    else if (message.t === 'ping') this.sendCtl({ t: 'pong', c: message.c, h: performance.now() });
    else if (message.t === 'stats' && message.from === 'client') {
      this.clientStats = message.values;
    }
  }

  private close(): void {
    const session = this.session;
    this.session = null;
    this.clock.release();
    this.pending = null;
    this.inFlight.clear();
    if (!session) return;
    session.track?.stop();
    session.pc.close();
    console.info('[fernrender] Client getrennt');
  }

  // --- Pose → Bild ------------------------------------------------------------

  private onPose(data: unknown): void {
    if (typeof data !== 'string') return;
    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      return;
    }
    const msg = parsePose(raw);
    if (!msg || (!this.session && !this.native)) return;
    const at = performance.now();
    this.counts.poses++;
    const codec = !!this.native || this.session?.mode === 'codec';
    // Im Rückfall gibt es keinen Kopf am Bild, also auch keine Vorhersage —
    // der Client richtet nach der Pose aus, die er selbst geschickt hat.
    const predict = codec ? msg.pr : 0;
    const pose = predict > 0 ? predictPose(msg.h, msg.w, msg.v, predict) : msg.h;
    this.pending = { msg, at, pose, predict, used: false };
    this.apply(msg, pose);
    if (!this.app.renderer.xr.isPresenting) return;
    this.clock.driven = true;
    // Nicht schneller als `fps`, und nicht, solange der Encoder noch am
    // letzten Bild sitzt oder der Kanal voll ist — sonst staut es sich, und
    // jedes Bild kommt älter an.
    // Nativ taktet die Brille selbst (eine Pose je Bild) — ein Mindestabstand würfe
    // bei jeder Schwankung im WLAN Bilder weg.
    if (!this.native && at - this.lastRender < 1000 / this.options.fps - 1) return;
    if (codec && ((this.encoder?.encodeQueueSize ?? 0) > 1 || this.backlogged())) {
      this.counts.skipped++;
      return;
    }
    this.lastRender = at;
    this.clock.tick();
  }

  private backlogged(): boolean {
    if (this.native) return this.native.bufferedAmount > 2 * 1024 * 1024;
    return (this.session?.video?.bufferedAmount ?? 0) > 2 * 1024 * 1024;
  }

  /** Kopf, Augenabstand und Hände in die nachgestellte Brille. */
  private apply(msg: PoseMessage, head: Pose7): void {
    const device = this.device;
    device.position.set(head[0], head[1], head[2]);
    device.quaternion.set(head[3], head[4], head[5], head[6]);
    device.ipd = msg.ipd;
    for (const side of ['left', 'right'] as const) {
      const hand = side === 'left' ? msg.l : msg.r;
      const controller = device.controllers[side];
      if (!controller || !hand) continue;
      controller.position.set(hand.p[0], hand.p[1], hand.p[2]);
      controller.quaternion.set(hand.p[3], hand.p[4], hand.p[5], hand.p[6]);
      BUTTONS[side].forEach((id, index) => {
        if (id) controller.updateButtonValue(id, hand.b[index] ?? 0);
      });
      controller.updateAxes('thumbstick', hand.a[2] ?? 0, hand.a[3] ?? 0);
    }
  }

  /** Gleich nach `App.step`: das Bild abholen. */
  private afterFrame(): void {
    const session = this.session;
    const pending = this.pending;
    if ((!session && !this.native) || !pending) return;
    if (!this.app.renderer.xr.isPresenting || !this.clock.driven) return;
    // Ein Bild des Wächters (keine neue Pose) geht nicht hinaus.
    if (pending.used) return;
    pending.used = true;
    this.counts.rendered++;
    const renderMs = performance.now() - pending.at;
    this.renderMs.add(renderMs);
    if (session?.mode === 'track') {
      this.drawStrip(pending.msg.i);
      session.track?.requestFrame();
      this.counts.sent++;
      return;
    }
    this.encode(pending, renderMs);
  }

  private encode(pending: NonNullable<RenderHost['pending']>, renderMs: number): void {
    const width = this.canvas.width;
    const height = this.canvas.height;
    const encoder = this.ensureEncoder(width, height);
    if (!encoder) return;
    const timestamp = ++this.frameNo * 1000;
    // Die Leinwand ist **jetzt** voll — im selben Durchlauf wie das Zeichnen.
    const frame = new VideoFrame(this.canvas, { timestamp });
    // **Gleich abschicken**: Außerhalb von `requestAnimationFrame` drängelt
    // sonst niemand den Befehlspuffer von WebGL zur Grafikkarte.
    this.gl.flush();
    this.inFlight.set(timestamp, {
      poseId: pending.msg.i,
      pose: pending.pose,
      poseAt: pending.at,
      renderMs,
      encodeAt: performance.now(),
      predict: pending.predict,
      ipd: pending.msg.ipd,
    });
    const keyFrame = this.wantKey;
    this.wantKey = false;
    encoder.encode(frame, { keyFrame });
    frame.close();
  }

  private ensureEncoder(width: number, height: number): VideoEncoder | null {
    const key = `${width}x${height}`;
    if (this.encoder && this.encoderKey === key && this.encoder.state === 'configured') {
      return this.encoder;
    }
    this.encoder?.close();
    this.encoderKey = key;
    const codec = this.options.codec === 'hevc' ? 'hvc1.1.6.L153.B0' : 'avc1.640034';
    const encoder = new VideoEncoder({
      output: (chunk) => this.onEncoded(chunk),
      error: (error) => {
        console.error('[fernrender] Encoder', error);
        this.encoder = null;
      },
    });
    encoder.configure({
      codec,
      width,
      height,
      bitrate: this.options.mbps * 1e6,
      framerate: this.options.fps,
      hardwareAcceleration: this.options.hardware ? 'prefer-hardware' : 'prefer-software',
      latencyMode: 'realtime',
      ...(this.options.codec === 'avc' ? { avc: { format: 'annexb' as const } } : {}),
    });
    this.encoder = encoder;
    this.wantKey = true;
    this.sendCtl({ t: 'config', codec, width, height });
    this.sendCtl(this.info());
    console.info(`[fernrender] Encoder ${codec} ${key} @ ${this.options.mbps} Mbit/s`);
    return encoder;
  }

  private onEncoded(chunk: EncodedVideoChunk): void {
    const meta = this.inFlight.get(chunk.timestamp);
    this.inFlight.delete(chunk.timestamp);
    if (meta && this.native) {
      const encodeMs = performance.now() - meta.encodeAt;
      this.encodeMs.add(encodeMs);
      this.counts.encoded++;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      this.sendNative(
        this.native,
        {
          seq: meta.poseId,
          kind: this.options.codec === 'hevc' ? 'hevc' : 'h264',
          key: chunk.type === 'key',
          head: meta.pose,
          ipd: meta.ipd,
          renderMs: meta.renderMs,
          encodeMs,
        },
        data,
      );
      return;
    }
    const video = this.session?.video;
    if (!meta || !video || video.readyState !== 'open') return;
    const now = performance.now();
    const encodeMs = now - meta.encodeAt;
    this.encodeMs.add(encodeMs);
    this.counts.encoded++;
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    const buffers = packFrame(data, {
      frame: chunk.timestamp / 1000,
      key: chunk.type === 'key',
      poseId: meta.poseId,
      pose: meta.pose,
      poseAt: meta.poseAt,
      renderMs: meta.renderMs,
      encodeMs,
      sentAt: now,
      predictMs: meta.predict,
    });
    try {
      for (const buffer of buffers) video.send(buffer);
      this.counts.sent++;
      this.counts.bytes += data.byteLength;
    } catch (error) {
      console.warn('[fernrender] Senden', error);
      this.wantKey = true;
    }
  }

  // --- Nativer Host ------------------------------------------------------------

  /** `u32 Länge | Kopf (JSON) | Daten` — Gegenstück: `native/mac-host/…/ChromeSource.swift`. */
  private sendNative(ws: WebSocket, meta: Record<string, unknown>, data: Uint8Array): void {
    const head = new TextEncoder().encode(
      JSON.stringify({
        ...meta,
        w: this.canvas.width,
        h: this.canvas.height,
        fovY: this.options.fovY,
      }),
    );
    const out = new Uint8Array(4 + head.byteLength + data.byteLength);
    new DataView(out.buffer).setUint32(0, head.byteLength, true);
    out.set(head, 4);
    out.set(data, 4 + head.byteLength);
    ws.send(out);
    this.counts.sent++;
    this.counts.bytes += data.byteLength;
  }

  // --- Rückfall: Videospur ----------------------------------------------------

  private async attachTrack(session: Session): Promise<void> {
    const stream = this.canvas.captureStream(0);
    const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    if (!track) return;
    track.contentHint = 'motion';
    session.track = track;
    const transceiver = session.pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
    if (!transceiver) return;
    transceiver.direction = 'sendonly';
    await transceiver.sender.replaceTrack(track);
  }

  private async tuneSender(session: Session): Promise<void> {
    const sender = session.pc.getSenders().find((s) => s.track?.kind === 'video');
    if (!sender) return;
    const params = sender.getParameters() as RTCRtpSendParameters & {
      degradationPreference?: string;
    };
    params.encodings = (params.encodings.length ? params.encodings : [{}]).map((e) => ({
      ...e,
      maxBitrate: this.options.mbps * 1e6,
      maxFramerate: this.options.fps,
    }));
    params.degradationPreference = 'maintain-resolution';
    await sender.setParameters(params).catch((error: unknown) => console.warn(error));
  }

  /** Die Posennummer als Blöcke oben ins Bild (nur Rückfall-Weg). */
  private drawStrip(id: number): void {
    const gl = this.gl;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const bits = stripBits(id);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.SCISSOR_TEST);
    bits.forEach((on, i) => {
      const x0 = Math.round((i * width) / bits.length);
      const x1 = Math.round(((i + 1) * width) / bits.length);
      gl.scissor(x0, height - STRIP, x1 - x0, STRIP);
      const v = on ? 1 : 0;
      gl.clearColor(v, v, v, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    });
    this.app.renderer.resetState();
  }

  // --- Zahlen -------------------------------------------------------------------

  private async report(): Promise<void> {
    const session = this.session;
    const counts = this.counts;
    this.counts = { poses: 0, rendered: 0, encoded: 0, sent: 0, skipped: 0, bytes: 0 };
    if (!session) {
      if (this.native) {
        console.info(
          `[fernrender] host ${JSON.stringify({
            mode: 'native',
            poses: counts.poses,
            rendered: counts.rendered,
            sent: counts.sent,
            skipped: counts.skipped,
            mbps: +((counts.bytes * 8) / 1e6).toFixed(1),
            renderMs: +this.renderMs.median().toFixed(1),
            encodeMs: +this.encodeMs.median().toFixed(1),
          })}`,
        );
      }
      return;
    }
    const values: Record<string, number | string> = {
      mode: session.mode,
      size: `${this.canvas.width}x${this.canvas.height}`,
      poses: counts.poses,
      rendered: counts.rendered,
      encoded: counts.encoded,
      sent: counts.sent,
      skipped: counts.skipped,
      mbps: +((counts.bytes * 8) / 1e6).toFixed(1),
      renderMs: +this.renderMs.median().toFixed(1),
      encodeMs: +this.encodeMs.median().toFixed(1),
    };
    const stats = await session.pc.getStats().catch(() => null);
    stats?.forEach((report: Record<string, unknown>) => {
      if (
        report['type'] === 'candidate-pair' &&
        report['nominated'] &&
        report['state'] === 'succeeded'
      ) {
        values['rttMs'] = Math.round(Number(report['currentRoundTripTime'] ?? 0) * 1000 * 10) / 10;
        const local = stats.get(String(report['localCandidateId'])) as
          Record<string, unknown> | undefined;
        const remote = stats.get(String(report['remoteCandidateId'])) as
          Record<string, unknown> | undefined;
        values['path'] = `${String(local?.['candidateType'])}/${String(remote?.['candidateType'])}`;
      }
      if (report['type'] === 'outbound-rtp' && report['kind'] === 'video') {
        values['encoder'] = String((report['encoderImplementation'] as string | undefined) ?? '');
        values['limit'] = String((report['qualityLimitationReason'] as string | undefined) ?? '');
      }
    });
    this.sendCtl({ t: 'stats', from: 'host', values });
    console.info(`[fernrender] host ${JSON.stringify(values)}`);
    if (Object.keys(this.clientStats).length) {
      console.info(`[fernrender] client ${JSON.stringify(this.clientStats)}`);
    }
  }
}

/**
 * **Die Bitrate gleich hoch anfangen lassen** (nur Rückfall-Weg): Chrome
 * beginnt eine Videospur sonst mit ein paar hundert kbit/s und tastet sich
 * hoch — die ersten Sekunden sind Matsch. Gelesen wird das vom Sender aus der
 * Gegenbeschreibung, also kommt es in das Angebot des Clients.
 */
function boostBitrate(sdp: string, mbps: number): string {
  const kbps = Math.round(mbps * 1000);
  return sdp.replace(/^(a=fmtp:\d+ .*)$/gm, (line) =>
    line.includes('x-google-')
      ? line
      : `${line};x-google-start-bitrate=${Math.round(kbps * 0.8)};x-google-max-bitrate=${kbps};x-google-min-bitrate=${Math.round(kbps / 4)}`,
  );
}

/** Aus `main.ts`: Host starten, wenn die Adresse darum bittet. */
export async function startRenderHost(app: App, options: RenderHostOptions): Promise<RenderHost> {
  const host = new RenderHost(app, options);
  (globalThis as { bgvrHost?: RenderHost }).bgvrHost = host;
  await host.start();
  return host;
}
