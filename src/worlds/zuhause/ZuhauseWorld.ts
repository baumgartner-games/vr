import * as THREE from 'three';
import { kaykitModel, kaykitModelNow } from '../../core/kaykitModel';
import type { ElementSpot } from '../elements/elementPlace';
import type { GridPlan } from '../grid/gridPlan';
import type { PlanSolid } from '../grid/solids';
import { HausbauWorld } from '../house/HausbauWorld';
import type { PlateTile } from '../shared/plateField';
import {
  HOUSE,
  ZUHAUSE_LEVELS,
  ZUHAUSE_SPOTS,
  onZuhauseGround,
  zuhauseFloor,
  zuhausePlan,
  zuhauseSpawn,
  zuhauseWalls,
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

/**
 * **Unser Haus** — die Doppelhaushälfte des Besitzers nach Grundriss
 * (`zuhausePlan.ts`, Maße und Annahmen in `docs/agents/zuhause.md`).
 *
 * Erbt vom Hausbau, und damit kommt alles mit, was ein Haus braucht: Wände aus
 * dem Regal auf den Fugen, Tapete je Wandseite (hier Klinker an der Fassade),
 * Böden je Kachel, die Treppe mit ihrem Loch, und von oben schneidet die
 * Kamera auf, sobald man drinnen steht. Tapeten-, Boden- und Treppenkisten
 * stehen hier nicht; der Katalog hat sie trotzdem.
 *
 * Anders als im Hausbau bleibt aus den Augen und in der Brille die Decke über
 * dem Kopf (`cutsFromEyes`): Hier geht man durch ein fertiges Haus.
 */
export class ZuhauseWorld extends HausbauWorld {
  /** Das Grün der Wiese, einmal gebaut. */
  private lawn: THREE.Material | null = null;
  /** Die Farbe der Decken, einmal gebaut. */
  private ceilingPaint: THREE.Material | null = null;
  /** Das Dach, solange die Welt steht. */
  private roofModel: THREE.Group | null = null;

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
    return 'Unser Haus · Erdgeschoss, gewendelte Treppe, oben Bad und drei Zimmer';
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

  /**
   * **Wiese** wo keine Platte liegt — wie in der Stadt. Der Boden des
   * Dachbodens ist von unten die Decke des Obergeschosses und sieht aus wie
   * die Decke darunter (`zuhausePlan.CEILING_RECTS`).
   */
  protected override solidMaterial(solid: PlanSolid): THREE.Material {
    const ceiling = solid.kind === 'floor' ? solid.y > ZUHAUSE_LEVELS[1]! : solid.kind === 'wall';
    if (ceiling) return this.ceilingMaterial();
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
   * **Das Haus**: die Wände beider Geschosse aus dem Regal, an der Fassade
   * mit Klinker (`paperWall`), darüber das Dach.
   */
  protected override buildHouse(): void {
    for (const wall of zuhauseWalls()) {
      const placed = this.placeModel(
        wall.path,
        new THREE.Vector3(wall.x, wall.y, wall.z),
        wall.yaw,
      );
      const side = wall.outside;
      if (!side) {
        void placed;
        continue;
      }
      void placed.then((body) => {
        if (!body) return;
        this.paperWall(body, side === 'front' ? 'brick' : null, side === 'back' ? 'brick' : null);
      });
    }
    void this.buildRoof();
  }

  /**
   * **Das Satteldach** — First von Nord nach Süd über der Mitte, Traufen im
   * Westen (Garten) und Osten (Straße). Zwei Keile aus dem Regal
   * (`Primitive_Slope`), je einer für eine Dachseite, gestreckt auf das Haus;
   * ihre Stirnseiten sind die Giebel. Kein Körper in der Physik — hinauf
   * kommt niemand —, aber die Marke der obersten Etage, damit es von oben mit
   * ihr verschwindet, sobald man im Haus steht (`core/cutaway.ts`).
   */
  private async buildRoof(): Promise<void> {
    const model = kaykitModelNow(ROOF_MODEL) ?? (await kaykitModel(ROOF_MODEL));
    if (!model || !this.context) return;
    const roof = new THREE.Group();
    roof.name = 'zuhause-dach';
    roof.userData.level = ZUHAUSE_LEVELS.length - 1;
    const eaves = ZUHAUSE_LEVELS[ZUHAUSE_LEVELS.length - 1]!;
    const half = HOUSE.w / 2 + ROOF_OVERHANG;
    const width = HOUSE.d + 2 * ROOF_OVERHANG;
    const ridgeX = HOUSE.x + HOUSE.w / 2;
    const material = new THREE.MeshStandardMaterial({ color: ROOF_COLOR, roughness: 0.85 });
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
        HOUSE.z + HOUSE.d / 2,
      );
      roof.add(piece);
    }
    this.root.add(roof);
    this.roofModel = roof;
  }

  override dispose(ctx: Parameters<HausbauWorld['dispose']>[0]): void {
    this.roofModel?.removeFromParent();
    this.roofModel = null;
    super.dispose(ctx);
  }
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
