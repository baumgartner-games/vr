/** Foto-Welten im Browser: Puffer und Bilder aus `<name>.web.raum`, Shader aus `foto.ts`. */
import * as THREE from 'three';
import { FOTO_WERTE, type FotoBuehne, type FotoKopf } from './foto';

const SEITEN: [number[], number[]][] = [
  [
    [1, 0, 0],
    [0, -1, 0],
  ],
  [
    [-1, 0, 0],
    [0, -1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [0, 0, -1],
  ],
  [
    [0, 0, 1],
    [0, -1, 0],
  ],
  [
    [0, 0, -1],
    [0, -1, 0],
  ],
];
const NUR_SONDE = 7;

export function fotoBuehne(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  adresse: (name: string) => string,
  da: (k: FotoKopf) => void,
  melde: (t: string) => void,
  /** Größte Kante für Lichtkarten und übrige Bilder. Handys beenden die Seite sonst: Unverkleinert sind es über 500 MB. */
  grenze: [licht: number, sonst: number] = [4096, 4096],
): FotoBuehne & { vorBild(kamera: THREE.Vector3): void } {
  const W = { value: Array.from({ length: FOTO_WERTE / 4 }, () => new THREE.Vector4()) },
    auge = { value: new THREE.Vector3() },
    versatz = new THREE.Vector3();
  let gruppe: THREE.Group | null = null,
    teile: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>[] = [],
    stoffe: THREE.RawShaderMaterial[] = [],
    kopf: FotoKopf | null = null,
    offen: number[] = [],
    laedt = '';
  let sonden: THREE.WebGLCubeRenderTarget[] = [],
    fertig = new Set<number>();
  const leer = new THREE.WebGLCubeRenderTarget(4),
    cam = new THREE.PerspectiveCamera(90, 1, 0.05, 120);
  cam.matrixAutoUpdate = false;
  cam.layers.set(NUR_SONDE);
  const weiss = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  weiss.needsUpdate = true;

  async function lade(name: string, vs: string, fs: string): Promise<void> {
    laedt = name;
    melde('Lädt die Wohnung …');
    const r = await fetch(adresse(name));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    const b = await r.arrayBuffer(),
      n = new DataView(b).getUint32(4, true),
      k = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))) as FotoKopf,
      d = 8 + n;
    const licht = new Set(k.karten.flat()),
      bilder: THREE.Texture[] = [];
    // Eins nach dem anderen auf die Grafikkarte und das entpackte Bild gleich wieder weg: Alle zugleich
    // lägen doppelt im Speicher, und daran stirbt der Tab am Handy.
    for (const [i, x] of k.bilder.entries()) {
      const wie = { colorSpaceConversion: 'none' } as const;
      let img = await createImageBitmap(
        new Blob([new Uint8Array(b, d + x.stufen[0]![0], x.stufen[0]![1])], { type: x.art }),
        wie,
      );
      const teiler = Math.max(img.width, img.height) / grenze[licht.has(i) ? 0 : 1];
      if (teiler > 1) {
        const klein = await createImageBitmap(img, {
          ...wie,
          resizeWidth: Math.round(img.width / teiler),
          resizeHeight: Math.round(img.height / teiler),
          resizeQuality: 'high',
        });
        img.close();
        img = klein;
      }
      const t = new THREE.Texture(img);
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = x.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.generateMipmaps = Boolean(x.mips);
      t.minFilter = x.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.anisotropy = 8;
      t.needsUpdate = true;
      renderer.initTexture(t);
      img.close();
      bilder.push(t);
      melde(`Lädt die Wohnung … ${Math.round(((i + 1) / k.bilder.length) * 100)} %`);
      if (laedt !== name) {
        for (const alt of bilder) alt.dispose();
        return;
      }
    }
    if (gruppe) scene.remove(gruppe);
    const roh = new Uint8Array(b, d + k.v[0], k.v[1] * 28),
      f = new THREE.InterleavedBuffer(new Float32Array(roh.buffer, roh.byteOffset, k.v[1] * 7), 7);
    const i8 = new THREE.InterleavedBuffer(
        new Int8Array(roh.buffer, roh.byteOffset, k.v[1] * 28),
        28,
      ),
      u16 = new THREE.InterleavedBuffer(
        new Uint16Array(roh.buffer, roh.byteOffset, k.v[1] * 14),
        14,
      );
    const index = new THREE.BufferAttribute(new Uint32Array(b, d + k.i[0], k.i[1]), 1);
    const bild = (i: number): THREE.Texture => bilder[i] ?? weiss;
    sonden = k.raeume.map(
      () =>
        new THREE.WebGLCubeRenderTarget(128, {
          type: THREE.HalfFloatType,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
        }),
    );
    stoffe = k.stoffe.map((s) => {
      const R = k.raeume[s.raum]!,
        A = R.kaesten,
        x = (i: number, m: (...a: number[]) => number): number => m(...A.map((q) => q[i]!)),
        kt = k.karten[s.karte];
      const m = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: `precision highp float;uniform mat4 projectionMatrix,viewMatrix;\n#define VP (projectionMatrix*viewMatrix)\n${vs}`,
        fragmentShader: fs,
        uniforms: {
          W,
          auge,
          ton: { value: new THREE.Vector4(...s.ton) },
          art: { value: new THREE.Vector4(s.rau, s.met, s.umg, s.norm < 0 ? 0 : s.ns) },
          art2: {
            value: new THREE.Vector4(
              !kt ? 0 : kt[1]! < 0 ? 1 : 2,
              s.og,
              s.n === 'himmel' ? 1 : 0,
              s.schnitt,
            ),
          },
          leucht: { value: new THREE.Vector3() },
          bMin: {
            value: A.length
              ? new THREE.Vector3(x(0, Math.min), R.y0, x(2, Math.min))
              : new THREE.Vector3(-300, -300, -300),
          },
          bMax: {
            value: A.length
              ? new THREE.Vector3(x(1, Math.max), R.y1, x(3, Math.max))
              : new THREE.Vector3(300, 300, 300),
          },
          bPos: { value: new THREE.Vector3(...R.sonde) },
          bild: { value: bild(s.bild) },
          norm: { value: bild(s.norm) },
          kTag: { value: bild(kt?.[0] ?? -1) },
          kLampe: { value: bild(kt?.[1] ?? -1) },
          kStimm: { value: bild(kt?.[2] ?? -1) },
          sonde: { value: leer.texture },
        },
        side: THREE.DoubleSide,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      m.depthWrite = s.ton[3] === 1;
      return m;
    });
    gruppe = new THREE.Group();
    teile = k.teile.map((t) => {
      const g = new THREE.BufferGeometry(),
        s = k.stoffe[t.s]!;
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(f, 3, 0));
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(i8, 3, 12, true));
      g.setAttribute('uv', new THREE.InterleavedBufferAttribute(f, 2, 4));
      g.setAttribute('uv1', new THREE.InterleavedBufferAttribute(u16, 2, 12, true));
      g.setIndex(index);
      g.setDrawRange(t.ab, t.n);
      const m = new THREE.Mesh(g, stoffe[t.s]!);
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.frustumCulled = false;
      if (t.m) m.matrix.fromArray(t.m);
      m.renderOrder = s.n === 'himmel' ? 0.5 : s.ton[3]! < 1 ? 1 : 0;
      if (/^(eg|og|ext|gnd|himmel)/.test(t.art)) m.layers.enable(NUR_SONDE);
      gruppe!.add(m);
      return m;
    });
    scene.add(gruppe);
    kopf = k;
    fertig = new Set();
    melde('');
    da(k);
  }

  return {
    fotoLade(name, vs, fs) {
      lade(name, vs, fs).catch((e) => melde(`Die Wohnung lädt nicht: ${String(e)}`));
    },
    fotoWerte(w) {
      W.value.forEach((v, i) => v.fromArray(w, i * 4));
      versatz.set(w[28]!, w[29]!, w[30]!);
      if (gruppe) gruppe.visible = w[32]! > 0.5;
      for (const m of stoffe)
        m.depthWrite = w[33]! === 1 && (m.uniforms['ton']!.value as THREE.Vector4).w === 1;
    },
    fotoTeil(i, an, m) {
      const t = teile[i];
      if (!t) return;
      t.visible = an;
      if (m) {
        t.matrix.fromArray(m);
        t.matrixWorldNeedsUpdate = true;
      }
    },
    fotoLeucht(i, r, g, b) {
      (stoffe[i]!.uniforms['leucht']!.value as THREE.Vector3).set(r, g, b);
    },
    fotoSonden() {
      offen = sonden.map((_, i) => i);
    },
    vorBild(k) {
      if (!kopf || !gruppe) return;
      const i = offen.shift();
      if (i !== undefined) {
        // Eine Sonde je Bild: nur feste Teile, ohne Spiegelung und ohne Tonwert.
        const p = new THREE.Vector3(...kopf.raeume[i]!.sonde),
          z = renderer.getRenderTarget(),
          xr = renderer.xr.enabled,
          sicht = teile.map((t) => t.visible),
          an = gruppe.visible,
          w8 = W.value[8]!.clone(),
          w7 = W.value[7]!.clone(),
          hg = scene.background;
        teile.forEach((t) => (t.visible = true));
        gruppe.visible = true;
        renderer.xr.enabled = false;
        scene.background = null;
        W.value[8]!.set(1, 1, 1, 0);
        W.value[7]!.set(0, 0, 0, w7.w);
        auge.value.copy(p);
        for (const s of stoffe) s.uniforms['sonde']!.value = leer.texture;
        const t = sonden[i]!;
        SEITEN.forEach(([v, o], f) => {
          t.texture.generateMipmaps = f === 5;
          cam.matrix
            .lookAt(p, p.clone().add(new THREE.Vector3(...v)), new THREE.Vector3(...o))
            .setPosition(p);
          cam.matrixWorldNeedsUpdate = true;
          renderer.setRenderTarget(t, f);
          renderer.clear();
          renderer.render(scene, cam);
        });
        renderer.setRenderTarget(z);
        renderer.xr.enabled = xr;
        scene.background = hg;
        W.value[8]!.copy(w8);
        W.value[7]!.copy(w7);
        gruppe.visible = an;
        teile.forEach((q, j) => (q.visible = sicht[j]!));
        fertig.add(i);
        stoffe.forEach((s, j) => {
          const r = kopf!.stoffe[j]!.raum;
          s.uniforms['sonde']!.value = fertig.has(r) ? sonden[r]!.texture : leer.texture;
        });
      }
      auge.value.copy(k).sub(versatz);
    },
  };
}
