import { Abdeckung, imBild, Scan } from './scan';
import type { V3 } from './formen';

const gier = (g: number): number[] => [0, Math.sin(g / 2), 0, Math.cos(g / 2)];

describe('Raum scannen', () => {
  it('fotografiert beim langsamen Gehen, aber nicht doppelt und nicht beim schnellen Drehen', () => {
    const s = new Scan(),
      dt = 1 / 90;
    let n = 0;
    for (let i = 0; i < 900; i++) if (s.bild(dt, [i * dt * 0.4, 1.6, 0], gier(0))) n++;
    expect(n).toBeGreaterThan(15);
    expect(n).toBeLessThan(30);
    const steht = new Scan();
    let m = 0;
    for (let i = 0; i < 900; i++) if (steht.bild(dt, [0, 1.6, 0], gier(0))) m++;
    expect(m).toBe(1);
    const dreht = new Scan();
    for (let i = 0; i < 270; i++) expect(dreht.bild(dt, [0, 1.6, 0], gier(i * dt * 2))).toBe(false);
    expect(dreht.hastig).toBeGreaterThan(1);
  });

  it('zählt eine Stelle erst nach drei verschiedenen Standorten als fertig', () => {
    const a = new Abdeckung(),
      wand = [0.1, 1.6, -2],
      von = (x: number) => ({ ort: [x, 1.6, 0] as V3, q: gier(0), tx: 0.7, ty: 0.55 });
    expect(imBild(von(0), wand)).toBe(true);
    expect(imBild({ ...von(0), q: gier(Math.PI) }, wand)).toBe(false);
    for (let i = 0; i < 5; i++) a.messe(wand, von(0));
    expect(a.stand([0, 1.6, 0]).luecken).toEqual([15, 165, -195, 1]);
    a.messe(wand, von(0.4));
    a.messe(wand, von(-0.4));
    expect(a.stand([0, 1.6, 0])).toMatchObject({ luecken: [], anteil: 1 });
  });
});
