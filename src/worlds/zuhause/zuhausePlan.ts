import type { ElementSpot } from '../elements/elementPlace';
import { elementById } from '../elements/elementCatalog';
import { GridPlan } from '../grid/gridPlan';
import type { PlanSolid } from '../grid/solids';
import type { NavRect } from '../nav/navBuild';
import { DIR_N } from '../nav/navTile';
import { HX, HZ, INNER_D, INNER_W, LEVEL_Y, OUTLINE } from './zuhauseBau';

/**
 * **Unser Haus** — eine Doppelhaushälfte nach Grundriss, zum Hindurchgehen.
 *
 * Gewünscht (Dezember 2026): _„Zudem will ich dass du das haus hier mit den
 * maßen als 3d welt einbaust mit den existierenden assets gerne. Da muss nicht
 * zwingend das grid genutzt werden für. Einfach als weitere welt."_ — und
 * danach: _„Kannst du bei unserem haus von der grid abweichen und es lieber
 * maßstab getreu bauen? Nur für diese welt"_.
 *
 * **Das Haus selbst steht in Metern** (`zuhauseBau.ts`: Wände, Decken, Treppe).
 * Hier bleibt, was das Gitter weiter kann und braucht: das Grundstück als
 * Boden, die Etagen (für das Aufschneiden von oben und die Möbel oben), das Tor
 * zurück in den Hub, die Einrichtung als Spielelemente und der Garten.
 *
 * **Himmelsrichtungen der Welt**, nicht der Wirklichkeit: Die Trennwand zur
 * anderen Hälfte liegt im Süden (Küchenzeile an der Südwand), die Straße mit
 * der Haustür im Osten, der Garten im Westen, der Giebel im Norden.
 *
 * Reine Rechnung, ohne Szene; die Welt dazu ist `ZuhauseWorld`.
 */

/**
 * **Die Kacheln unter dem Haus** — für die Etagen darüber: Obergeschoss und
 * Dachboden haben im Gitter Boden über diesem Rechteck (Ebene, Aufschneiden,
 * Möbel oben), aber keinen Körper; den trägt die Decke in Metern
 * (`zuhauseBau.UPPER_FLOOR`, `ZuhausePlan.solids`).
 */
export const HOUSE: NavRect = {
  x: Math.floor(OUTLINE.x),
  z: Math.floor(OUTLINE.z),
  w: Math.ceil(OUTLINE.x + OUTLINE.w) - Math.floor(OUTLINE.x),
  d: Math.ceil(OUTLINE.z + OUTLINE.d) - Math.floor(OUTLINE.z),
};

/** Das Grundstück samt Straße: Garten im Westen, Straße im Osten. */
export const ZUHAUSE_GROUND: NavRect = { x: 0, z: 0, w: 44, d: 24 };

/** Die Etagen: Erdgeschoss, Obergeschoss, Dachboden (unter dem Dach, nicht begehbar). */
export const ZUHAUSE_LEVELS: readonly number[] = LEVEL_Y;

/** Das Tor zurück in den Hub — im Vorgarten. */
export const ZUHAUSE_GATE = 'tor-zuhause';
export const ZUHAUSE_GATE_TILE = { x: 30, z: 19 } as const;

/** Die Mitte der Haustür in der Ostwand (Hausmeter, `zuhauseBau.GROUND`). */
const FRONT_DOOR_Z = (3.22 + 4.28) / 2;

/** Wo man ankommt: auf dem Weg vor der Haustür, mit Blick auf sie. */
export function zuhauseSpawn(): { x: number; z: number } {
  return { x: OUTLINE.x + OUTLINE.w + 2, z: HZ + FRONT_DOOR_Z };
}

/** Ob die Kachel (`x`, `z`) zum Grundstück gehört. */
export function onZuhauseGround(x: number, z: number): boolean {
  const g = ZUHAUSE_GROUND;
  return x >= g.x && x < g.x + g.w && z >= g.z && z < g.z + g.d;
}

// --- Böden -------------------------------------------------------------------

/** Terrasse, Weg und Einfahrt: Steinplatten. */
export const FLOOR_STONE = 'dungeon/floor_tile_small.glb';

/** Ob eine Kachel unter dem Haus liegt (Innenraum) — dort legt die Welt ihre eigenen Beläge. */
function underHouse(x: number, z: number): boolean {
  return x + 1 > HX && x < HX + INNER_W && z + 1 > HZ && z < HZ + INNER_D;
}

/** Terrasse im Westen, Einfahrt im Osten — in Weltkacheln. */
function pavedAt(x: number, z: number): boolean {
  const west = Math.floor(OUTLINE.x);
  const east = Math.ceil(OUTLINE.x + OUTLINE.w);
  const terrace = x >= west - 3 && x <= west && z >= 8 && z < 13;
  const drive = x >= east && x < east + 4 && z >= 11 && z < 15;
  return terrace || drive;
}

