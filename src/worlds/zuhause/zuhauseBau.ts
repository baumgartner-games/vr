import { STOREY } from '../house/stairPlan';
import type { PlaneWall } from '../nav/planeMove';

/**
 * **Unser Haus in echten Metern** — Wände, Böden, Decken und die gewendelte
 * Treppe, abgegriffen aus den beiden Grundrissen (Dezember 2026, gewünscht:
 * _„Kannst du bei unserem haus von der grid abweichen und es lieber maßstab
 * getreu bauen? Nur für diese welt"_).
 *
 * Reine Rechnung, ohne three.js. Gerechnet wird **im Haus**: `x` nach Osten
 * ab der Innenseite der Gartenwand, `z` nach Süden ab der Innenseite der
 * Giebelwand, `y` in Weltmetern. In die Welt kommt es über `HX`/`HZ`.
 *
 * Abgegriffen: Erdgeschoss 94,7 px/m (Innenecke oben links bei 94/57 px),
 * Obergeschoss gegen den Uhrzeigersinn gedreht und auf dieselbe Hülle gelegt
 * (102,5 px/m längs, 103,1 px/m quer — mit den 107,5 px/m aus den Flächen
 * wäre das Obergeschoss 50 cm schmaler als das Erdgeschoss; die Flächen oben
 * zählen unter der Schräge nur halb). Alles Weitere in `docs/agents/zuhause.md`.
 */

/** Wo die Innenecke im Nordwesten liegt, in Weltmetern. */
export const HX = 17;
export const HZ = 8.22;
/** Innenmaß West → Ost (Garten → Straße) und Nord → Süd (Giebel → Trennwand). */
export const INNER_W = 10.18;
export const INNER_D = 6.78;
/** Die Außenwand am Garten, am Giebel und zur Straße. */
export const OUTER_T = 0.45;
/** Die eigene Schale der doppelten Trennwand zur anderen Hälfte. */
export const PARTY_T = 0.2;
/** Lichte Höhe einer Tür. */
export const DOOR_H = 2.1;

