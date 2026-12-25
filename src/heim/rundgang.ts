/**
 * **Beim Herumlaufen die Wohnung kennenlernen.**
 *
 * - `Ortung`: legt gemessene Wandpunkte und den gelaufenen Weg auf den Grundriss → in welchem Raum stehe ich?
 *   Rechnet auf dem Mac (`tools/heim/server.mjs`), die Brille schickt nur Messwerte.
 * - `flaechen`/`sieht`: Wände, Decke und Boden in Stücken; welche hat ein Foto schon gezeigt?
 * - `Rundgang`: läuft im Kern mit und löst aus, wenn jemand ruhig auf etwas schaut, das noch fehlt.
 */
import { drehe, type V3 } from './formen';

export interface Grundriss {
  name: string;
  hoehe: number;
  /** Kästen x0, x1, z0, z1. */
  raeume: { id: string; name: string; kaesten: number[][] }[];
  tueren: number[][];
}
/** Raum der Brille → Wohnung: x, y, z, Gier (wie `Kern.rig`). */
export type Rig = ArrayLike<number>;
export interface Blick {
  ort: V3;
  q: number[];
  /** Halber Öffnungswinkel als Tangens, waagerecht und senkrecht. */
  tx: number;
  ty: number;
}
export interface Flaeche {
  raum: number;
  art: 'wand' | 'decke' | 'boden';
  mitte: V3;
  n: V3;
  b: number;
  h: number;
  soll: number;
}

const ZELLE = 0.05;
const grenze = (w: number, a: number, b: number): number => Math.max(a, Math.min(b, w));

export function versetze(r: Rig, p: ArrayLike<number>): V3 {
  const c = Math.cos(r[3]!),
    s = Math.sin(r[3]!);
  return [p[0]! * c + p[2]! * s + r[0]!, p[1]! + r[1]!, -p[0]! * s + p[2]! * c + r[2]!];
}
export function verdrehe(gier: number, q: ArrayLike<number>): number[] {
  const s = Math.sin(gier / 2),
    c = Math.cos(gier / 2);
  return [
    c * q[0]! + s * q[2]!,
    c * q[1]! + s * q[3]!,
    c * q[2]! - s * q[0]!,
    c * q[3]! - s * q[1]!,
  ];
}
export const blickIn = (r: Rig, b: Blick): Blick => ({
  ...b,
  ort: versetze(r, b.ort),
  q: verdrehe(r[3]!, b.q),
});

