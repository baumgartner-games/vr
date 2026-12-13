import type { ElementSpot } from '../elements/elementPlace';
import { PLASTER_WALL, PLASTER_WALL_HALF } from '../elements/elementCatalog';
import { GridPlan } from '../grid/gridPlan';
import { wallRun, SHELF_WALL_Y, type ShelfPieces, type ShelfWall } from '../grid/shelfWalls';
import type { NavRect } from '../nav/navBuild';
import { DIR_S, DIR_W, type Dir } from '../nav/navTile';

/**
 * **Wüstenhof** — die Karte des taktischen Shooters, als reine Rechnung.
 *
 * Gewünscht (Dezember 2026): _„Ich würde gerne zudem ein shooting spiel haben
 * wollen wie bei de dust 2"_, und genauer: die typischen Merkmale klassischer
 * Bomben-Karten — ein **langer Gang mit weiter Sichtlinie** zu A, ein
 * **erhöhter Steg** über der Mitte zu A, **überdachte Stollen** zu B, eine
 * **Mitte mit Tor**, Doppeltüren, Treppen, Kistenstapel als Deckung, Lager an
 * gegenüberliegenden Enden. Gebaut ist trotzdem **keine Nachbildung**: eigener
 * Grundriss, eigene Namen, kein fremdes Callout.
 *
 * **Die Karte ist eine Liste offener Rechtecke** (`OPEN`). Was nicht offen
 * ist, ist Haus: An jeder Kachelkante zwischen offen und Haus steht eine
 * Putzwand aus dem Regal (`mapWalls`, `shelfWalls.wallRun`). Gezeichnet wird
 * die Gasse, und das Haus ist, was übrig bleibt — wer einen Weg verlegen
 * will, verschiebt ein Rechteck, die Wände folgen von selbst.
 *
 * **Zwei Etagen** (`LEVELS`): unten die Stadt, oben auf 2,80 m der Steg
 * (`DECK`, mit Treppen von der Mitte hinauf und nach A hinunter, `FLIGHTS`)
 * und die Dächer über den Stollen (`ROOFS`, Boden auf Etage 1 ohne Zugang).
 * Den Grundriss als Zeichnung zeigt `mapSketch` (und das Kapitel
 * `docs/agents/wuestenhof.md`).
 *
 * Reine Rechnung, ohne three.js; die Welt dazu ist `WuestenhofWorld`, der
 * Test daneben sieht nach, dass jedes Lager jeden Platz erreicht.
 */

/** Ein Punkt in Kacheln (Mitte = `+ 0.5`). */
export interface TilePoint {
  readonly x: number;
  readonly z: number;
}

/** Eine Etage ist so hoch wie eine Wand aus dem Regal. */
export const STOREY = 2.8;
export const LEVELS: readonly number[] = [0, STOREY];

/** Der ganze Boden: 44 × 40 Kacheln. */
export const GROUND: NavRect = { x: 0, z: 0, w: 44, d: 40 };

/** Eine benannte Fläche. */
export type Area = NavRect & { readonly name: string };

/**
 * **Die offenen Flächen auf Etage 0** — Plätze, Gassen, Lager. Zwei Kacheln
 * ist die schmalste Gasse.
 */
export const OPEN: readonly Area[] = [
  // Die Lager an den beiden Enden.
  { name: 'Verteidiger-Lager', x: 18, z: 2, w: 8, d: 5 },
  { name: 'Angreifer-Lager', x: 17, z: 33, w: 10, d: 5 },
  // Die Sprengplätze.
  { name: 'Platz A (Kornmarkt)', x: 3, z: 3, w: 11, d: 10 },
  { name: 'Platz B (Zisternenhof)', x: 30, z: 3, w: 11, d: 10 },
  // Vom Verteidiger-Lager zu den Plätzen und zur Mitte.
  { name: 'Ratsgang', x: 14, z: 3, w: 4, d: 2 },
  { name: 'Wassergang', x: 26, z: 3, w: 4, d: 2 },
  { name: 'Turmgasse', x: 23, z: 7, w: 2, d: 6 },
  // Die Mitte: Platz mit Tor nach Süden, Treppe hinauf zum Steg.
  { name: 'Torplatz', x: 18, z: 13, w: 8, d: 7 },
  { name: 'Mittelgasse', x: 21, z: 20, w: 2, d: 13 },
  // Der lange Weg nach A: Straße, dann ein gerader Gang von 15 Kacheln.
  { name: 'Weststraße', x: 6, z: 33, w: 11, d: 2 },
  { name: 'Langer Gang', x: 6, z: 18, w: 2, d: 15 },
  { name: 'Vorhof A', x: 5, z: 13, w: 5, d: 5 },
  // Unter dem Steg: der Querweg von der Mitte zum Vorhof A.
  { name: 'Unterm Steg', x: 10, z: 15, w: 8, d: 2 },
  // Zu B: Straße, Stollen (überdacht), Eingang mit Bogen.
  { name: 'Oststraße', x: 27, z: 33, w: 10, d: 2 },
  { name: 'Stollen', x: 34, z: 20, w: 2, d: 13 },
  { name: 'Oberer Stollen', x: 30, z: 18, w: 6, d: 2 },
  { name: 'Stollenabzweig', x: 23, z: 26, w: 11, d: 2 },
  { name: 'Eingang B', x: 32, z: 13, w: 2, d: 5 },
  // Der Rückweg der Verteidiger von der Mitte nach B.
  { name: 'Färbergang', x: 26, z: 15, w: 6, d: 2 },
];

