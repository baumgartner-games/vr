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

/** `GET /karte.json` — der Ort, sein Boden als Bild und alles, was darauf steht. */
export interface Karte {
  /** Wächst mit jeder Änderung an Boden oder Aufstellern. */
  v: number;
  ort: string;
  breite: number;
  hoehe: number;
  draussen: boolean;
  boden: { url: string; w: number; h: number; pxProKachel: number };
  atlas: { url: string; w: number; h: number };
  aufsteller: AufstellerZeile[];
}

export interface Figur {
  /** Fußpunkt in Kacheln. */
  x: number;
  y: number;
  /** Zelle im Figuren-Atlas. */
  z: number;
  /** Die eigene Spielfigur. */
  ich: boolean;
  name: string;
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
  zelle: { w: number; h: number; ax: number; ay: number; spalten: number };
  /** Was der Spielfaden je Stufe gebraucht hat (ms) und wie viele Aufsteller es sind. */
  ms?: { boden: number; atlas: number; figuren: number; aufsteller: number };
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

/** Eine Binärnachricht: `[1][Kopflänge, 4 Byte LE][Kopf-JSON][PNG des Figuren-Atlas]`. */
export function leseFiguren(data: ArrayBuffer): { kopf: Zustand; png: Blob } | null {
  const bytes = new Uint8Array(data);
  if (bytes.length < 5 || bytes[0] !== 1) return null;
  const len = new DataView(data).getInt32(1, true);
  const kopf = JSON.parse(new TextDecoder().decode(bytes.subarray(5, 5 + len))) as Zustand;
  return { kopf, png: new Blob([bytes.subarray(5 + len)], { type: 'image/png' }) };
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
