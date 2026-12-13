/**
 * **Den gewählten Renderer bauen** (`core/rendererKind.ts` sagt, welche es
 * gibt). Der neue wird erst nachgeladen, wenn er gewählt ist — ein eigener
 * Chunk, den niemand lädt, der WebGL fährt.
 */
import * as THREE from 'three';
import { graphics } from './graphicsSettings';
import { rendererFromUrl, type RendererKind } from './rendererKind';

/** Die Wahl für diesen Seitenaufruf: `?renderer=` in der Adresse vor der Einstellung. */
export function chosenRenderer(): RendererKind {
  const fromUrl = typeof location === 'undefined' ? null : rendererFromUrl(location.search);
  return fromUrl ?? graphics().renderer;
}

type WebGPUModule = typeof import('three/webgpu');
let webgpu: WebGPUModule | null = null;

/**
 * **Vor dem Bau der App**: den neuen Renderer nachladen, wenn er gewählt ist
 * (`main.startApp`). Ein eigener Chunk — wer WebGL fährt, lädt ihn nie.
 */
export async function prepareRenderer(kind: RendererKind): Promise<void> {
  if (kind === 'webgpu' && !webgpu) webgpu = await import('three/webgpu');
}

/** Welcher Renderer in diesem Seitenaufruf zeichnet. */
export function activeRenderer(): RendererKind {
  return active;
}

/** Ob gerade der neue Renderer zeichnet. */
export function usingWebGPU(): boolean {
  return active === 'webgpu';
}

let active: RendererKind = 'webgl';

/**
 * **Den Renderer bauen.** Der neue wird als `WebGLRenderer` weitergereicht —
 * er hat dieselbe Oberfläche für alles, was die App von ihm will (`render`,
 * `xr`, `setSize`, `shadowMap`, …); wo nicht, fragt die Stelle `usingWebGPU()`.
 */
export function createRenderer(
  kind: RendererKind,
  params: THREE.WebGLRendererParameters,
): THREE.WebGLRenderer {
  if (kind === 'webgpu' && webgpu) {
    active = 'webgpu';
    const renderer = new webgpu.WebGPURenderer({
      canvas: params.canvas as HTMLCanvasElement,
      antialias: params.antialias ?? false,
      alpha: params.alpha ?? false,
      powerPreference: params.powerPreference === 'low-power' ? 'low-power' : 'high-performance',
      forceWebGL: true,
      // `?multiview=0` zum Vergleichen: derselbe Renderer, jedes Auge einzeln.
      multiview: !/[?&]multiview=0\b/.test(location.search),
    });
    hideUnported(webgpu, renderer);
    inlineOutput(webgpu, renderer);
    stableBufferNames(webgpu);
    void renderer.init().then(() => patchMultiview(renderer.backend));
    return renderer as unknown as THREE.WebGLRenderer;
  }
  active = 'webgl';
  return new THREE.WebGLRenderer(params);
}

/**
 * **Multiview mit Kantenglättung, auch ohne `OCULUS_multiview`.** three ruft
 * im XR-Bild `framebufferTextureMultisampleMultiviewOVR` an der Erweiterung
 * `OVR_multiview2` auf — die Funktion gehört aber zu `OCULUS_multiview`
 * (Quest). Fehlt sie (die nachgestellte Brille, `?xr=sim`), brach jedes Bild
 * ab. Dann leiht sie sich `OCULUS_multiview`, wenn es da ist, sonst wird ohne
 * Kantenglättung angehängt.
 */
