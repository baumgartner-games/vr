import type { ElementSpot } from '../elements/elementPlace';
import { PLASTER_WALL, PLASTER_WALL_HALF } from '../elements/elementCatalog';
import { GridPlan } from '../grid/gridPlan';
import {
  SHELF_WALL_Y,
  SHELF_WINDOW_PIECES,
  wallRun,
  type ShelfPieces,
  type ShelfWall,
} from '../grid/shelfWalls';
import type { NavRect } from '../nav/navBuild';
import { DIR_E, DIR_N, DIR_S } from '../nav/navTile';
import { STOREY } from '../house/stairPlan';

/**
 * **Unser Haus** — eine Doppelhaushälfte nach Grundriss, zum Hindurchgehen.
 *
 * Gewünscht (Dezember 2026): _„Zudem will ich dass du das haus hier mit den
 * maßen als 3d welt einbaust mit den existierenden assets gerne. Da muss nicht
 * zwingend das grid genutzt werden für. Einfach als weitere welt."_
 *
 * Gebaut wird trotzdem auf dem Gitter, denn dort kann der Hausbau schon alles,
 * was ein Haus braucht: Wände aus dem Regal auf den Fugen, Böden je Kachel,
 * eine begehbare Treppe mit Loch und das Aufschneiden von oben. Eine Kachel ist
 * ein Meter, das Haus 10 × 7 Kacheln (innen 9,8 × 6,8 m, 67 m² je Geschoss).
 * Wie die Maße aus den Flächen des Grundrisses folgen, steht in
 * `docs/agents/zuhause.md`.
 *
 * **Himmelsrichtungen der Welt**, nicht der Wirklichkeit: Die Trennwand zur
 * anderen Hälfte liegt im Süden (Küchenzeile an der Südwand), die Straße mit
 * der Haustür im Osten, der Garten im Westen, der Giebel im Norden.
 *
 * Reine Rechnung, ohne Szene; die Welt dazu ist `ZuhauseWorld`.
 */

/** Wo das Haus auf dem Grundstück steht: die Nordwestecke, in Kacheln. */
export const HOUSE_X = 18;
export const HOUSE_Z = 8;
/** Tiefe (West → Ost, Garten → Straße) und Breite (Nord → Süd), in Kacheln. */
export const HOUSE_DEPTH = 10;
export const HOUSE_WIDTH = 7;

/** Das Haus als Rechteck auf dem Gitter. */
export const HOUSE: NavRect = { x: HOUSE_X, z: HOUSE_Z, w: HOUSE_DEPTH, d: HOUSE_WIDTH };

/** Das Grundstück samt Straße: Garten im Westen, Straße im Osten. */
export const ZUHAUSE_GROUND: NavRect = { x: 0, z: 0, w: 44, d: 24 };

/** Die Etagen: Erdgeschoss, Obergeschoss, Dachboden (unter dem Dach, nicht begehbar). */
export const ZUHAUSE_LEVELS: readonly number[] = [0, STOREY, 2 * STOREY];

/** Das Tor zurück in den Hub — im Vorgarten. */
export const ZUHAUSE_GATE = 'tor-zuhause';
export const ZUHAUSE_GATE_TILE = { x: 30, z: 19 } as const;

/** Die Haustür in der Ostwand (Kachel des Flurs, lokal). */
const FRONT_DOOR_Z = 3;

/** Wo man ankommt: auf dem Weg vor der Haustür, mit Blick auf sie. */
export function zuhauseSpawn(): { x: number; z: number } {
  return { x: HOUSE_X + HOUSE_DEPTH + 2.5, z: HOUSE_Z + FRONT_DOOR_Z + 0.5 };
}

/** Ob die Kachel (`x`, `z`) im Haus liegt. */
export function inHouse(x: number, z: number): boolean {
  return x >= HOUSE.x && x < HOUSE.x + HOUSE.w && z >= HOUSE.z && z < HOUSE.z + HOUSE.d;
}

/** Ob die Kachel (`x`, `z`) zum Grundstück gehört. */
export function onZuhauseGround(x: number, z: number): boolean {
  const g = ZUHAUSE_GROUND;
  return x >= g.x && x < g.x + g.w && z >= g.z && z < g.z + g.d;
}