/** Der Grundriss als Raster: frei oder nicht, welcher Raum, wie weit bis zur nächsten Wand. */
export class Plan {
  readonly b: number;
  readonly t: number;
  /** 0 = Wand oder draußen, 1 = Türöffnung, ab 2 = Raum. */
  readonly was: Uint8Array;
  readonly weit: Float32Array;
  private readonly x0: number;
  private readonly z0: number;
  constructor(readonly g: Grundriss) {
    const K = [...g.raeume.flatMap((r) => r.kaesten), ...g.tueren],
      rand = 1.5;
    this.x0 = Math.min(...K.map((k) => k[0]!)) - rand;
    this.z0 = Math.min(...K.map((k) => k[2]!)) - rand;
    this.b = Math.ceil((Math.max(...K.map((k) => k[1]!)) + rand - this.x0) / ZELLE);
    this.t = Math.ceil((Math.max(...K.map((k) => k[3]!)) + rand - this.z0) / ZELLE);
    this.was = new Uint8Array(this.b * this.t);
    const male = (k: number[], w: number): void => {
      const a = (v: number, o: number): number => Math.round((v - o) / ZELLE);
      for (let j = a(k[2]!, this.z0); j < a(k[3]!, this.z0); j++)
        this.was.fill(w, j * this.b + a(k[0]!, this.x0), j * this.b + a(k[1]!, this.x0));
    };
    for (const k of g.tueren) male(k, 1);
    g.raeume.forEach((r, i) => {
      for (const k of r.kaesten) male(k, i + 2);
    });
    this.weit = this.abstand();
  }
  /** Abstand jeder Zelle zur nächsten Wandkante (zwei Durchgänge, auf wenige Prozent genau). */
  private abstand(): Float32Array {
    const { b, t, was } = this,
      d = new Float32Array(b * t).fill(99);
    for (let j = 1; j < t - 1; j++)
      for (let i = 1; i < b - 1; i++) {
        const k = j * b + i;
        if (was[k] && (!was[k - 1] || !was[k + 1] || !was[k - b] || !was[k + b])) d[k] = 0;
      }
    const s = ZELLE * Math.SQRT2;
    const nimm = (k: number, o: number, w: number): void => {
      if (d[o]! + w < d[k]!) d[k] = d[o]! + w;
    };
    for (let j = 1; j < t - 1; j++)
      for (let i = 1; i < b - 1; i++) {
        const k = j * b + i;
        nimm(k, k - 1, ZELLE);
        nimm(k, k - b, ZELLE);
        nimm(k, k - b - 1, s);
        nimm(k, k - b + 1, s);
      }
    for (let j = t - 2; j > 0; j--)
      for (let i = b - 2; i > 0; i--) {
        const k = j * b + i;
        nimm(k, k + 1, ZELLE);
        nimm(k, k + b, ZELLE);
        nimm(k, k + b + 1, s);
        nimm(k, k + b - 1, s);
      }
    return d;
  }
  zelle(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / ZELLE),
      j = Math.floor((z - this.z0) / ZELLE);
    return i < 0 || j < 0 || i >= this.b || j >= this.t ? -1 : j * this.b + i;
  }
  frei(x: number, z: number): boolean {
    const k = this.zelle(x, z);
    return k >= 0 && this.was[k]! > 0;
  }
  /** Nummer des Raums, -1 in Türen und Wänden. */
  raum(x: number, z: number): number {
    const k = this.zelle(x, z);
    return k < 0 ? -1 : this.was[k]! - 2 < 0 ? -1 : this.was[k]! - 2;
  }
  /** Freie Sicht von a nach b, die letzten `rest` Meter zählen nicht. */
  sicht(ax: number, az: number, bx: number, bz: number, rest = 0.15): boolean {
    const l = Math.hypot(bx - ax, bz - az),
      n = Math.floor((l - rest) / 0.07);
    for (let i = 1; i <= n; i++) {
      const t = (i * 0.07) / l;
      if (!this.frei(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }
}

/** Alles, was fotografiert werden soll. Reihenfolge und Zahl hängen nur am Grundriss. */
export function flaechen(p: Plan): Flaeche[] {
  const F: Flaeche[] = [],
    R = p.g.raeume;
  R.forEach((r, raum) => {
    for (const [x0, x1, z0, z1] of r.kaesten as [number, number, number, number][]) {
      const kante = (ax: number, az: number, bx: number, bz: number, n: V3): void => {
        const l = Math.hypot(bx - ax, bz - az),
          k = Math.max(1, Math.round(l / 1.1));
        for (let i = 0; i < k; i++) {
          const t = (i + 0.5) / k,
            x = ax + (bx - ax) * t,
            z = az + (bz - az) * t;
          // Keine Wand, wo es in denselben Raum oder durch eine Tür weitergeht.
          if (l / k < 0.3 || p.frei(x - n[0] * 0.06, z - n[2] * 0.06)) continue;
          F.push({
            raum,
            art: 'wand',
            mitte: [x, 1.25, z],
            n,
            b: l / k,
            h: p.g.hoehe * 0.8,
            soll: 2,
          });
        }
      };
      kante(x0, z0, x1, z0, [0, 0, 1]);
      kante(x0, z1, x1, z1, [0, 0, -1]);
      kante(x0, z0, x0, z1, [1, 0, 0]);
      kante(x1, z0, x1, z1, [-1, 0, 0]);
      const nx = Math.max(1, Math.round((x1 - x0) / 2)),
        nz = Math.max(1, Math.round((z1 - z0) / 2));
      if ((x1 - x0) * (z1 - z0) < 1) continue;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const x = x0 + ((x1 - x0) * (i + 0.5)) / nx,
            z = z0 + ((z1 - z0) * (j + 0.5)) / nz,
            b = (x1 - x0) / nx,
            h = (z1 - z0) / nz;
          F.push({ raum, art: 'boden', mitte: [x, 0, z], n: [0, 1, 0], b, h, soll: 1 });
          F.push({ raum, art: 'decke', mitte: [x, p.g.hoehe, z], n: [0, -1, 0], b, h, soll: 1 });
        }
    }
  });
  return F;
}

/** Zeigt dieses Foto die Fläche ordentlich: im Bild, nah genug, nicht zu schräg, nichts dazwischen? */
export function sieht(p: Plan, b: Blick, f: Flaeche): boolean {
  const dx = f.mitte[0] - b.ort[0],
    dy = f.mitte[1] - b.ort[1],
    dz = f.mitte[2] - b.ort[2],
    l = Math.hypot(dx, dy, dz);
  if (l < 0.5 || l > 5.5) return false;
  if (-(dx * f.n[0] + dy * f.n[1] + dz * f.n[2]) / l < 0.3) return false;
  const v = drehe([-b.q[0]!, -b.q[1]!, -b.q[2]!, b.q[3]!], [dx, dy, dz]);
  if (v[2] > -0.2) return false;
  // Die Mitte darf nicht am Bildrand kleben. Senkrecht reicht es, wenn sie im Bild ist.
  if (Math.abs(v[0] / v[2]) > b.tx * 0.85 || Math.abs(v[1] / v[2]) > b.ty) return false;
  return p.sicht(b.ort[0], b.ort[2], f.mitte[0], f.mitte[2]);
}

/** Wie oft ist jede Fläche schon drauf? */
export function zaehle(p: Plan, F: Flaeche[], B: Blick[]): number[] {
  return F.map((f) => B.reduce((n, b) => n + (sieht(p, b, f) ? 1 : 0), 0));
}
export interface RaumStand {
  id: string;
  name: string;
  hat: number;
  soll: number;
}
export function stand(p: Plan, F: Flaeche[], zahl: ArrayLike<number>): RaumStand[] {
  return p.g.raeume.map(({ id, name }, r) => {
    let hat = 0,
      soll = 0;
    F.forEach((f, i) => {
      if (f.raum !== r) return;
      soll++;
      if ((zahl[i] ?? 0) > 0) hat++;
    });
    return { id, name, hat, soll };
  });
}

// --- Ortung ---------------------------------------------------------------------------

export interface Lage {
  rig: [number, number, number, number];
  /** 0 bis 1: Anteil der Messpunkte, die auf Wänden liegen. */
  guete: number;
  /** Vorsprung vor der besten anderen Stelle. */
  abstand: number;
  sicher: boolean;
}
const WAND_VON = 1.5,
  WAND_BIS = 2.2,
  MIN_PUNKTE = 60;

/** Sammelt eine Sitzung lang Messpunkte (Raum der Brille) und sucht die passende Lage auf dem Grundriss. */
export class Ortung {
  lage: Lage | null = null;
  /** Räume, die ein Foto nahelegt (Kennung → Gewicht), nur als Zünglein an der Waage. */
  tipp: { ort: V3; raum: number }[] = [];
  private punkte = new Map<string, [number, number, number, number, number]>();
  private pfad: V3[] = [];
  private decke = new Map<number, number>();
  private schlecht = 0;
  private runde = 0;
  constructor(readonly plan: Plan) {}

  messe(kopf: ArrayLike<number>, p: ArrayLike<number>): void {
    this.gehe(kopf);
    for (let i = 0; i + 2 < p.length; i += 3) {
      const x = p[i]!,
        y = p[i + 1]!,
        z = p[i + 2]!;
      if (y > 2 && y < 3.4) {
        const k = Math.round(y / 0.02);
        this.decke.set(k, (this.decke.get(k) ?? 0) + 1);
      }
      if (y < WAND_VON || y > WAND_BIS) continue;
      const k = `${Math.round(x / 0.1)},${Math.round(z / 0.1)}`;
      this.punkte.delete(k);
      this.punkte.set(k, [x, z, kopf[0]!, kopf[2]!, this.pfad.length]);
    }
    for (const k of this.punkte.keys()) {
      if (this.punkte.size <= 2500) break;
      this.punkte.delete(k);
    }
  }
  gehe(kopf: ArrayLike<number>): void {
    const l = this.pfad[this.pfad.length - 1];
    if (!l || Math.hypot(l[0] - kopf[0]!, l[2] - kopf[2]!) > 0.2)
      this.pfad.push([kopf[0]!, kopf[1]!, kopf[2]!]);
  }
  get zahl(): number {
    return this.punkte.size;
  }
  /** Raumhöhe, wenn genug Punkte auf einer Höhe liegen. */
  hoehe(): number | null {
    let s = 0,
      b = 0,
      k0 = 0;
    for (const [k, n] of this.decke) {
      s += n;
      const m = n + (this.decke.get(k - 1) ?? 0) + (this.decke.get(k + 1) ?? 0);
      if (m > b) [b, k0] = [m, k];
    }
    // Über der Decke ist nichts mehr, über einer Türkante oder einem Schrank schon.
    let drueber = 0;
    for (const [k, n] of this.decke) if (k > k0 + 5) drueber += n;
    return b > 200 && b > s * 0.25 && drueber < b * 0.1 ? Math.round(k0 * 2) / 100 : null;
  }
  private auswahl(n: number): number[][] {
    const P = [...this.punkte.values()],
      s = Math.max(1, P.length / n),
      o: number[][] = [];
    for (let i = 0; i < P.length; i += s) o.push(P[Math.floor(i)]!);
    return o;
  }
  private wert(
    P: number[][],
    W: V3[],
    rx: number,
    rz: number,
    g: number,
    s: number,
    genau: boolean,
  ): number {
    const c = Math.cos(g),
      q = Math.sin(g),
      { plan } = this;
    let drin = 0;
    for (const w of W) if (plan.frei(w[0] * c + w[2] * q + rx, -w[0] * q + w[2] * c + rz)) drin++;
    const anteil = W.length ? drin / W.length : 1;
    if (anteil < 0.75) return 0;
    let sum = 0;
    for (const p of P) {
      const x = p[0]! * c + p[1]! * q + rx,
        z = -p[0]! * q + p[1]! * c + rz,
        k = plan.zelle(x, z);
      if (k < 0) continue;
      const d = plan.weit[k]!;
      if (d > 3 * s) continue;
      if (genau && !plan.sicht(p[2]! * c + p[3]! * q + rx, -p[2]! * q + p[3]! * c + rz, x, z, 0.35))
        continue;
      sum += Math.exp((-d * d) / (2 * s * s));
    }
    let r = (P.length ? sum / P.length : 0.5) * anteil * anteil;
    for (const t of this.tipp) {
      const o = versetze([rx, 0, rz, g], t.ort);
      r *= plan.raum(o[0], o[2]) === t.raum ? 1.12 : 1 / 1.12;
    }
    return r;
  }
  private feile(P: number[][], W: V3[], a: number[], s0: number): number[] {
    let [x, z, g] = a as [number, number, number],
      b = this.wert(P, W, x, z, g, s0, true);
    for (let weit = 0.2; weit > 0.004; weit /= 2) {
      const s = Math.max(0.07, Math.min(s0, weit * 1.5));
      b = this.wert(P, W, x, z, g, s, true);
      for (let runde = 0; runde < 6; runde++) {
        let besser = false;
        for (const [i, j, k] of [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ] as const) {
          const n = [x + i * weit, z + j * weit, g + k * weit * 0.4] as const,
            w = this.wert(P, W, ...n, s, true);
          if (w > b) {
            [x, z, g] = n;
            b = w;
            besser = true;
          }
        }
        if (!besser) break;
      }
    }
    return [x, z, g, this.wert(P, W, x, z, g, 0.1, true)];
  }

  /** Einmal rechnen: bei bekannter Lage nur nachziehen, sonst überall suchen. */
  rechne(): Lage | null {
    if (this.punkte.size < MIN_PUNKTE) return null;
    const W = this.pfad.slice(-400);
    if (this.lage?.sicher) {
      const [x, , z, g] = this.lage.rig,
        r = this.feile(this.auswahl(300), W, [x, z, g], 0.15);
      this.schlecht = r[3]! < 0.4 ? this.schlecht + 1 : 0;
      // Ab und zu doch überall nachsehen, falls es anderswo inzwischen klar besser passt.
      const woanders = ++this.runde % 15 === 0 ? this.suche(W) : null;
      if (woanders?.sicher && woanders.guete > r[3]! + 0.05) return (this.lage = woanders);
      if (this.schlecht < 4 && r[3]! > 0.2) {
        this.lage = { ...this.lage, rig: [r[0]!, 0, r[1]!, r[2]!], guete: r[3]! };
        return this.lage;
      }
      this.schlecht = 0;
    }
    return (this.lage = this.suche(W));
  }
  /** Durch wie viele Räume führt der Weg bei dieser Lage? */
  private raeumeAuf(W: V3[], a: number[]): number {
    const R = new Set<number>();
    for (const w of W) {
      const o = versetze([a[0]!, 0, a[1]!, a[2]!], w),
        k = this.plan.raum(o[0], o[2]);
      if (k >= 0) R.add(k);
    }
    return R.size;
  }
  private suche(W: V3[]): Lage | null {
    const P = this.auswahl(70),
      { plan } = this,
      X = plan.g.raeume.flatMap((r) => r.kaesten),
      // Gesucht wird um die Mitte des Weges, sonst schwenkt jede Drehung die Punkte aus dem Plan.
      m = W[W.length - 1] ?? [0, 0, 0],
      K: number[][] = [];
    for (let i = 0; i < 72; i++) {
      const g = (i * Math.PI) / 36,
        c = Math.cos(g),
        q = Math.sin(g);
      for (const k of X)
        for (let x = k[0]! + 0.1; x < k[1]!; x += 0.2)
          for (let z = k[2]! + 0.1; z < k[3]!; z += 0.2) {
            const rx = x - (m[0] * c + m[2] * q),
              rz = z - (-m[0] * q + m[2] * c),
              w = this.wert(P, W.length > 60 ? W.slice(-60) : W, rx, rz, g, 0.25, false);
            if (w > 0.15) K.push([rx, rz, g, w, x, z]);
          }
    }
    K.sort((a, b) => b[3]! - a[3]!);
    // Von jeder Stelle nur den besten Vertreter genau ausrechnen.
    const V: number[][] = [];
    const dreh = (a: number, b: number): number =>
      Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    for (const k of K) {
      if (V.length >= 40) break;
      if (
        !V.some((v) => Math.hypot(v[4]! - k[4]!, v[5]! - k[5]!) < 0.5 && dreh(v[2]!, k[2]!) < 0.3)
      )
        V.push(k);
    }
    const Q = this.auswahl(260),
      E = V.map((v) => {
        const r = this.feile(Q, W, v, 0.25),
          o = versetze([r[0]!, 0, r[1]!, r[2]!], m);
        return [...r, o[0], o[2]];
      }).sort((a, b) => b[3]! - a[3]!);
    const a = E[0];
    if (!a) return null;
    const zweite = E.find(
        (e) => Math.hypot(e[4]! - a[4]!, e[5]! - a[5]!) > 0.6 || dreh(e[2]!, a[2]!) > 0.35,
      ),
      abstand = a[3]! - (zweite?.[3] ?? 0);
    return {
      rig: [a[0]!, 0, a[1]!, a[2]!],
      guete: a[3]!,
      abstand,
      // Ein rechteckiger Raum sieht umgedreht fast gleich aus. Erst wer durch eine Tür gegangen ist, hat ihn
      // eindeutig gemacht, sonst muss der Vorsprung deutlich sein.
      sicher: a[3]! > 0.5 && abstand > (this.raeumeAuf(W, a) > 1 ? 0.1 : 0.2),
    };
  }
}

// --- Im Kern: wann wird ausgelöst? ---------------------------------------------------------

export interface RundgangStand {
  an: boolean;
  grundriss: Grundriss;
  zahl: number[];
  rig: number[] | null;
  /** Woran gerade gearbeitet wird (`raumfotos/arbeit.json` auf dem Mac). */
  arbeit?: { raum: string; text: string } | null;
  /** So hat der Mac zuletzt entschieden, z. B. „Zu dunkel“. */
  hinweis?: string;
}
/** Quest-Kamera (1280 × 960), bis das erste Foto die echten Werte bringt. */
const TX = 0.73,
  TY = 0.55;

export class Rundgang {
  an = false;
  plan: Plan | null = null;
  F: Flaeche[] = [];
  zahl: number[] = [];
  rig: number[] | null = null;
  arbeit: { raum: string; text: string } | null = null;
  /** Raum, in dem der Kopf gerade ist, -1 = unbekannt. */
  raum = -1;
  private schluessel = '';
  private gemacht: { ort: V3; v: V3; zeit: number }[] = [];
  private blind = 0;
  private zeit = 0;
  private ruhig = 0;
  private letztes = -9;
  private schaut = -9;
  private vor: { ort: V3; v: V3 } | null = null;
  private bewegt = -99;
  private pfad: V3 = [99, 0, 0];

  setze(m: RundgangStand): void {
    this.an = m.an;
    const k = JSON.stringify(m.grundriss);
    if (k !== this.schluessel) {
      this.schluessel = k;
      this.plan = new Plan(m.grundriss);
      this.F = flaechen(this.plan);
    }
    this.zahl = m.zahl;
    this.rig = m.rig;
    this.arbeit = m.arbeit ?? null;
  }
  /** Der Raum der Brille hat einen neuen Nullpunkt: Alles Gemessene gilt nicht mehr. */
  neuerRaum(): void {
    this.rig = null;
    this.raum = -1;
    this.gemacht = [];
    this.blind = 0;
    this.pfad = [99, 0, 0];
  }
  /** Was vor der Kamera noch fehlt, gewichtet: nie gesehen zählt voll, einmal gesehen ein Drittel. */
  gewinn(b: Blick): number {
    let g = 0;
    this.F.forEach((f, i) => {
      const n = this.zahl[i] ?? 0;
      if (n < f.soll && sieht(this.plan!, b, f)) g += n ? 0.34 : 1;
    });
    return g;
  }
  /**
   * Je Bild. `kopf` und `q` im Raum der Brille. Meldet, ob jetzt ein Foto fällig ist (`foto`) und ob der Kopf
   * weitergegangen ist (`weg`).
   */
  bild(dt: number, kopf: V3, q: number[]): { foto: boolean; weg: boolean } {
    this.zeit += dt;
    const nichts = { foto: false, weg: false };
    if (!this.an || !this.plan) return nichts;
    const v = drehe(q, [0, 0, -1]),
      a = this.vor;
    this.vor = { ort: [...kopf], v };
    if (!a || dt <= 0) return nichts;
    const tempo = Math.hypot(kopf[0] - a.ort[0], kopf[1] - a.ort[1], kopf[2] - a.ort[2]) / dt,
      dreh =
        Math.acos(grenze(v[0] * a.v[0] + v[1] * a.v[1] + v[2] * a.v[2], -1, 1)) /
        Math.max(dt, 1e-3);
    // Eine Brille auf dem Tisch steht vollkommen still, ein Kopf nie.
    if (tempo > 0.02) this.bewegt = this.zeit;
    this.ruhig = tempo < 0.3 && dreh < 0.25 ? this.ruhig + dt : 0;
    const weg = Math.hypot(kopf[0] - this.pfad[0], kopf[2] - this.pfad[2]) > 0.2;
    if (weg) this.pfad = [...kopf];
    if (this.rig) {
      const o = versetze(this.rig, kopf),
        r = this.plan.raum(o[0], o[2]);
      if (r >= 0) this.raum = r;
    } else this.raum = -1;
    if (
      this.ruhig < 0.25 ||
      this.zeit - this.letztes < 1.6 ||
      this.zeit - this.schaut < 0.25 ||
      this.zeit - this.bewegt > 8 ||
      kopf[1] < 0.7
    )
      return { foto: false, weg };
    this.schaut = this.zeit;
    // Dasselbe Bild noch einmal hilft niemandem. Fehlt es nach einer Weile immer noch, war es wohl zu dunkel.
    if (this.rig) this.gemacht = this.gemacht.filter((g) => this.zeit - g.zeit < 90);
    const neu = !this.gemacht.some(
      (g) =>
        Math.hypot(g.ort[0] - kopf[0], g.ort[2] - kopf[2]) < 0.6 &&
        g.v[0] * v[0] + g.v[1] * v[1] + g.v[2] * v[2] > (this.rig ? 0.93 : 0.82),
    );
    if (!neu) return { foto: false, weg };
    if (this.rig) {
      if (this.gewinn(blickIn(this.rig, { ort: kopf, q, tx: TX, ty: TY })) < 1)
        return { foto: false, weg };
      // Solange unklar ist, wo wir sind, einfach sammeln: Zugeordnet wird später.
    } else if (this.blind++ >= 60) return { foto: false, weg };
    this.letztes = this.zeit;
    this.gemacht.push({ ort: [...kopf], v, zeit: this.zeit });
    return { foto: true, weg };
  }
}
