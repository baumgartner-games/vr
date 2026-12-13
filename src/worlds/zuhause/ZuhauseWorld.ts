import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kaykitModel, kaykitModelNow } from '../../core/kaykitModel';
import type { PlayerPlane } from '../../physics/PhysicsLocomotion';
import { GROUP_CELL, GROUP_WORLD } from '../../physics/PhysicsWorld';
import type { ElementSpot } from '../elements/elementPlace';
import type { GridPlan } from '../grid/gridPlan';
import type { PlanSolid } from '../grid/solids';
import { HausbauWorld } from '../house/HausbauWorld';
import { STOREY } from '../house/stairPlan';
import { skinWall, type WallFrame } from '../house/wallpaperSkin';
import { cellPlaneWalls, PLAYER_PLANE_RADIUS, slideCircle, type PlaneWall } from '../nav/planeMove';
import { TILE } from '../nav/navTile';
import { mergeByLook } from '../shared/mergeByLook';
import { tintModel, tintedMaterial } from '../shared/recolor';
import type { PlateTile } from '../shared/plateField';
import {
  BATH_TILES,
  DOOR_H,
  DORMER_TOP,
  DORMER_Z,
  EAVE_Y,
  FLAT_X0,
  FLOOR_AREAS,
  HX,
  HZ,
  INNER_D,
  INNER_W,
  LEVEL_Y,
  OUTER_T,
  OUTLINE,
  PARTY_T,
  PITCH,
  RIDGE_X,
  ROOF_LINING,
  ROOF_THICK,
  ROOF_WINDOWS,
  SLAB,
  THRESHOLD,
  TOP_CEILING,
  UPPER_FLOOR,
  blockingPieces,
  doorLeaves,
  type DoorLeaf,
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

/** Der Keil aus dem Prototyp-Paket: Giebel und Wange der Gaube. */
const ROOF_MODEL = 'prototype-bits/Primitive_Slope.glb';
/** Der Würfel aus dem Prototyp-Paket: Dachflächen, Rahmen, Fliesen, Bleche. */
const CUBE = 'prototype-bits/Primitive_Cube.glb';
/** Das Türblatt mit Kassetten aus dem Prototyp-Paket. */
const DOOR_LEAF = 'prototype-bits/Door_A.glb';
/** Wie weit das Dach an der Traufe und am Giebel übersteht (waagrecht). */
const EAVE_OVERHANG = 0.45;
const GABLE_OVERHANG = 0.3;
/** Das Blechdach der Gaube und die Dicke ihrer Wange. */
const DORMER_ROOF = 0.12;
const CHEEK_T = 0.06;
/** Solarmodule: hochkant, so breit und so lang (die Schräge hinauf), mit Fuge. */
const SOLAR_WIDE = 1.0;
const SOLAR_LONG = 1.7;
const SOLAR_GAP = 0.03;
/** Die Decken: weiß gestrichen. */
const CEILING_COLOR = 0xeeeae2;
/** Die Farben aus den Fotos: schwarze Pfannen, anthrazit Rahmen und Blech. */
const ROOF_COLOR = 0x26272a;
const ANTHRACITE = 0x383b40;
const SOLAR_COLOR = 0x1b2232;
const SKYLIGHT_IN = 0xcfe4f4;
const GLASS_TINT = 0x5f7f92;
/** Innen weiß. */
const WALL_WHITE = 0xf1eee8;
/**
 * Die Fassade selbst, wo keine Tapete liegt — Ecken, Laibungen außen,
 * Kanten: im Ton des Klinkers. Innen liegt davor Weiß (`innerLining`,
 * `revealLinings`).
 */
const BRICK_BASE = 0x6a3227;
const LEAF_WHITE = 0xf6f4ef;
/**
 * **Ein Hauch Eigenleuchten drinnen** — Wände, Türen, Fliesen bekommen innen
 * kein Sonnenlicht, nur das bläuliche Himmelslicht, und sähen grau aus. Statt
 * einer Lampe (Bildrate!) leuchten sie ein wenig in ihrer eigenen Farbe, wie
 * die Decken.
 */
const INDOOR_GLOW = 0.4;
/** Vinyl Eiche, mittel-hellbraun und nicht rötlich, und die Fliese anthrazit. */
const OAK_FLOOR = 0xb89366;
const TILE_FLOOR = 0x55575a;
const TILE_DARK = 0x5a5c60;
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
   * ihm), über dem Obergeschoss flach zwischen den Schrägen (`TOP_CEILING`;
   * die Schrägen baut das Dach). Je eine als ein Netz.
   */
  private buildCeilings(house: THREE.Group): void {
    const slabs: Array<{ rects: readonly Rect[]; level: number }> = [
      { rects: UPPER_FLOOR, level: 1 },
      { rects: TOP_CEILING, level: 2 },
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
   * die Putzwand für Wand, Brüstung und Sturz, innen weiß gestrichen, außen
   * Klinker (`skinWall`, innen bleibt Putz). In jeder Fensteröffnung ein
   * Rahmen in Anthrazit aus Würfeln des Regals und eine Scheibe; in jeder Tür
   * ein offenes Türblatt (`zuhauseBau.doorLeaves`); im Bad die Fliesen.
   *
   * Gebacken wird je Etage und Art — innen, Fassade Nord/Ost/Süd/West,
   * Rahmen, Glas, Türen, Fliesen —, damit die Fassade ihren Klinker in einem
   * Zug bekommt und das Ganze wenige Zeichenaufrufe kostet.
   */
  private async buildWalls(house: THREE.Group): Promise<void> {
    const cube = await this.measured(CUBE);
    const leafModel = await this.measured(DOOR_LEAF);
    if (this.house !== house || !cube) return;
    const white = tintedMaterial(null, WALL_WHITE, 'matt', 0, INDOOR_GLOW);
    const brick = tintedMaterial(null, BRICK_BASE, 'matt');
    const frame = tintedMaterial(null, ANTHRACITE, 'satin');
    const glass = tintedMaterial(null, GLASS_TINT, 'glass');
    const tile = tintedMaterial(null, TILE_DARK, 'satin', 0, INDOOR_GLOW);
    const groups = new Map<string, THREE.Group>();
    const group = (key: string, level: number): THREE.Group => {
      let root = groups.get(key);
      if (!root) {
        root = new THREE.Group();
        root.name = `zuhause-wand-${key}`;
        root.userData.level = level;
        house.add(root);
        groups.set(key, root);
      }
      return root;
    };
    const put = (
      key: string,
      level: number,
      box: HouseBox,
      alongX: boolean,
      look: THREE.Material,
      template = cube,
    ): void => {
      group(key, level).add(painted(fitted(template, box, alongX), look));
    };

    for (const piece of wallPieces()) {
      if (piece.kind === 'window' || piece.kind === 'narrow') {
        for (const bar of windowBars(piece))
          put(`${piece.level}|rahmen`, piece.level, bar, piece.alongX, frame);
        put(`${piece.level}|glas`, piece.level, windowPane(piece), piece.alongX, glass);
        for (const lining of revealLinings(piece))
          put(`${piece.level}|innen`, piece.level, lining, piece.alongX, white);
        continue;
      }
      // Ein paar Millimeter länger: Zwischen zwei Stücken bliebe sonst ein
      // Haarriss, durch den es weiß blitzt.
      const whole = longer(piece, SEAM);
      if (!piece.side) {
        put(`${piece.level}|innen`, piece.level, whole, piece.alongX, white);
        continue;
      }
      // Die Fassade: außen Klinker, innen eine dünne weiße Schicht wie jede
      // Innenwand (die Fassade selbst leuchtet nicht, sonst glühte der Klinker).
      put(`${piece.level}|${piece.side}`, piece.level, whole, piece.alongX, brick);
      put(`${piece.level}|innen`, piece.level, innerLining(whole), piece.alongX, white);
    }

    if (leafModel) {
      for (const leaf of doorLeaves()) {
        const base = firstMaterial(leafModel.model);
        const look = leaf.front
          ? tintedMaterial(base, ANTHRACITE, 'satin', 0.35)
          : tintedMaterial(base, LEAF_WHITE, 'satin', 0.35, INDOOR_GLOW);
        const { box, alongX } = leafBox(leaf);
        put(`${leaf.level}|tueren`, leaf.level, box, alongX, look, leafModel);
      }
    }

    for (const area of BATH_TILES)
      for (const one of tileGrid(area)) put('1|fliesen', 1, one.box, one.alongX, tile);

    for (const [key, root] of groups) {
      mergeByLook(root, [...root.children]);
      const side = key.split('|')[1] as keyof typeof FACADE;
      if (!(side in FACADE)) continue;
      skinWall(root, facadeFrame(side), {
        front: 'klinker',
        back: 'plaster',
        glowFront: false,
        glowBack: false,
      });
    }
  }

  /**
   * **Die Beläge** — Platten aus dem Regal, je Meter eine, am Rand auf den
   * Rest gekürzt (`zuhauseBau.FLOOR_AREAS`), dazu der Streifen vor der
   * Haustür. Die Diele wird heller Eiche (Vinyl wie im Muster), die Fliese
   * anthrazit. Je Etage gebacken.
   */
  private async buildFloors(house: THREE.Group): Promise<void> {
    const wood = await this.measured(FLOOR_WOOD);
    const tiles = await this.measured(FLOOR_TILES);
    const stone = await this.measured(FLOOR_STONE);
    if (this.house !== house) return;
    const areas: Array<
      Rect & { level: number; template: Template | null; tint: 'oak' | 'tile' | null }
    > = [
      ...FLOOR_AREAS.map((area) => ({
        ...area,
        template: area.tiles ? tiles : wood,
        tint: area.tiles ? ('tile' as const) : ('oak' as const),
      })),
      { ...THRESHOLD, level: 0, template: stone, tint: null },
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
            const plate = fitted(area.template, box, true);
            if (area.tint === 'oak') tintModel(plate, OAK_FLOOR, 'satin', 0.35, INDOOR_GLOW * 0.5);
            else if (area.tint === 'tile')
              tintModel(plate, TILE_FLOOR, 'satin', 0.3, INDOOR_GLOW * 0.5);
            root.add(plate);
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
   * **Das Dach wie auf dem Foto von der Straße** (`zuhauseBau`: `roofTop`,
   * `KNEE`, `PITCH`, Gaube): zwei schwarze Dachflächen aus dem Würfel des
   * Regals, schräg gestellt, die Traufe einen Meter über dem Boden oben;
   * darunter weiß die Schrägen der Zimmer. Zur Straße über dem Bad die Gaube
   * mit flachem Blechdach und einer Wange in Stehfalz, darüber und daneben
   * große Solarmodule; zum Garten drei Dachfenster. Die Giebel sind zwei
   * Keile (`Primitive_Slope`) je Seite, dünn wie die Wand, in Klinker.
   *
   * Kein Körper in der Physik — hinauf kommt niemand —, aber die Marke der
   * obersten Etage, damit es von oben verschwindet, sobald man im Haus steht
   * (`core/cutaway.ts`); auch die Schrägen, sonst sähe man von oben nicht ins
   * Obergeschoss.
   */
  private async buildRoof(house: THREE.Group): Promise<void> {
    const cube = await this.measured(CUBE);
    const slope = kaykitModelNow(ROOF_MODEL) ?? (await kaykitModel(ROOF_MODEL));
    if (!cube || !slope || this.house !== house) return;
    const level = LEVEL_Y.length - 1;
    const roof = new THREE.Group();
    roof.name = 'zuhause-dach';
    roof.userData.level = level;
    house.add(roof);
    const tiles = tintedMaterial(null, ROOF_COLOR, 'matt');
    const metal = tintedMaterial(null, ANTHRACITE, 'satin');
    const solar = tintedMaterial(null, SOLAR_COLOR, 'gloss');
    // Die Scheibe eines Dachfensters glänzt wie ein Modul: dasselbe Material.
    const skylight = solar;
    const sky = tintedMaterial(null, SKYLIGHT_IN, 'mirror');
    const lining = this.ceilingMaterial();
    const W = INNER_W;
    const east = W + OUTER_T;
    const west = -OUTER_T;
    const add = (object: THREE.Object3D, look: THREE.Material): void => {
      roof.add(painted(object, look));
    };
    const slab = (s: SlopeSlab, look: THREE.Material): void => add(slopeBox(cube, s), look);

    // Die Dachhaut: Westseite ganz, Ostseite nördlich der Gaube und über ihr.
    const north = -OUTER_T - GABLE_OVERHANG;
    const south = INNER_D + PARTY_T;
    slab(
      {
        east: false,
        x0: west - EAVE_OVERHANG,
        x1: RIDGE_X,
        z0: north,
        z1: south,
        thick: ROOF_THICK,
      },
      tiles,
    );
    slab(
      {
        east: true,
        x0: RIDGE_X,
        x1: east + EAVE_OVERHANG,
        z0: north,
        z1: DORMER_Z - CHEEK_T,
        thick: ROOF_THICK,
      },
      tiles,
    );
    const dormerEdge = east - (DORMER_TOP + DORMER_ROOF - EAVE_Y) / PITCH;
    slab(
      {
        east: true,
        x0: RIDGE_X,
        x1: dormerEdge,
        z0: DORMER_Z - CHEEK_T,
        z1: south,
        thick: ROOF_THICK,
      },
      tiles,
    );
    // Die Schrägen innen: weiß, unter der Haut, bis an die flache Decke.
    const under = -ROOF_THICK;
    slab(
      {
        east: false,
        x0: west,
        x1: FLAT_X0 + 0.02,
        z0: 0,
        z1: INNER_D,
        thick: ROOF_LINING,
        lift: under,
      },
      lining,
    );
    slab(
      {
        east: true,
        x0: W - FLAT_X0 - 0.02,
        x1: east,
        z0: 0,
        z1: DORMER_Z,
        thick: ROOF_LINING,
        lift: under,
      },
      lining,
    );

    // Die Gaube: flaches Dach, Blende, Wange mit Stehfalz.
    add(
      fitted(
        cube,
        {
          x0: dormerEdge - 0.1,
          x1: east + 0.2,
          z0: DORMER_Z - CHEEK_T,
          z1: south,
          y0: DORMER_TOP,
          y1: DORMER_TOP + DORMER_ROOF,
        },
        true,
      ),
      metal,
    );
    const cheek = new THREE.Group();
    const wing = wedge(slope.clone(true), true, metal);
    const run = east - (dormerEdge - 0.12);
    const rise = DORMER_TOP + DORMER_ROOF - (EAVE_Y - 0.12);
    wing.scale.set(
      run / wing.userData.size.x,
      rise / wing.userData.size.y,
      CHEEK_T / wing.userData.size.z,
    );
    cheek.add(wing);
    // Auf den Kopf: oben waagrecht am Dach der Gaube, die Schräge auf dem Dach.
    cheek.rotation.x = Math.PI;
    cheek.position.set(HX + east - run / 2, DORMER_TOP + DORMER_ROOF, HZ + DORMER_Z - CHEEK_T / 2);
    roof.add(cheek);
    for (let x = dormerEdge + 0.25; x < east - 0.05; x += 0.35) {
      const low = EAVE_Y + PITCH * (east - x) - 0.04;
      add(
        fitted(
          cube,
          {
            x0: x - 0.012,
            x1: x + 0.012,
            z0: DORMER_Z - CHEEK_T - 0.02,
            z1: DORMER_Z - CHEEK_T,
            y0: low,
            y1: DORMER_TOP + DORMER_ROOF,
          },
          true,
        ),
        metal,
      );
    }

    // Rinne und Fallrohr.
    const gutterY = EAVE_Y - PITCH * EAVE_OVERHANG - ROOF_THICK;
    add(
      fitted(
        cube,
        {
          x0: west - EAVE_OVERHANG - 0.12,
          x1: west - EAVE_OVERHANG,
          z0: north,
          z1: south,
          y0: gutterY - 0.1,
          y1: gutterY + 0.02,
        },
        false,
      ),
      metal,
    );
    add(
      fitted(
        cube,
        {
          x0: east + EAVE_OVERHANG,
          x1: east + EAVE_OVERHANG + 0.12,
          z0: north,
          z1: DORMER_Z - CHEEK_T,
          y0: gutterY - 0.1,
          y1: gutterY + 0.02,
        },
        false,
      ),
      metal,
    );
    add(
      fitted(
        cube,
        { x0: east + 0.02, x1: east + 0.11, z0: -0.2, z1: -0.11, y0: 0, y1: gutterY },
        false,
      ),
      metal,
    );

    // Solarmodule zur Straße, hochkant, mit schmalen Fugen.
    const modules = (z0: number, z1: number, d0: number, d1: number): void => {
      const cos = Math.cos(Math.atan(PITCH));
      const runX = SOLAR_LONG * cos;
      const cols = Math.floor((z1 - z0 + SOLAR_GAP) / (SOLAR_WIDE + SOLAR_GAP));
      const rows = Math.floor((d1 - d0 + SOLAR_GAP) / (runX + SOLAR_GAP));
      const zs = z0 + (z1 - z0 - cols * SOLAR_WIDE - (cols - 1) * SOLAR_GAP) / 2;
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) {
          const za = zs + c * (SOLAR_WIDE + SOLAR_GAP);
          const da = d0 + r * (runX + SOLAR_GAP);
          slab(
            {
              east: true,
              x0: east - da - runX,
              x1: east - da,
              z0: za,
              z1: za + SOLAR_WIDE,
              thick: 0.04,
              lift: 0.045,
            },
            solar,
          );
        }
    };
    modules(north + 0.5, DORMER_Z - CHEEK_T - 0.15, 0.5, east - RIDGE_X - 0.2);
    modules(DORMER_Z + 0.1, south - 0.1, east - dormerEdge + 0.2, east - RIDGE_X - 0.2);

    // Dachfenster zum Garten: Rahmen, Scheibe — und innen der Himmel.
    for (const [z0, z1] of ROOF_WINDOWS) {
      slab({ east: false, x0: 0.1, x1: 1.35, z0, z1, thick: 0.07, lift: 0.07 }, metal);
      slab(
        { east: false, x0: 0.17, x1: 1.28, z0: z0 + 0.07, z1: z1 - 0.07, thick: 0.02, lift: 0.09 },
        skylight,
      );
      slab(
        {
          east: false,
          x0: 0.17,
          x1: 1.28,
          z0: z0 + 0.07,
          z1: z1 - 0.07,
          thick: 0.01,
          lift: under - ROOF_LINING - 0.004,
        },
        sky,
      );
    }

    // Die Giebel über der Decke: zwei Keile je Seite, dünn wie die Wand.
    const gableBase = 2 * STOREY - 0.05;
    const gableFrom = (gableBase + 0.05 - EAVE_Y) / PITCH - OUTER_T;
    const gableRun = RIDGE_X - gableFrom;
    const gableRise = PITCH * gableRun;
    const gableLook = tintedMaterial(null, BRICK_BASE, 'matt');
    for (const [side, z0, z1] of [
      ['N', -OUTER_T, 0],
      ['S', INNER_D, INNER_D + PARTY_T],
    ] as const) {
      const root = new THREE.Group();
      root.name = `zuhause-giebel-${side}`;
      root.userData.level = level;
      for (const towardsEast of [true, false]) {
        const piece = wedge(slope.clone(true), towardsEast, gableLook);
        piece.scale.set(
          gableRun / piece.userData.size.x,
          gableRise / piece.userData.size.y,
          (z1 - z0) / piece.userData.size.z,
        );
        piece.position.set(
          HX + (towardsEast ? RIDGE_X - gableRun / 2 : RIDGE_X + gableRun / 2),
          gableBase,
          HZ + (z0 + z1) / 2,
        );
        root.add(piece);
      }
      house.add(root);
      mergeByLook(root, [...root.children]);
      skinWall(root, facadeFrame(side), {
        front: 'klinker',
        back: 'plaster',
        glowFront: false,
        glowBack: false,
      });
    }

    mergeByLook(roof, [...roof.children]);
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

/** Alle Netze eines Stücks in einem Material — gibt das Stück zurück. */
function painted<T extends THREE.Object3D>(object: T, material: THREE.Material): T {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) mesh.material = material;
  });
  return object;
}

/** Das erste Material eines Modells — für seinen Atlas beim Umfärben. */
function firstMaterial(object: THREE.Object3D): THREE.Material | null {
  let found: THREE.Material | null = null;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!found && mesh.isMesh && !Array.isArray(mesh.material)) found = mesh.material;
  });
  return found;
}