function patchMultiview(backend: unknown): void {
  const gl = (backend as { gl?: WebGL2RenderingContext }).gl;
  if (!gl) return;
  type Multiview = {
    framebufferTextureMultiviewOVR?: (
      ...args: number[] | [number, number, WebGLTexture | null, number, number, number]
    ) => void;
    framebufferTextureMultisampleMultiviewOVR?: (...args: unknown[]) => void;
  };
  const ovr = gl.getExtension('OVR_multiview2') as Multiview | null;
  if (!ovr || ovr.framebufferTextureMultisampleMultiviewOVR) return;
  const oculus = gl.getExtension('OCULUS_multiview') as Multiview | null;
  ovr.framebufferTextureMultisampleMultiviewOVR =
    oculus?.framebufferTextureMultisampleMultiviewOVR?.bind(oculus) ??
    ((target, attachment, texture, level, _samples, base, views) =>
      (ovr.framebufferTextureMultiviewOVR as (...a: unknown[]) => void)(
        target,
        attachment,
        texture,
        level,
        base,
        views,
      ));
}

/**
 * **Ein Uniform-Puffer heißt nach seinen Daten, nicht nach seiner Nummer.**
 *
 * Instanzierte Dinge (`InstancedMesh`: die Gitterteile, die Rumpfkästen der
 * Station) bekommen ihre Matrizen über einen Uniform-Block, und three nennt
 * ihn nach der laufenden Nummer des Knotens: `NodeBuffer_1001923`. Bei jedem
 * Neubau des Materials entsteht ein neuer Knoten mit neuer Nummer — und damit
 * ein anderer Shader-Text, den kein Programm-Vorrat kennt. Neu gebaut wird
 * aber bei jedem Wechsel der Lichter, und in Haunting gehen die Deckenlampen
 * der Zentrale an und aus, je nachdem, wo man steht. Gemessen auf der Quest:
 * Bei jedem Hinaus- und Hineingehen wurden sämtliche instanzierten Dinge neu
 * übersetzt, je Programm 40–80 ms, zusammen über eine Sekunde Stillstand —
 * und kein Vorab-Übersetzen (`warmShaders`) konnte das abfangen.
 *
 * Darum wird der Name hier an das **Daten-Array** gebunden
 * (`instanceMatrix.array`), das über alle Neubauten dasselbe bleibt:
 * `NodeBufferA7`. Derselbe Text, dasselbe Programm aus dem Vorrat. Kommt
 * dasselbe Array in einem Programm zweimal vor, bleibt es beim alten Namen.
 * Und ein Knoten, der ohnehin bleibt (die Augen-Matrizen der Kamera im
 * Multiview), behält seinen ersten Namen, auch wenn three sein Array neu
 * anlegt.
 */
function stableBufferNames(module: WebGPUModule): void {
  type BufferNode = { id: number; name: string; value?: unknown };
  type Uniform = { name: string };
  type Builder = {
    getUniformFromNode(node: BufferNode, type: string, stage: string, name?: string | null): Uniform;
    getDataFromNode(node: BufferNode, stage: string, cache: unknown): { uniformGPU?: { name: string } };
    globalCache: unknown;
    stableBuffers?: Map<number, BufferNode>;
  };
  const proto = (module as unknown as { GLSLNodeBuilder?: { prototype: Builder } }).GLSLNodeBuilder
    ?.prototype;
  if (!proto) return;
  // Nur zum Weiterreichen, aufgerufen wird sie mit `call`.
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const original = proto.getUniformFromNode;
  // Ein Knoten, der bleibt (die Augen-Matrizen der Kamera), behält seinen
  // Namen, auch wenn sein Array neu angelegt wird; ein neuer Knoten erbt den
  // Namen über sein Array.
  const byNode = new WeakMap<object, number>();
  const byArray = new WeakMap<object, number>();
  let next = 0;
  proto.getUniformFromNode = function (this: Builder, node, type, stage, name = null) {
    const uniform = original.call(this, node, type, stage, name);
    const value = node.value;
    if (type !== 'buffer' || !value || typeof value !== 'object') return uniform;
    let id = byNode.get(node) ?? byArray.get(value);
    if (id === undefined) id = next++;
    byNode.set(node, id);
    byArray.set(value, id);
    const used = (this.stableBuffers ??= new Map());
    const owner = used.get(id);
    if (owner && owner !== node) return uniform;
    used.set(id, node);
    uniform.name = `bufferA${id}`;
    node.name = `NodeBufferA${id}`;
    const gpu = this.getDataFromNode(node, stage, this.globalCache).uniformGPU;
    if (gpu) gpu.name = node.name;
    return uniform;
  };
}

