/**
 * **Was der Stardew-Mod schickt und was er zurückbekommt**
 * (`native/stardew-vr-mod/`, siehe `docs/agents/stardew-vr.md`).
 *
 * Alle Lagen in **Kacheln** des Spiels (x nach Osten, y nach Süden), alle
 * Bildmaße in **Spielpixeln** (16 je Kachel).
 */

/**
 * Ein Aufsteller: `[fußX, fußY, u, v, w, h, ankerX, ankerY, tiefe?]` — Fuß in
 * Kacheln, Zelle und Anker in Atlaspixeln. `tiefe` (Kacheln) nur, wenn das
 * Spiel ihn weiter hinten einsortiert als seinen Fuß (Gebäude mit Veranda).
 */
export type AufstellerZeile = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number?,
];

/**
 * `GET /karte.json` — welche Orte gezeigt werden und wo sie liegen: der Ort
 * der Figur zuerst (bei 0, 0), dann die Außenorte rings herum, die der Mod
 * über die Warps an den Kartenrändern aneinandergelegt hat.
 */
export interface Karte {
  /** Wächst mit jeder Änderung an Lage, Boden oder Aufstellern irgendeines Orts. */
  v: number;
  /** Wo die Figur steht. */
  ort: string;
  orte: OrtLage[];
}

/**
 * Der Teil einer Karte, der zur Landschaft gehört: `[x, y, breite, hoehe]` in
 * Kacheln. Manche Karten sind über ihre Ausgänge hinaus weitergemalt (die
 * Bushaltestelle); was hinter dem Ausgang liegt, ist das Land des Nachbarn.
 */
export type Rahmen = [number, number, number, number];

/** Ein Ort in der Landschaft: linke obere Ecke in Kacheln, bezogen auf den Ort der Figur. */
export interface OrtLage {
  name: string;
  ox: number;
  oy: number;
  breite: number;
  hoehe: number;
  draussen: boolean;
  rahmen: Rahmen;
  /** Version seiner Bilder; `url` (`/ort/<v>.json`) ist leer, solange noch keine da sind. */
  v: number;
  url: string;
}

/** `GET /ort/<v>.json` — ein Ort: sein Boden als Bild und alles, was darauf steht. */
export interface Ort {
  name: string;
  breite: number;
  hoehe: number;
  draussen: boolean;
  rahmen: Rahmen;
  boden: { url: string; w: number; h: number; pxProKachel: number };
  /** Nachbarorte kommen mit halber Auflösung: 8 statt 16 Pixel je Kachel. */
  atlas: { url: string; w: number; h: number; pxProKachel: number };
  aufsteller: AufstellerZeile[];
}

export interface Figur {
  /** Fußpunkt in Kacheln, bezogen auf den Ort `o`. */
  x: number;
  y: number;
  /** Zelle im Figuren-Atlas. */
  z: number;
  /** Der Ort, in dem sie steht. */
  o: string;
  /** Die eigene Spielfigur. */
  ich?: boolean;
  name: string;
}

/** Wie die Zellen eines Figuren-Atlas liegen (Spielpixel). */
export interface Zelle {
  w: number;
  h: number;
  ax: number;
  ay: number;
  spalten: number;
  zeilen?: number;
}

/** Der Kopf jeder Figuren-Nachricht — zugleich der laufende Zustand des Spiels. */
export interface Zustand {
  t: 'zustand';
  /** Version der Karte; ist sie neuer als die geladene, wird `karte.json` neu geholt. */
  kv: number;
  ort: string;
  /** Uhrzeit wie im Spiel: 630 = 6:30, 2400 = Mitternacht. */
  zeit: number;
  tag: number;
  saison: string;
  richtung: number;
  werkzeug: string | null;
  /** Typname des offenen Menüs im Spiel, sonst `null`. */
  menue: string | null;
  zelle: Zelle;
  /**
   * Was der Spielfaden je Stufe gebraucht hat (ms) und wie viele Aufsteller
   * es sind; `nachbarn` = Boden + Atlas aller Nachbarorte, je einmal.
   */
  ms?: {
    boden: number;
    atlas: number;
    figuren: number;
    fern?: number;
    aufsteller: number;
    orte?: number;
    nachbarn?: number;
    aufstellerAlle?: number;
  };
  figuren: Figur[];
}

/** Die Leute auf den Nachbarorten — seltener als die eigenen, ein eigener Atlas (16 × 6). */
export interface Fern {
  t: 'fern';
  zelle: Zelle;
  figuren: Figur[];
}

/** Auf dem Titelbild gibt es keine Welt — nur das. */
export interface Titel {
  t: 'titel';
  menue: string | null;
}

/** Was die Seite zurückschickt, etwa 30-mal je Sekunde. */
export interface Eingabe {
  t: 'eingabe';
  /** Laufrichtung in Kartenrichtung (x Osten, y Süden), Länge 0…1. */
  x: number;
  y: number;
  werkzeug: boolean;
  aktion: boolean;
  menue: boolean;
  links: boolean;
  rechts: boolean;
}

/**
 * Eine Binärnachricht: `[Art][Kopflänge, 4 Byte LE][Kopf-JSON][PNG des Figuren-Atlas]`
 * — Art 1 der eigene Ort (`Zustand`, 20/s), Art 2 die Nachbarorte (`Fern`, 5/s).
 */
export function leseFiguren(data: ArrayBuffer): { kopf: Zustand | Fern; png: Blob } | null {
  const bytes = new Uint8Array(data);
  if (bytes.length < 5 || (bytes[0] !== 1 && bytes[0] !== 2)) return null;
  const len = new DataView(data).getInt32(1, true);
  const kopf = JSON.parse(new TextDecoder().decode(bytes.subarray(5, 5 + len))) as Zustand | Fern;
  return { kopf, png: new Blob([bytes.subarray(5 + len)], { type: 'image/png' }) };
}

/**
 * Wohin die Landschaft rückt, wenn eine neue Lage kommt: Ein Ort, den die
 * Seite schon kennt (am liebsten der, in dem die Figur jetzt steht), bleibt,
 * wo er ist — so springt beim Ortswechsel nichts, die Welt verschiebt sich
 * nur. Kennt die Seite keinen (Tür, Innenraum), fängt sie bei 0, 0 neu an.
 *
 * `bekannt`: Lage der linken oberen Ecke in Seitenkoordinaten (Kacheln).
 * Ergebnis: was zu `ox`/`oy` der neuen Lage addiert wird.
 */
export function verschiebung(
  neu: Pick<OrtLage, 'name' | 'ox' | 'oy'>[],
  bekannt: ReadonlyMap<string, { x: number; y: number }>,
): { x: number; y: number } {
  for (const o of neu) {
    const alt = bekannt.get(o.name);
    if (alt) return { x: alt.x - o.ox, y: alt.y - o.oy };
  }
  return { x: 0, y: 0 };
}

/**
 * Wie dunkel es ist, als Faktor für das Licht (1 = Tag). Draußen wird es ab
 * 18 Uhr dunkler, ab 20 Uhr ist Nacht; drinnen bleibt es hell.
 */
export function tageslicht(zeit: number, draussen: boolean): number {
  if (!draussen) return 1;
  const minuten = Math.floor(zeit / 100) * 60 + (zeit % 100);
  const t = (minuten - 18 * 60) / 120;
  return 1 - 0.6 * Math.min(1, Math.max(0, t));
}
