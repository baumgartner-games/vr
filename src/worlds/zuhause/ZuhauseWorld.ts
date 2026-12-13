import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kaykitModel, kaykitModelNow } from '../../core/kaykitModel';
import type { PlayerPlane } from '../../physics/PhysicsLocomotion';
import { GROUP_CELL, GROUP_WORLD } from '../../physics/PhysicsWorld';
import type { ElementSpot } from '../elements/elementPlace';
import { PLASTER_WALL } from '../elements/elementCatalog';
import type { GridPlan } from '../grid/gridPlan';
import { SHELF_WINDOW_PIECES } from '../grid/shelfWalls';
import type { PlanSolid } from '../grid/solids';
import { HausbauWorld } from '../house/HausbauWorld';
import { skinWall, type WallFrame } from '../house/wallpaperSkin';
import { cellPlaneWalls, PLAYER_PLANE_RADIUS, slideCircle, type PlaneWall } from '../nav/planeMove';
import { TILE } from '../nav/navTile';
import { mergeByLook } from '../shared/mergeByLook';
import type { PlateTile } from '../shared/plateField';
import {
  FLOOR_AREAS,
  HX,
  HZ,
  INNER_D,
  INNER_W,
  LEVEL_Y,
  OUTLINE,
  SLAB,
  THRESHOLD,
  UPPER_FLOOR,
  blockingPieces,
  planeLevel,
  planeWalls,
  stairFloor,
  stairSteps,
  wallPieces,
  type HouseBox,
  type Rect,
  type WallPiece,
} from './zuhauseBau';
import {
  FLOOR_STONE,
  ZUHAUSE_SPOTS,
  onZuhauseGround,
  zuhauseFloor,
  zuhausePlan,
  zuhauseSpawn,
} from './zuhausePlan';

/** Das Dach: der Keil aus dem Prototyp-Paket, zweimal, auf das Haus gestreckt. */
const ROOF_MODEL = 'prototype-bits/Primitive_Slope.glb';
/** Wie hoch der First über der Traufe liegt, in Metern. */
const ROOF_RISE = 3.2;
/** Wie weit das Dach über die Wände ragt. */
const ROOF_OVERHANG = 0.35;
/** Die Decken: weiß gestrichen. */
const CEILING_COLOR = 0xeeeae2;
/** Schwarz wie die Dachsteine. */
const ROOF_COLOR = 0x2b2c30;
/** Die Stufen: Eiche. */
const STEP_COLOR = 0xb88c5c;

/** Vinyl in Eiche ist im Regal am ehesten die Diele des Gastraums. */
const FLOOR_WOOD = 'dungeon/floor_wood_small.glb';
/** Graue Großfliesen: die helle Küchenfliese B. */
const FLOOR_TILES = 'restaurant-bits/floor_kitchen_small_styleB.glb';
/** Wie dick ein Belag gezeichnet wird, und wie weit seine Oberseite über dem Boden liegt. */
const PLATE_THICK = 0.04;
const PLATE_LIFT = 0.012;

/** Die Seiten der Fassade: wohin sie nach außen schaut, und längs. */
const FACADE: Record<'N' | 'E' | 'S' | 'W', { front: THREE.Vector3; along: THREE.Vector3 }> = {
  N: { front: new THREE.Vector3(0, 0, -1), along: new THREE.Vector3(-1, 0, 0) },
  S: { front: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0) },
  W: { front: new THREE.Vector3(-1, 0, 0), along: new THREE.Vector3(0, 0, 1) },
  E: { front: new THREE.Vector3(1, 0, 0), along: new THREE.Vector3(0, 0, -1) },
};

/** Ein Modell aus dem Regal, vermessen: wo seine Mitte liegt und wie groß es ist. */
interface Template {
  readonly model: THREE.Object3D;
  readonly centre: THREE.Vector3;
  readonly size: THREE.Vector3;
}

