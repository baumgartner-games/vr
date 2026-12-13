/**
 * **Fernrendern: was zwischen Mac und Brille hin- und hergeht** — ohne
 * Renderer, ohne WebRTC, damit es sich prüfen lässt (`protocol.test.ts`).
 *
 * Gewünscht: _„ob wir meinen mac als rechenleistung nutzen könnten für die
 * renderings. Dann wäre die quest im browser nur eine art joystick und rendert
 * das bild vom mac"_. Die Brille schickt je Bild ihre Pose und ihre Knöpfe
 * (`PoseMessage`), der Mac rechnet die Welt und schickt ein Video zurück; in
 * jedem Videobild steht oben ein **Streifen aus Blöcken** mit der Nummer der
 * Pose, mit der es gerechnet wurde (`writeStrip`/`readStrip`). Über einen
 * Datenkanal käme die Nummer nicht sicher zum richtigen Bild — der Streifen
 * steckt im Bild selbst und kann sich nicht verspäten.
 *
 * Näheres in `docs/agents/fernrendern.md`.
 */

/** Position + Drehung, flach: `[x, y, z, qx, qy, qz, qw]`. */
export type Pose7 = [number, number, number, number, number, number, number];

/** Ein Controller, so wie ihn die Brille sieht — Knöpfe und Achsen in der Reihenfolge des Gamepads. */
export interface HandState {
  /** Pose des Zielstrahls (`targetRaySpace`), im Raum der Brille. */
  p: Pose7;
  /** `gamepad.buttons[i].value`, Index wie in xr-standard. */
  b: number[];
  /** `gamepad.axes`, Index wie in xr-standard (2/3 = Stick). */
  a: number[];
}

/** Eine Pose der Brille, je Bild einmal über den unzuverlässigen Kanal. */
export interface PoseMessage {
  t: 'p';
  /** Laufende Nummer, 16 Bit — die steht später im Bildstreifen. */
  i: number;
  /** Kopf (`getViewerPose`), im Raum `local-floor`. */
  h: Pose7;
  /** Augenabstand in Metern, aus den beiden Ansichten der Brille. */
  ipd: number;
  l: HandState | null;
  r: HandState | null;
  /** Winkelgeschwindigkeit des Kopfes, rad/s, im Raum `local-floor` (Weltachsen). */
  w: [number, number, number];
  /** Geschwindigkeit des Kopfes, m/s. */
  v: [number, number, number];
  /**
   * **Um wie viele ms der Host vorhersagen soll** — die gemessene Zeit von
   * der Ankunft der Pose beim Host bis das Bild in der Brille steht. Misst
   * der Client, weil nur er das Ende kennt.
   */
  pr: number;
}

/** Was der Mac über sein Bild sagt — einmal nach dem Verbinden und bei jeder Änderung. */
export interface StreamInfo {
  t: 'info';
  /** Bildbreite beider Augen zusammen und Höhe, in Pixeln. */
  width: number;
  height: number;
  /** Senkrechtes Sichtfeld je Auge in Grad (symmetrisch, wie IWER rechnet). */
  fovY: number;
  fps: number;
  /** Höhe des Nummernstreifens oben im Bild, in Pixeln. */
  strip: number;
}

/** Zahlen zum Mitschreiben — Mac → Brille und Brille → Mac, einmal je Sekunde. */
export interface StatsMessage {
  t: 'stats';
  from: 'host' | 'client';
  values: Record<string, number | string>;
}

/**
 * Auf dem zuverlässigen Kanal: Bildformat, Uhrvergleich, Schlüsselbild-Bitte.
 *
 * `config` sagt dem Decoder, was kommt (WebCodecs). `ping`/`pong` messen die
 * Laufzeit und den Unterschied der beiden Uhren — ohne den ließe sich nicht
 * sagen, wie lange die Pose hinauf und das Bild herunter braucht, nur beides
 * zusammen.
 */
export type ControlMessage =
  | StreamInfo
  | StatsMessage
  | { t: 'config'; codec: string; width: number; height: number }
  | { t: 'key' }
  | { t: 'ping'; c: number }
  | { t: 'pong'; c: number; h: number };

/** Wie ein Render-Host sich im Kopplungsraum meldet. */
export interface HostAnnounce {
  name: string;
  width: number;
  height: number;
  fps: number;
  world: string;
}

/** Wie viele Blöcke der Streifen hat: 16 Bit Nummer, 16 Bit ihr Gegenteil zur Probe. */
export const STRIP_BITS = 32;