// --- Wände -------------------------------------------------------------------

/** Die Wand innen und an der Fassade: die Putzwand des Restaurants. */
const PLASTER: ShelfPieces = { full: PLASTER_WALL, half: PLASTER_WALL_HALF };
/** Die Fenster: die Fensterwand aus dem Regal, Glas zum Durchsehen. */
const WINDOW = SHELF_WINDOW_PIECES;
/** Ein Durchgang ohne Türblatt — eine Kachel. */
const DOORWAY = 'prototype-bits/Wall_Doorway.glb';

/**
 * Ein Stück Wand des Hauses — dazu, auf welcher Seite die Fassade ist
 * (`'front'`/`'back'` wie `StandingWall.front`): Dort bekommt es Klinker.
 * Fenster und Türen nicht — die Tapete legte sich sonst auch über das Glas.
 */
export interface HouseWall extends ShelfWall {
  readonly outside?: 'front' | 'back';
}

/**
 * **Eine Wandlinie als Zeichenkette**, ein Zeichen je Kachel:
 * `w` Wand, `d` Durchgang, `n` schmales Fenster, `ff` breites Fenster über
 * zwei Kacheln, `.` keine Wand. Aufeinanderfolgende `w` werden zu einem Lauf
 * aus ganzen und halben Stücken (`wallRun`).
 *
 * `alongX`: auf der Fuge `z = line` von `from` nach Osten, sonst auf der Fuge
 * `x = line` von `from` nach Süden — alles in Kacheln des Hauses.
 */
interface WallLine {
  readonly alongX: boolean;
  readonly line: number;
  readonly from: number;
  readonly spec: string;
  readonly outside?: 'front' | 'back';
}

/**
 * Bei `yaw` 0 (entlang x) zeigt die Vorderseite eines Stücks nach Süden, bei
 * 90° (entlang z) nach Osten (`PortalWorld.standingWalls`). Die Fassade ist
 * also im Norden und Westen die Rückseite, im Süden und Osten die Vorderseite.
 */
function lineWalls(out: HouseWall[], wall: WallLine, level: number): void {
  const base = level * STOREY;
  const line = wall.line + (wall.alongX ? HOUSE_Z : HOUSE_X);
  const start = wall.from + (wall.alongX ? HOUSE_X : HOUSE_Z);
  const yaw = wall.alongX ? 0 : Math.PI / 2;
  const at = (along: number): { x: number; z: number } =>
    wall.alongX ? { x: along, z: line } : { x: line, z: along };
  const outside = wall.outside ? { outside: wall.outside } : {};
  const spec = wall.spec;
  for (let i = 0; i < spec.length;) {
    const c = spec[i]!;
    if (c === 'w') {
      let j = i;
      while (spec[j] === 'w') j++;
      const run: ShelfWall[] = [];
      wallRun(run, wall.alongX, line, start + i, j - i, base, PLASTER);
      for (const piece of run) out.push({ ...piece, ...outside });
      i = j;
      continue;
    }
    if (c === 'f') {
      const p = at(start + i + 1);
      out.push({ path: WINDOW.full, x: p.x, y: base + SHELF_WALL_Y, z: p.z, yaw });
      i += 2;
      continue;
    }
    const p = at(start + i + 0.5);
    if (c === 'n') {
      out.push({ path: WINDOW.half, x: p.x, y: base + SHELF_WALL_Y, z: p.z, yaw });
    } else if (c === 'd') {
      out.push({ path: DOORWAY, x: p.x, y: base + SHELF_WALL_Y, z: p.z, yaw });
    }
    i++;
  }
}

