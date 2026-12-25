import type { V3 } from './formen';
import { aufTafel, HandMenue, Lauscher, SPITZE, Zug, Zwick, type Finger } from './haende';

const kopf: V3 = [0, 1.6, 0],
  weg: Finger = {
    da: false,
    q: [0, 0, 0, 1],
    punkte: Array.from({ length: 26 }, () => [0, 0, 0] as V3),
  },
  hand = (p: V3, q: number[], spitze: V3 = p): Finger => ({
    da: true,
    q,
    punkte: Array.from({ length: 26 }, (_, i) => (i === SPITZE ? spitze : p)),
  }),
  w = Math.SQRT1_2,
  // Finger nach oben, Handfläche zum Gesicht (+z) oder davon weg.
  zuMir = [0, w, -w, 0],
  weggedreht = [w, 0, 0, w];

test('Handfläche zum Gesicht öffnet das Menü daneben, wegdrehen schließt es', () => {
  const m = new HandMenue(),
    L = hand([-0.15, 1.4, -0.4], zuMir);
  expect(m.bild(0.011, [hand([-0.15, 1.4, -0.4], weggedreht), weg], kopf, 0.24, 0.3)).toBeNull();
  expect(m.bild(0.011, [L, weg], kopf, 0.24, 0.3)).toBe('auf');
  expect(m.lage.ort[0]).toBeGreaterThan(-0.02);
  let r: string | null = null;
  for (let i = 0; i < 60 && !r; i++)
    r = m.bild(0.011, [hand([-0.15, 1.4, -0.4], weggedreht), weg], kopf, 0.24, 0.3);
  expect(r).toBe('zu');
});

test('Tippen löst genau einmal aus, und nur von vorn', () => {
  const m = new HandMenue(),
    L = hand([-0.15, 1.4, -0.4], zuMir),
    finger = (vor: number): Finger => {
      const { ort, gier, nick } = m.lage,
        n: V3 = [Math.sin(gier) * Math.cos(nick), -Math.sin(nick), Math.cos(gier) * Math.cos(nick)];
      return hand([0.3, 1, 0], weggedreht, [
        ort[0] + n[0] * vor,
        ort[1] + n[1] * vor,
        ort[2] + n[2] * vor,
      ]);
    };
  m.bild(0.011, [L, weg], kopf, 0.24, 0.3);
  expect(aufTafel(m.lage, finger(0.05).punkte[SPITZE]!)[2]).toBeCloseTo(0.05);
  expect(m.bild(0.011, [L, finger(-0.02)], kopf, 0.24, 0.3)).toBeNull();
  const E = [0.06, 0.03, 0.01, 0.004, -0.01, 0.004].map((v) =>
    m.bild(0.011, [L, finger(v)], kopf, 0.24, 0.3),
  );
  expect(E.filter((e) => e === 'tipp')).toHaveLength(1);
  m.zu();
  // Noch zugewandt: bleibt zu, bis die Hand einmal weg war.
  expect(m.bild(0.011, [L, weg], kopf, 0.24, 0.3)).toBeNull();
  m.bild(0.011, [weg, weg], kopf, 0.24, 0.3);
  expect(m.bild(0.011, [L, weg], kopf, 0.24, 0.3)).toBe('auf');
});

test('Zwicken: Zeigefinger greift, Mittelfinger spricht, Faust tut nichts', () => {
  const f = (z: number, m: number): Finger => ({
      da: true,
      q: [0, 0, 0, 1],
      punkte: Array.from({ length: 26 }, (_, i) => [i === 10 ? z : i === 15 ? m : 0, 0, 0] as V3),
    }),
    art = (z: number, m: number): string | null => {
      const x = new Zwick();
      x.bild(0.01, f(z, m), true);
      return x.an;
    };
  expect([art(0.01, 0.05), art(0.05, 0.01), art(0.01, 0.01), art(0.06, 0.06)]).toEqual([
    'greifen',
    'sprechen',
    null,
    null,
  ]);
});

test('Ziehen liefert den Weg der Hand, zwei Hände drehen', () => {
  const z = new Zug();
  z.bild([null, [0, 1, 0]]);
  expect(z.bild([null, [0, 1, 0.1]])).toEqual({ x: 0, z: 0.1, dreh: 0 });
  z.bild([null, null]);
  expect(z.weit).toBe(0);
  z.bild([
    [-0.2, 1, 0],
    [0.2, 1, 0],
  ]);
  expect(
    z.bild([
      [-0.2, 1, 0.1],
      [0.2, 1, -0.1],
    ]).dreh,
  ).toBeCloseTo(Math.atan2(0.1, 0.2));
});

test('Lauscher findet Satz und Pause', () => {
  const l = new Lauscher(),
    E: (string | null)[] = [];
  for (let i = 0; i < 300; i++) E.push(l.bild(0.01, i > 80 && i < 180 ? 0.08 : 0.003));
  expect(E.filter(Boolean)).toEqual(['los', 'ende']);
  expect(E.indexOf('los')).toBeLessThan(100);
});