/** Ob die Kachel auf Etage 0 offen ist — sonst steht dort ein Haus. */
export function isOpen(x: number, z: number): boolean {
  return areaAt(OPEN, x, z) !== null;
}

/** Die benannte Fläche, auf der eine Kachel liegt — oder `null`. */
export function areaAt(list: readonly Area[], x: number, z: number): Area | null {
  for (const rect of list)
    if (x >= rect.x && x < rect.x + rect.w && z >= rect.z && z < rect.z + rect.d) return rect;
  return null;
}

/**
 * **Der Steg** — Etage 1, über den Häusern zwischen Torplatz und A. Nach
 * Süden hin fällt er offen in den Querweg ab (man darf hinunterspringen),
 * nach Norden und Westen hat er ein Geländer (`RAILS`).
 */
export const DECK: Area = { name: 'Steg', x: 12, z: 13, w: 6, d: 2 };

/** **Die Treppen**: unterste Kachel, Richtung des Anstiegs. Je zwei nebeneinander. */
export const FLIGHTS: readonly { x: number; z: number; dir: Dir }[] = [
  // Vom Torplatz nach Westen hinauf auf den Steg.
  { x: 21, z: 13, dir: DIR_W },
  { x: 21, z: 14, dir: DIR_W },
  // Vom Platz A nach Süden hinauf auf den Steg.
  { x: 12, z: 9, dir: DIR_S },
  { x: 13, z: 9, dir: DIR_S },
];

/** Wie viele Kacheln eine Treppe läuft: 2,80 m zu 0,70 m. */
export const FLIGHT_LENGTH = 4;

/** Ob eine Kachel auf Etage 0 eine Treppenstufe ist. */
export function onFlight(x: number, z: number): boolean {
  return FLIGHTS.some((f) => {
    for (let i = 0; i < FLIGHT_LENGTH; i++) {
      const tx = f.x + (f.dir === DIR_W ? -i : 0);
      const tz = f.z + (f.dir === DIR_S ? i : 0);
      if (tx === x && tz === z) return true;
    }
    return false;
  });
}

/** **Die Dächer der Stollen** — Boden auf Etage 1, ohne Treppe dorthin. */
export const ROOFS: readonly NavRect[] = [
  { x: 34, z: 21, w: 2, d: 11 },
  { x: 30, z: 18, w: 6, d: 2 },
  { x: 23, z: 26, w: 11, d: 2 },
];

/** Ob über einer Kachel ein Boden auf Etage 1 liegt (Steg oder Dach). */
export function roofed(x: number, z: number): boolean {
  if (inRect(DECK, x, z)) return true;
  return ROOFS.some((rect) => inRect(rect, x, z));
}

function inRect(rect: NavRect, x: number, z: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && z >= rect.z && z < rect.z + rect.d;
}

/** **Das Geländer des Stegs** — Wände auf Etage 1, wo darunter Haus ist. */
export const RAILS: readonly { alongX: boolean; line: number; from: number; length: number }[] = [
  { alongX: true, line: 13, from: 14, length: 4 },
  { alongX: false, line: 12, from: 13, length: 2 },
];

/** Die Putzwand des Restaurants: sandfarben genug für Lehm, ein Stück aus dem Regal. */
export const MUD_WALL: ShelfPieces = { full: PLASTER_WALL, half: PLASTER_WALL_HALF };