/** Wohin eine Fassade schaut, als Rahmen für die Tapete (`skinWall`). */
function facadeFrame(side: keyof typeof FACADE): WallFrame {
  return {
    centre: new THREE.Vector3(OUTLINE.x, 0, OUTLINE.z),
    along: FACADE[side].along,
    front: FACADE[side].front,
  };
}

/** Nach außen: +1 bei Süd und Ost, −1 bei Nord und West. */
const OUTWARD: Record<'N' | 'E' | 'S' | 'W', 1 | -1> = { N: -1, S: 1, W: -1, E: 1 };

/** Ein Quader in einer Wand: längs `a0..a1`, quer `n0..n1` (Hausmeter), hoch `y0..y1`. */
function inWall(
  alongX: boolean,
  a0: number,
  a1: number,
  n0: number,
  n1: number,
  y0: number,
  y1: number,
): HouseBox {
  const [m0, m1] = n0 < n1 ? [n0, n1] : [n1, n0];
  return alongX
    ? { x0: a0, x1: a1, z0: m0, z1: m1, y0, y1 }
    : { x0: m0, x1: m1, z0: a0, z1: a1, y0, y1 };
}

/** Wie weit ein Wandstück über seine Fugen greift. */
const SEAM = 0.003;

/** Ein Wandstück, längs um `by` an beiden Enden verlängert. */
function longer(p: WallPiece, by: number): WallPiece {
  return p.alongX ? { ...p, x0: p.x0 - by, x1: p.x1 + by } : { ...p, z0: p.z0 - by, z1: p.z1 + by };
}