/**
 * **Die Nummer als Blöcke** — `true` heißt weiß. Die zweite Hälfte ist die
 * erste verneint: Ein Bild, in dem der Streifen kaputt ist (Kodierfehler,
 * halbes Bild, kein Streifen), liest sich dann nicht als falsche Nummer,
 * sondern als gar keine.
 */
export function stripBits(id: number): boolean[] {
  const value = id & 0xffff;
  const bits: boolean[] = [];
  for (let i = 0; i < 16; i++) bits.push(((value >> i) & 1) === 1);
  for (let i = 0; i < 16; i++) bits.push(((value >> i) & 1) === 0);
  return bits;
}

/**
 * **Die Nummer aus den Helligkeiten der Blockmitten** (0–255, eine je Block).
 * `null`, wenn die Probe nicht aufgeht.
 */
export function readStrip(luma: ArrayLike<number>): number | null {
  if (luma.length < STRIP_BITS) return null;
  let value = 0;
  for (let i = 0; i < 16; i++) {
    const on = luma[i]! > 127;
    const check = luma[i + 16]! > 127;
    if (on === check) return null;
    if (on) value |= 1 << i;
  }
  return value;
}

/** Die nächste Posennummer, 16 Bit im Kreis. */
export function nextPoseId(id: number): number {
  return (id + 1) & 0xffff;
}

/**
 * **Der Raum zum Finden der Hosts** — aus dem Kopplungscode, den man einmal
 * eintippt. Eigener Namensraum, damit ein Spielraum mit demselben Wort nicht
 * plötzlich einen Mac als Mitspieler hat.
 */
export function pairingRoom(code: string): string {
  return `fernrender-${code.trim().toLowerCase()}`;
}

/**
 * **Wie groß die Ebene für ein Auge ist** — in der Entfernung `distance`,
 * damit das Bild genau den Kegel füllt, aus dem es gerechnet wurde.
 *
 * Der Streifen oben gehört nicht zum Bild: Die Ebene endet darunter, und
 * ihre Mitte rutscht um die halbe Streifenhöhe nach unten.
 */
export function eyePlane(
  info: Pick<StreamInfo, 'width' | 'height' | 'fovY' | 'strip'>,
  distance: number,
): { width: number; height: number; centerY: number; vTop: number } {
  const tanY = Math.tan(((info.fovY / 2) * Math.PI) / 180);
  const aspect = info.width / 2 / info.height;
  const fullHeight = 2 * distance * tanY;
  const cut = info.strip / info.height;
  const height = fullHeight * (1 - cut);
  return {
    width: fullHeight * aspect,
    height,
    centerY: -(fullHeight * cut) / 2,
    vTop: 1 - cut,
  };
}

/** Eine Zahl, die über das Netz kam, oder `fallback`. */
function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function pose7(value: unknown): Pose7 | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  const out = value.map((v) => num(v)) as Pose7;
  return out;
}

function vec3(value: unknown): [number, number, number] {
  if (!Array.isArray(value)) return [0, 0, 0];
  return [num(value[0]), num(value[1]), num(value[2])];
}

function hand(value: unknown): HandState | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const p = pose7(raw['p']);
  if (!p) return null;
  const list = (v: unknown): number[] =>
    Array.isArray(v) ? v.slice(0, 16).map((x) => num(x)) : [];
  return { p, b: list(raw['b']), a: list(raw['a']) };
}

/**
 * **Eine Pose aus dem Netz, geputzt** — oder `null`. Was hereinkommt, setzt
 * auf dem Mac den Kopf der nachgestellten Brille; ein `NaN` darin wäre ein
 * schwarzes Bild ohne Fehlermeldung.
 */
export function parsePose(value: unknown): PoseMessage | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw['t'] !== 'p') return null;
  const h = pose7(raw['h']);
  if (!h) return null;
  return {
    t: 'p',
    i: num(raw['i']) & 0xffff,
    h,
    ipd: Math.min(0.08, Math.max(0.05, num(raw['ipd'], 0.063))),
    l: hand(raw['l']),
    r: hand(raw['r']),
    w: vec3(raw['w']),
    v: vec3(raw['v']),
    pr: Math.min(200, Math.max(0, num(raw['pr']))),
  };
}