/** Die Doppeltür bzw. der Torbogen — der breite Durchgang des Regals, zwei Kacheln. */
export const ARCH = 'prototype-bits/Wall_Doorway_Wide.glb';

/**
 * **Tore und Doppeltüren** über Gassen von zwei Kacheln, auf der Fuge
 * `line`, ab Kachel `from` (`alongX`: quer zu einer Nord-Süd-Gasse).
 */
export const ARCHES: readonly { alongX: boolean; line: number; from: number; name: string }[] = [
  { alongX: true, line: 20, from: 21, name: 'Tor der Mitte' },
  { alongX: true, line: 30, from: 21, name: 'Untere Mittelpforte' },
  { alongX: true, line: 29, from: 6, name: 'Doppeltür im langen Gang' },
  { alongX: true, line: 33, from: 34, name: 'Stolleneingang' },
  { alongX: true, line: 13, from: 32, name: 'Bogen nach B' },
  { alongX: true, line: 7, from: 23, name: 'Bogen der Turmgasse' },
];

/** Ob ein Bogen über offenem Boden steht — auf beiden Seiten seiner Fuge. */
export function archFits(arch: { alongX: boolean; line: number; from: number }): boolean {
  for (let at = arch.from; at < arch.from + 2; at++) {
    const [a, b] = arch.alongX
      ? [isOpen(at, arch.line - 1), isOpen(at, arch.line)]
      : [isOpen(arch.line - 1, at), isOpen(arch.line, at)];
    if (!a || !b) return false;
  }
  return true;
}

/**
 * **Die Wände der Stadt** — jede Kante zwischen einer offenen Kachel und
 * einem Haus, zu Läufen zusammengelegt (`wallRun`), dazu das Geländer des
 * Stegs und die Tore.
 */
export function mapWalls(): ShelfWall[] {
  const out: ShelfWall[] = [];
  const g = GROUND;
  // Waagerechte Fugen: zwischen Reihe z-1 und z.
  for (let z = g.z; z <= g.z + g.d; z++) {
    let start = -1;
    for (let x = g.x; x <= g.x + g.w; x++) {
      const edge = x < g.x + g.w && isOpen(x, z - 1) !== isOpen(x, z);
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) {
        wallRun(out, true, z, start, x - start, 0, MUD_WALL);
        start = -1;
      }
    }
  }
  // Senkrechte Fugen: zwischen Spalte x-1 und x.
  for (let x = g.x; x <= g.x + g.w; x++) {
    let start = -1;
    for (let z = g.z; z <= g.z + g.d; z++) {
      const edge = z < g.z + g.d && isOpen(x - 1, z) !== isOpen(x, z);
      if (edge && start < 0) start = z;
      if (!edge && start >= 0) {
        wallRun(out, false, x, start, z - start, 0, MUD_WALL);
        start = -1;
      }
    }
  }
  for (const rail of RAILS)
    wallRun(out, rail.alongX, rail.line, rail.from, rail.length, STOREY, MUD_WALL);
  for (const arch of ARCHES) {
    // Ein Bogen steht nur über offenem Boden; der Test prüft jeden (`archFits`).
    if (!archFits(arch)) continue;
    out.push({
      path: ARCH,
      x: arch.alongX ? arch.from + 1 : arch.line,
      y: SHELF_WALL_Y,
      z: arch.alongX ? arch.line : arch.from + 1,
      yaw: arch.alongX ? 0 : Math.PI / 2,
    });
  }
  return out;
}

/** Die Seiten. */
export type Team = 'attack' | 'defend';

/** Die beiden Sprengplätze. */
export type SiteId = 'A' | 'B';

/**
 * **Wo gelegt werden darf** — je Platz ein Rechteck in Kacheln, etwas
 * kleiner als der Platz, ohne Treppe und Eingänge.
 */
export const SITES: Readonly<Record<SiteId, Area>> = {
  A: { name: 'Platz A', x: 4, z: 4, w: 8, d: 7 },
  B: { name: 'Platz B', x: 31, z: 4, w: 9, d: 7 },
};

/** Ob ein Punkt (Meter, Etage 0) auf einem Sprengplatz liegt — und auf welchem. */
export function siteAt(x: number, z: number): SiteId | null {
  for (const id of ['A', 'B'] as const) if (inRect(SITES[id], x, z)) return id;
  return null;
}

/** Die Mitte eines Platzes, in Metern. */
export function siteCentre(id: SiteId): TilePoint {
  const s = SITES[id];
  return { x: s.x + s.w / 2, z: s.z + s.d / 2 };
}

