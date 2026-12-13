import type { ElementSpot } from '../elements/elementPlace';
import { GridPlan } from '../grid/gridPlan';
import {
  SHELF_WALL_PIECES,
  SHELF_WALL_Y,
  SHELF_WINDOW_PIECES,
  wallRun,
  type ShelfPieces,
  type ShelfWall,
} from '../grid/shelfWalls';
import type { NavRect } from '../nav/navBuild';
import { DIR_N, DIR_S, dirX, dirZ, type Dir } from '../nav/navTile';

/**
 * **Orbitwerk** — die Karte des taktischen Shooters, als reine Rechnung: eine
 * Raumstation im Orbit, aus Gängen, Hallen und Schächten.
 *
 * Gewünscht (Dezember 2026), nach dem _Wüstenhof_: _„statt Wüste ein
 * Weltraum-Shooter"_ — Metallwände, Gitterböden, Fenster ins All, Kisten und
 * Terminals, und ein Grundriss mit den Merkmalen klassischer Bomben-Karten,
 * aber **eigen und organischer**: ein langer Korridor mit weiter Sicht zu A,
 * eine Galerie über einer Halle in der Mitte, Wartungsschächte zu B, ein
 * Schott in der Mitte, Treppen und eine Rampe zwischen den Ebenen,
 * verschiedene Deckenhöhen, Knicke und kleine Räume. **Keine Nachbildung**:
 * eigener Grundriss, eigene Namen.
 *
 * **Die Karte ist eine Liste offener Rechtecke** (`OPEN`). Was nicht offen
 * ist, ist Rumpf: An jeder Kachelkante zwischen offen und Rumpf steht eine
 * Stationswand aus dem Regal (`mapWalls`, `prototype-bits/Wall.glb`, die
 * graue mit dem gelben Sockel aus _Haunting_), an der Außenhaut stattdessen
 * ein Fenster (`HULL_WINDOWS`). Zwei Räume, die sich berühren, sind ein Raum;
 * eine Tür ist ein schmales Rechteck durch den Rumpf dazwischen.
 *
 * **Drei Ebenen** (`LEVELS`, je eine Wandhöhe): Etage 0 ist der Boden, auf
 * Etage 1 liegen die **Decken** der niedrigen Räume (ihr Boden auf 2,80 m,
 * ohne Zugang), die **Galerie** in der Zentralhalle und der **Obere Gang** zur
 * Reaktorhalle (`UPPER`). Die hohen Räume (`TALL`: Reaktorhalle, Zentralhalle,
 * Hangar) sind zwei Etagen hoch; ihre Decke liegt auf Etage 2. Den Grundriss
 * als Zeichnung druckt `mapSketch` (und das Kapitel `docs/agents/orbitwerk.md`).
 *
 * Reine Rechnung, ohne three.js; die Welt dazu ist `OrbitwerkWorld`, der Test
 * daneben sieht nach, dass jedes Lager jeden Platz erreicht.
 */

/** Ein Punkt in Kacheln (Mitte = `+ 0.5`), wahlweise auf Etage 1. */
export interface TilePoint {
  readonly x: number;
  readonly z: number;
  readonly level?: number;
}

/** Eine Etage ist so hoch wie eine Wand aus dem Regal. */
export const STOREY = 2.8;
export const LEVELS: readonly number[] = [0, STOREY, 2 * STOREY];

/** Die ganze Station: 46 × 42 Kacheln. */
export const GROUND: NavRect = { x: 0, z: 0, w: 46, d: 42 };

/** Eine benannte Fläche. */
export type Area = NavRect & { readonly name: string };

/**
 * **Die offenen Flächen auf Etage 0** — Räume, Gänge, Schächte. Zwei Kacheln
 * ist der schmalste Gang. Wo sich zwei Rechtecke überlappen oder berühren,
 * ist es ein Raum (der Kontrollraum weitet den Mittelgang auf).
 */