/**
 * **Die Laibung innen** — weiß von der Innenkante bis an den Rahmen: links,
 * rechts, oben, und unten eine Fensterbank, 3 cm in den Raum.
 */
function revealLinings(p: WallPiece): HouseBox[] {
  const [a, b] = p.alongX ? [p.x0, p.x1] : [p.z0, p.z1];
  const { n0, n1, mid, out } = framePlane(p);
  const inner = out > 0 ? n0 : n1;
  const back = mid - out * 0.045;
  const T = 0.01;
  const box = (a0: number, a1: number, y0: number, y1: number, from = inner): HouseBox =>
    inWall(p.alongX, a0, a1, from, back, y0, y1);
  return [
    box(a, a + T, p.y0, p.y1),
    box(b - T, b, p.y0, p.y1),
    box(a, b, p.y1 - T, p.y1),
    box(a - 0.02, b + 0.02, p.y0 - 0.02, p.y0 + 0.005, inner - out * 0.03),
  ];
}

/** Die Innenseite einer Fassadenwand als dünne Schicht, 2 mm davor. */
function innerLining(p: WallPiece): HouseBox {
  const [n0, n1] = p.alongX ? [p.z0, p.z1] : [p.x0, p.x1];
  const out = p.side ? OUTWARD[p.side] : 1;
  const inner = out > 0 ? n0 : n1;
  // Nur innen: Über die Ecke hinaus sähe man die Schicht außen als weißen Strich.
  const [a, b] = p.alongX
    ? [Math.max(p.x0, 0), Math.min(p.x1, INNER_W)]
    : [Math.max(p.z0, 0), Math.min(p.z1, INNER_D)];
  return inWall(p.alongX, a, b, inner - out * 0.012, inner - out * 0.002, p.y0, p.y1);
}

