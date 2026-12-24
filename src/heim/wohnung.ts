/** Was eine Wohnung ist (Datei `wohnung.json` auf dem Mac), wie sie gebaut wird und wo man laufen kann. */
import { farbe, gibtsImRegal, lage, Netz, type Farbe } from './formen';

export type Punkt = [number, number];
export interface Oeffnung {
  von: number;
  bis: number;
  unten: number;
  oben: number;
  art: 'tuer' | 'fenster';
}
export interface Wand {
  a: Punkt;
  b: Punkt;
  d: number;
  oeffnungen?: Oeffnung[];
}
export interface Raum {
  name: string;
  ecken: Punkt[];
  boden: string;
}
export interface Moebel {
  id: string;
  name: string;
  /** Modell aus dem Regal, `drucker3d` oder `kiste`. */
  modell: string;
  x: number;
  z: number;
  /** Unterkante über dem Boden. */
  y?: number;
  /** Grad, 0 = Vorderseite nach +z. */
  dreh: number;
  b: number;
  h: number;
  t: number;
  farbe?: string;
  /** Lässt sich öffnen. `inhalt` fehlt, solange niemand hineingesehen hat. */
  behaelter?: boolean;
  inhalt?: string[];
  gesehen?: string;
}
export interface Wohnung {
  name: string;
  hoehe: number;
  raeume: Raum[];
  waende: Wand[];
  moebel: Moebel[];
  start: Punkt;
  /** Fotorealistische Hülle (`foto.ts`). Wände und Möbel werden dann nicht gemalt, sie tragen nur Wege und Namen. */
  foto?: { name: string; versatz: [number, number, number] };
  /** Unbegehbare Kästen x0, x1, z0, z1. */
  hindernisse?: number[][];
}

export const WAND = farbe('#efe9df');
const LEISTE = farbe('#ffffff');

export function wandNetz(w: Wohnung): Netz {
  const n = new Netz();
  for (const s of w.waende) {
    const dx = s.b[0] - s.a[0],
      dz = s.b[1] - s.a[1],
      l = Math.hypot(dx, dz),
      ux = dx / l,
      uz = dz / l,
      d = s.d / 2;
    const quader = (u0: number, u1: number, y0: number, y1: number, f: Farbe, dd = d): void => {
      if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
      const p = (u: number, q: number, y: number): [number, number, number] => [
        s.a[0] + ux * u - uz * q,
        y,
        s.a[1] + uz * u + ux * q,
      ];
      n.viereck(p(u0, dd, y0), p(u1, dd, y0), p(u1, dd, y1), p(u0, dd, y1), f);
      n.viereck(p(u1, -dd, y0), p(u0, -dd, y0), p(u0, -dd, y1), p(u1, -dd, y1), f);
      n.viereck(p(u1, dd, y0), p(u1, -dd, y0), p(u1, -dd, y1), p(u1, dd, y1), f);
      n.viereck(p(u0, -dd, y0), p(u0, dd, y0), p(u0, dd, y1), p(u0, -dd, y1), f);
      n.viereck(p(u0, dd, y1), p(u1, dd, y1), p(u1, -dd, y1), p(u0, -dd, y1), f);
      n.viereck(p(u0, -dd, y0), p(u1, -dd, y0), p(u1, dd, y0), p(u0, dd, y0), f);
    };
    let u = -d;
    const stueck = (bis: number): void => {
      quader(u, bis, 0, w.hoehe, WAND);
      quader(u, bis, 0, 0.06, LEISTE, d + 0.012);
    };
    for (const o of [...(s.oeffnungen ?? [])].sort((a, b) => a.von - b.von)) {
      stueck(o.von);
      quader(o.von, o.bis, 0, o.unten, WAND);
      quader(o.von, o.bis, o.oben, w.hoehe, WAND);
      const r = 0.05;
      quader(o.von, o.von + r, o.unten, o.oben, LEISTE, d + 0.015);
      quader(o.bis - r, o.bis, o.unten, o.oben, LEISTE, d + 0.015);
      quader(o.von, o.bis, o.oben - r, o.oben, LEISTE, d + 0.015);
      if (o.art === 'fenster') {
        quader(o.von, o.bis, o.unten, o.unten + r, LEISTE, d + 0.05);
        quader(
          (o.von + o.bis) / 2 - 0.02,
          (o.von + o.bis) / 2 + 0.02,
          o.unten,
          o.oben,
          LEISTE,
          0.03,
        );
      }
      u = o.bis;
    }
    stueck(l + d);
  }
  return n;
}
export function bodenNetz(w: Wohnung): Netz {
  const n = new Netz();
  for (const r of w.raeume) n.flaeche(r.ecken, 0, farbe(r.boden));
  return n;
}

