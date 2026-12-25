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