/** Wo in der Öffnung der Rahmen sitzt: 14 cm hinter der Außenkante, 9 cm tief. */
function framePlane(p: WallPiece): {
  n0: number;
  n1: number;
  mid: number;
  out: 1 | -1;
  outer: number;
} {
  const [n0, n1] = p.alongX ? [p.z0, p.z1] : [p.x0, p.x1];
  const out = p.side ? OUTWARD[p.side] : 1;
  const outer = out > 0 ? n1 : n0;
  const mid = outer - out * 0.14;
  return { n0, n1, mid, out, outer };
}

/** Wie breit ein Rahmenholz von vorn ist. */
const FRAME_W = 0.07;

/**
 * **Der Rahmen eines Fensters** — vier Hölzer, bei breiten Fenstern ein
 * Pfosten je Flügel, und außen eine Fensterbank, wo eine Brüstung ist.
 */
function windowBars(p: WallPiece): HouseBox[] {
  const [a, b] = p.alongX ? [p.x0, p.x1] : [p.z0, p.z1];
  const { mid, out, outer } = framePlane(p);
  const d0 = mid - 0.045,
    d1 = mid + 0.045;
  const box = (a0: number, a1: number, y0: number, y1: number, n0 = d0, n1 = d1): HouseBox =>
    inWall(p.alongX, a0, a1, n0, n1, y0, y1);
  const bars = [
    box(a, a + FRAME_W, p.y0, p.y1),
    box(b - FRAME_W, b, p.y0, p.y1),
    box(a, b, p.y1 - FRAME_W, p.y1),
    box(a, b, p.y0, p.y0 + FRAME_W),
  ];
  const sashes = b - a > 1.5 ? Math.round((b - a) / 1.05) : 1;
  for (let i = 1; i < sashes; i++) {
    const at = a + ((b - a) * i) / sashes;
    bars.push(box(at - FRAME_W / 2, at + FRAME_W / 2, p.y0, p.y1));
  }
  if (p.y0 - LEVEL_Y[p.level]! > 0.05)
    bars.push(box(a - 0.03, b + 0.03, p.y0 - 0.035, p.y0, mid, outer + out * 0.06));
  return bars;
}