/** Ein Rechteck im Haus, in Metern. */
export interface Rect {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** Das Haus von außen — Außenkanten der Wände, in Weltmetern (`x`, `z`, Breite `w`, Tiefe `d`). */
export const OUTLINE = {
  x: HX - OUTER_T,
  z: HZ - OUTER_T,
  w: INNER_W + 2 * OUTER_T,
  d: INNER_D + OUTER_T + PARTY_T,
} as const;

/** Die Etagen: Erdgeschoss, Obergeschoss, Dachboden (nur Decke, nicht begehbar). */
export const LEVEL_Y: readonly number[] = [0, STOREY, 2 * STOREY];

/** Wie dick eine Decke ist — darunter 2,60 m lichte Höhe. */
export const SLAB = 0.2;

// --- Wände -------------------------------------------------------------------

/** Eine Öffnung in einer Wand: Tür, breites Fenster, schmales Fenster. */
export interface Opening {
  readonly a: number;
  readonly b: number;
  readonly kind: 'door' | 'window' | 'narrow';
  /** Ein Fenster: Brüstungshöhe über dem Boden der Etage (0 = bodentief). */
  readonly sill?: number;
  /** Eine Tür: an welchem Ende das Türblatt hängt … */
  readonly hinge?: 'a' | 'b';
  /** … und wohin es aufsteht — Richtung der Normalen (z bei `alongX`, sonst x). */
  readonly into?: 1 | -1;
}

/** Wie hoch ein Fenster oben aufhört, über dem Boden der Etage. */
export const WINDOW_HEAD = 2.3;

/**
 * **Ein gerader Wandzug** — `alongX`: auf der Linie `z = at` von `from` nach
 * `to`, sonst auf `x = at`. `side` heißt Fassade (dort Klinker außen).
 */
export interface WallRun {
  readonly alongX: boolean;
  readonly at: number;
  readonly t: number;
  readonly from: number;
  readonly to: number;
  readonly level: number;
  /** Höhe über dem Boden der Etage — ohne Angabe eine volle Etage. */
  readonly height?: number;
  readonly side?: 'N' | 'E' | 'S' | 'W';
  readonly openings?: readonly Opening[];
}

const W = INNER_W;
const D = INNER_D;
const NORTH = -OUTER_T / 2;
const SOUTH = D + PARTY_T / 2;
const WEST = -OUTER_T / 2;
const EAST = W + OUTER_T / 2;
const SPAN_X = { from: -OUTER_T, to: W + OUTER_T };

// --- Das Dach ------------------------------------------------------------------

/**
 * **Das Satteldach mit Kniestock und Gaube** — wie auf dem Foto von der
 * Straße: schwarze Pfannen, die Traufe einen Meter über dem Boden des
 * Obergeschosses, darum Dachschrägen in den Zimmern an Garten und Straße.
 * Zur Straße über dem Bad eine Gaube mit flachem Dach, vorn Klinker bis unter
 * ihr Dach, die Wange in Stehfalzblech.
 *
 * `roofTop(x)` ist die Oberkante der Dachhaut über einer Stelle (Hausmeter);
 * auf der Außenkante der Wand liegt sie bei `EAVE_Y`. Die Haut ist
 * `ROOF_THICK` dick (senkrecht), darunter die weiße Bekleidung der Schräge
 * (`ROOF_LINING`).
 */
/** Wie hoch die Dachhaut auf der Außenkante der Wand aufliegt, über dem Boden oben. */
export const KNEE = 1.0;
export const EAVE_Y = STOREY + KNEE;
/** Die Neigung: Höhe je Meter — gut 42°. */
export const PITCH = 0.9;
/** Die Dachhaut, senkrecht gemessen, und die Bekleidung darunter. */
export const ROOF_THICK = 0.3;
export const ROOF_LINING = 0.05;
/** Der First, mitten über dem Haus. */
export const RIDGE_X = INNER_W / 2;
export const RIDGE_Y = EAVE_Y + PITCH * (INNER_W / 2 + OUTER_T);
/** Die Gaube: von dieser Linie (Nordseite der Flurwand oben) bis zur Trennwand. */
export const DORMER_Z = 2.98;
/** Oberkante ihrer Wände, darauf das flache Dach. */
export const DORMER_TOP = 2 * STOREY + 0.25;
/** Die Decke oben, wo sie flach ist. */
export const CEILING_Y = 2 * STOREY - SLAB;

/** Oberkante der Dachhaut über `x` (Hausmeter) — über die Wand hinaus weiter fallend. */
export function roofTop(x: number): number {
  const fromFacade = Math.min(x + OUTER_T, INNER_W + OUTER_T - x);
  return EAVE_Y + PITCH * fromFacade;
}

/** Ob eine Stelle unter der Gaube liegt — die Straßenseite über dem Bad. */
export function inDormer(x: number, z: number): boolean {
  return z >= DORMER_Z - 1e-6 && x > RIDGE_X;
}

/** **Bis wohin eine Wand oben reichen darf** — unter der Dachhaut, in der Gaube bis an ihr Dach. */
export function roofLimit(x: number, z: number): number {
  const top = roofTop(x);
  return inDormer(x, z) ? Math.max(top, DORMER_TOP) : top;
}

/** Wo die Schräge auf die flache Decke trifft, im Westen (im Osten gespiegelt). */
export const FLAT_X0 = (CEILING_Y + ROOF_THICK + ROOF_LINING - EAVE_Y) / PITCH - OUTER_T;

/** **Die flache Decke oben** — zwischen den Schrägen, über dem Bad bis an die Gaube. */
export const TOP_CEILING: readonly Rect[] = [
  { x0: FLAT_X0, z0: 0, x1: INNER_W - FLAT_X0, z1: INNER_D },
  { x0: INNER_W - FLAT_X0, z0: DORMER_Z, x1: INNER_W, z1: INNER_D },
];

/** Die Dachfenster im Plan (DF) im Westen, z von–bis: Kind II eines, Eltern zwei. */
export const ROOF_WINDOWS: ReadonlyArray<readonly [number, number]> = [
  [1.3, 2.05],
  [3.75, 4.5],
  [5.45, 6.2],
];

// --- Bad ----------------------------------------------------------------------

/**
 * **Die Fliesen im Bad** — anthrazit, halbhoch (1 m) an den Wänden, in der
 * Dusche hinter der Vorwand raumhoch. Dünne Platten vor der Wand, in
 * Hausmetern, Höhe in Weltmetern.
 */
export const BATH_TILES: readonly HouseBox[] = (() => {
  const y0 = STOREY;
  const half = y0 + 1;
  const full = y0 + 2.6;
  const T = 0.012;
  return [
    // Nordwand (Flurwand), Westwand mit der Tür, Ostwand (Gaube).
    { x0: 6.67, x1: W, z0: 3.08, z1: 3.08 + T, y0, y1: half },
    { x0: 6.67, x1: 6.67 + T, z0: 3.08, z1: 3.54, y0, y1: half },
    { x0: 6.67, x1: 6.67 + T, z0: 4.41, z1: 5.82, y0, y1: half },
    { x0: W - 0.012 - T, x1: W - 0.012, z0: 3.08, z1: D, y0, y1: half },
    // Die Dusche hinter der Vorwand: Westwand, Südwand, Wand der WC-Nische.
    { x0: 6.67, x1: 6.67 + T, z0: 5.82, z1: D, y0, y1: full },
    { x0: 6.67, x1: 8.575, z0: D - T, z1: D, y0, y1: full },
    { x0: 8.575 - T, x1: 8.575, z0: 5.82, z1: D, y0, y1: full },
    // WC-Nische: Südwand und Nischenwand halbhoch.
    { x0: 8.725, x1: W, z0: D - T, z1: D, y0, y1: half },
    { x0: 8.725, x1: 8.725 + T, z0: 5.82, z1: D, y0, y1: half },
    // Die Vorwand: vorn halbhoch unter dem Spiegel, hinten raumhoch, und ihre Stirn.
    { x0: 7.54, x1: 9.2, z0: 5.65 - T, z1: 5.65, y0, y1: half },
    { x0: 7.54, x1: 8.575, z0: 5.82, z1: 5.82 + T, y0, y1: y0 + 2 },
    { x0: 7.54 - T, x1: 7.54, z0: 5.65, z1: 5.82, y0, y1: y0 + 2 },
  ];
})();

// --- Türen --------------------------------------------------------------------

/** Ein Türblatt, offen: wo es hängt, wie breit es ist, wohin es zeigt (Hausmeter). */
export interface DoorLeaf {
  readonly level: number;
  /** Der Drehpunkt (Hausmeter). */
  readonly x: number;
  readonly z: number;
  /** Wohin das offene Blatt vom Drehpunkt aus zeigt (Einheitsvektor). */
  readonly dx: number;
  readonly dz: number;
  readonly width: number;
  /** Von der Angel zur Mitte der Öffnung, längs der Wand (Einheitsvektor). */
  readonly ox: number;
  readonly oz: number;
  /** Die Haustür ist anthrazit, die Zimmertüren weiß. */
  readonly front: boolean;
}

/** **Die Türblätter**, alle aufgestellt (90°) in den Raum, in den sie aufgehen. */
export function doorLeaves(runs: readonly WallRun[] = WALL_RUNS): DoorLeaf[] {
  const out: DoorLeaf[] = [];
  for (const run of runs) {
    for (const open of run.openings ?? []) {
      if (open.kind !== 'door') continue;
      const along = open.hinge === 'b' ? open.b : open.a;
      const into = open.into ?? 1;
      // Das Blatt steht auf der Seite der Wand, in die es aufgeht.
      const face = run.at + (into * run.t) / 2;
      out.push({
        level: run.level,
        x: run.alongX ? along : face,
        z: run.alongX ? face : along,
        dx: run.alongX ? 0 : into,
        dz: run.alongX ? into : 0,
        width: open.b - open.a,
        ox: run.alongX ? (open.hinge === 'b' ? -1 : 1) : 0,
        oz: run.alongX ? 0 : open.hinge === 'b' ? -1 : 1,
        front: run.side !== undefined,
      });
    }
  }
  return out;
}

/** Die vier Fassaden einer Etage — Nord und Süd laufen über die Ecken. */
function facade(
  level: number,
  open: { N?: Opening[]; E?: Opening[]; S?: Opening[]; W?: Opening[] },
): WallRun[] {
  return [
    { alongX: true, at: NORTH, t: OUTER_T, ...SPAN_X, level, side: 'N', openings: open.N ?? [] },
    { alongX: true, at: SOUTH, t: PARTY_T, ...SPAN_X, level, side: 'S', openings: open.S ?? [] },
    {
      alongX: false,
      at: WEST,
      t: OUTER_T,
      from: 0,
      to: D,
      level,
      side: 'W',
      openings: open.W ?? [],
    },
    {
      alongX: false,
      at: EAST,
      t: OUTER_T,
      from: 0,
      to: D,
      level,
      side: 'E',
      openings: open.E ?? [],
    },
  ];
}

const door = (a: number, b: number, hinge: 'a' | 'b' = 'a', into: 1 | -1 = 1): Opening => ({
  a,
  b,
  kind: 'door',
  hinge,
  into,
});
/** BRH0 im Plan: bodentief. */
const wide = (a: number, b: number, sill = 0): Opening => ({ a, b, kind: 'window', sill });
/** BRH87 im Plan: Brüstung 87 cm. */
const narrow = (a: number, b: number, sill = 0.87): Opening => ({ a, b, kind: 'narrow', sill });

/**
 * **Erdgeschoss**: Essen/Kochen/Wohnen als L im Westen, Abstellen/Arbeiten im
 * Nordosten, der Flur quer davor bis zur Haustür, darunter Treppenhaus, HWR
 * und WC an der Trennwand.
 */
const GROUND: readonly WallRun[] = [
  ...facade(0, {
    N: [narrow(5.5, 6.59)],
    W: [wide(0.96, 3.05), wide(3.98, 6.05)],
    E: [wide(0.2, 2.31, 0.87), door(3.22, 4.28, 'b', -1), narrow(5.21, 6.19)],
  }),
  // Wohnen | Abstellen.
  { alongX: false, at: 6.81, t: 0.24, from: 0, to: 3.09, level: 0 },
  // Wohnen | Flur.
  { alongX: true, at: 3.0, t: 0.18, from: 4.08, to: 6.69, level: 0 },
  // Abstellen | Flur, leichte Wand mit Tür.
  {
    alongX: true,
    at: 3.04,
    t: 0.1,
    from: 6.93,
    to: 8.56,
    level: 0,
    openings: [door(7.62, 8.5, 'b', -1)],
  },
  // Die Nische für den Hausanschluss (geschlossen).
  { alongX: false, at: 8.63, t: 0.14, from: 2.46, to: 3.09, level: 0 },
  { alongX: true, at: 2.515, t: 0.11, from: 8.7, to: W, level: 0 },
  { alongX: true, at: 3.04, t: 0.1, from: 8.7, to: W, level: 0 },
  // Wohnen | Flur und Treppe, mit der Tür ins Wohnen.
  {
    alongX: false,
    at: 4.175,
    t: 0.19,
    from: 2.91,
    to: D,
    level: 0,
    openings: [door(3.33, 4.28, 'a', -1)],
  },
  // Flur | Treppe, HWR, WC — die Treppe beginnt westlich davon, offen zum Flur.
  {
    alongX: true,
    at: 4.61,
    t: 0.14,
    from: 5.34,
    to: W,
    level: 0,
    openings: [door(6.66, 7.46, 'b', 1), door(9.26, 10.04, 'b', 1)],
  },
  // Die Wand zwischen den Läufen (bis unter das Obergeschoss).
  { alongX: false, at: 5.42, t: 0.16, from: 4.54, to: 5.73, level: 0 },
  // Treppe | HWR, HWR | WC.
  { alongX: false, at: 6.61, t: 0.1, from: 4.68, to: D, level: 0 },
  { alongX: false, at: 9.02, t: 0.14, from: 4.68, to: D, level: 0 },
];

/**
 * **Obergeschoss** (auf dem Blatt um 90° gedreht): Kind II im Nordwesten,
 * Kind im Nordosten, Eltern im Südwesten, das Bad im Südosten, dazwischen
 * Flur und Treppenloch mit Brüstung (BRH 1,00 m).
 */
const UPPER: readonly WallRun[] = [
  // Nord (Giebel) mit den bodentiefen Fenstern der Kinder, West unter der
  // Schräge (Kniestock), Süd bis unter das Dach der Gaube.
  ...facade(1, { N: [narrow(3.23, 4.23, 0), narrow(5.97, 6.95, 0)] })
    .filter((run) => run.side !== 'E')
    .map((run) => (run.side === 'S' ? { ...run, height: DORMER_TOP - STOREY } : run)),
  // Ost: unter der Schräge über dem Kinderzimmer, dann die Gaube über dem Bad.
  { alongX: false, at: EAST, t: OUTER_T, from: 0, to: DORMER_Z, level: 1, side: 'E' },
  {
    alongX: false,
    at: EAST,
    t: OUTER_T,
    from: DORMER_Z,
    to: D,
    level: 1,
    side: 'E',
    height: DORMER_TOP - STOREY,
    openings: [narrow(3.83, 4.87, 1), narrow(5.32, 6.29, 1)],
  },
  // Kind II | Kind.
  { alongX: false, at: 5.35, t: 0.16, from: 0, to: 2.98, level: 1 },
  // Kinderzimmer | Flur, Eltern, Bad — mit den Türen der Kinder.
  {
    alongX: true,
    at: 3.03,
    t: 0.1,
    from: 0,
    to: W,
    level: 1,
    openings: [door(4.35, 5.23, 'a', -1), door(5.57, 6.45, 'b', -1)],
  },
  // Eltern | Flur und Treppenloch.
  {
    alongX: false,
    at: 4.2,
    t: 0.12,
    from: 3.08,
    to: D,
    level: 1,
    openings: [door(3.27, 4.14, 'a', -1)],
  },
  // Bad | Flur und Treppenloch.
  {
    alongX: false,
    at: 6.61,
    t: 0.12,
    from: 3.08,
    to: D,
    level: 1,
    openings: [door(3.54, 4.41, 'b', 1)],
  },
  // Im Bad: die Vorwand des Waschtischs und die Wand der WC-Nische.
  { alongX: true, at: 5.735, t: 0.17, from: 7.54, to: 9.2, level: 1, height: 2 },
  { alongX: false, at: 8.65, t: 0.15, from: 5.82, to: D, level: 1 },
  // Brüstung am Treppenloch: über dem unteren Lauf und auf der Wand zwischen den Läufen.
  { alongX: true, at: 4.57, t: 0.06, from: 4.26, to: 5.34, level: 1, height: 1 },
  { alongX: false, at: 5.42, t: 0.16, from: 4.6, to: 5.73, level: 1, height: 1 },
];

/** Alle Wandzüge beider Geschosse. */
export const WALL_RUNS: readonly WallRun[] = [...GROUND, ...UPPER];

/** Ein Quader im Haus: Grundriss in Hausmetern, Höhe in Weltmetern. */
export interface HouseBox extends Rect {
  readonly y0: number;
  readonly y1: number;
}

/**
 * **Ein Stück Wand, wie es gezeichnet wird**: `wall` (Putzwand aus dem
 * Regal), `window`/`narrow` (Fensterwand, auf die Öffnung gestreckt), `lintel`
 * (der Sturz über einer Tür).
 */
export interface WallPiece extends HouseBox {
  readonly kind: 'wall' | 'window' | 'narrow' | 'lintel';
  readonly alongX: boolean;
  readonly level: number;
  readonly side?: 'N' | 'E' | 'S' | 'W';
}

/** **Die Wandzüge in Stücke zerlegt** — Wand, Fenster, Sturz. */
export function wallPieces(runs: readonly WallRun[] = WALL_RUNS): WallPiece[] {
  const out: WallPiece[] = [];
  for (const run of runs) {
    const base = LEVEL_Y[run.level]!;
    const top = base + (run.height ?? STOREY);
    const box = (a: number, b: number, y0: number, y1: number): HouseBox =>
      run.alongX
        ? { x0: a, x1: b, z0: run.at - run.t / 2, z1: run.at + run.t / 2, y0, y1 }
        : { x0: run.at - run.t / 2, x1: run.at + run.t / 2, z0: a, z1: b, y0, y1 };
    const piece = (kind: WallPiece['kind'], a: number, b: number, y0: number, y1: number): void => {
      if (b - a < 1e-3) return;
      out.push({
        ...box(a, b, y0, y1),
        kind,
        alongX: run.alongX,
        level: run.level,
        ...(run.side ? { side: run.side } : {}),
      });
    };
    let at = run.from;
    for (const open of [...(run.openings ?? [])].sort((p, q) => p.a - q.a)) {
      piece('wall', at, open.a, base, top);
      if (open.kind === 'door') piece('lintel', open.a, open.b, base + DOOR_H, top);
      else {
        // Brüstung, Fenster, Sturz — die Brüstung sperrt wie Wand.
        const sill = base + (open.sill ?? 0);
        const head = base + WINDOW_HEAD;
        piece('wall', open.a, open.b, base, sill);
        piece(open.kind, open.a, open.b, sill, head);
        piece('lintel', open.a, open.b, head, top);
      }
      at = open.b;
    }
    piece('wall', at, run.to, base, top);
  }
  return out.flatMap(underRoof);
}

/** Wie breit die Streifen einer Wand unter der Schräge sind. */
const STRIP = 0.2;

/**
 * **Eine Wand oben unter die Dachschräge kürzen** — sonst stäche sie durch
 * das Dach. Eine Wand quer zur Schräge (Nord, Süd, die Flurwand) wird in
 * Streifen von 20 cm zerlegt, jeder so hoch, wie das Dach an seinem tieferen
 * Ende erlaubt: Die Stufen verschwinden in der Dachhaut (`ROOF_THICK`), die
 * dicker ist als eine Stufe. Eine Wand längs der Traufe wird als Ganzes
 * gekürzt — zum Kniestock.
 */
function underRoof(p: WallPiece): WallPiece[] {
  if (p.level !== 1) return [p];
  const zMid = (p.z0 + p.z1) / 2;
  if (!p.alongX) {
    const limit = Math.min(roofLimit(p.x0, zMid), roofLimit(p.x1, zMid));
    if (limit >= p.y1) return [p];
    return limit > p.y0 + 1e-3 ? [{ ...p, y1: limit }] : [];
  }
  const out: WallPiece[] = [];
  for (let a = p.x0; a < p.x1 - 1e-6; a += STRIP) {
    const b = Math.min(a + STRIP, p.x1);
    const top = Math.min(p.y1, roofLimit(a, zMid), roofLimit(b, zMid));
    if (top <= p.y0 + 1e-3) continue;
    // Volle Streifen nebeneinander bleiben ein Stück.
    const last = out[out.length - 1];
    if (last && top === p.y1 && last.y1 === p.y1 && Math.abs(last.x1 - a) < 1e-6) {
      out[out.length - 1] = { ...last, x1: b };
      continue;
    }
    out.push({ ...p, x0: a, x1: b, y1: top });
  }
  return out;
}

/** Die Stücke, die in der Ebene sperren: alles außer dem Sturz über einer Tür. */
export function blockingPieces(level: number): WallPiece[] {
  return wallPieces().filter((p) => p.level === level && p.kind !== 'lintel');
}

/**
 * **Die Wände einer Etage als Strecken für die Ebene des Spielers**
 * (`nav/planeMove.slideCircle`), in Weltmetern: je Stück sein Umriss.
 * Gemerkt — die Liste ändert sich nie.
 */
export function planeWalls(level: number): readonly PlaneWall[] {
  const known = planeCache.get(level);
  if (known) return known;
  const out: PlaneWall[] = [];
  for (const p of blockingPieces(level)) {
    const x0 = HX + p.x0,
      x1 = HX + p.x1,
      z0 = HZ + p.z0,
      z1 = HZ + p.z1;
    out.push(
      { ax: x0, az: z0, bx: x1, bz: z0 },
      { ax: x1, az: z0, bx: x1, bz: z1 },
      { ax: x1, az: z1, bx: x0, bz: z1 },
      { ax: x0, az: z1, bx: x0, bz: z0 },
    );
  }
  planeCache.set(level, out);
  return out;
}
const planeCache = new Map<number, PlaneWall[]>();

/**
 * **Auf welcher Etage die Wände gelten** — ab der halben Treppe die obere.
 * Dort liegt man im Treppenhaus zwischen Trennwand und der Wand zwischen den
 * Läufen, und die gibt es auf beiden Etagen.
 */
export function planeLevel(footY: number): number {
  return footY >= STOREY / 2 ? 1 : 0;
}

// --- Böden und Decken ----------------------------------------------------------

/** Die Treppe im Erdgeschoss: Innenmaß des Treppenhauses. */
export const STAIRWELL = { x0: 4.27, x1: 6.56, z0: 4.6, z1: D } as const;
/** Wo der obere Lauf ankommt — die Südseite der Flurwand darunter. */
const STAIR_TOP_Z = 4.68;
/** Die Wand zwischen den Läufen: West-, Ostkante und ihr Ende im Süden. */
const SPINE = { x0: 5.34, x1: 5.5, z1: 5.73 } as const;

/**
 * **Der Boden des Obergeschosses** = die Decke darunter, als Rechtecke um das
 * Treppenloch. Das Loch ist das ganze Treppenhaus; über dem oberen Lauf endet
 * es an der Flurwand (`STAIR_TOP_Z`), über dem unteren schon an der
 * Brüstung.
 */
export const UPPER_FLOOR: readonly Rect[] = [
  { x0: 0, z0: 0, x1: W, z1: STAIRWELL.z0 },
  { x0: SPINE.x0, z0: STAIRWELL.z0, x1: STAIRWELL.x1, z1: STAIR_TOP_Z },
  { x0: 0, z0: STAIRWELL.z0, x1: STAIRWELL.x0, z1: D },
  { x0: STAIRWELL.x1, z0: STAIRWELL.z0, x1: W, z1: D },
];

/** Ein Belag: Diele oder Fliese, je Etage, in Rechtecken. */
export interface FloorArea extends Rect {
  readonly level: number;
  readonly tiles: boolean;
}

/**
 * **Die Beläge** — Diele überall, Fliese in HWR, WC und Bad. Sie reichen unter
 * die Innenwände, damit unter jeder Tür Boden liegt; vor der Haustür ein
 * Streifen Steinplatte bis an die Einfahrt (`threshold`).
 */
export const FLOOR_AREAS: readonly FloorArea[] = [
  { level: 0, tiles: false, x0: 0, z0: 0, x1: W, z1: 4.61 },
  { level: 0, tiles: false, x0: 0, z0: 4.61, x1: 6.61, z1: D },
  { level: 0, tiles: true, x0: 6.61, z0: 4.61, x1: W, z1: D },
  { level: 1, tiles: false, x0: 0, z0: 0, x1: W, z1: 3.03 },
  { level: 1, tiles: false, x0: 0, z0: 3.03, x1: STAIRWELL.x0, z1: D },
  { level: 1, tiles: false, x0: STAIRWELL.x0, z0: 3.03, x1: 6.61, z1: STAIRWELL.z0 },
  { level: 1, tiles: false, x0: SPINE.x0, z0: STAIRWELL.z0, x1: STAIRWELL.x1, z1: STAIR_TOP_Z },
  { level: 1, tiles: true, x0: 6.61, z0: 3.03, x1: W, z1: D },
];

/** Vor der Haustür: von der Schwelle bis an die Einfahrt, Steinplatte. */
export const THRESHOLD: Rect = { x0: W, z0: 2.8, x1: 28 - HX, z1: 4.8 };

// --- Die Treppe ----------------------------------------------------------------

/**
 * **Die Treppe, halb gewendelt, 17 Steigungen** — wie im Plan (17 Stg.
 * 18/26): vom Flur nach Süden, an der Trennwand gewendelt nach Osten, wieder
 * gewendelt nach Norden hinauf; oben steht man im Flur des Obergeschosses.
 *
 * Gerechnet wird an der **Lauflinie** (Mitte der Läufe, 0,53 m um die Enden
 * der Wand zwischen ihnen): Sie ist `STAIR_LENGTH` lang, und 16 Auftritte
 * teilen sie gleich (`TREAD`). Jede Stufe liegt zwischen zwei **Stoßlinien**
 * — in den geraden Läufen quer, in den Ecken strahlenförmig um das Wandende
 * (Wendelstufen, innen schmal, außen breit). Wo man auf der Treppe steht, ist
 * ein Wert `s` auf der Lauflinie (`stairParam`), und daraus folgt die Höhe.
 */
export const RISE = STOREY / 17;

/** Halbmesser der Lauflinie um die Enden der Wand — die Mitte der 1,07 m breiten Läufe. */
const RADIUS = 0.53;
const LEG_A = SPINE.z1 - STAIRWELL.z0;
const LEG_B = (Math.PI / 2) * RADIUS;
const LEG_C = SPINE.x1 - SPINE.x0;
const LEG_D = LEG_B;
const LEG_E = SPINE.z1 - STAIR_TOP_Z;
/** Die Länge der Lauflinie, in Metern. */
export const STAIR_LENGTH = LEG_A + LEG_B + LEG_C + LEG_D + LEG_E;
/** Ein Auftritt an der Lauflinie. */
export const TREAD = STAIR_LENGTH / 16;

/** Wo `s` die Ecken des Treppenhauses trifft — dort knickt der Außenrand. */
const CORNER_SW = LEG_A + Math.atan2(D - SPINE.z1, SPINE.x0 - STAIRWELL.x0) * RADIUS;
const CORNER_SE =
  LEG_A + LEG_B + LEG_C + Math.atan2(STAIRWELL.x1 - SPINE.x1, D - SPINE.z1) * RADIUS;
const BREAKS = [
  LEG_A,
  CORNER_SW,
  LEG_A + LEG_B,
  LEG_A + LEG_B + LEG_C,
  CORNER_SE,
  LEG_A + LEG_B + LEG_C + LEG_D,
];

/**
 * **Wo auf der Lauflinie ein Punkt liegt** (Hausmeter) — `null` außerhalb
 * der Treppe: im Flur vor der ersten Stufe, oben hinter der letzten, in der
 * Wand zwischen den Läufen.
 */
export function stairParam(x: number, z: number): number | null {
  const w = STAIRWELL;
  if (x < w.x0 || x > w.x1 || z > w.z1) return null;
  if (z < SPINE.z1) {
    if (x <= SPINE.x0) return z < w.z0 ? null : z - w.z0;
    if (x >= SPINE.x1) {
      if (z < STAIR_TOP_Z) return null;
      return LEG_A + LEG_B + LEG_C + LEG_D + (SPINE.z1 - z);
    }
    return null;
  }
  if (x <= SPINE.x0) return LEG_A + Math.atan2(z - SPINE.z1, SPINE.x0 - x) * RADIUS;
  if (x <= SPINE.x1) return LEG_A + LEG_B + (x - SPINE.x0);
  return LEG_A + LEG_B + LEG_C + Math.atan2(x - SPINE.x1, z - SPINE.z1) * RADIUS;
}

/**
 * **Wie hoch man auf der Treppe steht** (Hausmeter, Höhe in Weltmetern) —
 * `null` außerhalb. Die Höhe folgt einer Linie über die Vorderkanten der
 * Stufen wie bei jeder Treppe des Gitters (`GridPlan.flightFloor`): an der
 * ersten Stoßlinie die erste Stufe, an der letzten der Boden oben, nie in
 * einer Stufe.
 */
export function stairFloor(x: number, z: number): number | null {
  const s = stairParam(x, z);
  if (s === null) return null;
  return Math.min(STOREY, RISE * (1 + Math.max(0, s) / TREAD));
}

/** Innen- und Außenpunkt der Stoßlinie bei `s`. */
function riserEnds(s: number): { inner: Point; outer: Point } {
  const w = STAIRWELL;
  if (s <= LEG_A) {
    const z = w.z0 + s;
    return { inner: { x: SPINE.x0, z }, outer: { x: w.x0, z } };
  }
  if (s <= LEG_A + LEG_B) {
    const angle = (s - LEG_A) / RADIUS;
    const pivot = { x: SPINE.x0, z: SPINE.z1 };
    return { inner: pivot, outer: ray(pivot, -Math.cos(angle), Math.sin(angle)) };
  }
  if (s <= LEG_A + LEG_B + LEG_C) {
    const x = SPINE.x0 + (s - LEG_A - LEG_B);
    return { inner: { x, z: SPINE.z1 }, outer: { x, z: w.z1 } };
  }
  if (s <= LEG_A + LEG_B + LEG_C + LEG_D) {
    const angle = (s - LEG_A - LEG_B - LEG_C) / RADIUS;
    const pivot = { x: SPINE.x1, z: SPINE.z1 };
    return { inner: pivot, outer: ray(pivot, Math.sin(angle), Math.cos(angle)) };
  }
  const z = SPINE.z1 - (s - LEG_A - LEG_B - LEG_C - LEG_D);
  return { inner: { x: SPINE.x1, z }, outer: { x: w.x1, z } };
}

/** Ein Punkt im Haus. */
export interface Point {
  readonly x: number;
  readonly z: number;
}

/** Vom Wandende hinaus bis an die Wand des Treppenhauses. */
function ray(from: Point, dx: number, dz: number): Point {
  const w = STAIRWELL;
  let t = Infinity;
  if (dx < -1e-9) t = Math.min(t, (w.x0 - from.x) / dx);
  if (dx > 1e-9) t = Math.min(t, (w.x1 - from.x) / dx);
  if (dz > 1e-9) t = Math.min(t, (w.z1 - from.z) / dz);
  return { x: from.x + dx * t, z: from.z + dz * t };
}

/** Eine Stufe: ihr Umriss (Hausmeter) und die Höhe ihres Auftritts. */
export interface StairStep {
  readonly outline: readonly Point[];
  readonly top: number;
}

/** **Die 16 Stufen** — die siebzehnte Steigung führt auf den Boden oben. */
export function stairSteps(): StairStep[] {
  const out: StairStep[] = [];
  for (let k = 1; k <= 16; k++) {
    const s0 = (k - 1) * TREAD;
    const s1 = k * TREAD;
    const at = [s0, ...BREAKS.filter((b) => b > s0 + 1e-6 && b < s1 - 1e-6), s1];
    const outer = at.map((s) => riserEnds(s).outer);
    const inner = at.map((s) => riserEnds(s).inner).reverse();
    const outline: Point[] = [];
    for (const p of [...outer, ...inner]) {
      const last = outline[outline.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 1e-6) outline.push(p);
    }
    out.push({ outline, top: k * RISE });
  }
  return out;
}

/** Wie viele Quadratmeter ein Rechteck hat. */
export function area(rect: Rect): number {
  return (rect.x1 - rect.x0) * (rect.z1 - rect.z0);
}