/**
 * **Wo die Seiten anfangen** — je fünf Kacheln. Der Spieler greift an und
 * steht auf der ersten der Angreifer; die übrigen gehören den Bots.
 */
export const SPAWNS: Readonly<Record<Team, readonly TilePoint[]>> = {
  attack: [
    { x: 21, z: 35 },
    { x: 19, z: 34 },
    { x: 24, z: 34 },
    { x: 18, z: 36 },
    { x: 25, z: 36 },
  ],
  defend: [
    { x: 21, z: 3 },
    { x: 19, z: 4 },
    { x: 24, z: 4 },
    { x: 20, z: 5 },
    { x: 23, z: 5 },
  ],
};

/**
 * **Die Posten der Verteidiger** — zwei je Platz hinter Deckung, einer am
 * Torplatz.
 */
export const DEFENDER_POSTS: readonly (TilePoint & { readonly site: SiteId | 'mid' })[] = [
  { x: 6, z: 8, site: 'A' },
  { x: 10, z: 5, site: 'A' },
  { x: 35, z: 9, site: 'B' },
  { x: 38, z: 6, site: 'B' },
  { x: 23, z: 16, site: 'mid' },
];

/**
 * **Die Möbel der Karte** — Deckung aus dem Katalog der Spielelemente:
 * Kistenstapel und Fässer der Taverne, Lagerkisten, Kakteen und Felsen in
 * Sandfarben, an jedem Platz eine Fahne (rot A, blau B).
 */
export const SPOTS: readonly ElementSpot[] = [
  // Platz A: Kistenstapel in der Mitte, Fässer an den Rändern.
  { id: 'a-kisten-1', element: 'tavern-crates-stacked', x: 6, z: 6, face: 'S' },
  { id: 'a-kisten-2', element: 'tavern-crates-stacked', x: 7, z: 6, face: 'S' },
  { id: 'a-kiste-3', element: 'resource-crate-large', x: 9, z: 8, face: 'S' },
  { id: 'a-fass-1', element: 'tavern-barrels-stacked', x: 11, z: 4, face: 'S' },
  { id: 'a-fass-2', element: 'tavern-barrel', x: 3, z: 11, face: 'S' },
  { id: 'a-kaktus', element: 'furniture-cactus-a', x: 3, z: 3, face: 'S' },
  { id: 'a-fahne', element: 'parcours-flag-c-red', x: 8, z: 3, face: 'S' },
  // Platz B.
  { id: 'b-kisten-1', element: 'tavern-crates-stacked', x: 34, z: 6, face: 'S' },
  { id: 'b-kisten-2', element: 'tavern-crate-full', x: 34, z: 7, face: 'S' },
  { id: 'b-kiste-3', element: 'resource-crate-large', x: 37, z: 9, face: 'S' },
  { id: 'b-fass-1', element: 'tavern-barrels-stacked', x: 38, z: 4, face: 'S' },
  { id: 'b-fass-2', element: 'tavern-barrel', x: 31, z: 11, face: 'S' },
  { id: 'b-kaktus', element: 'furniture-cactus-b', x: 40, z: 12, face: 'S' },
  { id: 'b-fahne', element: 'parcours-flag-c-blue', x: 35, z: 3, face: 'S' },
  // Torplatz: zwei Inseln Deckung, Treppe und Tor bleiben frei.
  { id: 'm-kisten-1', element: 'tavern-crates-stacked', x: 19, z: 17, face: 'S' },
  { id: 'm-kiste-2', element: 'tavern-box', x: 20, z: 17, face: 'S' },
  { id: 'm-kiste-3', element: 'tavern-crate', x: 24, z: 14, face: 'S' },
  { id: 'm-fass', element: 'tavern-barrel-decorated', x: 24, z: 18, face: 'S' },
  { id: 'm-fels', element: 'rock-boulders-gold', x: 18, z: 19, face: 'S' },
  // Unterm Steg, im Vorhof A und im Färbergang.
  { id: 'u-kiste', element: 'tavern-crate', x: 14, z: 16, face: 'S' },
  { id: 'v-fass', element: 'tavern-barrel', x: 5, z: 16, face: 'S' },
  { id: 'f-kiste', element: 'tavern-crate', x: 28, z: 15, face: 'S' },
  { id: 'w-fass', element: 'tavern-barrel', x: 9, z: 34, face: 'S' },
  // Die Lager: Vorräte, Kakteen, ein Fels.
  { id: 'v-kisten', element: 'tavern-crates-stacked', x: 18, z: 2, face: 'S' },
  { id: 'v-kaktus', element: 'furniture-cactus-a', x: 25, z: 2, face: 'S' },
  { id: 't-fass', element: 'tavern-barrels-stacked', x: 17, z: 37, face: 'N' },
  { id: 't-kaktus', element: 'furniture-cactus-b', x: 26, z: 37, face: 'N' },
  { id: 't-fels', element: 'rock-pile-gold', x: 26, z: 33, face: 'N' },
];