/** Die Scheibe im Rahmen. */
function windowPane(p: WallPiece): HouseBox {
  const [a, b] = p.alongX ? [p.x0, p.x1] : [p.z0, p.z1];
  const { mid } = framePlane(p);
  return inWall(
    p.alongX,
    a + FRAME_W,
    b - FRAME_W,
    mid - 0.006,
    mid + 0.006,
    p.y0 + FRAME_W,
    p.y1 - FRAME_W,
  );
}

/** Das Türblatt als Quader: an der Angel in den Raum, 4 cm dick, 2,06 m hoch. */
function leafBox(leaf: DoorLeaf): { box: HouseBox; alongX: boolean } {
  const y0 = LEVEL_Y[leaf.level]! + 0.01;
  const y1 = y0 + DOOR_H - 0.04;
  const long = leaf.width - 0.06;
  // Ein wenig in die Öffnung hinein, damit es nicht in der Laibung steckt.
  const sx = leaf.x + leaf.ox * 0.05;
  const sz = leaf.z + leaf.oz * 0.05;
  if (leaf.dx !== 0) {
    const [x0, x1] = leaf.dx > 0 ? [sx, sx + long] : [sx - long, sx];
    return { box: { x0, x1, z0: sz - 0.02, z1: sz + 0.02, y0, y1 }, alongX: true };
  }
  const [z0, z1] = leaf.dz > 0 ? [sz, sz + long] : [sz - long, sz];
  return { box: { x0: sx - 0.02, x1: sx + 0.02, z0, z1, y0, y1 }, alongX: false };
}

