/**
 * Bloße Hände: Dreht man eine Handfläche zu sich, schwebt das Menü neben dieser Hand mit, getippt wird mit dem
 * Zeigefinger der anderen. Reine Rechnung ohne Bühne, Lagen in Metern in der Wohnung.
 */
import { drehe, type V3 } from './formen';

/** Je Hand: da, Drehung der Handfläche (4), dann 26 Gelenke zu je 3 (Reihenfolge wie OpenXR: Handfläche, Handgelenk, Daumen …). */
export const HANDDATEN = 83;
export const SPITZE = 10;
export interface Finger {
  da: boolean;
  /** Drehung der Handfläche: −z zu den Fingern, +y aus dem Handrücken. */
  q: number[];
  punkte: V3[];
}
/** Lage des Menüs: Mitte, Drehung um die Hochachse, Neigung. */
export interface Lage {
  ort: V3;
  gier: number;
  nick: number;
}
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mal = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Punkt in der Ebene des Menüs: rechts, hoch und davor (alles in Metern ab der Mitte). */
export function aufTafel(l: Lage, p: V3): V3 {
  const d = minus(p, l.ort),
    a = Math.cos(l.gier),
    b = Math.sin(l.gier),
    c = Math.cos(l.nick),
    s = Math.sin(l.nick);
  return [mal(d, [a, 0, -b]), mal(d, [b * s, c, a * s]), mal(d, [b * c, -s, a * c])];
}

/**
 * Zwicken mit bloßer Hand: Daumen an Zeigefinger = greifen, Daumen an Mittelfinger = sprechen. Eigene Rechnung statt
 * der Gesten der Plattform, damit Browser und App sich gleich verhalten.
 */
export class Zwick {
  an: 'greifen' | 'sprechen' | null = null;
  seit = 0;
  bild(dt: number, f: Finger, frei: boolean): void {
    const weite = (j: number): number => Math.hypot(...minus(f.punkte[5]!, f.punkte[j]!)),
      z = weite(10),
      m = weite(15);
    this.seit += dt;
    if (!f.da || !frei) {
      this.an = null;
      return;
    }
    if (this.an) {
      if ((this.an === 'greifen' ? z : m) > 0.035) this.an = null;
      return;
    }
    // Der andere Finger muss deutlich weiter weg sein, sonst ist es eine Faust.
    if (z < 0.018 && m > 0.032) this.an = 'greifen';
    else if (m < 0.018 && z > 0.032) this.an = 'sprechen';
    if (this.an) this.seit = 0;
  }
}

/**
 * Laufen mit den Händen: Luft greifen und sich heranziehen, wie an einem Seil. Mit beiden Händen gegriffen dreht man die
 * Wohnung wie ein Lenkrad. Orte im Raum der Brille, geliefert wird Verschiebung (x, z, dort) und Drehung.
 */
export class Zug {
  /** Gezogene Strecke seit dem Zugreifen: Darunter war es ein Tippen und kein Zug. */
  weit = 0;
  private vor: (V3 | null)[] = [null, null];
  private winkel: number | null = null;
  bild(H: (V3 | null)[]): { x: number; z: number; dreh: number } {
    const o = { x: 0, z: 0, dreh: 0 },
      [a, b] = H as [V3 | null, V3 | null],
      [c, d] = this.vor as [V3 | null, V3 | null];
    if (!a && !b) this.weit = 0;
    if (a && b) {
      const w = Math.atan2(b[0] - a[0], b[2] - a[2]);
      if (this.winkel !== null) {
        const e = w - this.winkel;
        o.dreh = Math.atan2(Math.sin(e), Math.cos(e));
      }
      this.winkel = w;
    } else this.winkel = null;
    let n = 0;
    for (const [p, q] of [
      [a, c],
      [b, d],
    ] as const)
      if (p && q) {
        o.x += p[0] - q[0];
        o.z += p[2] - q[2];
        n++;
      }
    if (n) {
      o.x /= n;
      o.z /= n;
    }
    this.weit += Math.hypot(o.x, o.z) + Math.abs(o.dreh) * 0.2;
    this.vor = [a, b];
    return o;
  }
}