/**
 * **Ein kodiertes Bild auf dem Datenkanal** — in Stücke geschnitten, weil ein
 * Datenkanal ohne Wiederholung (`maxRetransmits: 0`) eine Nachricht nur ganz
 * oder gar nicht zustellt und große Nachrichten in SCTP ohnehin zerlegt
 * werden. Jedes Stück trägt den ganzen Kopf: Wer irgendeines bekommt, weiß,
 * zu welchem Bild es gehört und wie viele noch fehlen.
 */
export interface FrameHeader {
  /** Laufende Bildnummer des Hosts, 32 Bit. */
  frame: number;
  key: boolean;
  chunk: number;
  chunks: number;
  /** Die Nummer der Pose, mit der gerechnet wurde (aus `PoseMessage.i`). */
  poseId: number;
  /** Die Kopfpose, mit der wirklich gerechnet wurde — schon vorhergesagt. */
  pose: Pose7;
  /** Uhr des Hosts (`performance.now()`), als die Pose ankam. */
  poseAt: number;
  /** Ab Ankunft der Pose bis das Bild gezeichnet war, ms. */
  renderMs: number;
  /** Vom `encode()` bis das kodierte Bild da war, ms. */
  encodeMs: number;
  /** Uhr des Hosts, als das erste Stück hinausging. */
  sentAt: number;
  /** Um wie viele ms der Host die Pose vorhergesagt hat. */
  predictMs: number;
}

/** Bytes vor den Nutzdaten jedes Stücks. */
export const FRAME_HEADER_BYTES = 72;
/** Nutzdaten je Stück — klein genug für jeden Browser, groß genug für wenig Kopf. */
export const CHUNK_BYTES = 16 * 1024;
/** Erstes Byte eines Bildstücks — Platz für andere Sorten später. */
const KIND_FRAME = 1;

export function writeFrameHeader(view: DataView, h: FrameHeader): void {
  view.setUint8(0, KIND_FRAME);
  view.setUint8(1, h.key ? 1 : 0);
  view.setUint16(2, h.chunk, true);
  view.setUint16(4, h.chunks, true);
  view.setUint16(6, h.poseId & 0xffff, true);
  view.setUint32(8, h.frame >>> 0, true);
  for (let i = 0; i < 7; i++) view.setFloat32(12 + i * 4, h.pose[i]!, true);
  view.setFloat64(40, h.poseAt, true);
  view.setFloat32(48, h.renderMs, true);
  view.setFloat32(52, h.encodeMs, true);
  view.setFloat64(56, h.sentAt, true);
  view.setFloat32(64, h.predictMs, true);
}

export function readFrameHeader(view: DataView): FrameHeader | null {
  if (view.byteLength < FRAME_HEADER_BYTES || view.getUint8(0) !== KIND_FRAME) return null;
  const pose = [] as unknown as Pose7;
  for (let i = 0; i < 7; i++) pose.push(view.getFloat32(12 + i * 4, true));
  return {
    key: view.getUint8(1) === 1,
    chunk: view.getUint16(2, true),
    chunks: view.getUint16(4, true),
    poseId: view.getUint16(6, true),
    frame: view.getUint32(8, true),
    pose,
    poseAt: view.getFloat64(40, true),
    renderMs: view.getFloat32(48, true),
    encodeMs: view.getFloat32(52, true),
    sentAt: view.getFloat64(56, true),
    predictMs: view.getFloat32(64, true),
  };
}

/** Ein kodiertes Bild in Stücke mit Kopf — Host-Seite. */
export function packFrame(
  data: Uint8Array,
  header: Omit<FrameHeader, 'chunk' | 'chunks'>,
): ArrayBuffer[] {
  const chunks = Math.max(1, Math.ceil(data.byteLength / CHUNK_BYTES));
  const out: ArrayBuffer[] = [];
  for (let chunk = 0; chunk < chunks; chunk++) {
    const part = data.subarray(chunk * CHUNK_BYTES, (chunk + 1) * CHUNK_BYTES);
    const buffer = new ArrayBuffer(FRAME_HEADER_BYTES + part.byteLength);
    writeFrameHeader(new DataView(buffer), { ...header, chunk, chunks });
    new Uint8Array(buffer, FRAME_HEADER_BYTES).set(part);
    out.push(buffer);
  }
  return out;
}

/** Ein vollständig angekommenes Bild. */
export interface AssembledFrame {
  header: FrameHeader;
  data: Uint8Array;
  /** Uhr des Clients, als das letzte Stück ankam. */
  completeAt: number;
}