/** Drucker und Kisten: gibt es im Regal nicht. In der Einheitskiste gebaut wie `regalNetz`. */
export function eigenesNetz(m: Moebel): Netz {
  const n = new Netz(),
    g = farbe(m.farbe ?? (m.modell === 'drucker3d' ? '#3a3d42' : '#c9b79c'));
  if (m.modell !== 'drucker3d') return n.kiste(-0.5, 0, -0.5, 0.5, 1, 0.5, g);
  const dunkel = farbe('#16181b'),
    hell = farbe('#dfe6ea'),
    orange = farbe('#f0832a');
  n.kiste(-0.5, 0, -0.5, 0.5, 0.12, 0.5, g).kiste(-0.5, 0.88, -0.5, 0.5, 1, 0.5, g);
  n.kiste(-0.5, 0.12, -0.5, -0.44, 0.88, 0.5, g)
    .kiste(0.44, 0.12, -0.5, 0.5, 0.88, 0.5, g)
    .kiste(-0.44, 0.12, -0.5, 0.44, 0.88, -0.44, dunkel);
  n.kiste(-0.36, 0.3, -0.34, 0.36, 0.33, 0.36, dunkel).kiste(
    -0.1,
    0.33,
    -0.08,
    0.1,
    0.44,
    0.1,
    orange,
  );
  n.kiste(-0.44, 0.74, -0.04, 0.44, 0.77, 0.02, hell).kiste(
    -0.02,
    0.62,
    -0.09,
    0.14,
    0.8,
    0.07,
    hell,
  );
  return n.kiste(-0.42, 0.9, 0.5, -0.12, 0.98, 0.52, hell);
}
export const modellSchluessel = (m: Moebel): string =>
  gibtsImRegal(m.modell)
    ? m.modell
    : `${m.modell === 'drucker3d' ? 'drucker3d' : 'kiste'}|${m.farbe ?? ''}`;
export const moebelLage = (m: Moebel): Float32Array =>
  lage(m.x, m.y ?? 0, m.z, (m.dreh * Math.PI) / 180, 0, 0, m.b, m.h, m.t);

// --- Wege ----------------------------------------------------------------------

const Z = 0.1;
export class Wege {
  private x0 = Infinity;
  private z0 = Infinity;
  private b = 0;
  private t = 0;
  private frei: Uint8Array;

