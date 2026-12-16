import type { ElementSpot } from '../elements/elementPlace';
import { GridPlan } from '../grid/gridPlan';
import { SHELF_WALL_PIECES, SHELF_WALL_Y, wallRun, type ShelfWall } from '../grid/shelfWalls';
import type { NavRect } from '../nav/navBuild';
import { DIR_N, dirX, dirZ, type Dir } from '../nav/navTile';
import { STOREY, areaAt, type Area, type TilePoint } from './orbitwerkMap';

/**
 * **Bunker Kobalt** — die Karte des Einsatz-Shooters, als reine Rechnung:
 * eine geheime Forschungsanlage tief im Berg, im Stil der Shooter aus den
 * Neunzigern. Graue Wände, lange Flure, Labor, Büro, Wachstube, Lager,
 * Serverraum, eine hohe Tankhalle mit Galerie und Leitstand darüber und ein
 * Lüftungskanal als Schleichweg.
 *
 * Gewünscht (Dezember 2026): _„Könnten wir die golden eye map oder so haben?
 * Ggf mit bots und Schwierigkeit bei dem Shooter?"_ Gebaut ist **keine
 * Nachbildung** einer fremden Karte: Grundriss, Namen und Aussehen sind
 * eigen. Gleich ist nur die Art: ein Einsatz in einer Anlage voller Wachen,
 * die ihre Runden gehen, Alarm schlagen, verfolgen und in Deckung gehen.
 *
 * Gebaut wie das _Orbitwerk_ (`orbitwerkMap.ts`): **eine Liste offener
 * Rechtecke** auf Etage 0 (`OPEN`), eine zweite auf Etage 1 (`UPPER`), an
 * jeder Kante zwischen offen und Fels eine Wand aus dem Regal. Fenster gibt
 * es keine, draußen ist Berg.
 */

/** Die ganze Anlage: 44 × 38 Kacheln, Norden oben (−z). */
export const GROUND: NavRect = { x: 0, z: 0, w: 44, d: 38 };

/** **Die offenen Flächen auf Etage 0.** Zwei Kacheln ist der schmalste Gang. */
export const OPEN: readonly Area[] = [
  // Der Einstieg: der Lastenaufzug im Südwesten, daneben die Wachstube.
  { name: 'Lastenaufzug', x: 3, z: 31, w: 5, d: 5 },
  { name: 'Aufzugtür', x: 8, z: 33, w: 2, d: 2 },
  { name: 'Wachstube', x: 10, z: 30, w: 8, d: 6 },
  { name: 'Wachstubentür', x: 13, z: 28, w: 2, d: 2 },
  // Die langen Flure.
  { name: 'Südkorridor', x: 12, z: 26, w: 24, d: 2 },
  { name: 'Westkorridor', x: 3, z: 12, w: 2, d: 19 },
  { name: 'Nordkorridor', x: 13, z: 4, w: 19, d: 2 },
  { name: 'Querflur', x: 5, z: 18, w: 11, d: 2 },
  // Im Westen: Labor und Büro.
  { name: 'Labor', x: 2, z: 2, w: 11, d: 9 },
  { name: 'Labortür', x: 3, z: 11, w: 2, d: 1 },
  { name: 'Büro', x: 6, z: 12, w: 8, d: 5 },
  { name: 'Bürotür', x: 5, z: 14, w: 1, d: 2 },
  // Die Mitte: die hohe Tankhalle, darüber Galerie und Leitstand.
  { name: 'Tankhalle', x: 16, z: 8, w: 14, d: 14 },
  { name: 'Hallentor', x: 21, z: 22, w: 2, d: 4 },
  { name: 'Ostflur', x: 30, z: 16, w: 2, d: 2 },
  // Im Osten: Lager und Serverraum, das Ziel.
  { name: 'Lager', x: 32, z: 2, w: 10, d: 10 },
  { name: 'Lagertür', x: 38, z: 12, w: 2, d: 3 },
  { name: 'Serverraum', x: 32, z: 15, w: 10, d: 8 },
  { name: 'Serverflur', x: 33, z: 23, w: 2, d: 3 },
  // Der Schleichweg: von der Wachstube durch den Lüftungskanal in den Serverraum.
  { name: 'Lüftungskanal Süd', x: 18, z: 33, w: 20, d: 2 },
  { name: 'Lüftungskanal Ost', x: 38, z: 23, w: 2, d: 12 },
];