/**
 * **Die Bausteine des neuen Renderers** — Knotenmaterialien und TSL, für die
 * Stellen, die ein eigenes `ShaderMaterial` haben und es dort ersetzen
 * (`core/nodeLooks.ts`). `null`, solange WebGL zeichnet.
 */
export function webgpuModule(): WebGPUModule | null {
  return active === 'webgpu' ? webgpu : null;
}

/**
 * **Zeichenaufrufe und Dreiecke dieses Bildes** — für das Schild und die
 * Bildrate (`FrameStats`). Der neue Renderer zählt in `render.calls` die
 * Aufrufe von `render()`; die Zeichenaufrufe stehen bei ihm in `drawCalls`.
 */
export function drawStats(renderer: THREE.WebGLRenderer): { calls: number; triangles: number } {
  const render = renderer.info.render as typeof renderer.info.render & { drawCalls?: number };
  if (active === 'webgpu') return { calls: render.drawCalls ?? 0, triangles: render.triangles };
  return render;
}

/**
 * **Die Ebenen der Kamera auch in der Brille** — der alte Renderer reicht
 * `camera.layers` an die beiden Augen weiter (`WebXRManager`: „inherit camera
 * layers"), der neue nicht. Ohne das fehlte in der Brille alles, was nur auf
 * einer eigenen Ebene liegt — allen voran der Helm um den Blick
 * (`core/selfHelmet.ts`, `LAYER_EYE`). Ebene 1 und 2 sind wie im alten das
 * linke und das rechte Auge.
 */
export function syncXrLayers(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
  if (active !== 'webgpu') return;
  const xr = renderer.xr.getCamera();
  const mask = camera.layers.mask | 0b110;
  // Jedes Bild alle drei: Die Augen gibt es erst nach dem ersten Bild der Sitzung.
  xr.layers.mask = mask;
  const [left, right] = xr.cameras;
  if (left) left.layers.mask = mask & ~0b100;
  if (right) right.layers.mask = mask & ~0b010;
}

/**
 * **Was er nicht zeichnen kann, zeichnet er gar nicht.** Ein `ShaderMaterial`,
 * für das es noch keine Fassung als Knotenmaterial gibt (`core/nodeLooks.ts`),
 * meldete der neue Renderer als „not compatible" und zeichnete es dann mit
 * einem leeren Ersatz — schwarz. Die Windspur in Hexland lag so als schwarzer
 * Balken über dem Brett. Jetzt wird es mit einem Ersatz übersetzt, der weder
 * Farbe noch Tiefe schreibt: Es fehlt, statt falsch dazustehen.
 */
function hideUnported(
  gpu: WebGPUModule,
  renderer: InstanceType<WebGPUModule['WebGPURenderer']>,
): void {
  type Builder = Parameters<InstanceType<WebGPUModule['MeshBasicNodeMaterial']>['setup']>[0];
  class Unported extends gpu.MeshBasicNodeMaterial {
    override setup(builder: Builder): void {
      // Nach dem Abschreiben der Felder des alten Materials (`NodeLibrary.fromMaterial`).
      this.colorWrite = false;
      this.depthWrite = false;
      super.setup(builder);
    }
  }
  // In den Typen fehlt `addMaterial`; in `NodeLibrary` steht es.
  const library = renderer.library as unknown as {
    addMaterial(material: typeof Unported, type: string): void;
  };
  library.addMaterial(Unported, 'ShaderMaterial');
  library.addMaterial(Unported, 'RawShaderMaterial');
}