/**
 * **Unser Haus** — die Doppelhaushälfte des Besitzers nach Grundriss, **in
 * echten Metern** (`zuhauseBau.ts`, Maße und Annahmen in
 * `docs/agents/zuhause.md`).
 *
 * Erbt vom Hausbau wegen der Etagen und des Aufschneidens von oben; das Haus
 * selbst steht aber nicht auf dem Gitter:
 *
 * - **Wände** sind die Putzwand und die Fensterwände aus dem Regal, je Stück
 *   auf genau Länge, Dicke und Höhe gestreckt und je Etage und Seite zu einem
 *   Netz gebacken (`mergeByLook`). Die Fassade trägt außen Klinker
 *   (`skinWall`). In der Physik stehen sie als unsichtbare Kästen für Kisten
 *   und Hände; den Spieler hält die Ebene (`playerPlane`) an ihren Umrissen.
 * - **Böden** sind die Platten aus dem Regal, auf die Räume gestreckt; die
 *   **Decke** über dem Erdgeschoss ist ein Körper in Metern um das
 *   Treppenloch, und sie ist der Boden oben.
 * - **Die Treppe** ist halb gewendelt wie im Plan, 17 Steigungen; man geht
 *   auf ihr wie auf jeder Treppe des Gitters — die Höhe folgt dem Lauf
 *   (`zuhauseBau.stairFloor`).
 *
 * Aus den Augen und in der Brille bleibt die Decke über dem Kopf
 * (`cutsFromEyes`): Hier geht man durch ein fertiges Haus.
 */
export class ZuhauseWorld extends HausbauWorld {
  /** Das Grün der Wiese, einmal gebaut. */
  private lawn: THREE.Material | null = null;
  /** Die Farbe der Decken, einmal gebaut. */
  private ceilingPaint: THREE.Material | null = null;
  /** Alles, was das Haus in Metern zeichnet, solange die Welt steht. */
  private house: THREE.Group | null = null;
  /** Was hier selbst gebaut wurde und beim Gehen freigegeben wird. */
  private readonly owned: Array<THREE.BufferGeometry | THREE.Material> = [];
  /** Die Wände um den Spieler, je Schritt neu gesammelt. */
  private readonly near: PlaneWall[] = [];

  protected override worldId(): string {
    return 'zuhause';
  }

  protected override editorTitle(): string {
    return 'Unser Haus';
  }

  protected override layout(): GridPlan {
    return zuhausePlan();
  }

  protected override welcome(): string {
    return 'Unser Haus · maßstabsgetreu, gewendelte Treppe, oben Bad und drei Zimmer';
  }

  protected override skyColor(): number {
    return 0xa8d0f0;
  }

  protected override spawnPoint(): THREE.Vector3 {
    const at = zuhauseSpawn();
    return new THREE.Vector3(at.x, 0, at.z);
  }

  /** Nach Westen, auf die Haustür. */
  protected override spawnYaw(): number {
    return Math.PI / 2;
  }

  protected override spots(): readonly ElementSpot[] {
    return ZUHAUSE_SPOTS;
  }

  protected override onGround(tx: number, tz: number): boolean {
    return onZuhauseGround(tx, tz);
  }

  /** Was man selbst legt (`floors`), sonst der Boden des Plans, draußen Wiese. */
  protected override floorPlate(tile: PlateTile): string | null {
    const own = this.floors.get(`${tile.col},${tile.row},${tile.level}`);
    return own ?? zuhauseFloor(tile.col, tile.row, tile.level);
  }

  /** **Wiese** wo keine Platte liegt — wie in der Stadt. */
  protected override solidMaterial(solid: PlanSolid): THREE.Material {
    if (solid.kind !== 'floor') return super.solidMaterial(solid);
    return (this.lawn ??= new THREE.MeshStandardMaterial({ color: 0x7fae5a, roughness: 1 }));
  }

  /**
   * **Weiß gestrichen** — die Decke wird nur von unten gesehen, und von dort
   * kommt kein Licht; ohne eigenes Leuchten wäre sie schwarz.
   */
  private ceilingMaterial(): THREE.Material {
    return (this.ceilingPaint ??= new THREE.MeshStandardMaterial({
      color: CEILING_COLOR,
      emissive: CEILING_COLOR,
      emissiveIntensity: 0.55,
      roughness: 1,
    }));
  }

