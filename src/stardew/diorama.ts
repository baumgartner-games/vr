/**
 * **Das Diorama** — aus dem, was der Mod schickt, eine kleine Welt aus
 * Pappe: je Ort der Boden als ein flaches Bild, alles, was im Spiel steht,
 * als senkrechte Aufsteller auf seinem Fußpunkt, die Figuren als Aufsteller,
 * die sich zum Betrachter drehen. Neben dem Ort der Figur liegen die
 * Außenorte rings herum (Bushaltestelle, Wald, Stadt …), lückenlos an ihren
 * Rändern angesetzt, wie der Mod sie über die Warps gelegt hat.
 *
 * Innerhalb der Gruppe `karte` ist eine Einheit **eine Kachel** (x nach
 * Osten, z nach Süden, y nach oben), und jeder Ort hängt an seiner Ecke in
 * **Seitenkoordinaten**: Die bleiben stehen, wenn die Figur den Ort wechselt
 * (`verschiebung`), damit nichts springt. Wie groß eine Kachel in Metern
 * ist, entscheidet der Maßstab der Gruppe (`main.ts`).
 *
 * Zeichenaufrufe: je Ort Boden 1 + Aufsteller 1, je Figur 1.
 */
import * as THREE from 'three';
import {
  verschiebung,
  type Fern,
  type Figur,
  type Karte,
  type Ort,
  type OrtLage,
  type Rahmen,
  type Zelle,
} from './protokoll';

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

/** Bytes auf der Grafikkarte (RGBA, Mipmaps ein Drittel dazu). */
function texturBytes(t: THREE.Texture): number {
  const img = t.image as { width: number; height: number } | null;
  if (!img) return 0;
  return img.width * img.height * 4 * (t.generateMipmaps ? 4 / 3 : 1);
}

/** Ein Ort in der Landschaft: seine Gruppe (an seiner Ecke) und seine zwei Netze. */
interface OrtNetz {
  name: string;
  /** Version der geladenen Bilder, -1 = noch keine. */
  v: number;
  /** Linke obere Ecke in Seitenkoordinaten (Kacheln). */
  x: number;
  y: number;
  breite: number;
  hoehe: number;
  rahmen: Rahmen;
  /** Rang in der Lage (0 = Ort der Figur); wo zwei Böden übereinanderliegen, liegt der niedrigere oben. */
  stufe: number;
  gruppe: THREE.Group;
  boden: THREE.Mesh | null;
  aufsteller: THREE.Mesh | null;
  laedt: boolean;
}

/** Ein Satz Figuren aus einem Atlas: die des eigenen Orts oder die der Nachbarn. */
class FigurenSatz {
  readonly netze: THREE.Mesh[] = [];
  readonly textur = new THREE.Texture();
  readonly material: THREE.MeshBasicMaterial;
  private laden = false;

  constructor(
    private readonly karte: THREE.Group,
    material: (map: THREE.Texture) => THREE.MeshBasicMaterial,
  ) {
    this.textur.flipY = false;
    this.textur.colorSpace = THREE.SRGBColorSpace;
    this.textur.magFilter = THREE.NearestFilter;
    this.textur.minFilter = THREE.NearestFilter;
    this.textur.generateMipmaps = false;
    this.material = material(this.textur);
  }