export const OPEN: readonly Area[] = [
  // Die Lager an den beiden Enden.
  { name: 'Brücke', x: 19, z: 2, w: 8, d: 5 },
  { name: 'Hangar', x: 15, z: 33, w: 16, d: 7 },
  // Die Sprengplätze.
  { name: 'Reaktorhalle (A)', x: 2, z: 2, w: 12, d: 11 },
  { name: 'Rechenkern (B)', x: 32, z: 2, w: 12, d: 10 },
  // Von der Brücke zu den Plätzen und hinunter in die Halle.
  { name: 'Nordgang West', x: 14, z: 4, w: 5, d: 2 },
  { name: 'Nordgang Ost', x: 27, z: 4, w: 5, d: 2 },
  { name: 'Brückenschacht', x: 22, z: 7, w: 2, d: 7 },
  // Die Mitte: die hohe Halle mit Galerie, das Schott nach Süden.
  // Ohne die Ecke unter dem oberen Ende der Rampe: Dort steht unten ein Block,
  // sonst hielte der Wegegraph die Kachel darunter für ihren Fuß.
  { name: 'Zentralhalle', x: 16, z: 14, w: 11, d: 12 },
  { name: 'Zentralhalle', x: 27, z: 16, w: 2, d: 10 },
  { name: 'Mittelgang', x: 21, z: 26, w: 2, d: 7 },
  { name: 'Kontrollraum', x: 19, z: 28, w: 6, d: 3 },
  // Der lange Weg nach A: Schleuse, dann der Fernsichtgang an der Außenhaut.
  { name: 'Frachtschleuse', x: 4, z: 33, w: 11, d: 2 },
  { name: 'Fernsichtgang', x: 2, z: 13, w: 2, d: 22 },
  { name: 'Nische', x: 4, z: 26, w: 2, d: 3 },
  // Unter dem Oberen Gang: die Messe und ihr Querweg.
  { name: 'Querweg', x: 4, z: 18, w: 5, d: 2 },
  { name: 'Messe', x: 9, z: 16, w: 6, d: 6 },
  { name: 'Messetür', x: 15, z: 19, w: 1, d: 2 },
  // Zu B: die Wartungsschächte, mit Knicken, und der Pumpenraum.
  { name: 'Schacht Süd', x: 31, z: 35, w: 6, d: 2 },
  { name: 'Schacht Ost', x: 37, z: 27, w: 2, d: 10 },
  { name: 'Schachtknick', x: 33, z: 25, w: 6, d: 2 },
  { name: 'Schacht Nord', x: 33, z: 16, w: 2, d: 9 },
  { name: 'Pumpenraum', x: 31, z: 13, w: 9, d: 4 },
  { name: 'Eingang B', x: 35, z: 12, w: 2, d: 1 },
  // Der Weg der Verteidiger von der Halle zu den Schächten.
  { name: 'Versorgungsgang', x: 29, z: 24, w: 4, d: 2 },
];

/** **Die hohen Räume** — zwei Etagen hoch, die Decke auf Etage 2. */
export const TALL: readonly string[] = ['Reaktorhalle (A)', 'Zentralhalle', 'Hangar'];

/** **Die begehbaren Böden auf Etage 1** — Galerie und Oberer Gang. */
export const UPPER: readonly Area[] = [
  { name: 'Galerie Nord', x: 16, z: 14, w: 13, d: 2 },
  { name: 'Galerie West', x: 16, z: 16, w: 2, d: 6 },
  { name: 'Oberer Gang', x: 10, z: 16, w: 6, d: 2 },
  { name: 'Oberer Gang, Knick', x: 10, z: 13, w: 2, d: 3 },
];

/** Ob die Kachel auf Etage 0 offen ist — sonst ist dort Rumpf. */
export function isOpen(x: number, z: number): boolean {
  return areaAt(OPEN, x, z) !== null;
}

/** Die benannte Fläche, auf der eine Kachel liegt — oder `null`. */
export function areaAt(list: readonly Area[], x: number, z: number): Area | null {
  for (const rect of list) if (inRect(rect, x, z)) return rect;
  return null;
}

function inRect(rect: NavRect, x: number, z: number): boolean {
  return x >= rect.x && x < rect.x + rect.w && z >= rect.z && z < rect.z + rect.d;
}

/** Ob die Kachel in einem hohen Raum liegt. */
export function isTall(x: number, z: number): boolean {
  return OPEN.some((rect) => TALL.includes(rect.name) && inRect(rect, x, z));
}

