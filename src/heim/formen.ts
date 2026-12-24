/**
 * Rechnen und Netze für den gemeinsamen Kern (`kern.ts`). **Ohne three.js und ohne DOM**: Derselbe
 * Code läuft im Browser und in QuickJS in der Quest-App (`native/heim`).
 */
import moebel from './moebel.json';

export type V3 = [number, number, number];
export type Farbe = [number, number, number];
export type M4 = Float32Array;

export const farbe = (hex: string): Farbe => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Lage aus Ort, Drehung um y (Gier), Nicken um x, Rollen um z und Maßstab; spaltenweise wie in GL. */
export function lage(
  x: number,
  y: number,
  z: number,
  gier = 0,
  nick = 0,
  roll = 0,
  sx = 1,
  sy = sx,
  sz = sx,
): M4 {
  const a = Math.cos(gier),
    b = Math.sin(gier),
    c = Math.cos(nick),
    d = Math.sin(nick),
    e = Math.cos(roll),
    f = Math.sin(roll);
  return new Float32Array([
    (a * e + b * d * f) * sx,
    c * f * sx,
    (-b * e + a * d * f) * sx,
    0,
    (-a * f + b * d * e) * sy,
    c * e * sy,
    (b * f + a * d * e) * sy,
    0,
    b * c * sz,
    -d * sz,
    a * c * sz,
    0,
    x,
    y,
    z,
    1,
  ]);
}
export function mal(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] =
        a[r]! * b[c * 4]! +
        a[4 + r]! * b[c * 4 + 1]! +
        a[8 + r]! * b[c * 4 + 2]! +
        a[12 + r]! * b[c * 4 + 3]!;
  return o;
}
/** Vektor mit Quaternion (x, y, z, w) drehen. */
export function drehe(q: ArrayLike<number>, v: V3, o = 0): V3 {
  const x = q[o]!,
    y = q[o + 1]!,
    z = q[o + 2]!,
    w = q[o + 3]!;
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ];
}
export const winkel = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Ecke = Ort, Normale, Farbe (9 Zahlen). */
export class Netz {
  v: number[] = [];
  i: number[] = [];

  ecke(p: V3, n: V3, c: Farbe): number {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);
    return this.v.length / 9 - 1;
  }
  /** Viereck, von vorn gegen den Uhrzeigersinn. */
  viereck(a: V3, b: V3, c: V3, d: V3, f: Farbe): this {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    const k = this.ecke(a, n, f);
    this.ecke(b, n, f);
    this.ecke(c, n, f);
    this.ecke(d, n, f);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return this;
  }
  kiste(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, f: Farbe): this {
    this.viereck([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], f);
    this.viereck([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], f);
    this.viereck([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], f);
    this.viereck([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], f);
    this.viereck([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], f);
    return this.viereck([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], f);
  }
  kugel(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    f: Farbe,
    n = 14,
  ): this {
    const h = Math.ceil(n / 2),
      k = this.v.length / 9;
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= n; i++) {
        const a = (j / h) * Math.PI,
          b = (i / n) * Math.PI * 2;
        const p: V3 = [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)];
        const m: V3 = [p[0] / rx, p[1] / ry, p[2] / rz],
          l = Math.hypot(...m);
        this.ecke([x + p[0] * rx, y + p[1] * ry, z + p[2] * rz], [m[0] / l, m[1] / l, m[2] / l], f);
      }
    for (let j = 0; j < h; j++)
      for (let i = 0; i < n; i++) {
        const a = k + j * (n + 1) + i,
          b = a + n + 1;
        this.i.push(a, b, b + 1, a, b + 1, a + 1);
      }
    return this;
  }
  /** Runder Stab von a nach b, an den Enden verschieden dick. */
  stab(a: V3, b: V3, ra: number, rb: number, f: Farbe, n = 8): this {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d) || 1;
    d[0] /= l;
    d[1] /= l;
    d[2] /= l;
    const h: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u: V3 = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]],
      m = Math.hypot(...u);
    u[0] /= m;
    u[1] /= m;
    u[2] /= m;
    const w: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const k = this.v.length / 9;
    for (let i = 0; i <= n; i++) {
      const c = Math.cos((i / n) * Math.PI * 2),
        s = Math.sin((i / n) * Math.PI * 2);
      const r: V3 = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
      this.ecke([a[0] + r[0] * ra, a[1] + r[1] * ra, a[2] + r[2] * ra], r, f);
      this.ecke([b[0] + r[0] * rb, b[1] + r[1] * rb, b[2] + r[2] * rb], r, f);
    }
    for (let i = 0; i < n; i++) {
      const q = k + i * 2;
      this.i.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
    }
    return this;
  }
  /** Ebenes Vieleck in der Höhe y, Blick von oben (oder von unten). Beliebig geformt, ohne Löcher. */
  flaeche(ecken: [number, number][], y: number, f: Farbe, vonUnten = false): this {
    const P = ecken.slice();
    const kreuz = (a: number[], b: number[], c: number[]): number =>
      (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
    let s = 0;
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length]!;
      s += p[0] * q[1] - q[0] * p[1];
    });
    if (s < 0) P.reverse();
    const k = this.v.length / 9,
      n: V3 = [0, vonUnten ? -1 : 1, 0];
    for (const p of P) this.ecke([p[0], y, p[1]], n, f);
    const R = P.map((_, i) => i);
    for (let runde = 0; R.length > 2 && runde < 999; runde++) {
      let i = R.findIndex((_, j) => {
        const a = P[R[(j + R.length - 1) % R.length]!]!,
          b = P[R[j]!]!,
          c = P[R[(j + 1) % R.length]!]!;
        if (kreuz(a, b, c) <= 1e-9) return false;
        return !R.some((q) => {
          const p = P[q]!;
          return (
            p !== a &&
            p !== b &&
            p !== c &&
            kreuz(a, b, p) >= 0 &&
            kreuz(b, c, p) >= 0 &&
            kreuz(c, a, p) >= 0
          );
        });
      });
      if (i < 0) i = 0;
      const a = k + R[(i + R.length - 1) % R.length]!,
        b = k + R[i]!,
        c = k + R[(i + 1) % R.length]!;
      // x nach rechts, z nach vorn: positiv gedreht heißt von oben im Uhrzeigersinn.
      if (vonUnten) this.i.push(a, b, c);
      else this.i.push(a, c, b);
      R.splice(i, 1);
    }
    return this;
  }
}