  /**
   * Neuer Atlas und neue Lagen. `lage(o)`: die Ecke des Orts `o` in
   * Seitenkoordinaten, oder `null`, wenn die Seite ihn (noch) nicht zeigt.
   */
  async setze(
    zelle: Zelle,
    figuren: Figur[],
    png: Blob,
    lage: (o: string) => { x: number; y: number } | null,
    verstecke: (f: Figur) => boolean,
  ): Promise<void> {
    if (this.laden) return; // die Brille kommt nicht nach: dieses Bild auslassen
    this.laden = true;
    try {
      const bitmap = await createImageBitmap(png, { imageOrientation: 'flipY' });
      const alt = this.textur.image as ImageBitmap | null;
      this.textur.image = bitmap;
      this.textur.needsUpdate = true;
      alt?.close?.();
    } finally {
      this.laden = false;
    }
    const { w, h, ax, ay, spalten } = zelle;
    const zeilen = zelle.zeilen ?? 4;
    const atlasW = w * spalten;
    const atlasH = h * zeilen;
    while (this.netze.length < figuren.length) {
      const geo = new THREE.PlaneGeometry(w / 16, h / 16);
      // Den Fußpunkt der Zelle auf den Ursprung legen.
      geo.translate(w / 32 - ax / 16, ay / 16 - h / 32, 0);
      const mesh = new THREE.Mesh(geo, this.material);
      this.netze.push(mesh);
      this.karte.add(mesh);
    }
    this.netze.forEach((mesh, i) => {
      const f = figuren[i];
      const ecke = f ? lage(f.o) : null;
      mesh.visible = !!f && !!ecke && !verstecke(f);
      if (!f || !ecke) return;
      mesh.position.set(ecke.x + f.x, 0, ecke.y + f.y + 0.01);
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

  verstecken(): void {
    for (const m of this.netze) m.visible = false;
  }

  dreheZu(lokal: THREE.Vector3): void {
    for (const mesh of this.netze) {
      if (!mesh.visible) continue;
      mesh.rotation.y = Math.atan2(lokal.x - mesh.position.x, lokal.z - mesh.position.z);
    }
  }
}

export class Diorama {
  /** Alles in Kacheln (Seitenkoordinaten); Maßstab und Lage setzt `main.ts`. */
  readonly karte = new THREE.Group();
  /** Die Ebenen, an denen der Modelltisch endet (`material.clippingPlanes`). */
  readonly schnitt: THREE.Plane[] = [];

  private readonly orte = new Map<string, OrtNetz>();
  private readonly nah: FigurenSatz;
  private readonly fern: FigurenSatz;
  private readonly materialien = new Set<THREE.MeshBasicMaterial>();
  private ladend = false;
  /** Version der geladenen Lage. */
  version = -1;
  /** Die zuletzt geladene Lage (Ort der Figur, alle Orte). */
  aktuell: Karte | null = null;
  /** Die eigene Figur verstecken (Kopfhöhe: man ist sie ja). */
  ichVerstecken = false;

  constructor(private readonly basis: string) {
    const mat = (map: THREE.Texture) => this.material(map);
    this.nah = new FigurenSatz(this.karte, mat);
    this.fern = new FigurenSatz(this.karte, mat);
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

  /** Ecke eines gezeigten Orts in Seitenkoordinaten (Kacheln), sonst `null`. */
  lage(name: string): { x: number; y: number } | null {
    const o = this.orte.get(name);
    return o ? { x: o.x, y: o.y } : null;
  }

  /** Was die Landschaft bedeckt (Seitenkoordinaten, Kacheln) — nur Orte, die schon Bilder haben. */
  umriss(): THREE.Box2 {
    const box = new THREE.Box2();
    for (const o of this.orte.values()) {
      if (o.v < 0) continue;
      const [rx, ry, rw, rh] = o.rahmen;
      box.expandByPoint(new THREE.Vector2(o.x + rx, o.y + ry));
      box.expandByPoint(new THREE.Vector2(o.x + rx + rw, o.y + ry + rh));
    }
    return box;
  }

  /** Zum Messen: Orte, Netze, Texturspeicher. */
  statistik(): { orte: number; geladen: number; aufsteller: number; texturMB: number } {
    let bytes = texturBytes(this.nah.textur) + texturBytes(this.fern.textur);
    let aufsteller = 0;
    let geladen = 0;
    for (const o of this.orte.values()) {
      if (o.v >= 0) geladen++;
      for (const m of [o.boden, o.aufsteller]) {
        const map = (m?.material as THREE.MeshBasicMaterial | undefined)?.map;
        if (map) bytes += texturBytes(map);
      }
      aufsteller += (o.aufsteller?.geometry.index?.count ?? 0) / 6;
    }
    return { orte: this.orte.size, geladen, aufsteller, texturMB: Math.round(bytes / 1e5) / 10 };
  }

  /** Neue Lage holen, wenn der Zustand eine neuere Version meldet; dann die Orte, deren Bilder neu sind. */
  async aktualisiere(version: number): Promise<void> {
    if (this.ladend || version === this.version) return;
    this.ladend = true;
    try {
      const karte = (await (await fetch(`${this.basis}/karte.json?v=${version}`)).json()) as Karte;
      if (!karte.orte?.length) return;
      this.lege(karte.orte);
      this.aktuell = karte;
      this.version = karte.v;
      // Die Orte nacheinander laden (der eigene zuerst): ein Ort, ein Bild
      // nach dem anderen hoch, statt alle auf einmal in einem Bild der Brille.
      for (const lage of karte.orte) {
        const netz = this.orte.get(lage.name);
        if (netz && lage.url && lage.v !== netz.v) await this.ladeOrt(netz, lage);
      }
    } finally {
      this.ladend = false;
    }
  }

  /** Die Orte an ihre Ecken legen (so, dass die bekannten stehen bleiben); was fehlt, weg. */
  private lege(neu: OrtLage[]): void {
    const bekannt = new Map<string, { x: number; y: number }>();
    for (const o of this.orte.values()) bekannt.set(o.name, { x: o.x, y: o.y });
    const d = verschiebung(neu, bekannt);
    const namen = new Set(neu.map((o) => o.name));
    for (const [name, o] of this.orte) {
      if (namen.has(name)) continue;
      this.entferne(o);
      this.orte.delete(name);
    }
    neu.forEach((lage, stufe) => {
      let o = this.orte.get(lage.name);
      if (!o) {
        o = {
          name: lage.name,
          v: -1,
          x: 0,
          y: 0,
          breite: lage.breite,
          hoehe: lage.hoehe,
          rahmen: lage.rahmen,
          stufe,
          gruppe: new THREE.Group(),
          boden: null,
          aufsteller: null,
          laedt: false,
        };
        o.gruppe.name = lage.name;
        this.karte.add(o.gruppe);
        this.orte.set(lage.name, o);
      }
      o.x = lage.ox + d.x;
      o.y = lage.oy + d.y;
      o.stufe = stufe;
      o.rahmen = lage.rahmen;
      o.gruppe.position.set(o.x, 0, o.y);
      o.boden?.position.setY(-stufe * 0.002);
    });
  }

  private async ladeOrt(netz: OrtNetz, lage: OrtLage): Promise<void> {
    if (netz.laedt) return;
    netz.laedt = true;
    try {
      const antwort = await fetch(this.basis + lage.url);
      // Inzwischen durch eine neuere Version ersetzt: die kommt mit der nächsten Lage.
      if (!antwort.ok) return;
      const ort = (await antwort.json()) as Ort;
      const [boden, atlas] = await Promise.all([
        fetch(this.basis + ort.boden.url).then((r) => r.blob()),
        fetch(this.basis + ort.atlas.url).then((r) => r.blob()),
      ]);
      const bodenTextur = await bildTextur(boden, true);
      const atlasTextur = await bildTextur(atlas, false);
      if (this.orte.get(netz.name) !== netz) {
        bodenTextur.dispose();
        atlasTextur.dispose();
        return; // inzwischen aus der Landschaft gefallen
      }
      netz.boden = this.ersetze(netz, netz.boden, this.baueBoden(ort, bodenTextur));
      netz.boden.position.y = -netz.stufe * 0.002;
      netz.aufsteller = this.ersetze(netz, netz.aufsteller, this.baueAufsteller(ort, atlasTextur));
      netz.breite = ort.breite;
      netz.hoehe = ort.hoehe;
      netz.v = lage.v;
    } catch (e) {
      console.warn('Ort lädt nicht', lage.name, e);
    } finally {
      netz.laedt = false;
    }
  }

  private weg(mesh: THREE.Mesh | null): void {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    const m = mesh.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.dispose();
    this.materialien.delete(m);
  }

  private entferne(o: OrtNetz): void {
    this.weg(o.boden);
    this.weg(o.aufsteller);
    o.gruppe.removeFromParent();
  }

  private ersetze(o: OrtNetz, alt: THREE.Mesh | null, neu: THREE.Mesh): THREE.Mesh {
    this.weg(alt);
    o.gruppe.add(neu);
    // Das Licht des Augenblicks gleich mitnehmen.
    const irgendeins = this.materialien.values().next().value;
    if (irgendeins) (neu.material as THREE.MeshBasicMaterial).color.copy(irgendeins.color);
    return neu;
  }

  /** Der Boden: ein Viereck über den Rahmen des Orts, das Bild entsprechend zugeschnitten. */
  private baueBoden(ort: Ort, textur: THREE.Texture): THREE.Mesh {
    const [rx, ry, rw, rh] = ort.rahmen ?? [0, 0, ort.breite, ort.hoehe];
    const geo = new THREE.PlaneGeometry(rw, rh);
    geo.rotateX(-Math.PI / 2);
    geo.translate(rx + rw / 2, 0, ry + rh / 2);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / ort.breite, 1 - pos.getZ(i) / ort.hoehe);
    }
    const m = this.material(textur);
    // Leerer Kartenrand ist durchsichtig: Dort liegt der Nachbar darunter.
    m.alphaTest = 0.5;
    m.side = THREE.FrontSide;
    const mesh = new THREE.Mesh(geo, m);
    mesh.renderOrder = -1;
    return mesh;
  }

  /**
   * Alle Aufsteller eines Orts in **einem** Netz: je einer ein senkrechtes
   * Viereck auf seinem Fußpunkt, nach Süden gewandt — so, wie das Spiel sie
   * von vorn zeigt. Was im Bild unter dem Fußpunkt liegt (Schatten), steckt
   * im Boden.
   */
  private baueAufsteller(ort: Ort, textur: THREE.Texture): THREE.Mesh {
    const n = ort.aufsteller.length;
    const pos = new Float32Array(n * 4 * 3);
    const uv = new Float32Array(n * 4 * 2);
    const index = new Uint32Array(n * 6);
    const aw = ort.atlas.w;
    const ah = ort.atlas.h;
    const px = ort.atlas.pxProKachel || 16;
    ort.aufsteller.forEach(([fx, fy, u, v, w, h, ax, ay, tiefe], i) => {
      const links = fx - ax / px;
      const rechts = links + w / px;
      const oben = ay / px;
      const unten = oben - h / px;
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
    return new THREE.Mesh(geo, this.material(textur));
  }

  /** Die Figuren des eigenen Orts — jedes Bild, das der Mod schickt (20/s). */
  async figurenSetzen(kopf: { zelle: Zelle; figuren: Figur[] }, png: Blob): Promise<void> {
    await this.nah.setze(
      kopf.zelle,
      kopf.figuren,
      png,
      (o) => this.lage(o),
      (f) => !!f.ich && this.ichVerstecken,
    );
  }

  /** Die Figuren der Nachbarorte (5/s). */
  async fernSetzen(kopf: Fern, png: Blob): Promise<void> {
    await this.fern.setze(
      kopf.zelle,
      kopf.figuren,
      png,
      (o) => (o === this.aktuell?.ort ? null : this.lage(o)),
      () => false,
    );
  }

  /** Figuren drehen sich um die Hochachse zum Betrachter (Position in Welt-Koordinaten). */
  dreheFiguren(betrachter: THREE.Vector3): void {
    const lokal = this.karte.worldToLocal(betrachter.clone());
    this.nah.dreheZu(lokal);
    this.fern.dreheZu(lokal);
  }
}
