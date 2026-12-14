import { spotTiles } from '../elements/elementPlace';
import { reachable } from './orbitwerkMap';
import {
  ARCHES,
  FLIGHTS,
  GUARD_ROUTES,
  OBJECTIVE,
  PLAYER_SPAWN,
  SPOTS,
  archFits,
  flightTiles,
  isOpen,
  isOpenAbove,
  isUpper,
  mapSketch,
  onFlight,
  walkableTiles,
} from './bunkerMap';

/**
 * **Navigation im Bunker Kobalt** — kritisch aus demselben Grund wie im
 * Orbitwerk: Ein abgeschnittener Weg sieht im Browser aus wie eine Wache, die
 * dumm herumsteht. Vom Aufzug muss man das Ziel erreichen, und jeder Punkt
 * jeder Runde muss erreichbar sein (oben über die Treppe).
 */
describe('Bunker Kobalt', () => {
  const taken = new Set(SPOTS.flatMap((spot) => spotTiles(spot)));
  const open = walkableTiles(taken);
  const from = reachable(PLAYER_SPAWN, open);

  it('stellt jedes Möbel auf offenen Boden, keines auf ein anderes oder die Treppe', () => {
    const seen = new Set<string>();
    for (const spot of SPOTS)
      for (const tile of spotTiles(spot)) {
        const [x, z] = tile.split(',').map(Number) as [number, number];
        expect([spot.id, isOpen(x, z), onFlight(x, z), seen.has(tile)]).toEqual([
          spot.id,
          true,
          false,
          false,
        ]);
        seen.add(tile);
      }
  });

  it('kommt vom Aufzug zum Ziel und zu jedem Punkt jeder Wache', () => {
    expect(from.has(`${OBJECTIVE.x},${OBJECTIVE.z}`)).toBe(true);
    const foot = `${FLIGHTS[0]!.x},${FLIGHTS[0]!.z + 1}`;
    for (const route of GUARD_ROUTES)
      for (const point of route) {
        const key = point.level ? foot : `${point.x},${point.z}`;
        expect([point, from.has(key)]).toEqual([point, true]);
        if (point.level) expect([point, isUpper(point.x, point.z)]).toEqual([point, true]);
      }
    // Unter allem, was offen ist, nur ein Raum: keine abgeschnittene Ecke.
    expect(from.size).toBe(open.size);
  });

  it('führt die Treppe von der Halle in den Leitstand, ohne Hallenboden unter dem Absatz', () => {
    for (const f of FLIGHTS) {
      const tiles = flightTiles(f);
      for (const t of tiles)
        expect([t, isOpen(t.x, t.z), isOpenAbove(t.x, t.z)]).toEqual([t, true, true]);
      const last = tiles[tiles.length - 1]!;
      expect(isUpper(last.x, last.z - 1)).toBe(true);
      expect(isOpen(last.x, last.z - 1)).toBe(false);
    }
  });

  it('setzt jedes Tor über einen offenen Gang', () => {
    for (const arch of ARCHES) expect([arch, archFits(arch)]).toEqual([arch, true]);
  });

  it('zeichnet den Grundriss', () => {
    expect(mapSketch(taken)).toContain('E');
  });
});
