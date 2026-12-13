import * as THREE from 'three';
import { sameLook } from './mergeByLook';

/**
 * **Ein Modell aus dem Regal umfärben** — gewünscht für _Unser Haus_
 * (Dezember 2026): _„Ja die optik beim haus anpassen sodass es gut aussieht wie
 * bei den referenz bildern."_ Umfärben ist dabei ausdrücklich erlaubt: Die
 * Küchenfronten werden weiß, die Arbeitsplatte Eiche, der Boden heller.
 *
 * Das Modell bleibt, wie es ist; nur sein Material wird ersetzt. Die
 * Modelle des Regals färben über einen kleinen Atlas (Farbverläufe je Fläche).
 * Statt eines flachen Farbtons wird die **Helligkeit** des Atlas auf die neue
 * Farbe gelegt (`contrast`, gemessen am Mittel des Bilds): Griffe, Fugen und
 * Kanten, die vorher dunkler waren, bleiben dunkler — die Kassette einer Tür
 * bleibt zu sehen, die Maserung der Diele auch.
 *
 * Gemerkt wird je Aussehen (`sameLook`) und Farbe: Zwei Schränke derselben
 * Farbe teilen ein Material und lassen sich darum bündeln (`mergeByLook`,
 * `FurnishedWorld.decorBatch`) — kein Zeichenaufruf mehr als vorher.
 */

/** Wie eine Fläche glänzt. */
export type Finish = 'matt' | 'satin' | 'gloss' | 'metal' | 'glass' | 'mirror';

const ROUGH: Record<Finish, number> = {
  matt: 0.92,
  satin: 0.6,
  gloss: 0.3,
  metal: 0.4,
  glass: 0.05,
  mirror: 0.15,
};

const materials = new Map<string, THREE.Material>();
const textures = new Map<string, THREE.Texture>();

/** Ein Bild nicht größer als nötig umrechnen — die Atlanten sind klein. */
const MAX_SIDE = 256;

/**
 * **Ein Bild in einer Farbe** — die Helligkeit jedes Bildpunkts gegen das
 * Mittel des Bilds, mit `contrast` gewichtet, mal der Farbe. `null`, wenn sich das Bild
 * nicht lesen lässt (dann bleibt es beim glatten Farbton).
 */
function recolorTexture(
  texture: THREE.Texture,
  color: THREE.Color,
  contrast: number,
): THREE.Texture | null {
  const key = `${texture.uuid}|${color.getHexString()}|${contrast}`;
  const known = textures.get(key);
  if (known) return known;
  const image = texture.image as (CanvasImageSource & { width?: number; height?: number }) | null;
  if (!image?.width || !image.height || typeof document === 'undefined') return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    const data = pixels.data;
    // Die Zielfarbe in sRGB-Bytes wie das Bild (`color.r` wäre linear).
    const hex = color.getHex();
    const r = (hex >> 16) & 255,
      g = (hex >> 8) & 255,
      b = hex & 255;
    const lumAt = (i: number): number =>
      (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) / 255;
    // Um das Mittel des Bilds: Ein dunkles Holz wird so nicht dunkler als die Farbe.
    let mean = 0;
    for (let i = 0; i < data.length; i += 4) mean += lumAt(i);
    mean = Math.max(0.08, mean / (data.length / 4));
    for (let i = 0; i < data.length; i += 4) {
      const f = Math.max(0.3, 1 + contrast * (lumAt(i) / mean - 1));
      data[i] = Math.min(255, r * f);
      data[i + 1] = Math.min(255, g * f);
      data[i + 2] = Math.min(255, b * f);
    }
    ctx.putImageData(pixels, 0, 0);
  } catch {
    return null;
  }
  const out = new THREE.CanvasTexture(canvas);
  out.colorSpace = THREE.SRGBColorSpace;
  out.flipY = texture.flipY;
  out.wrapS = texture.wrapS;
  out.wrapT = texture.wrapT;
  out.offset.copy(texture.offset);
  out.repeat.copy(texture.repeat);
  out.rotation = texture.rotation;
  out.magFilter = texture.magFilter;
  out.minFilter = texture.minFilter;
  textures.set(key, out);
  return out;
}

/**
 * **Das Material in der neuen Farbe** — aus dem alten (für seinen Atlas)
 * oder ohne (`null`: glatt). Gemerkt, also geteilt: nie freigeben.
 *
 * @param contrast wie viel von der alten Helligkeit bleibt — 0 glatt, 0,35
 *   ab Werk, 0,6 für Holz mit deutlicher Maserung
 * @param glow ein Hauch Eigenleuchten (0–1) für Flächen, die nur von innen
 *   gesehen werden und kein Sonnenlicht bekommen — statt einer Lampe
 */
export function tintedMaterial(
  base: THREE.Material | null,
  color: number,
  finish: Finish = 'satin',
  contrast = 0.35,
  glow = 0,
): THREE.Material {
  const key = `${base ? sameLook(base) : '-'}|${color}|${finish}|${contrast}|${glow}`;
  const known = materials.get(key);
  if (known) return known;
  const tint = new THREE.Color(color);
  let made: THREE.Material;
  if (finish === 'glass') {
    made = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: ROUGH.glass,
      metalness: 0.1,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
  } else {
    const map = (base as THREE.MeshStandardMaterial | null)?.map ?? null;
    const recolored = map && contrast > 0 ? recolorTexture(map, tint, contrast) : null;
    const standard = new THREE.MeshStandardMaterial({
      color: recolored ? 0xffffff : tint,
      map: recolored,
      roughness: ROUGH[finish],
      metalness: finish === 'metal' ? 0.55 : finish === 'mirror' ? 0.3 : 0,
    });
    if (finish === 'mirror' || glow > 0) {
      standard.emissive.copy(tint);
      standard.emissiveIntensity = finish === 'mirror' ? Math.max(glow, 0.35) : glow;
      if (recolored) standard.emissiveMap = recolored;
    }
    made = standard;
  }
  made.name = `tint-${tint.getHexString()}-${finish}`;
  materials.set(key, made);
  return made;
}

/** **Ein ganzes Modell umfärben** — jedes Netz bekommt sein Material in der Farbe. */
export function tintModel(
  root: THREE.Object3D,
  color: number,
  finish: Finish = 'satin',
  contrast = 0.35,
  glow = 0,
): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    mesh.material = tintedMaterial(mesh.material, color, finish, contrast, glow);
  });
}
