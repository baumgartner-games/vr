/** Eingang für QuickJS in der Quest-App: `native/heim/src/main.cpp` stellt `buehne` bereit und ruft `heim`. */
import { Kern, type Buehne } from './kern';
import type { FotoKopf } from './foto';

declare const buehne: Buehne;
// Die App läuft ohne die Begrenzung der Quest (Manifest), der Kern passt selbst auf.
buehne.ohneGrenze = true;
const kern = new Kern(buehne);
(globalThis as unknown as { heim: object }).heim = {
  bild: (dt: number, e: Float32Array) => kern.bild(dt, e),
  nachricht: (t: string) => kern.nachricht(t),
  fotoDa: (k: FotoKopf) => kern.fotoDa(k),
  verbindung: (an: boolean) => kern.verbindung(an),
};
