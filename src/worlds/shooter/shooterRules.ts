import { DIR_E, DIR_N, DIR_S, DIR_W, type Dir } from '../nav/navTile';

/**
 * **Die Regeln des Shooters** — Zahlen und kleine Rechnungen ohne three.js.
 *
 * Was ein Bot sieht, wie oft er trifft, wie lange eine Runde dauert: alles
 * hier, damit es an einer Stelle steht und nicht über die Welt verstreut.
 */

/** Sekunden, in denen zu Rundenbeginn niemand losläuft. */
export const FREEZE_TIME = 4;
/** Sekunden bis zum Ende einer Runde, solange keine Sprengladung liegt. */
export const ROUND_TIME = 115;
/** Sekunden von der gelegten Sprengladung bis zum Knall. */
export const BOMB_TIME = 35;
/** So lange dauert das Legen; wer den Platz verlässt, fängt von vorn an. */
export const PLANT_TIME = 3;
/** So lange muss ein Verteidiger ungestört an der Ladung stehen. */
export const DEFUSE_TIME = 5;
/** Die Pause nach einer entschiedenen Runde, bevor die nächste anfängt. */
export const OVER_TIME = 5;

/** Leben des Spielers. Ein Bot hat die 100 seiner Haut (`npcKinds.shelfSkin`). */
export const PLAYER_HEALTH = 100;
/** Was ein Treffer eines Bots abzieht — fünf Treffer, und man liegt. */
export const BOT_DAMAGE = 20;
/** Wie weit ein Bot sieht, in Metern. */
export const SIGHT_RANGE = 38;
/** Wie breit er geradeaus sieht (ganzer Winkel), solange er niemanden kennt. */
export const SIGHT_CONE = (140 * Math.PI) / 180;
/** Wer näher ist, wird immer bemerkt — man hört ihn. */
export const SIGHT_NEAR = 5;
/** Wie weit ein Schuss die Gegner herumdrehen lässt, in Metern. */
export const SHOT_HEARD = 16;
/** Das Lauftempo der Bots in m/s — etwas mehr als Gehen, weniger als Sprint. */
export const BOT_SPEED = 2.4;

/** Wie gut die Bots sind. `elite` gibt es nur im Bunker (`BunkerWorld`). */
export type Skill = 'easy' | 'normal' | 'hard' | 'elite';

/**
 * **Die Schwierigkeit in Zahlen**: `aim` Faktor auf die Trefferchance,
 * `reaction` Sekunden bis zum ersten Schuss auf ein neues Ziel, `interval`
 * Sekunden zwischen zwei Schüssen, `damage` was ein Treffer abzieht,
 * `health` die Leben einer Wache im Bunker, `cover` wie oft ein Bot unter
 * Beschuss in Deckung geht, `guards` wie viele Wachen im Bunker stehen.
 * Das Orbitwerk liest nur Zielen, Reaktion, Takt und Schaden, und dort sind
 * die drei alten Stufen unverändert.
 */
export const SKILLS: Readonly<
  Record<
    Skill,
    {
      label: string;
      aim: number;
      reaction: number;
      interval: number;
      damage: number;
      health: number;
      cover: number;
      guards: number;
    }
  >
> = {
  easy: {
    label: 'leicht',
    aim: 0.6,
    reaction: 1.0,
    interval: 1.2,
    damage: 20,
    health: 60,
    cover: 0.25,
    guards: 6,
  },
  normal: {
    label: 'normal',
    aim: 1,
    reaction: 0.65,
    interval: 0.9,
    damage: 20,
    health: 100,
    cover: 0.5,
    guards: 9,
  },
  hard: {
    label: 'schwer',
    aim: 1.3,
    reaction: 0.35,
    interval: 0.7,
    damage: 20,
    health: 130,
    cover: 0.7,
    guards: 12,
  },
  elite: {
    label: 'Elite',
    aim: 1.5,
    reaction: 0.25,
    interval: 0.55,
    damage: 25,
    health: 160,
    cover: 0.85,
    guards: 14,
  },
};

/**
 * **Wie wahrscheinlich ein Schuss sitzt** — die Streuung als Zahl: nah und
 * gegen einen, der stillsteht, oft; weit und gegen einen, der läuft, selten.
 */