/** **Die hohen Räume** — zwei Etagen hoch, die Decke auf Etage 2. */
export const TALL: readonly string[] = ['Tankhalle'];

/**
 * **Die begehbaren Böden auf Etage 1**: der Leitstand über dem Nordkorridor,
 * der offen auf die Tankhalle schaut, und die Galerie an deren Westwand.
 */
export const UPPER: readonly Area[] = [
  { name: 'Leitstand', x: 16, z: 3, w: 14, d: 5 },
  { name: 'Galerie', x: 16, z: 8, w: 2, d: 10 },
];

function inRect(rect: NavRect, x: number, z: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && z >= rect.z && z < rect.z + rect.d;
}

/** Ob die Kachel auf Etage 0 offen ist — sonst ist dort Fels. */
export function isOpen(x: number, z: number): boolean {
  return areaAt(OPEN, x, z) !== null;
}

export function isTall(x: number, z: number): boolean {
  return OPEN.some((rect) => TALL.includes(rect.name) && inRect(rect, x, z));
}

export function isUpper(x: number, z: number): boolean {
  return areaAt(UPPER, x, z) !== null;
}

/** Ob die Kachel auf Etage 1 offen ist: Luftraum der Halle, Galerie, Leitstand. */
export function isOpenAbove(x: number, z: number): boolean {
  return isTall(x, z) || isUpper(x, z);
}

/** **Die Treppe** aus der Tankhalle nach Norden hinauf in den Leitstand. */
export const FLIGHTS: readonly { x: number; z: number; dir: Dir; kind: 'stairs' }[] = [
  { x: 28, z: 11, dir: DIR_N, kind: 'stairs' },
  { x: 29, z: 11, dir: DIR_N, kind: 'stairs' },
];

/** Vier Kacheln: 2,80 m zu je 0,70 m. */
export const FLIGHT_LENGTH = 4;

export function flightTiles(f: (typeof FLIGHTS)[number]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < FLIGHT_LENGTH; i++)
    out.push({ x: f.x + dirX(f.dir) * i, z: f.z + dirZ(f.dir) * i });
  return out;
}

export function onFlight(x: number, z: number): boolean {
  return FLIGHTS.some((f) => flightTiles(f).some((t) => t.x === x && t.z === z));
}

/** Ob über der Kachel ein Boden auf Etage 1 liegt — durch ihn sieht niemand. */
export function roofed(x: number, z: number): boolean {
  if (onFlight(x, z)) return false;
  return isUpper(x, z) || (isOpen(x, z) && !isTall(x, z));
}

/** Das Geländer: die graue Absperrung aus _Platformer_, 2 m lang, 1 m hoch. */
export const RAIL = 'platformer/neutral/barrier_4x1x2.glb';
const RAIL_Y = 0.5;

/** Der breite Durchgang des Regals, zwei Kacheln: Tor, Schott, Gitterluke. */
export const ARCH = 'prototype-bits/Wall_Doorway_Wide.glb';

/** **Das Geländer** an der Hallenkante von Leitstand und Galerie. */
export const RAILS: readonly { alongX: boolean; line: number; from: number; length: number }[] = [
  { alongX: true, line: 8, from: 18, length: 10 },
  { alongX: false, line: 18, from: 8, length: 10 },
  { alongX: true, line: 18, from: 16, length: 2 },
];

/** **Tore und Luken** über Gängen von zwei Kacheln, auf der Fuge `line`. */
export const ARCHES: readonly { alongX: boolean; line: number; from: number; name: string }[] = [
  { alongX: true, line: 22, from: 21, name: 'Hallentor' },
  { alongX: true, line: 11, from: 3, name: 'Laborschott' },
  { alongX: false, line: 18, from: 33, name: 'Gitterluke Wachstube' },
  { alongX: true, line: 23, from: 38, name: 'Gitterluke Serverraum' },
  { alongX: true, line: 23, from: 33, name: 'Serverschott' },
];

export function archFits(arch: { alongX: boolean; line: number; from: number }): boolean {
  for (let at = arch.from; at < arch.from + 2; at++) {
    const [a, b] = arch.alongX
      ? [isOpen(at, arch.line - 1), isOpen(at, arch.line)]
      : [isOpen(arch.line - 1, at), isOpen(arch.line, at)];
    if (!a || !b) return false;
  }
  return true;
}