/**
 * **Erdgeschoss** (Kacheln des Hauses, x nach Osten 0–10, z nach Süden 0–7):
 *
 * - Essen/Kochen/Wohnen, L-förmig: x 0–7 × z 0–3 und x 0–4 × z 3–7 (37 m²)
 * - Abstellen/Arbeiten: x 7–10 × z 0–3 (9 m²), Tür vom Flur bei x 8
 * - Flur: x 4–10 × z 3–5, zwei Reihen (12 m²)
 * - Treppe, halb gewendelt (`STAIR_PATH`): Treppenhaus x 4–7 × z 5–7, vom
 *   Flur nach Süden, an der Trennwand entlang nach Osten, nach Norden hinauf;
 *   oben steht man im Flur des Obergeschosses auf (6, 4). Auf dem Plan ist es
 *   2,4 m breit, auf dem Gitter 3 m — der HWR wird dafür einen Meter schmaler.
 * - Hauswirtschaftsraum: x 7–9 × z 5–7 (4 m², auf dem Plan 6,56), WC: x 9–10 × z 5–7 (2 m²)
 *
 * Nachgemessen am Grundriss (Dezember 2026): Wände des Spiels über den Plan
 * gelegt, Außenmaße und Räume auf etwa 30 cm genau; die erste Fassung hatte
 * die Treppe quer im Flur und den HWR darunter.
 */
const GROUND_FLOOR: readonly WallLine[] = [
  // Fassade: Giebel im Norden, Trennwand im Süden, Garten im Westen, Straße im Osten.
  { alongX: true, line: 0, from: 0, spec: 'wwwwwnwwww', outside: 'back' },
  { alongX: true, line: 7, from: 0, spec: 'wwwwwwwwww', outside: 'front' },
  { alongX: false, line: 0, from: 0, spec: 'wffwffw', outside: 'back' },
  { alongX: false, line: 10, from: 0, spec: 'wnwdwnw', outside: 'front' },
  // Innen.
  { alongX: false, line: 4, from: 3, spec: 'dwww' },
  { alongX: false, line: 7, from: 0, spec: 'www' },
  { alongX: true, line: 3, from: 4, spec: 'wwwwdw' },
  { alongX: true, line: 5, from: 4, spec: '.wwwdd' },
  { alongX: false, line: 7, from: 5, spec: 'ww' },
  { alongX: false, line: 9, from: 5, spec: 'ww' },
];

/**
 * **Obergeschoss**:
 *
 * - Kind II: x 0–5 × z 0–3, Kind: x 5–10 × z 0–3 (je 15 m², Fenster im Giebel)
 * - Eltern: x 0–4 × z 3–7 (16 m²)
 * - Flur: x 4–7 × z 3–5 und die Kachel (5, 5) zwischen den Läufen
 * - Bad: x 7–10 × z 3–7 (12 m², zwei Fenster zur Straße), Tür vom Flur bei z 3
 * - Über der Treppe das Loch, ringsum eine Brüstung aus Glas.
 *
 * Der Grundriss oben liegt gegenüber dem unten um 90° gedreht auf dem Blatt;
 * gedreht passen Trennwand, Giebel und Treppenhaus aufeinander.
 */
const UPPER_FLOOR: readonly WallLine[] = [
  { alongX: true, line: 0, from: 0, spec: 'wwwnwwnwww', outside: 'back' },
  { alongX: true, line: 7, from: 0, spec: 'wwwwwwwwww', outside: 'front' },
  { alongX: false, line: 0, from: 0, spec: 'wwwwwww', outside: 'back' },
  { alongX: false, line: 10, from: 0, spec: 'wwwwnwn', outside: 'front' },
  { alongX: false, line: 5, from: 0, spec: 'www' },
  { alongX: true, line: 3, from: 0, spec: 'wwwwdwdwww' },
  { alongX: false, line: 4, from: 3, spec: 'dwww' },
  // Brüstung ums Treppenloch: zum Flur hin über (4, 5), und rund um die
  // Kachel (5, 5) zwischen den Läufen. Offen bleibt (6, 4) → (6, 5), wo man ankommt.
  { alongX: true, line: 5, from: 4, spec: 'n' },
  { alongX: false, line: 5, from: 5, spec: 'n' },
  { alongX: false, line: 6, from: 5, spec: 'n' },
  { alongX: true, line: 6, from: 5, spec: 'n' },
  { alongX: false, line: 7, from: 3, spec: 'dwww' },
];

