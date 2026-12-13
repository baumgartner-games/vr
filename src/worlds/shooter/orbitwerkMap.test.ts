import { spotTiles } from '../elements/elementPlace';
import {
  ARCHES,
  DEFENDER_POSTS,
  FLIGHTS,
  PLANT_SPOTS,
  SITES,
  SPAWNS,
  SPOTS,
  archFits,
  flightLength,
  flightTiles,
  isOpen,
  isOpenAbove,
  isTall,
  isUpper,
  onFlight,
  reachable,
  walkableTiles,
} from './orbitwerkMap';

/**
 * **Navigation im Orbitwerk** — kritisch, weil ein abgeschnittener Weg im
 * Browser aussieht wie ein Bot, der dumm herumsteht: Jedes Lager muss jeden
 * Sprengplatz, jeden Posten und jede Legestelle erreichen, auch wenn die
 * Deckung steht, und jeder Lauf muss auf der Galerie oder im Oberen Gang
 * ankommen (der Posten auf der Galerie liegt auf Etage 1).
 */
describe('Orbitwerk', () => {
  const taken = new Set(SPOTS.flatMap((spot) => spotTiles(spot)));
  const open = walkableTiles(taken);

  it('stellt jedes Möbel auf offenen Boden, keines auf ein anderes oder einen Lauf', () => {
    const seen = new Set<string>();
    for (const spot of SPOTS)
      for (const tile of spotTiles(spot)) {
        const [x, z] = tile.split(',').map(Number) as [number, number];
        expect([spot.id, isOpen(x, z), onFlight(x, z)]).toEqual([spot.id, true, false]);
        expect([spot.id, seen.has(tile)]).toEqual([spot.id, false]);
        seen.add(tile);
      }
  });

  it('kommt von jedem Lager zu jedem Platz, Posten, jeder Legestelle und ins andere Lager', () => {
    // Die Läufe hinauf: Wer unten an der Rampe steht, steht auch oben.
    const below = (post: { x: number; z: number; level?: number }): string => {
      if (!post.level) return `${post.x},${post.z}`;
      const ramp = FLIGHTS.find((f) => f.kind === 'ramp')!;
      return `${ramp.x},${ramp.z}`;
    };
    for (const team of ['attack', 'defend'] as const) {
      const from = reachable(SPAWNS[team][0]!, open);
      for (const spawn of [...SPAWNS.attack, ...SPAWNS.defend])
        expect([team, spawn, from.has(`${spawn.x},${spawn.z}`)]).toEqual([team, spawn, true]);
      for (const post of DEFENDER_POSTS)
        expect([team, post, from.has(below(post))]).toEqual([team, post, true]);
      for (const spot of [...PLANT_SPOTS.A, ...PLANT_SPOTS.B])
        expect([team, spot, from.has(`${spot.x},${spot.z}`)]).toEqual([team, spot, true]);
      // Vom Platz muss mehr als eine Ecke frei sein: ein Drittel seiner Kacheln.
      for (const site of Object.values(SITES)) {
        let inside = 0;
        for (let z = site.z; z < site.z + site.d; z++)
          for (let x = site.x; x < site.x + site.w; x++) if (from.has(`${x},${z}`)) inside++;
        expect([team, site.name, inside > (site.w * site.d) / 3]).toEqual([team, site.name, true]);
      }
    }
  });

  it('führt jeden Lauf von offenem Boden auf Galerie oder Oberen Gang', () => {
    for (const f of FLIGHTS) {
      const tiles = flightTiles(f);
      expect([f, tiles.length]).toEqual([f, flightLength(f.kind)]);
      for (const t of tiles)
        expect([f, t, isOpen(t.x, t.z), isOpenAbove(t.x, t.z)]).toEqual([f, t, true, true]);
      const last = tiles[tiles.length - 1]!;
      const dx = last.x - f.x === 0 ? 0 : Math.sign(last.x - f.x);
      const dz = last.z - f.z === 0 ? 0 : Math.sign(last.z - f.z);
      expect([f, isUpper(last.x + dx, last.z + dz)]).toEqual([f, true]);
      // Unter dem Absatz kein Hallenboden: Der Wegegraph nähme ihn sonst als
      // Fuß des Laufs, und ein Bot liefe unten gegen dessen hohes Ende.
      expect([f, 'unten', isOpen(last.x + dx, last.z + dz)]).toEqual([f, 'unten', false]);
    }
    // Die Galerie liegt in einem hohen Raum; der Posten oben steht auf ihr.
    for (const post of DEFENDER_POSTS.filter((p) => p.level))
      expect([post, isUpper(post.x, post.z), isTall(post.x, post.z)]).toEqual([post, true, true]);
  });

  it('setzt jedes Schott über einen offenen Gang', () => {
    for (const arch of ARCHES) expect([arch, archFits(arch)]).toEqual([arch, true]);
  });
});