/** Großformat 60 × 60 mit 4 mm Fuge: eine Fläche in einzelne Fliesen geteilt. */
const FLIESE = 0.6;
const JOINT = 0.004;

function tileGrid(area: HouseBox): Array<{ box: HouseBox; alongX: boolean }> {
  const alongX = area.x1 - area.x0 >= area.z1 - area.z0;
  const [a0, a1] = alongX ? [area.x0, area.x1] : [area.z0, area.z1];
  const out: Array<{ box: HouseBox; alongX: boolean }> = [];
  for (let a = a0; a < a1 - 0.01; a += FLIESE)
    for (let y = area.y0; y < area.y1 - 0.01; y += FLIESE) {
      const b = Math.min(a + FLIESE, a1) - JOINT;
      const top = Math.min(y + FLIESE, area.y1) - JOINT;
      const box: HouseBox = alongX
        ? { ...area, x0: a, x1: b, y0: y, y1: top }
        : { ...area, z0: a, z1: b, y0: y, y1: top };
      out.push({ box, alongX });
    }
  return out;
}

/** Eine schräge Platte auf dem Dach: von `x0` bis `x1` (Hausmeter), `z0..z1`. */
interface SlopeSlab {
  /** Die Ostseite (fällt nach Osten) oder die Westseite. */
  readonly east: boolean;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  /** Dicke, senkrecht gemessen. */
  readonly thick: number;
  /** Oberkante so weit über der Dachhaut (negativ: darunter). */
  readonly lift?: number;
}