/**
 * **Die Treppe, halb gewendelt**, im Treppenhaus x 4–7 × z 5–7: vom Flur
 * eine Stufenkachel nach Süden, Absatz, eine nach Osten an der Trennwand
 * entlang, Absatz, eine nach Norden hinauf (je 0,93 m, fünf Stufen). Oben
 * mündet sie auf (6, 4) im Flur des Obergeschosses. **Jede Stufenkachel wird
 * von hinten betreten**, gewendet wird nur auf den Absätzen: Eine Stufenkachel
 * von der Seite betreten ist eine Stufe von 35–50 cm, und der Autostep
 * schafft 32 (gemessen, so hing die erste Fassung an der Ecke).
 */
const STAIR_PATH = [
  { x: 4, z: 5, dir: DIR_S },
  { x: 4, z: 6, dir: DIR_E, landing: true },
  { x: 5, z: 6, dir: DIR_E },
  { x: 6, z: 6, dir: DIR_N, landing: true },
  { x: 6, z: 5, dir: DIR_N },
] as const;

/** **Alle Wände des Hauses**, beide Geschosse, als Stücke aus dem Regal. */
export function zuhauseWalls(): HouseWall[] {
  const out: HouseWall[] = [];
  for (const line of GROUND_FLOOR) lineWalls(out, line, 0);
  for (const line of UPPER_FLOOR) lineWalls(out, line, 1);
  return out;
}

// --- Böden -------------------------------------------------------------------

/** Vinyl in Eiche ist im Regal am ehesten die Diele des Gastraums. */
export const FLOOR_WOOD = 'dungeon/floor_wood_small.glb';
/** Graue Großfliesen: die helle Küchenfliese B. */
export const FLOOR_TILES = 'restaurant-bits/floor_kitchen_small_styleB.glb';
/** Terrasse, Weg und Einfahrt: Steinplatten. */
export const FLOOR_STONE = 'dungeon/floor_tile_small.glb';

/** Die Fliesenräume, lokal: WC und HWR unten, das Bad oben. */
function tiledAt(x: number, z: number, level: number): boolean {
  if (level === 0) return x >= 7 && z >= 5;
  if (level === 1) return x >= 7 && z >= 3;
  return false;
}

/** Terrasse im Westen, Weg und Einfahrt im Osten — in Weltkacheln. */
function pavedAt(x: number, z: number): boolean {
  const terrace = x >= HOUSE_X - 3 && x < HOUSE_X && z >= HOUSE_Z && z < HOUSE_Z + 5;
  const drive =
    x >= HOUSE_X + HOUSE_DEPTH &&
    x < HOUSE_X + HOUSE_DEPTH + 4 &&
    z >= HOUSE_Z + 3 &&
    z < HOUSE_Z + 7;
  return terrace || drive;
}

/**
 * **Die Platte einer Kachel** — `null` heißt draußen Wiese (die Welt zeichnet
 * den Boden dann grün, wie die Stadt).
 */
export function zuhauseFloor(x: number, z: number, level: number): string | null {
  // Der Dachboden bekommt keine Platte: Sein Quader ist von unten die Decke
  // des Obergeschosses (`ZuhauseWorld.solidMaterial`).
  if (level >= 2) return null;
  if (inHouse(x, z)) return tiledAt(x - HOUSE_X, z - HOUSE_Z, level) ? FLOOR_TILES : FLOOR_WOOD;
  if (level === 0 && pavedAt(x, z)) return FLOOR_STONE;
  return null;
}

// --- Plan --------------------------------------------------------------------

/** Wo die Decke des Erdgeschosses hängt: Unterkante und Oberkante, knapp unter dem Boden oben. */
const CEILING_FROM = STOREY - 0.18;
const CEILING_TO = STOREY - 0.04;

/** Die Decke des Erdgeschosses in Rechtecken, lokal — ohne das Loch über der Treppe (x 4–7, z 5–7 außer (5, 5)). */
const CEILING_RECTS: readonly NavRect[] = [
  { x: 0, z: 0, w: HOUSE_DEPTH, d: 5 },
  { x: 0, z: 5, w: 4, d: 2 },
  { x: 5, z: 5, w: 1, d: 1 },
  { x: 7, z: 5, w: 3, d: 2 },
];

