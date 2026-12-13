import * as THREE from 'three';

/**
 * **Auch das Ausgeblendete vorab übersetzen — im Multiview-Renderer.**
 *
 * `WebGLRenderer.compile` geht über jedes Material der Szene, sichtbar oder
 * nicht. Der `WebGPURenderer` (`rendererKind.ts`, _Multiview_) hat dafür nur
 * `compileAsync`, und das sammelt wie ein echtes Bild: nur, was sichtbar ist
 * und im Blickfeld liegt (`_projectObject`). Das ist aber genau das, was ohnehin
 * schon gezeichnet wurde — übersetzt wurde damit nichts. Die Räume hinter den
 * Wänden, die gebündelten Möbel darin und das Monster kamen erst beim
 * Hinlaufen dran, und auf der Quest wartet das erste Bild dann auf den
 * Treiber (`getProgramParameter`): gemessen 1,4 bis 2,6 s Stillstand je
 * Hänger, viermal in einer Minute Laufen durch die Übungsrunde.
 *
 * Darum wird hier für einen Augenblick **alles aufgedeckt** und das Aussieben
 * nach Blickfeld abgeschaltet, `compileAsync` angestoßen und sofort alles
 * zurückgestellt. Das geht, weil `compileAsync` bis zu seinem ersten `await`
 * im selben Aufruf läuft: Dort wird die Szene durchgesehen und jedes Ding mit
 * Material in die Warteschlange gestellt; das eigentliche Übersetzen kommt
 * danach Stück für Stück im Hintergrund (`yieldToMain`), mit der Szene, wie
 * sie wieder ist.
 *
 * Zwei Dinge bleiben dabei, wie sie sind:
 *
 * - **Lichter, die aus sind, bleiben aus.** Ein Programm gilt für genau die
 *   Lichter, die gerade brennen; mit einem aufgedeckten Licht mehr wäre alles
 *   für die falsche Zahl übersetzt (`HauntingWorld.warmShaders`).
 * - **`ShaderMaterial` bleibt verborgen** — das kennt der neue Renderer nicht,
 *   und ein Fehler beim Übersetzen bräche die ganze Warteschlange ab.
 *
 * Beim `WebGLRenderer` tut die Funktion dasselbe wie immer: `compile`.
 */
interface LightSet {
  getLights(): THREE.Light[];
  setLights(lights: THREE.Light[]): unknown;
}

export function warmHidden(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): void {
  const gpu = renderer as unknown as {
    isWebGPURenderer?: boolean;
    compileAsync?: (scene: THREE.Object3D, camera: THREE.Camera) => Promise<void>;
  };
  if (!gpu.isWebGPURenderer || !gpu.compileAsync) {
    renderer.compile(scene, camera);
    return;
  }

  const lit = new Set<THREE.Object3D>();
  scene.traverseVisible((node) => {
    if ((node as THREE.Light).isLight) lit.add(node);
  });

  const shown: THREE.Object3D[] = [];
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  scene.traverse((node) => {
    if ((node as THREE.Light).isLight) {
      if (!lit.has(node) && node.visible) {
        node.visible = false;
        hidden.push(node);
      }
      return;
    }
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    const raw = material && (Array.isArray(material) ? material : [material]);
    if (raw?.some((one) => (one as THREE.ShaderMaterial).isShaderMaterial)) {
      if (node.visible) {
        node.visible = false;
        hidden.push(node);
      }
      return;
    }
    if (!node.visible) {
      node.visible = true;
      shown.push(node);
    }
    if (node.frustumCulled) {
      node.frustumCulled = false;
      culled.push(node);
    }
  });

  // **Den Lichtsatz dieses Augenblicks einfrieren.** Übersetzt wird erst
  // nach und nach im Hintergrund, und bis dahin hat der Aufrufer die Lampen
  // längst zurückgeschaltet (`warmShaders` übersetzt beide Zustände der
  // Zentrale). Mit dem gemeinsamen Lichtsatz der Szene wäre dann zweimal der
  // jetzige Zustand übersetzt worden und der andere beim ersten Hinausgehen
  // im Bild — gemessen 1,7 s Stillstand. Ein eigener Satz für diesen Aufruf
  // bleibt, wie er ist.
  const inner = renderer as unknown as {
    _renderLists?: { get(scene: THREE.Scene, camera: THREE.Camera): { lightsNode: unknown } };
    lighting?: { createNode?(): LightSet };
  };
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  const list = inner._renderLists?.get(scene, eye);
  const frozen = inner.lighting?.createNode?.();
  const shared = list?.lightsNode;
  if (list && frozen) list.lightsNode = frozen;

  try {
    gpu.compileAsync.call(renderer, scene, camera).catch((error: unknown) => {
      console.warn('warmHidden: Vorab-Übersetzen abgebrochen', error);
    });
  } finally {
    // `setLights` merkt sich das Array der Liste selbst, und das füllt das
    // nächste Bild neu — eingefroren ist erst die Kopie.
    if (list && frozen) {
      frozen.setLights([...frozen.getLights()]);
      list.lightsNode = shared;
    }
    for (const node of shown) node.visible = false;
    for (const node of hidden) node.visible = true;
    for (const node of culled) node.frustumCulled = true;
  }
}
