import type { ElementPart, GameElement } from './elementCatalog';
import type { Finish } from '../shared/recolor';

/**
 * **Küche und Bad wie zu Hause** — Spielelemente, die das Regal so nicht hat,
 * aus seinen Teilen zusammengesetzt und umgefärbt (`ElementPart.tint`).
 * Gewünscht für _Unser Haus_ (Dezember 2026): _„Ja die optik beim haus
 * anpassen sodass es gut aussieht wie bei den referenz bildern."_ — eine
 * Landhausküche mit weißen Kassettenfronten, Eichenplatte, Kochinsel mit
 * Haube und Hochschränken; ein Bad mit freistehender Wanne, Doppelwaschtisch,
 * bodengleicher Dusche und Hänge-WC.
 *
 * **Woraus**: der Wandschrank des Restaurants (`kitchencabinet`, zwei Türen
 * mit Kassette) für Unter-, Ober- und Hochschränke, der Backofen
 * (`oven`), die Schüssel (`bowl`) für Wanne, Becken und WC, die Würfel und
 * Säulen des Prototyp-Pakets für Platten, Haube, Armaturen und Spiegel. Alles
 * in echten Maßen (Arbeitshöhe 0,92 m), jedes Teil frei gestellt (`pose`) und
 * auf Maß gebracht (`size`).
 *
 * Alle Maße gelten wie überall für ein Element, das nach Süden schaut: Die
 * Rückwand liegt bei z = −0,5 (an der Wand), vorn ist +z.
 */

/** So hoch ist der Körper — wie bei jedem Möbel. */
const BODY = 1.4;

const CABINET = 'restaurant-bits/kitchencabinet.glb';
const OVEN = 'restaurant-bits/oven.glb';
const BOWL = 'restaurant-bits/bowl.glb';
const CUBE = 'prototype-bits/Primitive_Cube.glb';
const PILLAR = 'prototype-bits/Primitive_Pillar.glb';

/** Die Farben aus den Vorlagen. */
const FRONT = 0xf2efe8;
const OAK = 0xc49a66;
const OAK_DARK = 0xb38a5e;
const MARBLE = 0xcbc4bb;
const BLACK = 0x1d1e21;
const CHROME = 0xc3c8cd;
const CERAMIC = 0xf6f6f3;
const MIRROR = 0xd5dee4;
const GLASS = 0xcfe6ee;
const LIGHT = 0xfff3da;

/** Drinnen fehlt das Sonnenlicht: ein Hauch Eigenleuchten statt einer Lampe. */
const GLOW = 0.22;

/** Ein Teil auf Maß, frei gestellt — Mitte der Unterseite bei `at`. */
function part(
  model: string,
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  tint: number,
  finish: Finish = 'satin',
  contrast = 0,
): ElementPart {
  const glow = finish === 'glass' || finish === 'mirror' ? 0 : GLOW;
  return { model, size, pose: { at }, tint, finish, contrast, glow };
}

/** Ein Element, das nur dasteht. */
function home(
  id: string,
  label: string,
  tiles: readonly [number, number],
  parts: readonly ElementPart[],
  extra: Partial<Pick<GameElement, 'solid' | 'aka' | 'shelf'>> = {},
): GameElement {
  return { id, label, tiles, height: BODY, kind: null, parts, ...extra };
}

/** Sockel, Korpus mit Kassettentüren, Eichenplatte — ein Meter Unterschrank. */
function baseUnit(width = 1): ElementPart[] {
  return [
    part(CUBE, [width - 0.02, 0.08, 0.52], [0, 0, -0.23], FRONT, 'matt'),
    part(CABINET, [width - 0.02, 0.82, 0.58], [0, 0.07, -0.2], FRONT, 'satin', 0.3),
    part(CUBE, [width, 0.04, 0.63], [0, 0.89, -0.185], OAK, 'satin'),
  ];
}

/** Rückwand in Marmorgrau, Oberschrank darüber und der Stuckabschluss an der Decke. */
function wallUnit(width = 1): ElementPart[] {
  return [
    part(CUBE, [width, 0.6, 0.02], [0, 0.93, -0.49], MARBLE, 'gloss'),
    part(CABINET, [width - 0.02, 0.74, 0.35], [0, 1.53, -0.32], FRONT, 'satin', 0.3),
    part(CUBE, [width, 0.1, 0.4], [0, 2.27, -0.3], FRONT, 'matt'),
  ];
}

/** Ein Hochschrank: Sockel, ein Korpus bis unter die Decke, Stuck. */
function tallUnit(): ElementPart[] {
  return [
    part(CUBE, [0.98, 0.08, 0.52], [0, 0, -0.23], FRONT, 'matt'),
    part(CABINET, [0.98, 2.2, 0.58], [0, 0.07, -0.2], FRONT, 'satin', 0.3),
    part(CUBE, [1, 0.1, 0.62], [0, 2.27, -0.19], FRONT, 'matt'),
  ];
}