/**
 * **Der Plan**: das Grundstück, die Böden beider Geschosse und des
 * Dachbodens, die Treppe und das Tor zurück. Die Wände sind Stücke
 * (`zuhauseWalls`).
 *
 * Erst der Boden darüber, dann die Treppe — sie schlägt ihr Loch hinein
 * (`GridPlan.stairs`), und ein Boden danach füllte es wieder.
 */
export function zuhausePlan(): GridPlan {
  const plan = new GridPlan(ZUHAUSE_LEVELS);
  plan.floor(ZUHAUSE_GROUND);
  plan.floor({ ...HOUSE, level: 1 });
  plan.floor({ ...HOUSE, level: 2 });
  // Die Treppe, halb gewendelt (`STAIR_PATH`), oben der Stand (6, 4).
  plan.windingStairs(STAIR_PATH.map((s) => ({ ...s, x: HOUSE_X + s.x, z: HOUSE_Z + s.z })));
  // **Die Decke über dem Erdgeschoss** — die Platten oben haben keine
  // Unterseite, und von unten sah man durch den Boden die Betten. Eine Masse
  // wie die Decke eines Zimmers (`GridPlan.room`), aber um das Treppenloch
  // herum, und sie gehört dem Obergeschoss: Von oben geht sie mit ihm.
  for (const rect of CEILING_RECTS) {
    plan.mass(
      'wall',
      { x: HOUSE_X + rect.x, z: HOUSE_Z + rect.z, w: rect.w, d: rect.d },
      CEILING_FROM,
      CEILING_TO,
      {
        level: 1,
      },
    );
  }
  plan.putFixture({
    id: ZUHAUSE_GATE,
    kind: 'gate',
    x: ZUHAUSE_GATE_TILE.x,
    z: ZUHAUSE_GATE_TILE.z,
    dir: DIR_N,
    props: { world: 'hub', label: '→ Hub', accent: 0x4aa8ff, note: 'Zurück in den Hub' },
  });
  return plan;
}

// --- Möbel -------------------------------------------------------------------

type Face = 'N' | 'E' | 'S' | 'W';

/** Ein Möbel im Haus, in Kacheln des Hauses. */
function inside(
  id: string,
  element: string,
  x: number,
  z: number,
  face: Face,
  level = 0,
): ElementSpot {
  return { id, element, x: HOUSE_X + x, z: HOUSE_Z + z, face, ...(level ? { level } : {}) };
}

/**
 * **Die Einrichtung** — alles Spielelemente aus dem Katalog. Was das Regal
 * nicht hat (Badewanne, Dusche, Toilette, Waschmaschine, Dunstabzug), fehlt;
 * der Waschtisch mit zwei Becken ist zweimal das Waschbecken der Küche.
 */