  protected override horizonColor(): number | null {
    return 0x6f9e4c;
  }

  protected override horizonLine(): number {
    return 0x6a984a;
  }

  protected override horizonChecker(): number | null {
    return 0x6f9e4c;
  }

  /** Aus den Augen bleibt die Decke — es ist ein Haus zum Hindurchgehen. */
  protected override cutsFromEyes(): boolean {
    return false;
  }

  /**
   * **Die Ebene des Spielers** — die Wände des Hauses in Metern
   * (`zuhauseBau.planeWalls`) und dazu, was das Gitter sperrt (Möbel, das
   * Ende des Bodens oben). Welche Etage gilt, sagt die Höhe der Füße
   * (`planeLevel`): ab der halben Treppe die obere. Auf der Treppe trägt der
   * Lauf (`stairFloor`).
   */
  protected override playerPlane(): PlayerPlane | null {
    return {
      slide: (x, z, dx, dz, footY) => {
        const level = planeLevel(footY);
        const near = this.near;
        near.length = 0;
        const reach = PLAYER_PLANE_RADIUS + 0.5 + Math.hypot(dx, dz);
        for (const wall of planeWalls(level)) if (touches(wall, x, z, reach)) near.push(wall);
        const grid = this.cellGrid();
        if (grid) {
          const tx0 = Math.floor((Math.min(x, x + dx) - reach) / TILE),
            tx1 = Math.floor((Math.max(x, x + dx) + reach) / TILE),
            tz0 = Math.floor((Math.min(z, z + dz) - reach) / TILE),
            tz1 = Math.floor((Math.max(z, z + dz) + reach) / TILE);
          for (const wall of cellPlaneWalls(grid, tx0, tz0, tx1, tz1, level)) near.push(wall);
        }
        return slideCircle(near, x, z, dx, dz);
      },
      flightFloor: (x, z) => stairFloor(x - HX, z - HZ),
      stepOff: () => null,
    };
  }

  /**
   * **Das Haus**: Körper sofort (Wände für Kisten und Hände, die Decke als
   * Boden oben), dann Decken und Treppe; Wände, Beläge und Dach kommen mit
   * ihren Dateien.
   */
  protected override buildHouse(): void {
    const house = new THREE.Group();
    house.name = 'zuhause-haus';
    this.root.add(house);
    this.house = house;
    this.buildBodies(house);
    this.buildCeilings(house);
    this.buildStairs(house);
    void this.buildWalls(house);
    void this.buildFloors(house);
    void this.buildRoof(house);
  }

  /**
   * **Die Körper** — jede Wand ein Kasten in der Gruppe des Zellgitters
   * (`GROUP_CELL`: die Kapsel geht hindurch, über den Spieler entscheidet die
   * Ebene), die Decke über dem Erdgeschoss ein Boden wie jeder andere.
   * Unsichtbar; gezeichnet wird das Regal.
   */
  private buildBodies(house: THREE.Group): void {
    if (!this.physics) return;
    const hidden = this.own(new THREE.MeshBasicMaterial({ visible: false }));
    for (const level of [0, 1]) {
      for (const piece of blockingPieces(level)) this.body(house, hidden, piece, GROUP_CELL);
    }
    const top = LEVEL_Y[1]!;
    for (const rect of UPPER_FLOOR)
      this.body(house, hidden, { ...rect, y0: top - SLAB, y1: top }, GROUP_WORLD);
  }

