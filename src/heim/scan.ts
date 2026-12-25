/**
 * Einen Raum scannen: viele scharfe Bilder von vielen Orten, dazu Kopflage und Tiefenwerte. Der Mac baut daraus
 * ein Splat (`tools/heim/splat.py`). Hier steht nur, wann ein Bild fällig ist und welche Stellen noch zu selten
 * gesehen wurden. Anders als beim Rundgang braucht es dafür keinen Grundriss.
 */
import { drehe, type V3 } from './formen';
import type { Blick } from './rundgang';

/** Mehr Bilder machen das Splat kaum besser, nur die Rechnung länger. */
export const VOLL = 600;
const abstand = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

export class Scan {
  private zeit = 0;
  private letztes = -9;
  private ruhig = 0;
  private vor: { ort: V3; v: V3 } | null = null;
  private gemacht: { ort: V3; v: V3 }[] = [];
  /** Zu schnell für scharfe Bilder. */
  hastig = 0;

  /** Je Bild, Lage im Raum der Brille. Wahr, wenn jetzt fotografiert werden soll. */
  bild(dt: number, ort: V3, q: number[]): boolean {
    this.zeit += dt;
    const v = drehe(q, [0, 0, -1]),
      a = this.vor;
    this.vor = { ort: [...ort], v };
    if (!a || dt <= 0) return false;
    const dreh = Math.acos(Math.min(1, a.v[0] * v[0] + a.v[1] * v[1] + a.v[2] * v[2])) / dt,
      langsam = abstand(ort, a.ort) / dt < 0.6 && dreh < 0.45;
    this.ruhig = langsam ? this.ruhig + dt : 0;
    this.hastig = Math.max(0, Math.min(2, this.hastig + (langsam ? -2 * dt : dt)));
    if (this.ruhig < 0.08 || this.zeit - this.letztes < 0.4 || this.gemacht.length >= VOLL)
      return false;
    // Ein neuer Ort oder eine neue Richtung, sonst lernt das Splat nichts dazu.
    if (
      this.gemacht.some(
        (g) => abstand(g.ort, ort) < 0.18 && g.v[0] * v[0] + g.v[1] * v[1] + g.v[2] * v[2] > 0.97,
      )
    )
      return false;
    this.letztes = this.zeit;
    this.gemacht.push({ ort: [...ort], v });
    return true;
  }
  /** Der Nullpunkt der Brille ist gesprungen: Alte Orte sagen nichts mehr. */
  neuerRaum(): void {
    this.gemacht = [];
    this.vor = null;
  }
}

const WUERFEL = 0.3,
  SOLL = 3;
interface Zelle {
  mitte: V3;
  n: number;
  von: V3[];
}
/** Welche Stellen des Raums wurden schon aus genug Richtungen fotografiert? Läuft auf dem Mac. */
export class Abdeckung {
  private zellen = new Map<string, Zelle>();
  leere(): void {
    this.zellen.clear();
  }
  /** Tiefenpunkte in Metern. `b` ist das Foto, das zur selben Zeit entstand, falls es eins gab. */
  messe(p: ArrayLike<number>, b: Blick | null): void {
    const treffer = new Map<string, V3>();
    for (let i = 0; i + 2 < p.length; i += 3) {
      const o: V3 = [p[i]!, p[i + 1]!, p[i + 2]!],
        z = o.map((x) => Math.floor(x / WUERFEL));
      treffer.set(z.join(), o);
      if (!this.zellen.has(z.join()))
        this.zellen.set(z.join(), {
          mitte: z.map((x) => (x + 0.5) * WUERFEL) as V3,
          n: 0,
          von: [],
        });
    }
    for (const [k, o] of treffer) {
      const z = this.zellen.get(k)!;
      z.n++;
      if (!b || z.von.length >= SOLL) continue;
      const d = abstand(o, b.ort);
      if (d < 0.35 || d > 4.5 || !imBild(b, o)) continue;
      if (z.von.every((w) => abstand(w, b.ort) > 0.25)) z.von.push([...b.ort]);
    }
  }
  /** Stellen mit zu wenig Bildern, die nächsten zuerst, und wie viel schon reicht (0 bis 1). */
  stand(
    kopf: ArrayLike<number>,
    hoechstens = 40,
  ): Pick<ScanStand, 'luecken' | 'flaeche' | 'anteil'> {
    // Einzelne Treffer sind meist Messfehler des Sensors.
    const Z = [...this.zellen.values()].filter((z) => z.n >= 3),
      L = Z.filter((z) => z.von.length < SOLL).sort(
        (a, b) => abstand(a.mitte, kopf) - abstand(b.mitte, kopf),
      );
    const S = new Map<string, [number, number, number, number]>();
    for (const z of Z) {
      const k = `${z.mitte[0]},${z.mitte[2]}`,
        s = S.get(k) ?? [z.mitte[0], z.mitte[2], 0, 0];
      // Zwei von drei Blicken zählen schon zu zwei Dritteln, so sieht man, dass sich etwas tut.
      s[2] += z.von.length / SOLL;
      s[3]++;
      S.set(k, s);
    }
    return {
      flaeche: [...S.values()].flatMap(([x, z, g, n]) => [
        Math.round(x * 100),
        Math.round(z * 100),
        Math.round((100 * g) / n),
      ]),
      luecken: L.slice(0, hoechstens).flatMap((z) => [
        ...z.mitte.map((x) => Math.round(x * 100)),
        z.von.length,
      ]),
      anteil: Z.length ? 1 - L.length / Z.length : 0,
    };
  }
}
export function imBild(b: Blick, p: ArrayLike<number>): boolean {
  const [x, y, z, w] = b.q as [number, number, number, number],
    v = drehe([-x, -y, -z, w], [p[0]! - b.ort[0]!, p[1]! - b.ort[1]!, p[2]! - b.ort[2]!]);
  return v[2] < 0 && Math.abs(v[0] / v[2]) < b.tx && Math.abs(v[1] / v[2]) < b.ty;
}
export interface ScanStand {
  /** Kennung des laufenden Scans, leer = keiner. */
  id: string;
  bilder: number;
  /** Je Lücke x, y, z in cm im Raum der Brille und die Zahl der bisherigen Ansichten. */
  luecken: number[];
  /** Bodenfelder: x, z in cm und zu wie viel Prozent alles darüber aufgenommen ist. */
  flaeche: number[];
  anteil: number;
}