  constructor(w: Wohnung, radius = 0.16) {
    let x1 = -Infinity,
      z1 = -Infinity;
    for (const r of w.raeume)
      for (const [x, z] of r.ecken) {
        this.x0 = Math.min(this.x0, x);
        this.z0 = Math.min(this.z0, z);
        x1 = Math.max(x1, x);
        z1 = Math.max(z1, z);
      }
    this.b = Math.ceil((x1 - this.x0) / Z) + 1;
    this.t = Math.ceil((z1 - this.z0) / Z) + 1;
    this.frei = new Uint8Array(this.b * this.t);
    for (let j = 0; j < this.t; j++)
      for (let i = 0; i < this.b; i++) {
        const x = this.x0 + i * Z,
          z = this.z0 + j * Z;
        let ok =
          w.raeume.some((r) => drin(r.ecken, x, z)) || w.waende.some((s) => inTuer(s, x, z, 0));
        for (const s of w.waende) if (ok && wandNah(s, x, z, radius)) ok = false;
        for (const h of w.hindernisse ?? [])
          if (
            ok &&
            Math.hypot(Math.max(h[0]! - x, 0, x - h[1]!), Math.max(h[2]! - z, 0, z - h[3]!)) <
              radius
          )
            ok = false;
        for (const m of w.moebel) {
          if (!ok) break;
          if (m.modell === 'teppich' || m.modell === 'marke' || (m.y ?? 0) > 0.6) continue;
          const a = (m.dreh * Math.PI) / 180,
            dx = x - m.x,
            dz = z - m.z;
          const u = dx * Math.cos(a) - dz * Math.sin(a),
            v = dx * Math.sin(a) + dz * Math.cos(a);
          if (Math.abs(u) < m.b / 2 + radius && Math.abs(v) < m.t / 2 + radius) ok = false;
        }
        this.frei[j * this.b + i] = ok ? 1 : 0;
      }
  }
  begehbar(x: number, z: number): boolean {
    const i = Math.round((x - this.x0) / Z),
      j = Math.round((z - this.z0) / Z);
    return i >= 0 && j >= 0 && i < this.b && j < this.t && this.frei[j * this.b + i] === 1;
  }
  /** Nächster freier Punkt. */
  naechster(x: number, z: number): Punkt {
    let best: Punkt = [x, z],
      d = Infinity;
    for (let k = 0; k < this.frei.length; k++) {
      if (!this.frei[k]) continue;
      const px = this.x0 + (k % this.b) * Z,
        pz = this.z0 + Math.floor(k / this.b) * Z,
        e = (px - x) ** 2 + (pz - z) ** 2;
      if (e < d) {
        d = e;
        best = [px, pz];
      }
    }
    return best;
  }
  /** A* auf dem Gitter, danach glattgezogen. Leer, wenn es keinen Weg gibt. */
  weg(von: Punkt, nach: Punkt): Punkt[] {
    const a = this.naechster(...von),
      z = this.naechster(...nach),
      nr = (p: Punkt): number =>
        Math.round((p[1] - this.z0) / Z) * this.b + Math.round((p[0] - this.x0) / Z);
    const s = nr(a),
      e = nr(z),
      zx = e % this.b,
      zz = Math.floor(e / this.b);
    const g = new Float32Array(this.frei.length).fill(Infinity),
      her = new Int32Array(this.frei.length).fill(-1);
    const h = (k: number): number => Math.hypot((k % this.b) - zx, Math.floor(k / this.b) - zz);
    // Haufen aus [f, k]
    const H: [number, number][] = [[h(s), s]];
    g[s] = 0;
    while (H.length) {
      const [f, k] = H[0]!,
        l = H.pop()!;
      if (H.length) {
        H[0] = l;
        for (let i = 0; ;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < H.length && H[c]![0] < H[m]![0]) m = c;
          if (m === i) break;
          [H[i], H[m]] = [H[m]!, H[i]!];
          i = m;
        }
      }
      if (k === e) break;
      if (f > g[k]! + h(k) + 1e-3) continue;
      const x = k % this.b,
        y = Math.floor(k / this.b);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx,
            ny = y + dy,
            q = ny * this.b + nx;
          if (nx < 0 || ny < 0 || nx >= this.b || ny >= this.t || !this.frei[q]) continue;
          if (dx && dy && (!this.frei[y * this.b + nx] || !this.frei[ny * this.b + x])) continue;
          const c = g[k]! + (dx && dy ? 1.4142 : 1);
          if (c >= g[q]!) continue;
          g[q] = c;
          her[q] = k;
          H.push([c + h(q), q]);
          for (let i = H.length - 1; i > 0;) {
            const p = (i - 1) >> 1;
            if (H[p]![0] <= H[i]![0]) break;
            [H[i], H[p]] = [H[p]!, H[i]!];
            i = p;
          }
        }
    }
    if (s !== e && her[e] === -1) return [];
    const P: Punkt[] = [];
    for (let k = e; k !== -1; k = her[k]!)
      P.unshift([this.x0 + (k % this.b) * Z, this.z0 + Math.floor(k / this.b) * Z]);
    const o: Punkt[] = [P[0]!];
    for (let i = 0; i < P.length - 1;) {
      let j = P.length - 1;
      while (j > i + 1 && !this.sicht(P[i]!, P[j]!)) j--;
      o.push(P[j]!);
      i = j;
    }
    return o;
  }
  private sicht(a: Punkt, b: Punkt): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
    for (let i = 0; i <= n; i++)
      if (!this.begehbar(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n))
        return false;
    return true;
  }
}
export function drin(P: Punkt[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i]!,
      b = P[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function wandMass(s: Wand, x: number, z: number): { u: number; q: number; l: number } {
  const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]),
    ux = (s.b[0] - s.a[0]) / l,
    uz = (s.b[1] - s.a[1]) / l,
    dx = x - s.a[0],
    dz = z - s.a[1];
  return { u: dx * ux + dz * uz, q: Math.abs(-dx * uz + dz * ux), l };
}
function inTuer(s: Wand, x: number, z: number, r: number): boolean {
  const { u, q } = wandMass(s, x, z);
  return (
    q <= s.d / 2 + 0.2 &&
    (s.oeffnungen ?? []).some((o) => o.art === 'tuer' && u > o.von + r && u < o.bis - r)
  );
}
function wandNah(s: Wand, x: number, z: number, r: number): boolean {
  const { u, q, l } = wandMass(s, x, z);
  return u > -r && u < l + r && q < s.d / 2 + r && !inTuer(s, x, z, r);
}
