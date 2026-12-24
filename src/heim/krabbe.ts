/** Das Maskottchen: eine kleine Krabbe aus wenigen Teilen, jedes Bein und jede Schere bewegt. */
import { farbe, lage, mal, Netz, winkel, type Farbe, type M4 } from './formen';
import type { Punkt, Wege } from './wohnung';
import type { Bau } from './kern';

export const KRABBENFARBEN = ['#e8623a', '#3f9bd8', '#6cb75a', '#b06ad0', '#e7b23c'];
const dunkler = (c: Farbe, f: number): Farbe => [c[0] * f, c[1] * f, c[2] * f];

function koerper(c: Farbe): Netz {
  const n = new Netz(),
    hell: Farbe = [Math.min(1, c[0] + 0.22), Math.min(1, c[1] + 0.22), Math.min(1, c[2] + 0.18)],
    w = farbe('#ffffff'),
    s = farbe('#1b1512');
  n.kugel(0, 0.115, 0, 0.15, 0.088, 0.112, c, 24).kugel(
    0,
    0.09,
    0.012,
    0.128,
    0.062,
    0.106,
    hell,
    20,
  );
  for (const k of [-1, 1]) {
    n.stab([k * 0.048, 0.17, 0.05], [k * 0.056, 0.245, 0.065], 0.012, 0.011, c);
    n.kugel(k * 0.057, 0.262, 0.07, 0.032, 0.036, 0.031, w, 16)
      .kugel(k * 0.055, 0.262, 0.092, 0.017, 0.022, 0.012, s, 12)
      .kugel(k * 0.055 + 0.006, 0.271, 0.102, 0.006, 0.007, 0.004, w, 8);
    n.kugel(k * 0.088, 0.112, 0.084, 0.018, 0.011, 0.008, farbe('#ff9f9a'), 10);
    n.kugel(k * 0.07, 0.19, -0.02, 0.014, 0.008, 0.014, dunkler(c, 0.85), 8);
  }
  // Lächeln
  for (let i = -3; i < 3; i++) {
    const p = (j: number): [number, number, number] => [
      j * 0.011,
      0.108 + j * j * 0.0016,
      0.1165 - j * j * 0.0009,
    ];
    n.stab(p(i), p(i + 1), 0.0035, 0.0035, s, 6);
  }
  return n;
}
function bein(c: Farbe): Netz {
  return new Netz()
    .stab([0, 0, 0], [0.075, 0.03, 0], 0.014, 0.012, c)
    .kugel(0.075, 0.03, 0, 0.014, 0.014, 0.014, c, 8)
    .stab([0.075, 0.03, 0], [0.115, -0.08, 0], 0.012, 0.004, dunkler(c, 0.8));
}
function schere(c: Farbe): Netz {
  const n = new Netz()
    .stab([0, 0, 0], [0.06, 0.02, 0.05], 0.016, 0.017, c)
    .kugel(0.066, 0.03, 0.075, 0.034, 0.028, 0.042, c, 14);
  n.stab([0.05, 0.034, 0.1], [0.06, 0.04, 0.16], 0.02, 0.004, c).stab(
    [0.084, 0.03, 0.1],
    [0.078, 0.032, 0.15],
    0.015,
    0.004,
    dunkler(c, 0.85),
  );
  return n;
}

export type Tun = 'steht' | 'geht' | 'tippt' | 'schaut' | 'winkt' | 'redet';

export class Krabbe {
  x: number;
  z: number;
  y = 0;
  gier = 0;
  tun: Tun = 'steht';
  /** Wohin sie schauen soll, wenn sie steht. */
  blick: Punkt | null = null;
  /** Bei Ankunft. */
  dann: Tun = 'steht';
  gross = 1.35;
  private weg: Punkt[] = [];
  private takt = Math.random() * 9;
  private schritt = 0;
  private readonly rumpf: number;
  private readonly beine: number[] = [];
  private readonly scheren: number[] = [];

