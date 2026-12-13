/**
 * **Das Diorama** — aus dem, was der Mod schickt, eine kleine Welt aus
 * Pappe: der Boden als ein flaches Bild, alles, was im Spiel steht, als
 * senkrechte Aufsteller auf seinem Fußpunkt, die Figuren als Aufsteller, die
 * sich zum Betrachter drehen.
 *
 * Innerhalb der Gruppe `karte` ist eine Einheit **eine Kachel** (x nach
 * Osten, z nach Süden, y nach oben); wie groß eine Kachel in Metern ist,
 * entscheidet der Maßstab der Gruppe (`main.ts`: Modelltisch oder Kopfhöhe).
 *
 * Zeichenaufrufe: Boden 1, Aufsteller 1 (alle in einem Netz), je Figur 1.
 */
import * as THREE from 'three';
import type { Karte, Zustand } from './protokoll';

/** Ein Bild aus einer Antwort als Textur; Pixel bleiben Pixel. */
async function bildTextur(blob: Blob, mipmaps: boolean): Promise<THREE.Texture> {
  // ImageBitmap kennt `flipY` beim Hochladen nicht — also hier spiegeln.
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  // Der Boden darf von weitem weich werden (sonst flimmert er auf dem
  // Modelltisch); im Atlas lägen die Nachbarn in den kleinen Stufen
  // ineinander, also dort keine.
  texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  texture.generateMipmaps = mipmaps;
  texture.anisotropy = mipmaps ? 4 : 1;
  texture.needsUpdate = true;
  return texture;
}

export class Diorama {
  /** Alles in Kacheln; Maßstab und Lage setzt `main.ts`. */
  readonly karte = new THREE.Group();
  /** Die Ebenen, an denen der Modelltisch endet (`material.clippingPlanes`). */
  readonly schnitt: THREE.Plane[] = [];

  private boden: THREE.Mesh | null = null;
  private aufsteller: THREE.Mesh | null = null;
  private readonly figuren: THREE.Mesh[] = [];
  private readonly figurenTextur = new THREE.Texture();
  private readonly figurenMaterial: THREE.MeshBasicMaterial;
  private readonly materialien = new Set<THREE.MeshBasicMaterial>();
  private ladend = false;
  private figurenLaden = false;
  /** Version der geladenen Karte. */
  version = -1;
  aktuell: Karte | null = null;
  /** Die eigene Figur verstecken (Kopfhöhe: man ist sie ja). */
  ichVerstecken = false;

  constructor(private readonly basis: string) {
    this.figurenTextur.flipY = false;
    this.figurenTextur.colorSpace = THREE.SRGBColorSpace;
    this.figurenTextur.magFilter = THREE.NearestFilter;
    this.figurenTextur.minFilter = THREE.NearestFilter;
    this.figurenTextur.generateMipmaps = false;
    this.figurenMaterial = this.material(this.figurenTextur);
  }