/**
 * **Ein Würfel aus dem Regal als schräge Platte** — so lang wie die
 * Schräge, so dick wie verlangt, um die Neigung gedreht; seine Oberkante
 * liegt auf der Dachhaut (`roofTop` der Seite) plus `lift`.
 */
function slopeBox(template: Template, s: SlopeSlab): THREE.Object3D {
  const angle = Math.atan(PITCH);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const top = (x: number): number =>
    EAVE_Y + PITCH * (s.east ? INNER_W + OUTER_T - x : x + OUTER_T) + (s.lift ?? 0);
  const length = (s.x1 - s.x0) / cos;
  const thick = s.thick * cos;
  const xm = (s.x0 + s.x1) / 2;
  // Die Mitte liegt eine halbe Dicke unter der Oberkante, senkrecht zur Fläche.
  const nx = s.east ? sin : -sin;
  const cx = xm - (nx * thick) / 2;
  const cy = top(xm) - (cos * thick) / 2;
  const holder = new THREE.Group();
  const model = template.model.clone(true);
  model.position.sub(template.centre);
  holder.add(model);
  holder.scale.set(
    length / template.size.x,
    thick / template.size.y,
    (s.z1 - s.z0) / template.size.z,
  );
  holder.rotation.z = s.east ? -angle : angle;
  holder.position.set(HX + cx, cy, HZ + (s.z0 + s.z1) / 2);
  return holder;
}