/** Ob auf Etage 1 ein begehbarer Boden liegt (Galerie, Oberer Gang). */
export function isUpper(x: number, z: number): boolean {
  return areaAt(UPPER, x, z) !== null;
}

/**
 * **Ob die Kachel auf Etage 1 offen ist** — Luftraum eines hohen Raums oder
 * Galerie und Oberer Gang. An den Kanten dazu stehen die Wände der Etage 1.
 */
export function isOpenAbove(x: number, z: number): boolean {
  return isTall(x, z) || isUpper(x, z);
}

/**
 * **Die Treppen und die Rampe**: unterste Kachel, Richtung des Anstiegs. Je
 * zwei nebeneinander.
 */
export const FLIGHTS: readonly { x: number; z: number; dir: Dir; kind: 'stairs' | 'ramp' }[] = [
  // Die Rampe in der Zentralhalle, an der Ostwand hinauf auf die Galerie.
  { x: 27, z: 23, dir: DIR_N, kind: 'ramp' },
  { x: 28, z: 23, dir: DIR_N, kind: 'ramp' },
  // Aus der Reaktorhalle nach Süden hinauf in den Oberen Gang.
  { x: 10, z: 9, dir: DIR_S, kind: 'stairs' },
  { x: 11, z: 9, dir: DIR_S, kind: 'stairs' },
];

/** Wie viele Kacheln ein Lauf hat: 2,80 m zu 0,70 m (Treppe) bzw. 0,35 m (Rampe). */
export function flightLength(kind: 'stairs' | 'ramp'): number {
  return kind === 'stairs' ? 4 : 8;
}

/** Die Kacheln eines Laufs, unten zuerst. */
export function flightTiles(f: (typeof FLIGHTS)[number]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < flightLength(f.kind); i++)
    out.push({ x: f.x + dirX(f.dir) * i, z: f.z + dirZ(f.dir) * i });
  return out;
}

/** Ob eine Kachel auf Etage 0 eine Stufe oder Rampe ist. */
export function onFlight(x: number, z: number): boolean {
  return FLIGHTS.some((f) => flightTiles(f).some((t) => t.x === x && t.z === z));
}

/**
 * **Ob über einer Kachel ein Boden auf Etage 1 liegt** — Decke, Galerie oder
 * Oberer Gang. Durch ihn sieht niemand (`shooterRules.canSee`).
 */
export function roofed(x: number, z: number): boolean {
  if (onFlight(x, z)) return false;
  return isUpper(x, z) || (isOpen(x, z) && !isTall(x, z));
}

/** **Die Stationswand** aus _Haunting_: grau, unten der gelbe Sockel. */
export const HULL_WALL: ShelfPieces = SHELF_WALL_PIECES;

/** **Das Fenster ins All**: dieselbe Wand mit Glas. */
export const HULL_WINDOW: ShelfPieces = SHELF_WINDOW_PIECES;

/**
 * **Das Geländer** der Galerie: die graue Absperrung aus _Platformer_, 2 m
 * lang und 1 m hoch — man sieht darüber hinweg in die Halle.
 */
export const RAIL = 'platformer/neutral/barrier_4x1x2.glb';
/** Wie hoch die Mitte des Geländers über seinem Boden steht. */
export const RAIL_Y = 0.5;

/** Der breite Durchgang des Regals — das Schott, zwei Kacheln. */
export const ARCH = 'prototype-bits/Wall_Doorway_Wide.glb';

/**
 * **Wo die Außenhaut Fenster hat** — Fugen (`alongX`: waagerecht auf
 * `z = line`), Etage. Nur dort, wo dahinter wirklich nichts mehr ist: Durch
 * das Glas sieht man Sterne und den Planeten.
 */
export const HULL_WINDOWS: readonly {
  alongX: boolean;
  line: number;
  from: number;
  length: number;
  level: number;
}[] = [
  // Der Fernsichtgang: die ganze Westwand.
  { alongX: false, line: 2, from: 13, length: 22, level: 0 },
  // Die Reaktorhalle: West- und Nordwand, oben.
  { alongX: false, line: 2, from: 2, length: 11, level: 1 },
  { alongX: true, line: 2, from: 2, length: 12, level: 1 },
  // Die Brücke schaut nach Norden hinaus.
  { alongX: true, line: 2, from: 19, length: 8, level: 0 },
  // Der Rechenkern nach Osten.
  { alongX: false, line: 44, from: 2, length: 10, level: 0 },
  // Der Hangar: die Südwand, unten und oben; die Schleuse nach Süden.
  { alongX: true, line: 40, from: 15, length: 16, level: 0 },
  { alongX: true, line: 40, from: 15, length: 16, level: 1 },
  { alongX: true, line: 35, from: 4, length: 11, level: 0 },
];

