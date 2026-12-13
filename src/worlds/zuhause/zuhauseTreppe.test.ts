import { slideCircle } from '../nav/planeMove';
import {
  HX,
  HZ,
  RISE,
  STAIR_LENGTH,
  TREAD,
  UPPER_FLOOR,
  planeLevel,
  planeWalls,
  stairFloor,
  stairParam,
  stairSteps,
} from './zuhauseBau';

/**
 * **Die gewendelte Treppe von Unser Haus ist begehbar** — kritisch, und schon
 * zweimal kaputt gewesen: die erste Fassung hing an der Ecke, die zweite
 * passte nicht ins Treppenhaus. Gelaufen wird wie im Spiel: ein Kreis in der
 * Ebene (`slideCircle`) an den Wänden der Etage, die die Höhe der Füße sagt,
 * die Höhe vom Lauf (`stairFloor`).
 */

/** Die Lauflinie in Hausmetern: vom Flur nach Süden, Osten, Norden in den Flur oben. */
const ROUTE: ReadonlyArray<readonly [number, number]> = [
  [4.81, 4.2],
  [4.81, 5.73],
  [5.0, 6.1],
  [5.42, 6.26],
  [5.85, 6.1],
  [6.03, 5.73],
  [6.03, 4.2],
  [6.03, 3.6],
];

test('17 Steigungen, keine höher als 20 cm, Auftritt an der Lauflinie wie im Plan', () => {
  const steps = stairSteps();
  expect(steps).toHaveLength(16);
  expect(RISE).toBeLessThanOrEqual(0.2);
  expect(TREAD).toBeGreaterThan(0.23);
  expect(TREAD).toBeLessThan(0.28);
  steps.forEach((step, i) => expect(step.top).toBeCloseTo((i + 1) * RISE, 6));
});

test('hinauf vom Flur bis in den Flur oben: an keiner Wand hängen, keine Stufe über 35 cm', () => {
  let x = HX + ROUTE[0]![0],
    z = HZ + ROUTE[0]![1];
  let foot = 0;
  for (const [tx, tz] of ROUTE.slice(1)) {
    for (let frame = 0; frame < 400; frame++) {
      const gx = HX + tx - x,
        gz = HZ + tz - z;
      const gap = Math.hypot(gx, gz);
      if (gap < 0.02) break;
      const step = Math.min(gap, 0.03);
      const to = slideCircle(
        planeWalls(planeLevel(foot)),
        x,
        z,
        (gx / gap) * step,
        (gz / gap) * step,
      );
      x = to.x;
      z = to.z;
      const stair = stairFloor(x - HX, z - HZ);
      // Neben der Treppe trägt der Boden der Etage, auf der man ist.
      const next = stair ?? (foot > 1.4 ? 2.8 : 0);
      expect(Math.abs(next - foot)).toBeLessThanOrEqual(0.35);
      expect(next).toBeGreaterThanOrEqual(foot - 1e-9);
      foot = next;
    }
    expect(Math.hypot(HX + tx - x, HZ + tz - z)).toBeLessThan(0.05);
  }
  expect(foot).toBeCloseTo(2.8, 6);
});

test('über der Treppe liegt kein Boden des Obergeschosses', () => {
  expect(STAIR_LENGTH).toBeCloseTo(16 * TREAD, 9);
  for (let x = 4.27; x <= 6.56; x += 0.02)
    for (let z = 4.6; z <= 6.78; z += 0.02) {
      if (stairParam(x, z) === null) continue;
      const under = UPPER_FLOOR.some(
        (r) => x > r.x0 + 1e-6 && x < r.x1 - 1e-6 && z > r.z0 + 1e-6 && z < r.z1 - 1e-6,
      );
      expect(under).toBe(false);
    }
});
