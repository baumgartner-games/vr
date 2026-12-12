import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LABEL_PX, labelHeight, paintLabel } from './shipArt';

/** Wo ein Schild hängt und wie groß es ist — in Metern, im Raum seines Elternteils. */
export interface AtlasSign {
  x: number;
  y: number;
  z: number;
  /** Um die Hochachse, 0 nach Süden. */
  yaw: number;
  /** Nach hinten gekippt (rad). */
  tilt: number;
  width: number;
  height: number;
}

/** Abstand zwischen zwei Feldern der Leinwand — gegen Farbe vom Nachbarn in kleinen Mip-Stufen. */
const GAP = 8;

/**
 * **Alle Schilder der Zentrale in einem Zeichenaufruf.**
 *
 * Jedes Schild war ein eigenes Netz mit eigener Leinwand: ein Aufruf je
 * Schild und Auge, zwölf Schilder, also gut zwanzig Aufrufe je Bild, sobald
 * man in der Zentrale steht (Dezember 2026, gezählt mit der nachgestellten
 * Brille). Hier teilen sie sich **eine** Leinwand — jedes Schild ein Feld
 * untereinander — und **ein** Netz, dessen Rechtecke auf ihr Feld zeigen.
 * Ändert sich ein Text, wird nur sein Feld neu gemalt (`paint`).
 */
export class SignAtlas {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  /** Das Feld jedes Schilds auf der Leinwand: obere Kante und Höhe in Bildpunkten. */
  private readonly slots: Array<{ top: number; height: number }> = [];

  constructor(signs: readonly AtlasSign[]) {
    let top = 0;
    for (const sign of signs) {
      const height = labelHeight(sign.width, sign.height);
      this.slots.push({ top, height });
      top += height + GAP;
    }
    this.canvas = document.createElement('canvas');
    this.canvas.width = LABEL_PX;
    this.canvas.height = Math.max(1, top - GAP);
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const H = this.canvas.height;
    const euler = new THREE.Euler();
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const planes = signs.map((sign, i) => {
      const plane = new THREE.PlaneGeometry(sign.width, sign.height);
      const { top: t, height: h } = this.slots[i]!;
      // Die Textur steht aufrecht (`flipY`): v = 1 ist die oberste Zeile.
      const v0 = 1 - (t + h) / H;
      const v1 = 1 - t / H;
      const uv = plane.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, v0 + uv.getY(k) * (v1 - v0));
      euler.set(-sign.tilt, sign.yaw, 0, 'YXZ');
      matrix.compose(position.set(sign.x, sign.y, sign.z), quaternion.setFromEuler(euler), one);
      plane.applyMatrix4(matrix);
      return plane;
    });
    const merged = planes.length > 0 ? mergeGeometries(planes, false) : new THREE.BufferGeometry();
    for (const plane of planes) plane.dispose();
    this.mesh = new THREE.Mesh(
      merged ?? new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }),
    );
    this.mesh.name = 'command-signs';
  }

  /** Ein Schild neu beschriften — das Feld neu malen, die Textur neu hochladen. */
  paint(index: number, text: string, colour: number): void {
    const slot = this.slots[index];
    if (!slot) return;
    paintLabel(this.ctx, 0, slot.top, LABEL_PX, slot.height, text, colour);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.texture.dispose();
    this.mesh.material.dispose();
  }
}
