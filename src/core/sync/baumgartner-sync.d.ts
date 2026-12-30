// Quelle: https://github.com/baumgartner-software/baumgartner-sync. Nur dort ändern. In den Projekten liegen Kopien, neu holen mit holen.mjs (siehe README).
export const CLIENT_ID: string;
export type SyncValue = number | string;
export class SyncError extends Error { constructor(code: string, detail?: string); code: string }
export class GoogleLogin { constructor(o: { clientId: string; key: string; store?: Storage }); get token(): string | null; static prepare(): Promise<void>; request(): Promise<void>; forget(): void }
export class DriveStorage {
  constructor(login: { token: string | null; forget(): void }, fetcher?: typeof fetch);
  isAvailable(): Promise<boolean>; exists(path: string): Promise<boolean>; readFile(path: string): Promise<string>; writeFile(path: string, data: string): Promise<void>; getModifiedAt(path: string): Promise<Date | null>;
  find(path: string): Promise<{ id: string; modifiedTime: string }[]>; read(id: string): Promise<string>; write(path: string, data: string, id?: string): Promise<void>; remove(path: string): Promise<void>;
}
export class SyncState {
  constructor(names: readonly string[]); lists: Map<string, Map<string, [SyncValue | null, number]>>;
  static parse(text: string | null, app: string, names: readonly string[]): SyncState;
  toJSON(): unknown; record(name: string, values: ReadonlyMap<string, SyncValue>, now?: number): void; merge(other: SyncState): void; values(name: string): Map<string, SyncValue>;
}