export function hitChance(distance: number, moving: boolean, skill: Skill): number {
  const base = 0.78 - distance * 0.016 - (moving ? 0.18 : 0);
  return Math.min(0.92, Math.max(0.08, base * SKILLS[skill].aim));
}

/** Was ein Sichttest vom Gitter wissen muss (`nav/cellGrid.CellGrid` und die Karte). */
export interface SightGrid {
  edgeOpen(tx: number, tz: number, dir: Dir, level?: number): boolean;
  cellSolid(ix: number, iz: number, level?: number): boolean;
  /** Ob über der Kachel ein Boden auf Etage 1 liegt (Decke, Galerie, Oberer Gang). */
  roofed(tx: number, tz: number): boolean;
}

/** Wie hoch eine Wand ist — so hoch wie eine Etage. */
export const WALL_HEIGHT = 2.8;
/** Wie hoch eine Kiste deckt (der Körper eines Möbels ist 1,40 m, `spielelemente.md`). */
export const COVER_HEIGHT = 1.45;

/** Schrittweite der Sichtlinie, in Metern — kleiner als eine Zelle. */
const SIGHT_STEP = 0.2;

/** Ein Punkt der Sichtlinie: Ebene und **Augenhöhe** in Metern über null. */
export interface SightPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * **Sieht man von `a` nach `b`?** — eine Linie über das Gitter, mit Höhe
 * (zweieinhalb Dimensionen): An jeder überschrittenen Kachelkante zählt die
 * Wand nur, wenn die Linie dort **unter** ihrer Oberkante liegt (2,80 m) —
 * von der Galerie aus sieht man über die Kisten der Halle, aus einem Gang
 * nicht durch die Decke. Eine belegte Zelle (Kiste, Fass) deckt bis 1,45 m. Und wo die Linie die Höhe der
 * Etage 1 kreuzt, darf dort kein Boden liegen (Decke, Galerie).
 *
 * Absichtlich das Gitter und nicht die Geometrie: Es weiß von jeder Wand und
 * jeder Kiste, kostet bei zehn Bots nichts und läuft im Test.
 */
export function canSee(grid: SightGrid, a: SightPoint, b: SightPoint): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(length / SIGHT_STEP));
  let tx = Math.floor(a.x);
  let tz = Math.floor(a.z);
  let lastY = a.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + dx * t;
    const z = a.z + dz * t;
    const y = a.y + dy * t;
    const nx = Math.floor(x);
    const nz = Math.floor(z);
    // Durch die Etage 1 hindurch: Dort darf kein Boden liegen.
    if ((lastY - WALL_HEIGHT) * (y - WALL_HEIGHT) < 0 && grid.roofed(nx, nz)) return false;
    lastY = y;
    if ((nx !== tx || nz !== tz) && y < WALL_HEIGHT) {
      const ex: Dir | null = nx > tx ? DIR_E : nx < tx ? DIR_W : null;
      const ez: Dir | null = nz > tz ? DIR_S : nz < tz ? DIR_N : null;
      if (ex !== null && ez !== null) {
        // Über die Ecke: erst quer, dann längs — oder umgekehrt.
        const viaX = grid.edgeOpen(tx, tz, ex) && grid.edgeOpen(nx, tz, ez);
        const viaZ = grid.edgeOpen(tx, tz, ez) && grid.edgeOpen(tx, nz, ex);
        if (!viaX && !viaZ) return false;
      } else if (ex !== null) {
        if (!grid.edgeOpen(tx, tz, ex)) return false;
      } else if (ez !== null) {
        if (!grid.edgeOpen(tx, tz, ez)) return false;
      }
    }
    tx = nx;
    tz = nz;
    // Die Zellen gleich am Anfang und am Ende gehören den beiden selbst.
    if (t * length < 0.45 || (1 - t) * length < 0.45 || y >= COVER_HEIGHT) continue;
    if (grid.cellSolid(Math.floor(x / 0.5), Math.floor(z / 0.5))) return false;
  }
  return true;
}

/** Eine Zeit als `m:ss`. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
