// Entpackt meshopt-GLBs: Pfade als Argumente, Ausgabe JSON {pfad: Puffer 1 als base64}. Nur für moebel-backen.py.
import { readFileSync } from 'node:fs';
import { MeshoptDecoder as M } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
await M.ready;
const aus = {};
for (const p of process.argv.slice(2)) {
  const d = readFileSync(p), n = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + n).toString()), bin = d.subarray(28 + n);
  const ziel = new Uint8Array(j.buffers[1]?.byteLength ?? 0);
  for (const v of j.bufferViews) {
    const e = v.extensions?.EXT_meshopt_compression;
    if (!e) continue;
    const o = v.byteOffset ?? 0;
    M.decodeGltfBuffer(ziel.subarray(o, o + v.byteLength), e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter);
  }
  aus[p] = Buffer.from(ziel).toString('base64');
}
console.log(JSON.stringify(aus));
