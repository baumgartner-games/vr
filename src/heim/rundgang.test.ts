import { flaechen, Ortung, Plan, Rundgang, sieht, versetze, type Grundriss } from './rundgang';

/** Erfundene Wohnung: drei ungleiche Räume an einem Flur. */
const G: Grundriss = {
  name: 'Test',
  hoehe: 2.5,
  raeume: [
    { id: 'gross', name: 'Groß', kaesten: [[0, 5, 0, 3.6]] },
    { id: 'klein', name: 'Klein', kaesten: [[5.1, 7.6, 0, 3.6]] },
    { id: 'flur', name: 'Flur', kaesten: [[0, 7.6, 3.7, 4.9]] },
  ],
  tueren: [
    [3.6, 4.5, 3.6, 3.7],
    [5.3, 6.2, 3.6, 3.7],
  ],
};
const plan = new Plan(G),
  RIG = [1.3, 0, -0.8, 2.2];
/** Wohnung → Raum der Brille. */
const zurueck = (x: number, z: number): [number, number] => {
  const dx = x - RIG[0]!,
    dz = z - RIG[2]!,
    c = Math.cos(RIG[3]!),
    s = Math.sin(RIG[3]!);
  return [dx * c - dz * s, dx * s + dz * c];
};
function umsehen(o: Ortung, x: number, z: number): void {
  const P: number[] = [],
    k = zurueck(x, z);
  for (let a = 0; a < 360; a += 4) {
    const s = Math.sin((a * Math.PI) / 180),
      c = Math.cos((a * Math.PI) / 180);
    let d = 0;
    while (d < 7 && plan.frei(x + s * d, z + c * d)) d += 0.02;
    const q = zurueck(x + s * d, z + c * d);
    P.push(q[0], 1.7, q[1], q[0], 2, q[1]);
  }
  o.messe([k[0], 1.6, k[1]], P);
}

test('erkennt nach zwei Räumen, wo man steht', () => {
  const o = new Ortung(plan);
  expect(o.rechne()).toBeNull();
  umsehen(o, 1.5, 1.8);
  umsehen(o, 4, 2.5);
  umsehen(o, 4, 4.3);
  umsehen(o, 5.8, 2);
  const l = o.rechne()!;
  expect(l.sicher).toBe(true);
  const k = zurueck(5.8, 2),
    w = versetze(l.rig, [k[0], 0, k[1]]);
  expect(Math.hypot(w[0] - 5.8, w[2] - 2)).toBeLessThan(0.15);
});

test('ein Foto zeigt nur, was im Bild und nicht hinter einer Wand ist', () => {
  const F = flaechen(plan),
    b = { ort: [2.5, 1.6, 2.5] as [number, number, number], q: [0, 0, 0, 1], tx: 0.73, ty: 0.55 },
    S = F.filter((f) => sieht(plan, b, f));
  expect(S.length).toBeGreaterThan(1);
  // Blick nach -z: nur die Rückwand des großen Raums.
  for (const f of S) expect([f.raum, f.n]).toEqual([0, [0, 0, 1]]);
});

test('löst nur bei ruhigem Blick auf Fehlendes aus und nicht zweimal dasselbe', () => {
  const R = new Rundgang(),
    q = [0, 0, 0, 1];
  R.setze({ an: true, grundriss: G, zahl: [], rig: [0, 0, 0, 0] });
  const laufe = (n: number, tempo: number): number => {
    let f = 0;
    for (let i = 0; i < n; i++) if (R.bild(0.02, [2.5 + i * tempo * 0.02, 1.6, 2.5], q).foto) f++;
    return f;
  };
  expect(laufe(40, 1)).toBe(0);
  expect(laufe(100, 0)).toBe(1);
  expect(laufe(400, 0)).toBe(0);
  R.neuerRaum();
  R.setze({ an: true, grundriss: G, zahl: R.F.map(() => 2), rig: [0, 0, 0, 0] });
  laufe(10, 1);
  expect(laufe(100, 0)).toBe(0);
});
