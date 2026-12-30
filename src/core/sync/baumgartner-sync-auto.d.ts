// Quelle: https://github.com/baumgartner-software/baumgartner-sync. Nur dort ändern. In den Projekten liegen Kopien, neu holen mit holen.mjs (siehe README).
import type { DriveStorage, SyncState, SyncValue } from './baumgartner-sync.js';
export interface SyncTexts { offer: string; login: string; sync: string; off: string; running: string; done: (time: string) => string; expired: (time: string) => string; errors: Record<string, string> }
export const TEXTS_DE: SyncTexts;
export const TEXTS_EN: SyncTexts;
type Values = ReadonlyMap<string, ReadonlyMap<string, SyncValue>>;
type Skipped = Iterable<string> | undefined | void;
export interface AutoSyncOptions {
  app: string; names: readonly string[]; read: () => Values | Promise<Values>;
  write: (name: string, values: Map<string, SyncValue>, state: SyncState) => Skipped | Promise<Skipped>;
  store?: Storage; delay?: number; clientId?: string; storage?: DriveStorage;
}
export class AutoSync {
  constructor(o: AutoSyncOptions); readonly on: boolean; readonly ready: boolean; readonly busy: boolean; readonly error: string; readonly last: number; readonly signedIn: boolean; readonly storage: DriveStorage;
  changed(): void; sync(): Promise<void>; prepare(): Promise<void>; signIn(): Promise<void>; signOut(): void;
  view(o?: { texts?: SyncTexts; full?: boolean; locale?: string; button?: () => HTMLButtonElement }): HTMLDivElement;
}