  private material(map: THREE.Texture): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({
      map,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      clippingPlanes: this.schnitt,
    });
    this.materialien.add(m);
    return m;
  }

  /** Tageslicht als Farbe auf allem: 1 = Tag, kleiner = blauer und dunkler. */
  setLicht(f: number): void {
    // In sRGB, damit 0,4 auch wie 40 % aussieht (linear wären es zwei Drittel).
    const color = new THREE.Color().setRGB(
      f,
      f * (0.9 + 0.1 * f),
      Math.min(1, f * 1.25),
      THREE.SRGBColorSpace,
    );
    for (const m of this.materialien) m.color.copy(color);
  }

  /** Neue Karte holen, wenn der Zustand eine neuere Version meldet. */
  async aktualisiere(version: number): Promise<void> {
    if (this.ladend || version === this.version) return;
    this.ladend = true;
    try {
      const karte = (await (await fetch(`${this.basis}/karte.json?v=${version}`)).json()) as Karte;
      if (!karte.boden.url || !karte.atlas.url) return;
      const [boden, atlas] = await Promise.all([
        fetch(this.basis + karte.boden.url).then((r) => r.blob()),
        fetch(this.basis + karte.atlas.url).then((r) => r.blob()),
      ]);
      const bodenTextur = await bildTextur(boden, true);
      const atlasTextur = await bildTextur(atlas, false);
      this.baueBoden(karte, bodenTextur);
      this.baueAufsteller(karte, atlasTextur);
      this.aktuell = karte;
      this.version = karte.v;
    } finally {
      this.ladend = false;
    }
  }

  private ersetze(alt: THREE.Mesh | null, neu: THREE.Mesh): void {
    if (alt) {
      this.karte.remove(alt);
      alt.geometry.dispose();
      const m = alt.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
      this.materialien.delete(m);
    }
    this.karte.add(neu);
  }

  private baueBoden(karte: Karte, textur: THREE.Texture): void {
    const geo = new THREE.PlaneGeometry(karte.breite, karte.hoehe);
    geo.rotateX(-Math.PI / 2);
    geo.translate(karte.breite / 2, 0, karte.hoehe / 2);
    const m = this.material(textur);
    m.alphaTest = 0;
    m.side = THREE.FrontSide;
    const mesh = new THREE.Mesh(geo, m);
    mesh.renderOrder = -1;
    this.ersetze(this.boden, mesh);
    this.boden = mesh;
  }

  /**
   * Alle Aufsteller in **einem** Netz: je einer ein senkrechtes Viereck auf
   * seinem Fußpunkt, nach Süden gewandt — so, wie das Spiel sie von vorn
   * zeigt. Was im Bild unter dem Fußpunkt liegt (Schatten), steckt im Boden.
   */
  private baueAufsteller(karte: Karte, textur: THREE.Texture): void {
    const n = karte.aufsteller.length;
    const pos = new Float32Array(n * 4 * 3);
    const uv = new Float32Array(n * 4 * 2);
    const index = new Uint32Array(n * 6);
    const aw = karte.atlas.w;
    const ah = karte.atlas.h;
    karte.aufsteller.forEach(([fx, fy, u, v, w, h, ax, ay, tiefe], i) => {
      const links = fx - ax / 16;
      const rechts = links + w / 16;
      const oben = ay / 16;
      const unten = oben - h / 16;
      // Ein Hauch nach vorn je Zeile, damit sich Nachbarn auf derselben
      // Linie nicht um dieselbe Tiefe streiten.
      const z = (tiefe ?? fy) + (i % 7) * 0.0004;
      pos.set([links, unten, z, rechts, unten, z, rechts, oben, z, links, oben, z], i * 12);
      const u0 = u / aw;
      const u1 = (u + w) / aw;
      const v0 = 1 - (v + h) / ah;
      const v1 = 1 - v / ah;
      uv.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
      const b = i * 4;
      index.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.material(textur));
    this.ersetze(this.aufsteller, mesh);
    this.aufsteller = mesh;
  }

  /** Neuer Figuren-Atlas und neue Lagen — jedes Bild, das der Mod schickt. */
  async figurenSetzen(kopf: Zustand, png: Blob): Promise<void> {
    if (this.figurenLaden) return; // die Brille kommt nicht nach: dieses Bild auslassen
    this.figurenLaden = true;
    try {
      const bitmap = await createImageBitmap(png, { imageOrientation: 'flipY' });
      const alt = this.figurenTextur.image as ImageBitmap | null;
      this.figurenTextur.image = bitmap;
      this.figurenTextur.needsUpdate = true;
      alt?.close?.();
    } finally {
      this.figurenLaden = false;
    }
    const { w, h, ax, ay, spalten } = kopf.zelle;
    const atlasW = w * spalten;
    const atlasH = h * 4;
    while (this.figuren.length < kopf.figuren.length) {
      const geo = new THREE.PlaneGeometry(w / 16, h / 16);
      // Den Fußpunkt der Zelle auf den Ursprung legen.
      geo.translate(w / 32 - ax / 16, ay / 16 - h / 32, 0);
      const mesh = new THREE.Mesh(geo, this.figurenMaterial);
      this.figuren.push(mesh);
      this.karte.add(mesh);
    }
    this.figuren.forEach((mesh, i) => {
      const f = kopf.figuren[i];
      mesh.visible = !!f && !(f.ich && this.ichVerstecken);
      if (!f) return;
      mesh.position.set(f.x, 0, f.y + 0.01);
      const col = f.z % spalten;
      const row = Math.floor(f.z / spalten);
      const uvs = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      const u0 = (col * w) / atlasW;
      const u1 = ((col + 1) * w) / atlasW;
      const v1 = 1 - (row * h) / atlasH;
      const v0 = 1 - ((row + 1) * h) / atlasH;
      // PlaneGeometry: (0,1) (1,1) (0,0) (1,0)
      uvs.setXY(0, u0, v1);
      uvs.setXY(1, u1, v1);
      uvs.setXY(2, u0, v0);
      uvs.setXY(3, u1, v0);
      uvs.needsUpdate = true;
    });
  }

  /** Figuren drehen sich um die Hochachse zum Betrachter (Position in Welt-Koordinaten). */
  dreheFiguren(betrachter: THREE.Vector3): void {
    const lokal = this.karte.worldToLocal(betrachter.clone());
    for (const mesh of this.figuren) {
      if (!mesh.visible) continue;
      mesh.rotation.y = Math.atan2(lokal.x - mesh.position.x, lokal.z - mesh.position.z);
    }
  }
}
