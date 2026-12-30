/**
 * **„Hier wurde ein Stand gespeichert"** — die eine Zeile zwischen den
 * Speichern der Welten und dem Abgleich zwischen Geräten (`deviceSync.ts`).
 * Eigene Datei, damit ein Speicher den Abgleich nicht mitlädt.
 */
let listener: (() => void) | null = null;

export function onDeviceChange(run: () => void): void {
  listener = run;
}

export function deviceSyncChanged(): void {
  listener?.();
}