/**
 * **Welche Platte auf welche Kachel** — Steinplatten auf den Plätzen und in
 * den Lagern, Erde in den Gassen und Stollen, Dielen auf dem Steg, Lehm in
 * den Häusern und auf den Dächern.
 */
export const PLATE_STONE = 'dungeon/floor_tile_small.glb';
export const PLATE_DIRT = 'dungeon/floor_dirt_small_A.glb';
export const PLATE_HOUSE = 'dungeon/floor_dirt_small_C.glb';
export const PLATE_DECK = 'dungeon/floor_wood_small.glb';

export function plateAt(x: number, z: number, level: number): string {
  if (level > 0) return inRect(DECK, x, z) ? PLATE_DECK : PLATE_HOUSE;
  const area = areaAt(OPEN, x, z);
  if (!area) return PLATE_HOUSE;
  return /Platz|Lager|Vorhof/.test(area.name) ? PLATE_STONE : PLATE_DIRT;
}

/**
 * **Der Plan**: Boden überall auf Etage 0, Steg und Dächer auf Etage 1, die
 * Treppen (erst die Etage darüber, dann die Treppe — sie schlägt ihr Loch).
 * Die Wände sind Stücke aus dem Regal (`mapWalls`).
 */
export function wuestenhofPlan(): GridPlan {
  const plan = new GridPlan([...LEVELS]);
  plan.floor(GROUND);
  plan.floor({ ...DECK, level: 1 });
  for (const roof of ROOFS) plan.floor({ ...roof, level: 1 });
  for (const f of FLIGHTS) plan.stairs(f.x, f.z, f.dir, 0, FLIGHT_LENGTH);
  return plan;
}

/**
 * **Welche Kacheln auf Etage 0 begehbar sind** — offen und von keinem Möbel
 * belegt. Für den Test; die Welt fragt das Zellgitter.
 */
export function walkableTiles(taken: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (let z = GROUND.z; z < GROUND.z + GROUND.d; z++)
    for (let x = GROUND.x; x < GROUND.x + GROUND.w; x++)
      if (isOpen(x, z) && !taken.has(`${x},${z}`)) out.add(`${x},${z}`);
  return out;
}

/** Was von einer Kachel aus erreichbar ist — Breitensuche über vier Nachbarn. */
export function reachable(from: TilePoint, open: ReadonlySet<string>): Set<string> {
  const seen = new Set<string>();
  const start = `${from.x},${from.z}`;
  if (!open.has(start)) return seen;
  const queue = [start];
  seen.add(start);
  while (queue.length) {
    const [x, z] = queue.shift()!.split(',').map(Number) as [number, number];
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const key = `${x + dx},${z + dz}`;
      if (open.has(key) && !seen.has(key)) {
        seen.add(key);
        queue.push(key);
      }
    }
  }
  return seen;
}

/**
 * **Der Grundriss als Zeichnung** — eine Zeile je Reihe: `#` Haus, `.`
 * Gasse, `A`/`B` Sprengplatz, `T`/`V` Lager, `=` Steg, `^` Treppe, `~`
 * Stollen (überdacht).
 */
export function mapSketch(): string {
  const rows: string[] = [];
  for (let z = GROUND.z; z < GROUND.z + GROUND.d; z++) {
    let row = '';
    for (let x = GROUND.x; x < GROUND.x + GROUND.w; x++) {
      const area = areaAt(OPEN, x, z);
      if (onFlight(x, z)) row += '^';
      else if (inRect(DECK, x, z)) row += '=';
      else if (!area) row += '#';
      else if (ROOFS.some((r) => inRect(r, x, z))) row += '~';
      else if (siteAt(x, z)) row += siteAt(x, z)!;
      else if (area.name.startsWith('Angreifer')) row += 'T';
      else if (area.name.startsWith('Verteidiger')) row += 'V';
      else row += '.';
    }
    rows.push(row);
  }
  return rows.join('\n');
}