export const HOME_ELEMENTS: readonly GameElement[] = [
  home('home-kitchen-base', 'Landhaus-Unterschrank', [1, 1], [...baseUnit(), ...wallUnit()], {
    aka: ['Küchenzeile', 'Unterschrank', 'Oberschrank', 'Landhausküche'],
  }),
  home(
    'home-kitchen-sink',
    'Landhaus-Spüle',
    [1, 1],
    [
      ...baseUnit(),
      ...wallUnit(),
      part(CUBE, [0.55, 0.012, 0.42], [0, 0.93, -0.2], BLACK, 'gloss'),
      part(PILLAR, [0.03, 0.34, 0.03], [0, 0.93, -0.43], BLACK, 'metal'),
      part(CUBE, [0.03, 0.03, 0.2], [0, 1.24, -0.34], BLACK, 'metal'),
    ],
    { aka: ['Spüle', 'Waschbecken Küche'] },
  ),
  home('home-kitchen-tall', 'Hochschrank', [1, 1], tallUnit(), {
    aka: ['Vorratsschrank', 'Kühlschrank'],
  }),
  home(
    'home-kitchen-oven',
    'Hochschrank mit Backofen',
    [1, 1],
    [...tallUnit(), part(OVEN, [0.6, 0.6, 0.06], [0, 0.95, 0.09], BLACK, 'gloss', 0.6)],
    { aka: ['Backofen', 'Ofen'] },
  ),
  home(
    'home-kitchen-island',
    'Kochinsel mit Haube',
    [2, 1],
    [
      part(CUBE, [1.86, 0.08, 0.86], [0, 0, 0], FRONT, 'matt'),
      part(CABINET, [0.93, 0.82, 0.46], [-0.47, 0.07, 0.2], FRONT, 'satin', 0.3),
      part(CABINET, [0.93, 0.82, 0.46], [0.47, 0.07, 0.2], FRONT, 'satin', 0.3),
      part(CABINET, [1.86, 0.82, 0.44], [0, 0.07, -0.21], FRONT, 'satin', 0.3),
      part(CUBE, [2, 0.05, 1], [0, 0.89, 0], OAK, 'satin'),
      part(CUBE, [0.78, 0.01, 0.52], [0, 0.94, 0], BLACK, 'gloss'),
      // Die Haube hängt an zwei Stangen von der Decke.
      part(CUBE, [1.0, 0.24, 0.5], [0, 1.86, 0], BLACK, 'gloss'),
      part(CUBE, [0.96, 0.02, 0.46], [0, 1.85, 0], LIGHT, 'mirror'),
      part(PILLAR, [0.015, 0.5, 0.015], [-0.4, 2.1, 0], BLACK, 'metal'),
      part(PILLAR, [0.015, 0.5, 0.015], [0.4, 2.1, 0], BLACK, 'metal'),
    ],
    { aka: ['Insel', 'Kochfeld', 'Dunstabzug', 'Haube'] },
  ),
  home(
    'home-bathtub',
    'Freistehende Badewanne',
    [2, 1],
    [
      part(BOWL, [1.7, 0.6, 0.8], [0, 0, 0], CERAMIC, 'gloss', 0.25),
      part(PILLAR, [0.03, 0.85, 0.03], [-0.95, 0, 0], CHROME, 'metal'),
    ],
    { aka: ['Wanne', 'Badewanne'] },
  ),
  home(
    'home-washstand',
    'Doppelwaschtisch',
    [2, 1],
    [
      part(CABINET, [1.5, 0.48, 0.5], [0, 0.42, -0.25], OAK_DARK, 'satin', 0.3),
      part(CUBE, [1.52, 0.04, 0.52], [0, 0.9, -0.24], OAK_DARK, 'satin'),
      part(BOWL, [0.46, 0.16, 0.36], [-0.38, 0.94, -0.22], CERAMIC, 'gloss', 0.25),
      part(BOWL, [0.46, 0.16, 0.36], [0.38, 0.94, -0.22], CERAMIC, 'gloss', 0.25),
      part(PILLAR, [0.025, 0.3, 0.025], [-0.38, 0.94, -0.45], CHROME, 'metal'),
      part(PILLAR, [0.025, 0.3, 0.025], [0.38, 0.94, -0.45], CHROME, 'metal'),
      part(CUBE, [1.4, 0.75, 0.015], [0, 1.18, -0.5], MIRROR, 'mirror'),
    ],
    { aka: ['Waschtisch', 'Waschbecken', 'Spiegel'] },
  ),
  home(
    'home-shower',
    'Regendusche',
    [1, 1],
    [
      part(CUBE, [0.3, 0.015, 0.3], [0, 2.25, 0], CHROME, 'metal'),
      part(CUBE, [0.025, 0.025, 0.5], [0, 2.27, -0.25], CHROME, 'metal'),
      part(PILLAR, [0.025, 1.2, 0.025], [0, 1.1, -0.49], CHROME, 'metal'),
      part(CUBE, [0.6, 0.004, 0.06], [0, 0.002, 0.2], CHROME, 'metal'),
      part(CUBE, [0.012, 2.0, 0.9], [0.5, 0, -0.05], GLASS, 'glass'),
    ],
    { solid: [0, 0], aka: ['Dusche', 'bodengleiche Dusche'] },
  ),
  home(
    'home-toilet',
    'Hänge-WC',
    [1, 1],
    [
      part(CUBE, [0.6, 1.1, 0.16], [0, 0, -0.42], CERAMIC, 'gloss'),
      part(BOWL, [0.38, 0.36, 0.55], [0, 0.06, -0.06], CERAMIC, 'gloss', 0.25),
      part(CUBE, [0.38, 0.03, 0.5], [0, 0.42, -0.08], CERAMIC, 'gloss'),
      part(CUBE, [0.22, 0.15, 0.012], [0, 0.85, -0.335], CHROME, 'metal'),
    ],
    { solid: [0.6, 0.7], aka: ['WC', 'Toilette', 'Klo'] },
  ),
];

/** Die Ids, in der Reihenfolge des Katalogs. */
export const HOME_CATALOGUE: readonly string[] = HOME_ELEMENTS.map((element) => element.id);