/** Hört selbst, wann jemand spricht. `an` heißt: Es wird gerade gesprochen. */
export class Lauscher {
  an = false;
  private grund = 0.004;
  private laut = 0;
  private leise = 0;
  /** `p`: Lautstärke 0 bis 1. Liefert 'los' beim ersten Wort und 'ende' nach der Sprechpause. */
  bild(dt: number, p: number): 'los' | 'ende' | null {
    const viel = p > Math.max(0.012, this.grund * 3.5);
    // Das Grundrauschen sinkt schnell und steigt langsam, damit ein langer Satz nicht dazu wird.
    this.grund += (p - this.grund) * Math.min(1, dt * (p < this.grund ? 3 : 0.05));
    this.laut = viel ? this.laut + dt : Math.max(0, this.laut - 2 * dt);
    this.leise = viel ? 0 : this.leise + dt;
    if (!this.an && this.laut > 0.15) {
      this.an = true;
      return 'los';
    }
    if (this.an && this.leise > 0.9) {
      this.an = false;
      this.laut = 0;
      return 'ende';
    }
    return null;
  }
}

export class HandMenue {
  /** Hand, an der das Menü hängt (0 links, 1 rechts), sonst −1. */
  hand = -1;
  lage: Lage = { ort: [0, 0, 0], gier: 0, nick: 0 };
  /** Finger über dem Menü, 0 bis 1 in Breite und Höhe. */
  zeigt: { u: number; w: number } | null = null;
  private wegSeit = 0;
  /** Nach einem Tipp bleibt das Menü zu, bis die Hand einmal weggedreht war. */
  private gesperrt = false;
  private bereit = false;

  /** Wie sehr die Handfläche zum Gesicht zeigt, 1 = genau. */
  private zugewandt(f: Finger, kopf: V3): number {
    const p = f.punkte[0]!,
      d = minus(kopf, p),
      n = Math.hypot(...d);
    if (!f.da || n < 0.15 || n > 0.9) return -1;
    return mal(drehe(f.q, [0, -1, 0]), d) / n;
  }
  /** `b`, `h`: Größe des Menüs. Liefert, was gerade passiert ist. */
  bild(dt: number, F: Finger[], kopf: V3, b: number, h: number): 'auf' | 'zu' | 'tipp' | null {
    if (this.hand < 0) {
      const i = F.findIndex((f) => this.zugewandt(f, kopf) > 0.7);
      if (i < 0) this.gesperrt = false;
      if (i < 0 || this.gesperrt) return null;
      this.hand = i;
      this.wegSeit = 0;
      this.bereit = false;
      this.folge(1, F[i]!, kopf, b);
      return 'auf';
    }
    const f = F[this.hand]!,
      spitze = F[1 - this.hand]!.da ? F[1 - this.hand]!.punkte[SPITZE]! : null,
      t = spitze && aufTafel(this.lage, spitze),
      nah =
        !!t &&
        Math.abs(t[0]) < b / 2 + 0.04 &&
        Math.abs(t[1]) < h / 2 + 0.04 &&
        Math.abs(t[2]) < 0.1;
    // Beim Tippen verdeckt eine Hand die andere und die Erkennung wackelt: Dann steht das Menü still.
    this.wegSeit = nah || this.zugewandt(f, kopf) > 0.35 ? 0 : this.wegSeit + dt;
    if (this.wegSeit > 0.4) {
      this.zu(false);
      return 'zu';
    }
    if (!nah && f.da) this.folge(1 - Math.exp(-10 * dt), f, kopf, b);
    this.zeigt = null;
    if (!nah || !t) {
      this.bereit = false;
      return null;
    }
    this.zeigt = { u: t[0] / b + 0.5, w: 0.5 - t[1] / h };
    if (t[2] > 0.018) this.bereit = true;
    else if (this.bereit && t[2] < 0.008) {
      this.bereit = false;
      return 'tipp';
    }
    return null;
  }
  zu(sperren = true): void {
    this.hand = -1;
    this.zeigt = null;
    this.gesperrt = sperren;
  }
  private folge(k: number, f: Finger, kopf: V3, b: number): void {
    const p = f.punkte[0]!,
      g = Math.atan2(kopf[0] - p[0], kopf[2] - p[2]),
      // Neben den kleinen Finger, also zur Körpermitte: Dort kommt die andere Hand gut hin.
      s = (this.hand === 0 ? 1 : -1) * (0.07 + b / 2),
      z: V3 = [p[0] + Math.cos(g) * s, p[1] + 0.03, p[2] - Math.sin(g) * s],
      o = this.lage.ort;
    this.lage.ort = [o[0] + (z[0] - o[0]) * k, o[1] + (z[1] - o[1]) * k, o[2] + (z[2] - o[2]) * k];
    const d = minus(kopf, this.lage.ort);
    this.lage.gier = Math.atan2(d[0], d[2]);
    this.lage.nick = -Math.atan2(d[1], Math.hypot(d[0], d[2]));
  }
}