function windowAt(alongX: boolean, line: number, at: number, level: number): boolean {
  return HULL_WINDOWS.some(
    (w) =>
      w.alongX === alongX &&
      w.line === line &&
      w.level === level &&
      at >= w.from &&
      at < w.from + w.length,
  );
}

/**
 * **Schotten und Durchgänge** über Gängen von zwei Kacheln, auf der Fuge
 * `line`, ab Kachel `from` (`alongX`: quer zu einem Nord-Süd-Gang).
 */
export const ARCHES: readonly { alongX: boolean; line: number; from: number; name: string }[] = [
  { alongX: true, line: 26, from: 21, name: 'Schott der Mitte' },
  { alongX: true, line: 25, from: 2, name: 'Druckschott im Fernsichtgang' },
  { alongX: true, line: 12, from: 35, name: 'Schleuse zum Rechenkern' },
  { alongX: true, line: 7, from: 22, name: 'Tor der Brücke' },
  { alongX: true, line: 25, from: 33, name: 'Luke im Wartungsschacht' },
  { alongX: false, line: 37, from: 35, name: 'Luke am Schachtknick' },
];

/** Ob ein Durchgang über offenem Boden steht — auf beiden Seiten seiner Fuge. */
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
 * **Die Kanten einer Etage**, zu Läufen zusammengelegt: jede Fuge zwischen
 * `open` und nicht offen, getrennt nach Wand und Fenster.
 */
function edgeRuns(open: (x: number, z: number) => boolean, level: number, out: ShelfWall[]): void {
  const g = GROUND;
  const base = level * STOREY;
  const flush = (alongX: boolean, line: number, from: number, to: number, glass: boolean): void => {
    if (to > from)
      wallRun(out, alongX, line, from, to - from, base, glass ? HULL_WINDOW : HULL_WALL);
  };
  // Waagerechte Fugen: zwischen Reihe z-1 und z.
  for (let z = g.z; z <= g.z + g.d; z++) {
    let start = -1;
    let glass = false;
    for (let x = g.x; x <= g.x + g.w; x++) {
      const edge = x < g.x + g.w && open(x, z - 1) !== open(x, z);
      const pane = edge && windowAt(true, z, x, level);
      if (start >= 0 && (!edge || pane !== glass)) {
        flush(true, z, start, x, glass);
        start = -1;
      }
      if (edge && start < 0) {
        start = x;
        glass = pane;
      }
    }
  }
  // Senkrechte Fugen: zwischen Spalte x-1 und x.
  for (let x = g.x; x <= g.x + g.w; x++) {
    let start = -1;
    let glass = false;
    for (let z = g.z; z <= g.z + g.d; z++) {
      const edge = z < g.z + g.d && open(x - 1, z) !== open(x, z);
      const pane = edge && windowAt(false, x, z, level);
      if (start >= 0 && (!edge || pane !== glass)) {
        flush(false, x, start, z, glass);
        start = -1;
      }
      if (edge && start < 0) {
        start = z;
        glass = pane;
      }
    }
  }
}

/**
 * **Das Geländer der Galerie** — niedrige Wände auf Etage 1 an der Kante zum
 * Luftraum der Halle. Die Lücke neben der Rampe bleibt offen: Wer will,
 * springt hinunter.
 */
export const RAILS: readonly { alongX: boolean; line: number; from: number; length: number }[] = [
  { alongX: true, line: 16, from: 18, length: 8 },
  { alongX: false, line: 18, from: 16, length: 6 },
  { alongX: true, line: 22, from: 16, length: 2 },
];

/**
 * **Die Wände der Station** — Etage 0 um jeden offenen Raum, Etage 1 um die
 * hohen Räume, die Galerie und den Oberen Gang, dazu das Geländer und die
 * Schotten.
 */