  /** Ein unsichtbarer Kasten in der Physik. */
  private body(
    house: THREE.Group,
    material: THREE.Material,
    box: HouseBox,
    membership: number,
  ): void {
    const mesh = this.slab(
      house,
      material,
      [box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0],
      [HX + (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, HZ + (box.z0 + box.z1) / 2],
      false,
      true,
      0,
      membership,
    );
    mesh.visible = false;
    this.owned.push(mesh.geometry);
  }

  /**
   * **Die Decken**, weiß und von unten gesehen: über dem Erdgeschoss um das
   * Treppenloch (sie gehört zum Obergeschoss und verschwindet von oben mit
   * ihm), über dem Obergeschoss ganz (Dachboden). Je eine als ein Netz.
   */
  private buildCeilings(house: THREE.Group): void {
    const whole: Rect = { x0: 0, z0: 0, x1: INNER_W, z1: INNER_D };
    const slabs: Array<{ rects: readonly Rect[]; level: number }> = [
      { rects: UPPER_FLOOR, level: 1 },
      { rects: [whole], level: 2 },
    ];
    for (const { rects, level } of slabs) {
      const top = LEVEL_Y[level]!;
      const boxes = rects.map((rect) => boxGeometry({ ...rect, y0: top - SLAB, y1: top }));
      const mesh = this.merged(boxes, this.ceilingMaterial());
      mesh.name = `zuhause-decke-${level}`;
      mesh.userData.level = level;
      house.add(mesh);
    }
  }

  /** **Die Treppe**: 16 Stufen als Körper bis zum Boden, ein Netz (`zuhauseBau.stairSteps`). */
  private buildStairs(house: THREE.Group): void {
    const material = this.own(
      new THREE.MeshStandardMaterial({ color: STEP_COLOR, roughness: 0.8 }),
    );
    const parts = stairSteps().map((step) => prismGeometry(step.outline, step.top));
    const mesh = this.merged(parts, material);
    mesh.name = 'zuhause-treppe';
    mesh.userData.level = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    house.add(mesh);
  }

  /** Mehrere Formen zu einer, die alten gleich wieder weg. */
  private merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
    const geometry = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
    for (const part of parts) part.dispose();
    this.owned.push(geometry);
    return new THREE.Mesh(geometry, material);
  }

  /**
   * **Die Wände aus dem Regal, auf Maß gestreckt** (`zuhauseBau.wallPieces`):
   * Putzwand für Wand und Sturz, die Fensterwand über einer Fensteröffnung.
   * Gebacken wird je Etage und Seite — innen, Fassade Nord/Ost/Süd/West, Glas
   * —, damit die Fassade ihren Klinker in einem Zug bekommt und das Ganze
   * wenige Zeichenaufrufe kostet.
   */
  private async buildWalls(house: THREE.Group): Promise<void> {
    const paths = {
      wall: PLASTER_WALL,
      lintel: PLASTER_WALL,
      window: SHELF_WINDOW_PIECES.full,
      narrow: SHELF_WINDOW_PIECES.half,
    } as const;
    const templates = new Map<string, Template>();
    for (const path of new Set(Object.values(paths))) {
      const template = await this.measured(path);
      if (template) templates.set(path, template);
    }
    if (this.house !== house) return;
    const groups = new Map<string, { root: THREE.Group; piece: WallPiece }>();
    for (const piece of wallPieces()) {
      const template = templates.get(paths[piece.kind]);
      if (!template) continue;
      const glass = piece.kind === 'window' || piece.kind === 'narrow';
      const key = `${piece.level}|${glass ? 'glas' : (piece.side ?? 'innen')}`;
      let group = groups.get(key);
      if (!group) {
        const root = new THREE.Group();
        root.name = `zuhause-wand-${key}`;
        root.userData.level = piece.level;
        house.add(root);
        group = { root, piece };
        groups.set(key, group);
      }
      group.root.add(fitted(template, piece, piece.alongX));
    }
    for (const { root, piece } of groups.values()) {
      mergeByLook(root, [...root.children]);
      const side = piece.side;
      if (!side || root.name.endsWith('glas')) continue;
      const frame: WallFrame = {
        centre: new THREE.Vector3(OUTLINE.x, 0, OUTLINE.z),
        along: FACADE[side].along,
        front: FACADE[side].front,
      };
      skinWall(root, frame, { front: 'brick', back: null, glowFront: false, glowBack: false });
    }
  }