/**
 * **Die Platte einer Kachel** des Grundstücks — `null` heißt Wiese (die Welt
 * zeichnet den Boden dann grün, wie die Stadt). Im Haus legt die Welt Diele
 * und Fliese in Metern (`zuhauseBau.FLOOR_AREAS`), darunter bleibt Wiese.
 */
export function zuhauseFloor(x: number, z: number, level: number): string | null {
  if (level > 0 || underHouse(x, z)) return null;
  return pavedAt(x, z) ? FLOOR_STONE : null;
}

// --- Plan --------------------------------------------------------------------

/**
 * **Der Grundriss dieser Welt** — wie jeder, aber die Böden der Etagen über
 * dem Haus sind nur Kacheln für die Rechnung (Ebene, Aufschneiden, Möbel) und
 * werden **nicht gebaut**: Sie lägen auf dem Meterraster neben der Fassade
 * und über dem Treppenloch. Den Boden oben baut die Welt in Metern.
 */
export class ZuhausePlan extends GridPlan {
  override solids(): PlanSolid[] {
    return super.solids().filter((solid) => !(solid.kind === 'floor' && (solid.level ?? 0) > 0));
  }
}

/** **Der Plan**: das Grundstück, die Etagen über dem Haus und das Tor zurück. */
export function zuhausePlan(): GridPlan {
  const plan = new ZuhausePlan(ZUHAUSE_LEVELS);
  plan.floor(ZUHAUSE_GROUND);
  plan.floor({ ...HOUSE, level: 1 });
  plan.floor({ ...HOUSE, level: 2 });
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

/**
 * **Ein Möbel im Haus, mit seiner Mitte in Hausmetern** — wo es im Plan steht.
 * Gesperrt werden die ganzen Kacheln, auf denen es zum größten Teil steht;
 * das Bild rückt um den Rest (`ElementSpot.offset`) dorthin, wo es im Plan
 * steht.
 */
function inside(
  id: string,
  element: string,
  x: number,
  z: number,
  face: Face,
  level = 0,
): ElementSpot {
  const [tw, td] = elementById(element)?.tiles ?? [1, 1];
  const [w, d] = face === 'E' || face === 'W' ? [td, tw] : [tw, td];
  const cx = HX + x,
    cz = HZ + z;
  const tx = Math.round(cx - w / 2),
    tz = Math.round(cz - d / 2);
  const offset: [number, number] = [
    +(cx - (tx + w / 2)).toFixed(3),
    +(cz - (tz + d / 2)).toFixed(3),
  ];
  return { id, element, x: tx, z: tz, face, offset, ...(level ? { level } : {}) };
}

/**
 * **Die Einrichtung** — alles Spielelemente aus dem Katalog, an ihren Stellen
 * im Grundriss. Küche und Bad sind aus Teilen des Regals zusammengesetzt und
 * umgefärbt (`homeCatalog.ts`); eine Waschmaschine fehlt noch. Wo ein Möbel mit seinen gesperrten
 * Kacheln eine Tür zustellen würde, fehlt es ebenfalls (Garderobe im Flur,
 * Waschbecken vorn im WC, Schrank neben der Tür ins Kinderzimmer).
 */
const FURNITURE: readonly ElementSpot[] = [
  // Küche wie im Entwurf: Zeile an der Trennwand mit Ober- und Unterschränken,
  // Spüle in der Mitte; Hochschränke mit Backofen an der Wand zum
  // Treppenhaus; die Kochinsel mit Haube davor (`homeCatalog.ts`).
  inside('kueche-1', 'home-kitchen-base', 0.55, 6.28, 'N'),
  inside('kueche-spuele', 'home-kitchen-sink', 1.55, 6.28, 'N'),
  inside('kueche-2', 'home-kitchen-base', 2.55, 6.28, 'N'),
  inside('kueche-hochschrank', 'home-kitchen-tall', 3.58, 6.28, 'W'),
  inside('kueche-backofen', 'home-kitchen-oven', 3.58, 5.28, 'W'),
  inside('kochinsel', 'home-kitchen-island', 1.8, 4.35, 'S'),
  // Esstisch für sechs, längs zum Garten.
  inside('esstisch', 'furniture-table-medium-long', 1.53, 1.36, 'E'),
  inside('stuhl-1', 'furniture-chair-a-wood', 0.75, 0.71, 'E'),
  inside('stuhl-2', 'furniture-chair-a-wood', 0.75, 1.4, 'E'),
  inside('stuhl-3', 'furniture-chair-a-wood', 0.75, 2.03, 'E'),
  inside('stuhl-4', 'furniture-chair-a-wood', 2.3, 0.71, 'W'),
  inside('stuhl-5', 'furniture-chair-a-wood', 2.3, 1.4, 'W'),
  inside('stuhl-6', 'furniture-chair-a-wood', 2.3, 2.03, 'W'),
  // Sofaecke am Giebel.
  inside('sofa', 'furniture-couch-pillows', 5.0, 0.5, 'S'),
  inside('sessel', 'furniture-armchair-pillows', 6.2, 1.3, 'W'),
  inside('couchtisch', 'furniture-table-low-decorated', 5.1, 1.7, 'S'),
  // Arbeitszimmer: Schrank an der Wand zum Wohnen, Schreibtisch am Fenster.
  inside('arbeit-regal-1', 'furniture-cabinet-medium-decorated', 7.3, 0.6, 'E'),
  inside('arbeit-regal-2', 'furniture-cabinet-medium', 7.3, 1.6, 'E'),
  inside('arbeit-tisch', 'furniture-desk-decorated', 9.7, 1.2, 'W'),
  inside('arbeit-stuhl', 'furniture-chair-desk-a', 8.9, 1.3, 'E'),
  // HWR und WC.
  inside('hwr-becken', 'sink', 8.3, 5.0, 'S'),
  inside('hwr-schrank', 'furniture-cabinet-medium', 7.2, 6.3, 'N'),
  inside('wc', 'home-toilet', 9.6, 6.28, 'N'),
  // Obergeschoss: Eltern.
  inside('eltern-bett', 'furniture-bed-double-b', 1.07, 4.93, 'E', 1),
  inside('eltern-schrank-1', 'furniture-cabinet-medium-decorated', 3.7, 5.0, 'W', 1),
  inside('eltern-schrank-2', 'furniture-cabinet-medium', 3.7, 6.0, 'W', 1),
  // Kind II.
  inside('kind2-bett', 'furniture-bed-single-a', 1.05, 0.55, 'E', 1),
  inside('kind2-tisch', 'furniture-desk', 2.33, 2.6, 'N', 1),
  inside('kind2-stuhl', 'furniture-chair-desk-b', 2.3, 1.9, 'S', 1),
  // Kind.
  inside('kind-bett', 'furniture-bed-single-b', 9.2, 0.55, 'W', 1),
  inside('kind-tisch', 'furniture-desk', 6.77, 0.4, 'S', 1),
  inside('kind-stuhl', 'furniture-chair-desk-a', 6.9, 1.15, 'N', 1),
  inside('kind-schrank', 'furniture-cabinet-medium', 7.6, 2.6, 'N', 1),
  inside('kind-teppich', 'furniture-rug-oval-a', 8.3, 1.6, 'S', 1),
  // Bad wie im Foto: Doppelwaschtisch vor der Vorwand mit Spiegel, dahinter
  // die bodengleiche Dusche, die Wanne frei unter dem Fenster, das WC in der
  // Nische.
  inside('bad-waschtisch', 'home-washstand', 8.37, 5.15, 'N', 1),
  inside('bad-wanne', 'home-bathtub', 9.62, 4.3, 'W', 1),
  inside('bad-dusche', 'home-shower', 7.62, 6.28, 'N', 1),
  inside('bad-wc', 'home-toilet', 9.45, 6.28, 'N', 1),
];

/** Obstbäume im Garten (2 × 2 Kacheln, nur der Stamm sperrt). */
const TREES: ReadonlyArray<readonly [number, number, string]> = [
  [2, 3, 'tree-leafy'],
  [7, 2, 'tree-umbrella'],
  [11, 4, 'tree-leafy'],
  [3, 9, 'tree-umbrella'],
  [9, 10, 'tree-leafy'],
  [4, 18, 'tree-leafy'],
  [11, 19, 'tree-umbrella'],
];

/** Draußen: Bäume, Hecke zur anderen Hälfte, Auto, Straße. */
const OUTSIDE: readonly ElementSpot[] = [
  ...TREES.map(([x, z, element], i): ElementSpot => ({ id: `baum-${i}`, element, x, z })),
  // Die Hecke an der Grundstücksgrenze zur anderen Hälfte, vom Garten bis an die Trennwand.
  ...Array.from({ length: 8 }, (_, i): ElementSpot => ({
    id: `hecke-${i}`,
    element: 'city-bush',
    x: i * 2,
    z: Math.ceil(OUTLINE.z + OUTLINE.d),
  })),
  {
    id: 'auto',
    element: 'city-car-stationwagon',
    x: Math.ceil(OUTLINE.x + OUTLINE.w),
    z: 13,
    face: 'E',
  },
  { id: 'strasse-1', element: 'city-road', x: 32, z: 0 },
  { id: 'strasse-2', element: 'city-road', x: 32, z: 12 },
];

export const ZUHAUSE_SPOTS: readonly ElementSpot[] = [...FURNITURE, ...OUTSIDE];