/** Jede Fuge zwischen `open` und nicht offen, zu Läufen zusammengelegt. */
function edgeRuns(open: (x: number, z: number) => boolean, level: number, out: ShelfWall[]): void {
  const g = GROUND;
  const base = level * STOREY;
  for (let z = g.z; z <= g.z + g.d; z++) {
    let start = -1;
    for (let x = g.x; x <= g.x + g.w; x++) {
      const edge = x < g.x + g.w && open(x, z - 1) !== open(x, z);
      if (start >= 0 && !edge) {
        wallRun(out, true, z, start, x - start, base, SHELF_WALL_PIECES);
        start = -1;
      }
      if (edge && start < 0) start = x;
    }
  }
  for (let x = g.x; x <= g.x + g.w; x++) {
    let start = -1;
    for (let z = g.z; z <= g.z + g.d; z++) {
      const edge = z < g.z + g.d && open(x - 1, z) !== open(x, z);
      if (start >= 0 && !edge) {
        wallRun(out, false, x, start, z - start, base, SHELF_WALL_PIECES);
        start = -1;
      }
      if (edge && start < 0) start = z;
    }
  }
}

/** **Die Wände der Anlage**, das Geländer, die Wange der Treppe, Tore und Luken. */
export function mapWalls(): ShelfWall[] {
  const out: ShelfWall[] = [];
  edgeRuns(isOpen, 0, out);
  edgeRuns(isOpenAbove, 1, out);
  // Die Wange an der offenen Seite der Treppe: Die Wegsuche geht nur von
  // unten hinauf, nicht quer über die Kante (wie im Orbitwerk).
  wallRun(out, false, 28, 8, FLIGHT_LENGTH, 0, SHELF_WALL_PIECES);
  for (const rail of RAILS)
    for (let at = rail.from; at < rail.from + rail.length; at += 2)
      out.push({
        path: RAIL,
        x: rail.alongX ? at + 1 : rail.line,
        y: STOREY + RAIL_Y,
        z: rail.alongX ? rail.line : at + 1,
        yaw: rail.alongX ? 0 : Math.PI / 2,
      });
  for (const arch of ARCHES) {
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

/** Wo der Spieler anfängt: im Lastenaufzug. */
export const PLAYER_SPAWN: TilePoint = { x: 4, z: 33 };

/** **Der Ausgang**: Mit den Daten zurück in den Lastenaufzug. */
export const EXIT: Area = OPEN[0]!;

/** **Das Ziel**: der Hauptrechner im Serverraum. Daneben steht man zum Ziehen. */
export const OBJECTIVE: TilePoint = { x: 37, z: 16 };

/** Ob ein Punkt (Meter) im Lastenaufzug liegt. */
export function inExit(x: number, z: number): boolean {
  return inRect(EXIT, x, z);
}

/**
 * **Die Wachen**, nach Wichtigkeit: Bei leicht gehen die ersten sechs Runden,
 * bei Elite alle vierzehn. Jede läuft ihre Punkte der Reihe nach ab und
 * wartet an jedem kurz; der erste ist ihr Startpunkt. Etage 1 sind Leitstand
 * und Galerie.
 */
export const GUARD_ROUTES: readonly (readonly TilePoint[])[] = [
  [
    { x: 11, z: 31 },
    { x: 16, z: 32 },
  ],
  [
    { x: 15, z: 26 },
    { x: 34, z: 27 },
  ],
  [
    { x: 19, z: 11 },
    { x: 22, z: 19 },
    { x: 19, z: 16 },
  ],
  [
    { x: 33, z: 16 },
    { x: 38, z: 21 },
  ],
  [
    { x: 4, z: 4 },
    { x: 7, z: 8 },
  ],
  [
    { x: 33, z: 3 },
    { x: 39, z: 9 },
  ],
  [
    { x: 18, z: 5, level: 1 },
    { x: 27, z: 5, level: 1 },
  ],
  [
    { x: 3, z: 14 },
    { x: 4, z: 28 },
  ],
  [
    { x: 9, z: 15 },
    { x: 12, z: 12 },
  ],
  [
    { x: 14, z: 4 },
    { x: 30, z: 5 },
  ],
  [
    { x: 16, z: 9, level: 1 },
    { x: 16, z: 16, level: 1 },
  ],
  [
    { x: 38, z: 24 },
    { x: 38, z: 33 },
  ],
  [
    { x: 27, z: 21 },
    { x: 26, z: 13 },
  ],
  [
    { x: 41, z: 17 },
    { x: 33, z: 21 },
  ],
];

/**
 * **Die Möbel** — Deckung aus dem Katalog der Spielelemente: Tische und
 * Spinde in Labor, Büro und Wachstube, Tanks in Labor und Halle, Frachtstapel
 * im Lager, Schrankreihen und Rechner im Serverraum.
 */
export const SPOTS: readonly ElementSpot[] = [
  // Labor: Arbeitstische, ein Tank, Spinde, Fässer.
  { id: 'l-tisch-1', element: 'furniture-table-medium-long', x: 4, z: 6, face: 'S' },
  { id: 'l-tisch-2', element: 'furniture-table-medium-long', x: 7, z: 4, face: 'S' },
  { id: 'l-rechner', element: 'space-terminal', x: 2, z: 2, face: 'S' },
  { id: 'l-spind-1', element: 'space-locker', x: 11, z: 2, face: 'S' },
  { id: 'l-spind-2', element: 'space-locker', x: 12, z: 2, face: 'S' },
  { id: 'l-tank', element: 'space-water-storage', x: 9, z: 6, face: 'S' },
  { id: 'l-fass-1', element: 'space-barrel', x: 2, z: 8, face: 'S' },
  { id: 'l-fass-2', element: 'space-barrel', x: 2, z: 9, face: 'S' },
  // Büro: zwei Schreibtische mit Stühlen, eine Kommode.
  { id: 'b-tisch-1', element: 'furniture-desk', x: 7, z: 13, face: 'S' },
  { id: 'b-tisch-2', element: 'furniture-desk', x: 10, z: 13, face: 'S' },
  { id: 'b-stuhl-1', element: 'furniture-chair-desk-a', x: 8, z: 14, face: 'N' },
  { id: 'b-stuhl-2', element: 'furniture-chair-desk-a', x: 11, z: 14, face: 'N' },
  { id: 'b-kommode', element: 'furniture-cabinet-medium', x: 13, z: 16, face: 'N' },
  // Wachstube: Tisch, Hocker, Spinde, Waffenständer.
  { id: 'w-tisch', element: 'furniture-table-medium-long', x: 12, z: 32, face: 'S' },
  { id: 'w-hocker-1', element: 'furniture-chair-stool', x: 12, z: 33, face: 'N' },
  { id: 'w-hocker-2', element: 'furniture-chair-stool', x: 13, z: 31, face: 'S' },
  { id: 'w-spind-1', element: 'space-locker', x: 15, z: 30, face: 'S' },
  { id: 'w-spind-2', element: 'space-locker', x: 16, z: 30, face: 'S' },
  { id: 'w-spind-3', element: 'space-locker', x: 17, z: 30, face: 'S' },
  { id: 'w-waffen', element: 'space-weaponrack', x: 10, z: 35, face: 'E' },
  { id: 'w-kiste', element: 'space-cargo-a', x: 17, z: 35, face: 'S' },
  // Lastenaufzug: Fracht, die noch nicht ausgeladen ist.
  { id: 'a-kiste', element: 'space-cargo-b-packed', x: 3, z: 35, face: 'S' },
  { id: 'a-behaelter', element: 'space-containers-a', x: 7, z: 31, face: 'S' },
  // Tankhalle: zwei große Tanks, Frachtstapel, Kisten.
  { id: 't-tank-1', element: 'space-water-storage', x: 20, z: 9, face: 'S' },
  { id: 't-tank-2', element: 'space-water-storage', x: 23, z: 15, face: 'S' },
  { id: 't-stapel-1', element: 'space-cargo-a-stacked', x: 18, z: 19, face: 'S' },
  { id: 't-stapel-2', element: 'space-cargo-b-stacked', x: 26, z: 10, face: 'S' },
  { id: 't-kiste-1', element: 'space-cargo-a', x: 19, z: 14, face: 'S' },
  { id: 't-kiste-2', element: 'space-cargo-b-packed', x: 28, z: 19, face: 'S' },
  { id: 't-fass', element: 'space-barrel', x: 25, z: 20, face: 'S' },
  // Lager: Stapel, Kisten, Fässer.
  { id: 'g-stapel-1', element: 'space-cargo-a-stacked', x: 34, z: 7, face: 'S' },
  { id: 'g-stapel-2', element: 'space-cargo-b-stacked', x: 37, z: 3, face: 'S' },
  { id: 'g-stapel-3', element: 'space-cargo-a-stacked', x: 40, z: 6, face: 'S' },
  { id: 'g-kiste-1', element: 'space-cargo-a', x: 36, z: 9, face: 'S' },
  { id: 'g-kiste-2', element: 'space-cargo-b', x: 41, z: 2, face: 'S' },
  { id: 'g-fass-1', element: 'space-barrel', x: 32, z: 10, face: 'S' },
  { id: 'g-fass-2', element: 'space-barrel', x: 33, z: 10, face: 'S' },
  { id: 'g-behaelter', element: 'space-containers-d', x: 35, z: 2, face: 'S' },
  // Serverraum: der Hauptrechner (das Ziel), Schrankreihen als Serverschränke.
  { id: 's-ziel', element: 'space-terminal', x: 36, z: 15, face: 'S', label: 'Hauptrechner' },
  { id: 's-rechner', element: 'space-terminal', x: 40, z: 15, face: 'S' },
  { id: 's-schrank-1', element: 'space-locker', x: 34, z: 19, face: 'S' },
  { id: 's-schrank-2', element: 'space-locker', x: 35, z: 19, face: 'S' },
  { id: 's-schrank-3', element: 'space-locker', x: 36, z: 19, face: 'S' },
  { id: 's-schrank-4', element: 'space-locker', x: 39, z: 19, face: 'N' },
  { id: 's-schrank-5', element: 'space-locker', x: 40, z: 19, face: 'N' },
  { id: 's-schrank-6', element: 'space-locker', x: 41, z: 19, face: 'N' },
];

/** Graue Deckplatte in Räumen und Fluren, blaues Gitter im Lüftungskanal und Lager. */
export const PLATE_DECK = 'prototype-bits/Floor.glb';
export const PLATE_GRID = 'prototype-bits/Floor_Prototype.glb';

export function plateAt(x: number, z: number, level: number): string | null {
  if (level >= 1) return null;
  const area = areaAt(OPEN, x, z);
  if (!area) return null;
  return /Lüftung/.test(area.name) ? PLATE_GRID : PLATE_DECK;
}

/** **Der Plan**: Böden, Decken, Galerie und Leitstand, dann die Treppe. */
export function bunkerPlan(): GridPlan {
  const plan = new GridPlan([0, STOREY, 2 * STOREY]);
  const g = GROUND;
  for (let z = g.z; z < g.z + g.d; z++)
    for (let x = g.x; x < g.x + g.w; x++) {
      if (isOpen(x, z)) plan.floor({ x, z, w: 1, d: 1 });
      if (isUpper(x, z) || (isOpen(x, z) && !isTall(x, z)))
        plan.floor({ x, z, w: 1, d: 1, level: 1 });
      if (isOpenAbove(x, z)) plan.floor({ x, z, w: 1, d: 1, level: 2 });
    }
  for (const f of FLIGHTS) plan.stairs(f.x, f.z, f.dir, 0, FLIGHT_LENGTH);
  return plan;
}

/** Begehbare Kacheln auf Etage 0 — offen und von keinem Möbel belegt. */
export function walkableTiles(taken: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (let z = GROUND.z; z < GROUND.z + GROUND.d; z++)
    for (let x = GROUND.x; x < GROUND.x + GROUND.w; x++)
      if (isOpen(x, z) && !taken.has(`${x},${z}`) && !onFlight(x, z)) out.add(`${x},${z}`);
  return out;
}

/**
 * **Der Grundriss als Zeichnung**: ` ` Fels, `.` Raum oder Flur, `:` Halle,
 * `=` Galerie und Leitstand (Etage 1), `^` Treppe, `~` Lüftungskanal, `E`
 * Lastenaufzug, `#` Möbel.
 */
export function mapSketch(taken: ReadonlySet<string> = new Set()): string {
  const rows: string[] = [];
  for (let z = GROUND.z; z < GROUND.z + GROUND.d; z++) {
    let row = '';
    for (let x = GROUND.x; x < GROUND.x + GROUND.w; x++) {
      const area = areaAt(OPEN, x, z);
      if (onFlight(x, z)) row += '^';
      else if (isUpper(x, z)) row += '=';
      else if (!area) row += ' ';
      else if (taken.has(`${x},${z}`)) row += '#';
      else if (area === EXIT) row += 'E';
      else if (/Lüftung/.test(area.name)) row += '~';
      else if (isTall(x, z)) row += ':';
      else row += '.';
    }
    rows.push(row.replace(/\s+$/, ''));
  }
  return rows.join('\n');
}