/**
 * **Bilder wieder zusammensetzen** — Client-Seite.
 *
 * Bilder kommen in Reihenfolge des Hosts, Stücke können fehlen oder (selten)
 * vertauscht sein. Ein Bild gilt als **verloren**, sobald ein jüngeres
 * vollständig ist; dann ist die Kette der P-Bilder gerissen und der Decoder
 * braucht ein Schlüsselbild (`lost` zählt mit, `needKey` sagt es dem Aufrufer).
 */
export class FrameAssembler {
  private parts = new Map<
    number,
    { header: FrameHeader; pieces: (Uint8Array | null)[]; have: number }
  >();
  /** Die Nummer des zuletzt ausgelieferten Bildes. */
  private last = -1;
  lost = 0;
  /** Seit dem letzten Verlust kein Schlüsselbild — P-Bilder nicht dekodieren. */
  needKey = true;

  /** Ein Stück hinein; ein Bild heraus, wenn es damit vollständig ist und dekodiert werden darf. */
  push(buffer: ArrayBuffer, now: number): AssembledFrame | null {
    const header = readFrameHeader(new DataView(buffer));
    if (!header || header.chunks === 0 || header.chunk >= header.chunks) return null;
    if (header.frame <= this.last) return null;
    let entry = this.parts.get(header.frame);
    if (!entry) {
      entry = { header, pieces: new Array<Uint8Array | null>(header.chunks).fill(null), have: 0 };
      this.parts.set(header.frame, entry);
    }
    if (entry.pieces[header.chunk]) return null;
    entry.pieces[header.chunk] = new Uint8Array(buffer, FRAME_HEADER_BYTES);
    entry.have++;
    if (entry.have < header.chunks) return null;

    // Vollständig. Alles Ältere, das noch fehlt, ist verloren.
    const frame = header.frame;
    for (const older of [...this.parts.keys()]) if (older < frame) this.parts.delete(older);
    // Die Lücke zählt alles dazwischen: was nie kam und was unvollständig blieb.
    if (this.last >= 0 && frame > this.last + 1) {
      this.lost += frame - this.last - 1;
      this.needKey = true;
    }
    this.parts.delete(frame);
    this.last = frame;
    if (this.needKey && !entry.header.key) return null;
    if (entry.header.key) this.needKey = false;
    const size = entry.pieces.reduce((sum, piece) => sum + (piece?.byteLength ?? 0), 0);
    const data = new Uint8Array(size);
    let at = 0;
    for (const piece of entry.pieces) {
      data.set(piece!, at);
      at += piece!.byteLength;
    }
    return { header: entry.header, data, completeAt: now };
  }

  /** Nach einer neuen Verbindung oder einem Decoder-Neustart. */
  reset(): void {
    this.parts.clear();
    this.last = -1;
    this.needKey = true;
  }
}

/**
 * **Die Kopfpose um `ms` vorhersagen** — Drehung um die Winkelgeschwindigkeit
 * (Weltachsen, also von links an die Drehung multipliziert), Ort geradeaus
 * weiter. Mehr als 100 ms sagt niemand vorher: Dann ist das Bild ohnehin zu
 * alt, und die Vorhersage schösse über jede echte Kopfbewegung hinaus.
 */
export function predictPose(
  pose: Pose7,
  w: readonly [number, number, number],
  v: readonly [number, number, number],
  ms: number,
): Pose7 {
  const dt = Math.min(0.1, Math.max(0, ms / 1000));
  const [x, y, z, qx, qy, qz, qw] = pose;
  const speed = Math.hypot(w[0], w[1], w[2]);
  const angle = speed * dt;
  let out: [number, number, number, number] = [qx, qy, qz, qw];
  if (angle > 1e-6) {
    const s = Math.sin(angle / 2) / speed;
    const dx = w[0] * s;
    const dy = w[1] * s;
    const dz = w[2] * s;
    const dw = Math.cos(angle / 2);
    // d * q
    out = [
      dw * qx + dx * qw + dy * qz - dz * qy,
      dw * qy - dx * qz + dy * qw + dz * qx,
      dw * qz + dx * qy - dy * qx + dz * qw,
      dw * qw - dx * qx - dy * qy - dz * qz,
    ];
    const n = Math.hypot(...out);
    out = [out[0] / n, out[1] / n, out[2] / n, out[3] / n];
  }
  return [x + v[0] * dt, y + v[1] * dt, z + v[2] * dt, ...out];
}