// --- Möbel aus dem Regal -------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const WERT = new Uint8Array(128);
for (let i = 0; i < 64; i++) WERT[B64.charCodeAt(i)] = i;
/** QuickJS kennt kein `atob`. */
export function vonB64(s: string): Uint8Array {
  let n = (s.length * 3) >> 2;
  if (s.endsWith('==')) n -= 2;
  else if (s.endsWith('=')) n--;
  const o = new Uint8Array(n);
  for (let i = 0, k = 0; i < s.length; i += 4) {
    const w =
      (WERT[s.charCodeAt(i)]! << 18) |
      (WERT[s.charCodeAt(i + 1)]! << 12) |
      (WERT[s.charCodeAt(i + 2)]! << 6) |
      WERT[s.charCodeAt(i + 3)]!;
    if (k < n) o[k++] = w >> 16;
    if (k < n) o[k++] = (w >> 8) & 255;
    if (k < n) o[k++] = w & 255;
  }
  return o;
}
interface Gebacken {
  m: number[];
  p: string;
  n: string;
  c: string;
  i: string;
}
const REGAL = moebel as unknown as Record<string, Gebacken>;
export const gibtsImRegal = (name: string): boolean => name in REGAL;
/** Breite, Höhe, Tiefe des Modells in Regalmaß. */
export const regalMass = (name: string): V3 => REGAL[name]!.m as V3;
/** Modell in der Einheitskiste: x und z von -0,5 bis 0,5, y von 0 bis 1. */
export function regalNetz(name: string): { v: Float32Array; i: Uint32Array } {
  const g = REGAL[name]!;
  const p = new Uint16Array(vonB64(g.p).buffer),
    n = new Int8Array(vonB64(g.n).buffer),
    c = vonB64(g.c),
    ix = new Uint16Array(vonB64(g.i).buffer);
  const v = new Float32Array(p.length * 3);
  for (let k = 0; k < p.length / 3; k++)
    for (let a = 0; a < 3; a++) {
      v[k * 9 + a] = p[k * 3 + a]! / 65535 - (a === 1 ? 0 : 0.5);
      v[k * 9 + 3 + a] = n[k * 3 + a]! / 127;
      v[k * 9 + 6 + a] = c[k * 3 + a]! / 255;
    }
  return { v, i: Uint32Array.from(ix) };
}
