import { spotTiles } from '../elements/elementPlace';
import {
  ARCHES,
  DECK,
  DEFENDER_POSTS,
  FLIGHTS,
  FLIGHT_LENGTH,
  SITES,
  SPAWNS,
  SPOTS,
  archFits,
  isOpen,
  onFlight,
  reachable,
  walkableTiles,
} from './wuestenhofMap';

/**
 * **Navigation im Wüstenhof** — kritisch, weil ein abgeschnittener Weg im
 * Browser aussieht wie ein Bot, der dumm herumsteht: Jedes Lager muss jeden
 * Sprengplatz und jeden Posten erreichen, auch wenn die Deckung steht.
 */
describe('Wüstenhof', () => {
  const taken = new Set(SPOTS.flatMap((spot) => spotTiles(spot)));
  const open = walkableTiles(taken);

  it('stellt jedes Möbel auf offenen Boden, keines auf ein anderes', () => {
    const seen = new Set<string>();
    for (const spot of SPOTS)
      for (const tile of spotTiles(spot)) {
        const [x, z] = tile.split(',').map(Number) as [number, number];
        expect([spot.id, isOpen(x, z), onFlight(x, z)]).toEqual([spot.id, true, false]);
        expect([spot.id, seen.has(tile)]).toEqual([spot.id, false]);
        seen.add(tile);
      }
  });

  it('kommt von jedem Lager zu jedem Platz, jedem Posten und ins andere Lager', () => {
    for (const team of ['attack', 'defend'] as const) {
      const from = reachable(SPAWNS[team][0]!, open);
      for (const spawn of [...SPAWNS.attack, ...SPAWNS.defend])
        expect([team, spawn, from.has(`${spawn.x},${spawn.z}`)]).toEqual([team, spawn, true]);
      for (const post of DEFENDER_POSTS)
        expect([team, post, from.has(`${post.x},${post.z}`)]).toEqual([team, post, true]);
      for (const site of Object.values(SITES))
        expect([team, site.name, from.has(`${site.x + 1},${site.z + 1}`)]).toEqual([
          team,
          site.name,
          true,
        ]);
    }
  });

  it('führt jede Treppe von offenem Boden auf den Steg', () => {
    for (const f of FLIGHTS) {
      const dx = f.dir === 3 ? -1 : f.dir === 1 ? 1 : 0;
      const dz = f.dir === 2 ? 1 : f.dir === 0 ? -1 : 0;
      for (let i = -1; i < FLIGHT_LENGTH; i++)
        expect([f, i, isOpen(f.x + dx * i, f.z + dz * i)]).toEqual([f, i, true]);
      const lx = f.x + dx * FLIGHT_LENGTH;
      const lz = f.z + dz * FLIGHT_LENGTH;
      const onDeck = lx >= DECK.x && lx < DECK.x + DECK.w && lz >= DECK.z && lz < DECK.z + DECK.d;
      expect([f, onDeck]).toEqual([f, true]);
    }
  });

  it('setzt jeden Torbogen über eine offene Gasse', () => {
    for (const arch of ARCHES) expect([arch, archFits(arch)]).toEqual([arch, true]);
  });
});