export function mapWalls(): ShelfWall[] {
  const out: ShelfWall[] = [];
  edgeRuns(isOpen, 0, out);
  edgeRuns(isOpenAbove, 1, out);
  // **Die Wangen der Läufe**: eine Wand an jeder offenen Seite. Ohne sie zieht
  // die Wegsuche die Linie quer über die Seite hinauf, und ein Bot bleibt an
  // der Kante hängen; mit ihnen geht es nur von unten hinauf — und Halle und
  // Reaktor bekommen eine Deckung mehr.
  wallRun(out, false, 27, 16, 8, 0, HULL_WALL);
  wallRun(out, false, 10, 9, 4, 0, HULL_WALL);
  wallRun(out, false, 12, 9, 4, 0, HULL_WALL);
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
    // Ein Schott steht nur über offenem Boden; der Test prüft jedes (`archFits`).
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
 * **Wo die Ladung gelegt werden darf** — je Platz ein Rechteck in Kacheln:
 * in der Reaktorhalle alles westlich der Treppe, im Rechenkern der ganze Raum.
 */
export const SITES: Readonly<Record<SiteId, Area>> = {
  A: { name: 'Reaktor (A)', x: 2, z: 2, w: 8, d: 11 },
  B: { name: 'Rechenkern (B)', x: 32, z: 2, w: 12, d: 10 },
};

/** Ob ein Punkt (Meter, Etage 0) auf einem Sprengplatz liegt — und auf welchem. */
export function siteAt(x: number, z: number): SiteId | null {
  for (const id of ['A', 'B'] as const) if (inRect(SITES[id], x, z)) return id;
  return null;
}

/** Die Mitte eines Platzes, in Metern — zum Nachrücken der Verteidiger. */
export function siteCentre(id: SiteId): TilePoint {
  const s = SITES[id];
  return { x: s.x + s.w / 2, z: s.z + s.d / 2 };
}

/**
 * **Wohin die Mitspieler laufen, um zu legen** — je Platz zwei freie
 * Kacheln, nicht mitten im Reaktor.
 */
export const PLANT_SPOTS: Readonly<Record<SiteId, readonly TilePoint[]>> = {
  A: [
    { x: 4, z: 10 },
    { x: 8, z: 11 },
  ],
  B: [
    { x: 35, z: 10 },
    { x: 39, z: 10 },
  ],
};

/**
 * **Wo die Seiten anfangen** — je fünf Kacheln. Der Spieler greift an und
 * steht auf der ersten der Angreifer im Hangar; die übrigen gehören den Bots.
 */
export const SPAWNS: Readonly<Record<Team, readonly TilePoint[]>> = {
  attack: [
    { x: 19, z: 36 },
    { x: 17, z: 35 },
    { x: 21, z: 35 },
    { x: 17, z: 38 },
    { x: 21, z: 38 },
  ],
  defend: [
    { x: 22, z: 3 },
    { x: 20, z: 4 },
    { x: 25, z: 4 },
    { x: 21, z: 5 },
    { x: 24, z: 5 },
  ],
};

/**
 * **Die Posten der Verteidiger** — zwei je Platz hinter Deckung, einer oben
 * auf der Galerie über der Zentralhalle (Etage 1): Von dort sieht er über
 * die Kisten der Halle bis zum Schott.
 */
export const DEFENDER_POSTS: readonly (TilePoint & { readonly site: SiteId | 'mid' })[] = [
  { x: 4, z: 4, site: 'A' },
  { x: 12, z: 6, site: 'A' },
  { x: 34, z: 4, site: 'B' },
  { x: 42, z: 9, site: 'B' },
  { x: 21, z: 15, level: 1, site: 'mid' },
];

/**
 * **Die Möbel der Karte** — Deckung aus dem Katalog der Spielelemente, alles
 * aus dem Weltraum-Ordner: Frachtkisten und Stapel, Behälter, Spinde und
 * Rechner, der Reaktor (der Tank), im Hangar das Landungsschiff und ein
 * Rover, in der Messe Tische.
 */
export const SPOTS: readonly ElementSpot[] = [
  // Reaktorhalle (A): der Reaktor in der Mitte, Kisten als Deckung.
  { id: 'a-reaktor', element: 'space-water-storage', x: 5, z: 5, face: 'S' },
  { id: 'a-stapel', element: 'space-cargo-a-stacked', x: 11, z: 3, face: 'S' },
  { id: 'a-kiste-1', element: 'space-cargo-b', x: 3, z: 8, face: 'S' },
  { id: 'a-kiste-2', element: 'space-cargo-a-packed', x: 8, z: 10, face: 'S' },
  { id: 'a-pult', element: 'space-terminal', x: 6, z: 2, face: 'S' },
  { id: 'a-fass', element: 'space-barrel', x: 12, z: 11, face: 'S' },
  { id: 'a-behaelter', element: 'space-containers-b', x: 2, z: 12, face: 'S' },
  // Rechenkern (B): Reihen von Schränken, Rechner, ein Stapel.
  { id: 'b-schrank-1', element: 'space-locker', x: 36, z: 5, face: 'S' },
  { id: 'b-schrank-2', element: 'space-locker', x: 37, z: 5, face: 'S' },
  { id: 'b-schrank-3', element: 'space-locker', x: 38, z: 5, face: 'S' },
  { id: 'b-schrank-4', element: 'space-locker', x: 38, z: 8, face: 'N' },
  { id: 'b-schrank-5', element: 'space-locker', x: 39, z: 8, face: 'N' },
  { id: 'b-schrank-6', element: 'space-locker', x: 40, z: 8, face: 'N' },
  { id: 'b-rechner-1', element: 'space-terminal', x: 41, z: 2, face: 'S' },
  { id: 'b-rechner-2', element: 'space-terminal', x: 32, z: 7, face: 'E' },
  { id: 'b-stapel', element: 'space-cargo-b-stacked', x: 33, z: 2, face: 'S' },
  { id: 'b-kiste', element: 'space-cargo-a', x: 42, z: 10, face: 'S' },
  // Zentralhalle: Inseln aus Fracht, die Rampe und das Schott bleiben frei.
  { id: 'm-fracht', element: 'space-roofmodule-cargo-a', x: 19, z: 18, face: 'S' },
  { id: 'm-stapel', element: 'space-cargo-b-stacked', x: 24, z: 21, face: 'S' },
  { id: 'm-kiste-1', element: 'space-cargo-a', x: 23, z: 17, face: 'S' },
  { id: 'm-kiste-2', element: 'space-cargo-b-packed', x: 18, z: 23, face: 'S' },
  { id: 'm-werkbank', element: 'space-workbench', x: 24, z: 14, face: 'S' },
  // Der Kontrollraum im Mittelgang.
  { id: 'k-rechner', element: 'space-terminal', x: 19, z: 28, face: 'S' },
  { id: 'k-kiste', element: 'space-cargo-a', x: 24, z: 30, face: 'S' },
  // Die Messe: zwei lange Tische mit Hockern.
  { id: 'e-tisch-1', element: 'furniture-table-medium-long', x: 10, z: 18, face: 'S' },
  { id: 'e-tisch-2', element: 'furniture-table-medium-long', x: 12, z: 20, face: 'S' },
  { id: 'e-hocker-1', element: 'furniture-chair-stool', x: 10, z: 19, face: 'N' },
  { id: 'e-hocker-2', element: 'furniture-chair-stool', x: 13, z: 21, face: 'N' },
  { id: 'e-spind', element: 'space-locker', x: 14, z: 16, face: 'S' },
  // Fernsichtgang, Nische, Schleuse.
  { id: 'f-kiste', element: 'space-cargo-b', x: 3, z: 21, face: 'S' },
  { id: 'n-ständer', element: 'space-weaponrack', x: 5, z: 27, face: 'W' },
  { id: 's-fass', element: 'space-barrel', x: 9, z: 33, face: 'S' },
  { id: 's-behaelter', element: 'space-containers-a', x: 13, z: 34, face: 'S' },
  // Der Hangar: Landungsschiff, Rover, Fracht.
  { id: 'h-schiff', element: 'space-dropship', x: 24, z: 34, face: 'S' },
  { id: 'h-rover', element: 'space-spacetruck', x: 15, z: 37, face: 'S' },
  { id: 'h-stapel', element: 'space-cargo-a-stacked', x: 18, z: 33, face: 'S' },
  { id: 'h-kiste', element: 'space-cargo-b-packed', x: 23, z: 33, face: 'S' },
  // Pumpenraum und Schächte.
  { id: 'p-stapel', element: 'space-cargo-a-stacked', x: 38, z: 14, face: 'S' },
  { id: 'p-fass-1', element: 'space-barrel', x: 31, z: 13, face: 'S' },
  { id: 'p-fass-2', element: 'space-barrel', x: 32, z: 13, face: 'S' },
  { id: 'p-behaelter', element: 'space-containers-c', x: 37, z: 35, face: 'S' },
  { id: 'v-kiste', element: 'space-cargo-b', x: 31, z: 24, face: 'S' },
  // Die Brücke.
  { id: 'r-pult-1', element: 'space-terminal', x: 20, z: 2, face: 'S' },
  { id: 'r-pult-2', element: 'space-terminal', x: 24, z: 2, face: 'S' },
];

/**
 * **Welche Platte auf welche Kachel** — die Deckplatte der Station
 * (`prototype-bits/Floor.glb`, wie in _Haunting_) in Räumen und Gängen, die
 * blaue Gitterplatte des Prototyp-Pakets in den technischen Bereichen:
 * Hangar, Schächte, Pumpenraum.
 *
 * **Oben keine Platte**: Eine Platte aus dem Regal hat nur eine Oberseite,
 * und von unten wäre die Decke ein Loch ins All. Auf Etage 1 und 2 bleibt
 * deshalb der Bodenquader des Plans stehen (`OrbitwerkWorld.tint`) — von
 * unten Decke, von oben der Boden von Galerie und Oberem Gang.
 */
export const PLATE_DECK = 'prototype-bits/Floor.glb';
export const PLATE_GRID = 'prototype-bits/Floor_Prototype.glb';

export function plateAt(x: number, z: number, level: number): string | null {
  if (level >= 1) return null;
  const area = areaAt(OPEN, x, z);
  if (!area) return null;
  return /Schacht|Hangar|Pumpen|Versorgung/.test(area.name) ? PLATE_GRID : PLATE_DECK;
}

/**
 * **Der Plan**: Boden auf jeder offenen Kachel, auf Etage 1 die Decken der
 * niedrigen Räume, Galerie und Oberer Gang, auf Etage 2 die Decken der hohen
 * Räume — dann die Läufe (sie schlagen ihr Loch in die Etage darüber).
 * Die Wände sind Stücke aus dem Regal (`mapWalls`).
 */
export function orbitwerkPlan(): GridPlan {
  const plan = new GridPlan([...LEVELS]);
  const g = GROUND;
  for (let z = g.z; z < g.z + g.d; z++)
    for (let x = g.x; x < g.x + g.w; x++) {
      if (isOpen(x, z)) plan.floor({ x, z, w: 1, d: 1 });
      if (isUpper(x, z) || (isOpen(x, z) && !isTall(x, z)))
        plan.floor({ x, z, w: 1, d: 1, level: 1 });
      if (isOpenAbove(x, z)) plan.floor({ x, z, w: 1, d: 1, level: 2 });
    }
  for (const f of FLIGHTS) {
    if (f.kind === 'ramp') plan.ramp(f.x, f.z, f.dir, 0, flightLength(f.kind));
    else plan.stairs(f.x, f.z, f.dir, 0, flightLength(f.kind));
  }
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
 * **Der Grundriss als Zeichnung** — eine Zeile je Reihe: ` ` Rumpf, `.`
 * Gang (Decke auf 2,80 m), `:` hoher Raum, `A`/`B` Sprengplatz, `T`/`V`
 * Lager der Angreifer und Verteidiger, `=` Galerie und Oberer Gang (Etage 1),
 * `^` Treppe oder Rampe, `#` Möbel.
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
      else if (siteAt(x, z)) row += siteAt(x, z)!;
      else if (area.name === 'Hangar') row += 'T';
      else if (area.name === 'Brücke') row += 'V';
      else if (isTall(x, z)) row += ':';
      else row += '.';
    }
    rows.push(row.replace(/\s+$/, ''));
  }
  return rows.join('\n');
}