  /**
   * **Die Beläge** — Platten aus dem Regal, je Meter eine, am Rand auf den
   * Rest gekürzt (`zuhauseBau.FLOOR_AREAS`), dazu der Streifen vor der
   * Haustür. Je Etage gebacken.
   */
  private async buildFloors(house: THREE.Group): Promise<void> {
    const wood = await this.measured(FLOOR_WOOD);
    const tiles = await this.measured(FLOOR_TILES);
    const stone = await this.measured(FLOOR_STONE);
    if (this.house !== house) return;
    const areas: Array<Rect & { level: number; template: Template | null }> = [
      ...FLOOR_AREAS.map((area) => ({ ...area, template: area.tiles ? tiles : wood })),
      { ...THRESHOLD, level: 0, template: stone },
    ];
    for (const level of [0, 1]) {
      const root = new THREE.Group();
      root.name = `zuhause-boden-${level}`;
      root.userData.level = level;
      house.add(root);
      const top = LEVEL_Y[level]! + PLATE_LIFT;
      for (const area of areas) {
        if (area.level !== level || !area.template) continue;
        for (let x = area.x0; x < area.x1 - 1e-3; x += 1)
          for (let z = area.z0; z < area.z1 - 1e-3; z += 1) {
            const box: HouseBox = {
              x0: x,
              z0: z,
              x1: Math.min(x + 1, area.x1),
              z1: Math.min(z + 1, area.z1),
              y0: top - PLATE_THICK,
              y1: top,
            };
            root.add(fitted(area.template, box, true));
          }
      }
      mergeByLook(root, [...root.children]);
    }
  }

  /** Ein Modell aus dem Regal laden und vermessen. */
  private async measured(path: string): Promise<Template | null> {
    const model = kaykitModelNow(path) ?? (await kaykitModel(path));
    if (!model) return null;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    return {
      model,
      centre: box.getCenter(new THREE.Vector3()),
      size: box.getSize(new THREE.Vector3()),
    };
  }

  /** Ein selbst gebautes Material oder eine Form merken, damit sie beim Gehen frei wird. */
  private own<T extends THREE.BufferGeometry | THREE.Material>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /**
   * **Das Satteldach** — First von Nord nach Süd über der Mitte, Traufen im
   * Westen (Garten) und Osten (Straße). Zwei Keile aus dem Regal
   * (`Primitive_Slope`), je einer für eine Dachseite, gestreckt auf das Haus;
   * ihre Stirnseiten sind die Giebel. Kein Körper in der Physik — hinauf
   * kommt niemand —, aber die Marke der obersten Etage, damit es von oben mit
   * ihr verschwindet, sobald man im Haus steht (`core/cutaway.ts`).
   */
  private async buildRoof(house: THREE.Group): Promise<void> {
    const model = kaykitModelNow(ROOF_MODEL) ?? (await kaykitModel(ROOF_MODEL));
    if (!model || this.house !== house) return;
    const roof = new THREE.Group();
    roof.name = 'zuhause-dach';
    roof.userData.level = LEVEL_Y.length - 1;
    const eaves = LEVEL_Y[LEVEL_Y.length - 1]!;
    const half = OUTLINE.w / 2 + ROOF_OVERHANG;
    const width = OUTLINE.d + 2 * ROOF_OVERHANG;
    const ridgeX = OUTLINE.x + OUTLINE.w / 2;
    const material = this.own(
      new THREE.MeshStandardMaterial({ color: ROOF_COLOR, roughness: 0.85 }),
    );
    for (const towardsEast of [true, false]) {
      // Die Westseite steigt nach Osten zum First, die Ostseite nach Westen.
      const piece = wedge(model.clone(true), towardsEast, material);
      piece.scale.set(
        half / piece.userData.size.x,
        ROOF_RISE / piece.userData.size.y,
        width / piece.userData.size.z,
      );
      piece.position.set(
        towardsEast ? ridgeX - half / 2 : ridgeX + half / 2,
        eaves,
        OUTLINE.z + OUTLINE.d / 2,
      );
      roof.add(piece);
    }
    house.add(roof);
  }

  override dispose(ctx: Parameters<HausbauWorld['dispose']>[0]): void {
    this.house?.removeFromParent();
    this.house = null;
    for (const thing of this.owned) thing.dispose();
    this.owned.length = 0;
    super.dispose(ctx);
  }
}

