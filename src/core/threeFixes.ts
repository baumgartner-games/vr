import * as THREE from 'three';

/**
 * **Zwei Stellen, an denen three.js r185 je Bild unnötig rechnet** — beide
 * hier behoben, beide beim Laden (`main.ts`, vor dem ersten Material).
 *
 * Gefunden im Dezember 2026, als `render()` ohne Rastern profiliert wurde
 * (nachgestellte Brille, Haunting vor dem ersten Schrank): Ein gutes Zehntel
 * der JavaScript-Zeit darin war `getProgram` → `getParameters` →
 * `getProgramCacheKey`, also das Aussuchen eines Shaderprogramms, das sich
 * gar nicht geändert hatte.
 */

/**
 * **1. `BatchedMesh` sucht in jedem Bild sein Programm neu.**
 *
 * `WebGLRenderer.setProgram` vergleicht `object.colorTexture` mit dem, was
 * beim Übersetzen galt — aber `BatchedMesh` heißt das Feld `_colorsTexture`,
 * `colorTexture` gibt es nicht. `undefined !== null` ist wahr, also gilt jedes
 * Bündel ohne Farben in **jedem** Aufruf als geändert, und three rechnet die
 * ganzen Programmparameter samt Schlüssel neu. Gezählt: 18 solche
 * Neuberechnungen je Bild in Haunting, alle aus `modelBatch`. Der Name, den
 * der Renderer sucht, zeigt jetzt auf das echte Feld.
 */
if (!('colorTexture' in THREE.BatchedMesh.prototype)) {
  Object.defineProperty(THREE.BatchedMesh.prototype, 'colorTexture', {
    configurable: true,
    get(this: { _colorsTexture: THREE.DataTexture | null }): THREE.DataTexture | null {
      return this._colorsTexture;
    },
  });
}

/**
 * **2. Durchsichtig und doppelseitig in einem Durchgang** — für jedes Material.
 *
 * three.js zeichnet ein Material, das durchsichtig ist und beide Seiten zeigt
 * (`transparent` + `DoubleSide`), ab Werk **zweimal**: erst die Rückseite,
 * dann die Vorderseite. Und zwischen beiden setzt es `material.needsUpdate`,
 * also rechnet es für dieses Material in jedem Bild die Programmparameter neu
 * aus (`WebGLRenderer.renderObject` → `getParameters`, `getProgramCacheKey`).
 * Gezählt in Haunting (Dezember 2026, nachgestellte Brille): acht solche
 * Neuberechnungen je Bild, und `getParameters` samt `getProgram` waren rund
 * ein Zehntel der JavaScript-Zeit in `render()` — für einen Hologrammstrahl,
 * einen Rahmen mit 3 % Deckkraft und einen Stift in der Karte.
 *
 * Bei unseren durchsichtigen Flächen (Glas, Strahlen, Schleier, alle ohne
 * Tiefenschreiben oder fast unsichtbar) sieht man den Unterschied der
 * Reihenfolge von Vorder- und Rückseite nicht. Also ist `forceSinglePass` hier
 * **ab Werk an**: Die Eigenschaft wird auf dem Prototyp zur Rechnung, die
 * `true` sagt, solange ein Material nicht ausdrücklich `twoPass` bekommen hat.
 * Der Konstruktor von three schreibt `false` hinein — das wird überhört.
 *
 */
const twoPassed = new WeakSet<THREE.Material>();

Object.defineProperty(THREE.Material.prototype, 'forceSinglePass', {
  configurable: true,
  get(this: THREE.Material): boolean {
    return !twoPassed.has(this);
  },
  set(): void {
    // `false` aus dem Konstruktor oder aus `copy` gilt nicht; wer wirklich
    // zwei Durchgänge will, ruft `twoPass`.
  },
});

/** Dieses Material wieder in zwei Durchgängen zeichnen (Rückseite, dann Vorderseite). */
export function twoPass(material: THREE.Material): void {
  twoPassed.add(material);
}
