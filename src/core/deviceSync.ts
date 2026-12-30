import type { MenuEntry } from '../ui/menu';
import { onDeviceChange } from './deviceChanges';
import { AutoSync } from './sync/baumgartner-sync-auto.js';
import type { SyncValue } from './sync/baumgartner-sync.js';

/**
 * **Gebaute Welten und Hexland-Stände auf allen Geräten** — über das eigene
 * Google Drive (Baumgartner Sync, kein Server).
 *
 * Abgeglichen wird, was jemand gebaut oder gespielt hat: jede Welt
 * (`worldKey`) und die Stände von Hexland. Bewegung, Grafik, Eingaben bleiben
 * je Gerät — Brille und Handy brauchen Verschiedenes.
 *
 * **Übernommen wird nur auf der Startseite.** Eine offene Welt hält ihren
 * Stand im Kopf und schriebe ihn beim nächsten Speichern über den geholten.
 * Im Spiel gehen Änderungen deshalb nur hinaus; was von anderen Geräten kommt,
 * wartet bis zum nächsten Start.
 */
const KEYS = /^(vr-welt:.+|hexland:(game|endless|world|creative))$/;
/** Hierhin wandert, was ein anderes Gerät ersetzt — genau ein Stand zurück. */
const BACKUP = 'abgleich-vorher:';
const LIST = 'staende';

let sync: AutoSync | null = null;

/**
 * Bei Welten steht die Schreibzeit vorn: Haben zwei Geräte vor dem allerersten
 * Abgleich dieselbe Welt gebaut, gewinnt der größere Text — so ist es der neuere.
 */
function pack(text: string): string {
  return `${/"saved":"([^"]*)"/.exec(text)?.[1] ?? ''}\n${text}`;
}

const unpack = (value: SyncValue): string => String(value).slice(String(value).indexOf('\n') + 1);

function read(store: Storage): Map<string, SyncValue> {
  const out = new Map<string, SyncValue>();
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key !== null && KEYS.test(key)) out.set(key, pack(store.getItem(key)!));
  }
  return out;
}

/** `onStart`: ob noch die Startseite steht. `applied`: neue Stände liegen im Speicher. */
export function startDeviceSync(onStart: () => boolean, applied: () => void): AutoSync | null {
  let store: Storage;
  try {
    store = globalThis.localStorage;
  } catch {
    return null;
  }
  sync = new AutoSync({
    app: 'vr',
    names: [LIST],
    store,
    // In der Brille zählt jedes Bild: Erst abgleichen, wenn eine Weile Ruhe ist.
    delay: 8000,
    read: () => new Map([[LIST, read(store)]]),
    write: (_name, wanted) => {
      const local = read(store);
      const changed = [...new Set([...wanted.keys(), ...local.keys()])].filter(
        (key) => KEYS.test(key) && wanted.get(key) !== local.get(key),
      );
      if (!changed.length) return;
      if (!onStart()) return changed;
      for (const key of changed) {
        const before = local.get(key);
        const next = wanted.get(key);
        if (before !== undefined) store.setItem(BACKUP + key, unpack(before));
        if (next === undefined) store.removeItem(key);
        else store.setItem(key, unpack(next));
      }
      applied();
    },
  });
  const started = sync;
  onDeviceChange(() => started.changed());
  return started;
}

/** Die Seite unter _Einstellungen_. Angemeldet wird auf der Startseite: Google öffnet dafür ein Fenster. */
export function deviceSyncMenu(refresh: () => void): MenuEntry[] {
  if (!sync) return [];
  const s = sync;
  const time = new Date(s.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const state = !s.on
    ? 'Aus. Anmelden geht auf der Startseite'
    : s.signedIn
      ? s.last
        ? `Abgeglichen, ${time} Uhr`
        : 'Angemeldet'
      : 'Google möchte eine neue Anmeldung, auf der Startseite';
  const base = { icon: 'settings', accent: 0x5ee0a0 } as const;
  return [
    {
      ...base,
      id: 'sync',
      label: 'Alle Geräte (Google)',
      sub: state,
      children: [
        {
          ...base,
          id: 'sync:now',
          label: 'Jetzt abgleichen',
          sub: state,
          disabled: !s.signedIn,
          run: () => void s.sync().then(refresh),
        },
        {
          ...base,
          id: 'sync:off',
          label: 'Abmelden',
          sub: 'Deine Welten bleiben auf diesem Gerät',
          disabled: !s.on,
          run: () => {
            s.signOut();
            refresh();
          },
        },
      ],
    },
  ];
}