  constructor(
    private readonly bau: Bau,
    nr: number,
    ort: Punkt,
    public name = '',
  ) {
    [this.x, this.z] = ort;
    const c = farbe(KRABBENFARBEN[nr % KRABBENFARBEN.length]!),
      s = `krabbe${nr % KRABBENFARBEN.length}`;
    this.rumpf = bau.knoten(bau.netz(`${s}r`, () => koerper(c)));
    const b = bau.netz(`${s}b`, () => bein(c)),
      k = bau.netz(`${s}s`, () => schere(c));
    for (let i = 0; i < 6; i++) this.beine.push(bau.knoten(b));
    for (let i = 0; i < 2; i++) this.scheren.push(bau.knoten(k));
  }
  gehe(wege: Wege, ziel: Punkt, dann: Tun = 'steht', blick: Punkt | null = null): boolean {
    const w = wege.weg([this.x, this.z], ziel);
    if (!w.length) return false;
    this.weg = w.slice(1);
    this.dann = dann;
    this.blick = blick;
    this.tun = this.weg.length ? 'geht' : dann;
    return true;
  }
  get unterwegs(): boolean {
    return this.weg.length > 0;
  }
  weg_(): void {
    for (const i of [this.rumpf, ...this.beine, ...this.scheren]) this.bau.weg(i);
  }

  bild(dt: number): void {
    this.takt += dt;
    let ziel = this.gier,
      lauf = 0;
    if (this.weg.length) {
      const [px, pz] = this.weg[0]!,
        dx = px - this.x,
        dz = pz - this.z,
        l = Math.hypot(dx, dz),
        v = 0.75 * dt;
      // Krabben laufen seitwärts, die Augen halb in Laufrichtung.
      ziel = Math.atan2(dx, dz) + 0.95;
      lauf = 1;
      if (l <= v) {
        this.x = px;
        this.z = pz;
        this.weg.shift();
        if (!this.weg.length) this.tun = this.dann;
      } else {
        this.x += (dx / l) * v;
        this.z += (dz / l) * v;
      }
    } else if (this.blick) ziel = Math.atan2(this.blick[0] - this.x, this.blick[1] - this.z);
    this.gier += winkel(ziel - this.gier) * Math.min(1, dt * 8);
    this.schritt += dt * lauf * 15;

    const t = this.takt,
      g = this.gross,
      wippt = lauf
        ? Math.abs(Math.sin(this.schritt)) * 0.014
        : Math.sin(t * 2.2) * 0.004 + (this.tun === 'redet' ? Math.abs(Math.sin(t * 9)) * 0.01 : 0);
    const nick =
      this.tun === 'schaut' ? -0.18 + Math.sin(t * 1.4) * 0.06 : this.tun === 'tippt' ? 0.12 : 0;
    const basis = lage(this.x, this.y, this.z, this.gier, 0, 0, g);
    const rumpf = mal(basis, lage(0, wippt, 0, 0, nick, lauf ? Math.sin(this.schritt) * 0.06 : 0));
    const setze = (id: number, m: M4): void => this.bau.b.matrix(id, m);
    setze(this.rumpf, rumpf);
    this.beine.forEach((id, i) => {
      const s = i < 3 ? 1 : -1,
        k = i % 3,
        ph = this.schritt + k * 2.1 + (s > 0 ? 0 : Math.PI);
      setze(
        id,
        mal(
          basis,
          mal(
            lage(
              s * 0.11,
              0.09 + wippt * 0.5,
              (k - 1) * 0.055,
              (s > 0 ? 0 : Math.PI) + s * (1 - k) * 0.45,
            ),
            lage(0, lauf * Math.max(0, Math.sin(ph)) * 0.022, 0, lauf * Math.cos(ph) * 0.28),
          ),
        ),
      );
    });
    this.scheren.forEach((id, i) => {
      const s = i ? -1 : 1;
      let hoch = -0.25 + Math.sin(t * 1.7 + i) * 0.06;
      if (this.tun === 'tippt') hoch = 0.18 + Math.max(0, Math.sin(t * 13 + i * Math.PI)) * 0.3;
      if (this.tun === 'winkt' && i === 0) hoch = -1.15 + Math.sin(t * 9) * 0.3;
      if (this.tun === 'redet') hoch = -0.45 + Math.sin(t * 5 + i * 2) * 0.2;
      if (this.tun === 'schaut' && i === 0) hoch = -0.8;
      setze(
        id,
        mal(
          rumpf,
          mal(lage(s * 0.115, 0.115, 0.06), mal(lage(0, 0, 0, 0, hoch, 0, s, 1, 1), lage(0, 0, 0))),
        ),
      );
    });
  }
}
