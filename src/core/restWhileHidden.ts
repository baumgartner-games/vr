import * as THREE from 'three';

// Nur zum Weiterreichen, aufgerufen wird sie nie lose.
// eslint-disable-next-line @typescript-eslint/unbound-method
const prototypeUpdate = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * **Eine ausgeblendete Gruppe rechnet ihre Matrizen nicht.** three.js steigt
 * vor jedem Bild in jeden Knoten hinab, sichtbar oder nicht, und unter dem
 * Spieler-Rig, das sich jedes Bild bewegt und damit alles darunter neu rechnen
 * lässt (`force`), hängen ganze Bäume, die in der Brille nie zu sehen sind:
 * die Werkzeuge der Bildschirm-Ansicht an der Kamera, Kopf und Rumpf des
 * Kochs unter einer anderen Figur. Gezählt waren das in Haunting über 500
 * Matrizen je Bild, auf der Quest gut 0,1 ms für nichts.
 *
 * Solange `visible` aus ist, bleibt der Lauf hier stehen und merkt sich
 * `matrixWorldNeedsUpdate`; beim ersten Bild, in dem die Gruppe wieder zu
 * sehen ist, rechnet sie sich und alles darunter einmal ganz neu. Dasselbe
 * wie `skipHiddenMatrices` in der Station (`haunting/showRoom.ts`), nur für
 * eine einzelne Gruppe, deren Eltern ihren eigenen Lauf behalten (die Kamera).
 *
 * Was das heißt: **Die Weltmatrix in einer ausgeblendeten Gruppe steht
 * still.** Wer sie trotzdem braucht, fragt `getWorldPosition` und Verwandte —
 * die rechnen ihre Kette selbst nach.
 */
export function restWhileHidden(group: THREE.Object3D): void {
  group.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean): void {
    if (!this.visible) {
      this.matrixWorldNeedsUpdate = true;
      return;
    }
    prototypeUpdate.call(this, force);
  };
}