/**
 * **Ohne den Umweg über einen Zwischenpuffer.** Der neue Renderer zeichnet
 * jedes Bild, das Tonemapping (ACES) oder sRGB braucht, zuerst in einen
 * eigenen Puffer und kopiert es dann in einem zweiten Durchgang über das
 * ganze Bild hinüber (`Renderer.needsFrameBufferTarget`, `_renderOutput`) —
 * auch in der Brille, je Auge. Am Schirm kostete das gemessen fast die
 * doppelte Bildzeit (`npm run fps -- --cases=basis,webgpu`, Hub +99 %), und
 * auf der Quest ist ein Durchgang über das volle Bild das Teuerste, was es
 * gibt. Der alte Renderer rechnet beides **im Material** aus. Das tut der neue
 * jetzt auch: Für die Entscheidung über den Puffer meldet er „kein Tonemapping,
 * kein sRGB", und jedes Knotenmaterial hängt die Umrechnung selbst an seine
 * Ausgabe (`setupOutput`) — außer es zeichnet in ein eigenes Ziel.
 */
function inlineOutput(
  gpu: WebGPUModule,
  renderer: InstanceType<WebGPUModule['WebGPURenderer']>,
): void {
  Object.defineProperty(renderer, 'currentToneMapping', { get: () => THREE.NoToneMapping });
  Object.defineProperty(renderer, 'currentColorSpace', {
    get: () => THREE.ColorManagement.workingColorSpace,
  });
  // Die Brille fragt je Bild nach dem Zwischenpuffer, um ihn zu foveieren,
  // und prüft nicht, ob es einen gibt. Ohne ihn foveiert die Projektionsebene
  // selbst (`setFoveation`).
  const xr = renderer.xr as unknown as { foveateBoundTexture(target: unknown): void };
  const foveate = xr.foveateBoundTexture.bind(xr);
  xr.foveateBoundTexture = (target) => {
    if (target) foveate(target);
  };
  type Material = InstanceType<WebGPUModule['NodeMaterial']>;
  type Setup = Material['setupOutput'];
  const proto = gpu.NodeMaterial.prototype as unknown as { setupOutput: Setup };
  const base = proto.setupOutput;
  proto.setupOutput = function (this: Material, builder, output) {
    const out = base.call(this, builder, output);
    const target = (builder as unknown as { renderer: { getRenderTarget(): unknown } }).renderer;
    if (target !== (renderer as unknown) || renderer.getRenderTarget() !== null) return out;
    // Ein eigener Shader, der unter WebGL ohne `#include <tonemapping_fragment>`
    // und `<colorspace_fragment>` ausgab, schreibt seine Werte roh ins Bild —
    // sein Nachbau sagt das mit `userData.rawOutput` (`core/nodeLooks.ts`).
    if (this.userData['rawOutput'] === true) return out;
    const mapping = this.toneMapped ? renderer.toneMapping : THREE.NoToneMapping;
    if (this.premultipliedAlpha)
      return gpu.TSL.renderOutput(out, mapping, renderer.outputColorSpace);
    // `renderOutput` gibt vormultipliert zurück; gemischt wird hier aber mit
    // `SRC_ALPHA` — die Deckkraft zählte doppelt (Rauch zu dunkel, Feuer zu
    // klein). Also nur die Farbe umrechnen und die Deckkraft danebenstellen.
    const { TSL } = gpu;
    // Die Ausgabe ist immer ein vec4 — die Typen kennen nur `Node`.
    const rgba = out as unknown as ReturnType<typeof TSL.vec4>;
    const colour = TSL.renderOutput(
      TSL.vec4(rgba.rgb, 1),
      mapping,
      renderer.outputColorSpace,
    ) as unknown as ReturnType<typeof TSL.vec4>;
    return TSL.vec4(colour.rgb, rgba.a);
  } as Setup;
}