const FURNITURE: readonly ElementSpot[] = [
  // Küche an der Trennwand, davor die Kochinsel mit dem Kochfeld.
  inside('kueche-1', 'counter', 0, 6, 'N'),
  inside('kueche-spuele', 'sink', 1, 6, 'N'),
  inside('kueche-2', 'counter', 2, 6, 'N'),
  inside('kueche-hochschrank', 'fridge', 3, 6, 'N'),
  inside('insel-kochfeld', 'hob', 1, 4, 'S'),
  inside('insel-platte', 'counter', 2, 4, 'S'),
  // Esstisch für sechs.
  inside('esstisch', 'furniture-table-medium-long', 2, 1, 'E'),
  inside('stuhl-1', 'furniture-chair-a-wood', 1, 1, 'E'),
  inside('stuhl-2', 'furniture-chair-a-wood', 1, 2, 'E'),
  inside('stuhl-3', 'furniture-chair-a-wood', 3, 1, 'W'),
  inside('stuhl-4', 'furniture-chair-a-wood', 3, 2, 'W'),
  inside('stuhl-5', 'furniture-chair-a-wood', 2, 0, 'S'),
  inside('stuhl-6', 'furniture-chair-a-wood', 2, 3, 'N'),
  // Sofaecke.
  inside('sofa', 'furniture-couch-pillows', 4, 0, 'S'),
  inside('sessel', 'furniture-armchair-pillows', 6, 1, 'W'),
  inside('couchtisch', 'furniture-table-low-decorated', 4, 1, 'S'),
  inside('stehlampe', 'furniture-lamp-standing', 6, 0, 'S'),
  // Arbeitszimmer.
  inside('arbeit-tisch', 'furniture-desk-decorated', 8, 0, 'S'),
  inside('arbeit-stuhl', 'furniture-chair-desk-a', 8, 1, 'N'),
  inside('arbeit-regal', 'furniture-cabinet-medium-decorated', 7, 0, 'S'),
  // Flur, HWR, WC.
  inside('garderobe', 'coat-rack', 6, 3, 'S'),
  inside('hwr-schrank-1', 'furniture-cabinet-medium', 7, 6, 'N'),
  inside('hwr-becken', 'sink', 8, 6, 'N'),
  inside('wc-becken', 'sink', 9, 6, 'N'),
  // Obergeschoss: Eltern.
  inside('eltern-bett', 'furniture-bed-double-b', 0, 4, 'E', 1),
  inside('eltern-schrank-1', 'furniture-cabinet-medium-decorated', 3, 5, 'W', 1),
  inside('eltern-schrank-2', 'furniture-cabinet-medium', 3, 6, 'W', 1),
  // Kind II.
  inside('kind2-bett', 'furniture-bed-single-a', 0, 0, 'E', 1),
  inside('kind2-tisch', 'furniture-desk', 2, 0, 'S', 1),
  inside('kind2-stuhl', 'furniture-chair-desk-b', 2, 1, 'N', 1),
  // Kind.
  inside('kind-bett', 'furniture-bed-single-b', 8, 0, 'W', 1),
  inside('kind-tisch', 'furniture-desk', 5, 0, 'S', 1),
  inside('kind-stuhl', 'furniture-chair-desk-a', 5, 1, 'N', 1),
  inside('kind-teppich', 'furniture-rug-oval-a', 7, 1, 'S', 1),
  // Bad: Waschtisch mit zwei Becken an der Trennwand.
  inside('bad-becken-1', 'sink', 7, 6, 'N', 1),
  inside('bad-becken-2', 'sink', 8, 6, 'N', 1),
  inside('bad-teppich', 'furniture-rug-rectangle-a', 8, 4, 'S', 1),
];

/** Obstbäume im Garten (2 × 2 Kacheln, nur der Stamm sperrt). */
const TREES: ReadonlyArray<readonly [number, number, string]> = [
  [2, 3, 'tree-leafy'],
  [7, 2, 'tree-umbrella'],
  [12, 4, 'tree-leafy'],
  [3, 9, 'tree-umbrella'],
  [9, 10, 'tree-leafy'],
  [4, 18, 'tree-leafy'],
  [11, 19, 'tree-umbrella'],
];

/** Draußen: Bäume, Hecke zur anderen Hälfte, Auto, Straße. */
const OUTSIDE: readonly ElementSpot[] = [
  ...TREES.map(([x, z, element], i): ElementSpot => ({ id: `baum-${i}`, element, x, z })),
  // Die Hecke an der Grundstücksgrenze zur anderen Hälfte, vom Garten bis an die Trennwand.
  ...Array.from({ length: 9 }, (_, i): ElementSpot => ({
    id: `hecke-${i}`,
    element: 'city-bush',
    x: i * 2,
    z: HOUSE_Z + HOUSE_WIDTH,
  })),
  {
    id: 'auto',
    element: 'city-car-stationwagon',
    x: HOUSE_X + HOUSE_DEPTH,
    z: HOUSE_Z + 5,
    face: 'E',
  },
  { id: 'strasse-1', element: 'city-road', x: 32, z: 0 },
  { id: 'strasse-2', element: 'city-road', x: 32, z: 12 },
];

export const ZUHAUSE_SPOTS: readonly ElementSpot[] = [...FURNITURE, ...OUTSIDE];
