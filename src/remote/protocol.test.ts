/**
 * **Fernrendern: Bilder zusammensetzen, Nummern lesen, vorhersagen** — die
 * Teile, deren Fehler man in der Brille nicht sieht, sondern nur spürt: ein
 * Bild, das zur falschen Pose ausgerichtet wird, oder ein Decoder, der nach
 * einem verlorenen Stück Datenmüll bekommt (`docs/agents/fernrendern.md`).
 */
import {
  FrameAssembler,
  CHUNK_BYTES,
  packFrame,
  parsePose,
  predictPose,
  readStrip,
  stripBits,
  type FrameHeader,
  type Pose7,
} from './protocol';

const header = (frame: number, key: boolean): Omit<FrameHeader, 'chunk' | 'chunks'> => ({
  frame,
  key,
  poseId: frame & 0xffff,
  pose: [1, 1.6, 2, 0, 0, 0, 1],
  poseAt: 1000.5,
  renderMs: 3,
  encodeMs: 2,
  sentAt: 1006,
  predictMs: 20,
});

const bytes = (n: number, seed: number): Uint8Array =>
  Uint8Array.from({ length: n }, (_, i) => (i + seed) & 0xff);

describe('Bilder über den Datenkanal', () => {
  it('setzt ein Bild aus mehreren Stücken wieder zusammen, auch vertauscht', () => {
    const data = bytes(CHUNK_BYTES * 2 + 17, 3);
    const parts = packFrame(data, header(1, true));
    expect(parts).toHaveLength(3);
    const assembler = new FrameAssembler();
    expect(assembler.push(parts[2]!, 1)).toBeNull();
    expect(assembler.push(parts[0]!, 2)).toBeNull();
    const done = assembler.push(parts[1]!, 3);
    expect(done?.data).toEqual(data);
    expect(done?.header.poseAt).toBe(1000.5);
    expect(done?.header.pose[1]).toBeCloseTo(1.6, 5);
    expect(done?.completeAt).toBe(3);
  });

  it('gibt nach einem verlorenen Bild keine P-Bilder heraus, bis ein Schlüsselbild kommt', () => {
    const assembler = new FrameAssembler();
    expect(assembler.push(packFrame(bytes(10, 0), header(1, true))[0]!, 0)).not.toBeNull();
    // Bild 2 fehlt ganz, Bild 3 ist ein P-Bild.
    expect(assembler.push(packFrame(bytes(10, 1), header(3, false))[0]!, 0)).toBeNull();
    expect(assembler.lost).toBe(1);
    expect(assembler.needKey).toBe(true);
    expect(assembler.push(packFrame(bytes(10, 2), header(4, false))[0]!, 0)).toBeNull();
    expect(assembler.push(packFrame(bytes(10, 3), header(5, true))[0]!, 0)).not.toBeNull();
    expect(assembler.needKey).toBe(false);
    expect(assembler.push(packFrame(bytes(10, 4), header(6, false))[0]!, 0)).not.toBeNull();
  });

  it('zählt ein unvollständiges Bild als verloren, sobald ein jüngeres fertig ist', () => {
    const assembler = new FrameAssembler();
    assembler.push(packFrame(bytes(10, 0), header(1, true))[0]!, 0);
    const half = packFrame(bytes(CHUNK_BYTES + 5, 0), header(2, false));
    assembler.push(half[0]!, 0);
    expect(assembler.push(packFrame(bytes(10, 0), header(3, false))[0]!, 0)).toBeNull();
    expect(assembler.lost).toBe(1);
    // Das späte Stück von Bild 2 wird nicht mehr angenommen.
    expect(assembler.push(half[1]!, 0)).toBeNull();
  });
});

describe('Posennummer im Bildstreifen (Rückfall-Weg)', () => {
  it('liest die Nummer zurück, auch mit Kodierrauschen', () => {
    for (const id of [0, 1, 0x1234, 0xffff]) {
      const luma = stripBits(id).map((on, i) => (on ? 230 - (i % 7) : 20 + (i % 5)));
      expect(readStrip(luma)).toBe(id);
    }
  });

  it('verwirft einen kaputten Streifen statt eine falsche Nummer zu liefern', () => {
    const luma = stripBits(42).map((on) => (on ? 255 : 0));
    luma[20] = luma[4]!;
    expect(readStrip(luma)).toBeNull();
    expect(readStrip(new Array(32).fill(0))).toBeNull();
  });
});

describe('Posen aus dem Netz', () => {
  it('putzt kaputte Werte', () => {
    expect(parsePose({ t: 'p', h: [0, 1, 0] })).toBeNull();
    const pose = parsePose({ t: 'p', i: 70000, h: [0, NaN, 0, 0, 0, 0, 1], ipd: 2, pr: 1e6 });
    expect(pose?.i).toBe(70000 & 0xffff);
    expect(pose?.h[1]).toBe(0);
    expect(pose?.ipd).toBe(0.08);
    expect(pose?.pr).toBe(200);
    expect(pose?.w).toEqual([0, 0, 0]);
  });

  it('sagt eine Drehung um die senkrechte Achse richtig vorher', () => {
    const start: Pose7 = [0, 1.6, 0, 0, 0, 0, 1];
    // 90°/s um y, 100 ms → 9°.
    const out = predictPose(start, [0, Math.PI / 2, 0], [1, 0, 0], 100);
    const angle = 2 * Math.atan2(out[4], out[6]);
    expect((angle * 180) / Math.PI).toBeCloseTo(9, 3);
    expect(out[0]).toBeCloseTo(0.1, 6);
    // Gedeckelt bei 100 ms.
    const capped = predictPose(start, [0, Math.PI / 2, 0], [0, 0, 0], 500);
    expect(capped).toEqual(out.map((v, i) => (i === 0 ? 0 : v)));
  });
});