/** Ob eine Strecke nah genug an (`x`, `z`) liegt, um diesen Schritt zu zählen. */
function touches(wall: PlaneWall, x: number, z: number, reach: number): boolean {
  return (
    Math.min(wall.ax, wall.bx) - reach <= x &&
    Math.max(wall.ax, wall.bx) + reach >= x &&
    Math.min(wall.az, wall.bz) - reach <= z &&
    Math.max(wall.az, wall.bz) + reach >= z
  );
}

/**
 * **Ein Modell aus dem Regal auf einen Quader gestreckt** — längs, hoch und
 * dick, mit der Mitte seines Umrisses auf der Mitte des Quaders. Ein Stück
 * entlang z wird um 90° gedreht: Seine Vorderseite schaut dann nach Osten.
 */
function fitted(template: Template, box: HouseBox, alongX: boolean): THREE.Object3D {
  const holder = new THREE.Group();
  const model = template.model.clone(true);
  model.position.sub(template.centre);
  holder.add(model);
  const long = alongX ? box.x1 - box.x0 : box.z1 - box.z0;
  const thick = alongX ? box.z1 - box.z0 : box.x1 - box.x0;
  holder.scale.set(
    long / template.size.x,
    (box.y1 - box.y0) / template.size.y,
    thick / template.size.z,
  );
  holder.rotation.y = alongX ? 0 : Math.PI / 2;
  holder.position.set(
    HX + (box.x0 + box.x1) / 2,
    (box.y0 + box.y1) / 2,
    HZ + (box.z0 + box.z1) / 2,
  );
  return holder;
}

/** Ein Quader in Weltmetern als Form. */
function boxGeometry(box: HouseBox): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0);
  geometry.translate(HX + (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, HZ + (box.z0 + box.z1) / 2);
  return geometry;
}

/**
 * **Eine Stufe als Prisma**: der Umriss (Hausmeter) vom Boden bis zur Höhe
 * ihres Auftritts. Gezogen wird in der Ebene des Umrisses und danach
 * aufgerichtet — aus (x, z, Tiefe) wird (x, Höhe, z).
 */
function prismGeometry(
  outline: ReadonlyArray<{ x: number; z: number }>,
  top: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(HX + p.x, HZ + p.z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: top, bevelEnabled: false });
  // (x, y, e) → (x, −e, y) und dann um die Höhe hinauf: (x, top − e, y).
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, top, 0);
  return geometry;
}

/**
 * **Einen Keil so drehen, dass er zur gewünschten Seite steigt** — die Datei
 * sagt nicht, wohin ihre schräge Fläche schaut. Gemessen wird an den
 * Eckpunkten: Die höchsten liegen an der hohen Kante, und von den vier
 * Vierteldrehungen gewinnt die, bei der diese Kante am weitesten im Osten
 * (bzw. Westen) liegt. Danach sitzt der Keil mit der Mitte seiner Unterseite
 * im Ursprung, und `userData.size` sagt, wie groß er ungestreckt ist.
 */
function wedge(model: THREE.Object3D, towardsEast: boolean, material: THREE.Material): THREE.Group {
  model.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  const turn = new THREE.Group();
  turn.add(model);
  let best = -Infinity;
  let bestYaw = 0;
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    turn.rotation.y = yaw;
    turn.updateMatrixWorld(true);
    const ridge = highEdgeX(turn);
    const score = towardsEast ? ridge : -ridge;
    if (score > best) {
      best = score;
      bestYaw = yaw;
    }
  }
  turn.rotation.y = bestYaw;
  turn.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turn);
  const centre = box.getCenter(new THREE.Vector3());
  turn.position.set(-centre.x, -box.min.y, -centre.z);
  const outer = new THREE.Group();
  outer.add(turn);
  outer.userData.size = box.getSize(new THREE.Vector3());
  return outer;
}

const _v = new THREE.Vector3();

/** Wo die hohe Kante liegt: das Mittel aller Eckpunkte im obersten Zehntel, in x. */
function highEdgeX(object: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(object);
  const top = box.max.y - (box.max.y - box.min.y) * 0.1;
  const centreX = (box.min.x + box.max.x) / 2;
  let sum = 0;
  let count = 0;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (_v.y < top) continue;
      sum += _v.x - centreX;
      count++;
    }
  });
  return count > 0 ? sum / count : 0;
}
