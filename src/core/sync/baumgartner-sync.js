// Quelle: https://github.com/baumgartner-software/baumgartner-sync. Nur dort ändern. In den Projekten liegen Kopien, neu holen mit holen.mjs (siehe README).
// Baumgartner Sync: gleicht kleine Listen über das eigene Google Drive ab. Ein Google Projekt für alle Apps, je App eine eigene Datei.
// Ohne Abhängigkeiten, läuft auf jeder statischen Webseite. Die Datei liegt im versteckten App Ordner (Recht drive.appdata), an andere Dateien im Drive kommt die App nicht.
// DriveStorage passt auf CloudKvBackupStorage aus repo-depkit-common-ui (Geonexia, Punktlandung).

/** Client ID (Webanwendung) aus dem Google Projekt „Baumgartner Sync“. Nicht geheim. Leer heißt: Abgleich ist aus und nirgends zu sehen. */
export const CLIENT_ID = '313565920247-uu7lmrvpibr2n5bkioiioo2n0pa0clvb.apps.googleusercontent.com';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const LOGIN_SCRIPT = 'https://accounts.google.com/gsi/client';
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

/** code: 'login' (neu anmelden), 'closed' (Fenster geschlossen), 'popup' (Fenster blockiert), 'denied' (Recht fehlt), 'offline', 'format' (Datei unlesbar), 'newer' (Datei stammt von neuerer Version), 'google' (sonstiger Fehler) */
export class SyncError extends Error {
  constructor(code, detail = '') { super(detail ? `${code}: ${detail}` : code); this.code = code; }
}

// ---- Anmeldung ----
export class GoogleLogin {
  static #script = null;
  #clientId; #store; #key; #token = null;
  /** key: Name im localStorage. Dort liegt nur der kurzlebige Zugang (etwa eine Stunde, nur für den App Ordner), nie ein Passwort. */
  constructor({ clientId, key, store = globalThis.localStorage }) {
    this.#clientId = clientId; this.#store = store; this.#key = key;
    try { const t = JSON.parse(store.getItem(key)); if (typeof t?.value === 'string' && Number.isFinite(t.until)) this.#token = t; } catch { /* kein Speicher oder kaputter Eintrag */ }
  }
  /** Gültiger Zugang oder null, öffnet nie ein Fenster. */
  get token() { return this.#token && this.#token.until > Date.now() ? this.#token.value : null; }
  /** Lädt das Anmeldeskript. Vor dem Tippen aufrufen, sonst blockiert Safari das Fenster. */
  static prepare() {
    GoogleLogin.#script ??= new Promise((ok, nein) => {
      if (globalThis.google?.accounts?.oauth2) { ok(); return; }
      const s = document.createElement('script'); s.src = LOGIN_SCRIPT; s.async = true; s.onload = () => ok();
      s.onerror = () => { s.remove(); GoogleLogin.#script = null; nein(new SyncError('offline')); };
      document.head.append(s);
    });
    return GoogleLogin.#script;
  }
  /** Öffnet das Google Fenster. Direkt aus einem Tippen heraus aufrufen, prepare() muss fertig sein. */
  request() {
    return new Promise((ok, nein) => {
      const o = globalThis.google?.accounts?.oauth2; if (!o) { nein(new SyncError('offline')); return; }
      o.initTokenClient({ client_id: this.#clientId, scope: SCOPE, prompt: '',
        callback: (r) => {
          if (r.error) { nein(new SyncError(r.error === 'access_denied' ? 'denied' : 'google', r.error)); return; }
          if (!o.hasGrantedAllScopes(r, SCOPE)) { nein(new SyncError('denied')); return; }
          this.#keep({ value: r.access_token, until: Date.now() + (Number(r.expires_in) - 60) * 1000 }); ok();
        },
        error_callback: (e) => nein(new SyncError(e.type === 'popup_closed' ? 'closed' : e.type === 'popup_failed_to_open' ? 'popup' : 'google', e.type)) }).requestAccessToken();
    });
  }
  forget() { this.#keep(null); }
  #keep(t) { this.#token = t; try { if (t) this.#store.setItem(this.#key, JSON.stringify(t)); else this.#store.removeItem(this.#key); } catch { /* gilt nur bis zum Schließen */ } }
}

// ---- Ablage im versteckten App Ordner ----
export class DriveStorage {
  #login; #fetch;
  constructor(login, fetcher = (...a) => fetch(...a)) { this.#login = login; this.#fetch = fetcher; }
  async isAvailable() { return this.#login.token !== null; }
  async exists(path) { return (await this.find(path)).length > 0; }
  async readFile(path) { const [f] = await this.find(path); if (!f) throw new SyncError('google', 'Datei fehlt'); return this.read(f.id); }
  async getModifiedAt(path) { const [f] = await this.find(path); return f ? new Date(f.modifiedTime) : null; }
  async writeFile(path, data) { const [f] = await this.find(path); await this.write(path, data, f?.id); }
  /** Alle Dateien dieses Namens, älteste zuerst. Zwei gibt es nur, wenn zwei Geräte gleichzeitig das erste Mal abgleichen. */
  async find(path) {
    const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name = '${DriveStorage.name(path)}' and trashed = false`, orderBy: 'createdTime', fields: 'files(id,modifiedTime)', pageSize: '20' });
    return (await (await this.#ask(`${FILES}?${q}`)).json()).files ?? [];
  }
  async read(id) { return (await this.#ask(`${FILES}/${encodeURIComponent(id)}?alt=media`)).text(); }
  async write(path, data, id) {
    if (id) { await this.#ask(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: data }); return; }
    const teil = `baumgartner-sync-${Date.now()}`, kopf = JSON.stringify({ name: DriveStorage.name(path), parents: ['appDataFolder'], mimeType: 'application/json' });
    await this.#ask(`${UPLOAD}?uploadType=multipart`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${teil}` }, body: `--${teil}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${kopf}\r\n--${teil}\r\nContent-Type: application/json\r\n\r\n${data}\r\n--${teil}--` });
  }
  async remove(path) { for (const f of await this.find(path)) await this.#ask(`${FILES}/${encodeURIComponent(f.id)}`, { method: 'DELETE' }); }
  static name(path) { const n = path.split('/').join(''); if (!/^[\w.-]+$/.test(n)) throw new SyncError('google', 'Dateiname'); return n; }
  async #ask(url, init = {}) {
    const t = this.#login.token; if (!t) throw new SyncError('login');
    const r = await this.#fetch(url, { ...init, cache: 'no-store', headers: { ...init.headers, Authorization: `Bearer ${t}` } }).catch(() => { throw new SyncError('offline'); });
    if (r.status === 401) { this.#login.forget(); throw new SyncError('login'); }
    if (!r.ok) throw new SyncError('google', String(r.status));
    return r;
  }
}

// ---- Zusammenführen: je Eintrag [Wert, Zeitpunkt], Wert null heißt entfernt, die neueste Änderung gilt ----
// Bei gleichem Zeitpunkt muss auf jedem Gerät derselbe Wert gewinnen: vorhanden vor entfernt, sonst der größere
const newer = (a, b) => (a[1] !== b[1] ? a[1] > b[1] : a[0] !== b[0] && a[0] !== null && (b[0] === null || a[0] > b[0]));
const isValue = (v) => v === null || typeof v === 'string' || Number.isFinite(v);
export class SyncState {
  /** names: Namen der Listen. Jede Liste ist eine Map von Schlüssel auf eine Zahl oder einen Text (innerhalb einer Liste immer dieselbe Art). */
  constructor(names) { this.lists = new Map(names.map((n) => [n, new Map()])); }
  static parse(text, app, names) {
    const d = (() => { try { return JSON.parse(text); } catch { return null; } })();
    if (!d || d.app !== app || typeof d.lists !== 'object' || !d.lists) throw new SyncError('format');
    if (d.version !== 1) throw new SyncError('newer');
    const s = new SyncState(names);
    for (const n of names) for (const [k, e] of Object.entries(d.lists[n] ?? {})) {
      if (k.length < 300 && Array.isArray(e) && isValue(e[0]) && Number.isFinite(e[1])) s.lists.get(n).set(k, [e[0], e[1]]);
    }
    return s;
  }
  toJSON() { return { version: 1, lists: Object.fromEntries([...this.lists].map(([n, m]) => [n, Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : 1)))])) }; }
  /** Übernimmt den jetzigen Stand einer Liste und stempelt nur, was sich geändert hat. */
  record(name, values, now = Date.now()) {
    const m = this.lists.get(name);
    for (const [k, v] of values) { const e = m.get(k); if (!e || e[0] !== v) m.set(k, [v, Math.max(now, (e?.[1] ?? 0) + 1)]); }
    for (const [k, e] of m) if (e[0] !== null && !values.has(k)) m.set(k, [null, Math.max(now, e[1] + 1)]);
  }
  merge(other) { for (const [n, m] of this.lists) for (const [k, e] of other.lists.get(n) ?? []) { const o = m.get(k); if (!o || newer(e, o)) m.set(k, e); } }
  /** Vorhandene Einträge, älteste zuerst. */
  values(name) { return new Map([...this.lists.get(name)].filter(([, e]) => e[0] !== null).sort((a, b) => a[1][1] - b[1][1]).map(([k, e]) => [k, e[0]])); }
}

// ---- Abgleich einer App ----
export class Sync {
  #app; #names; #storage; #running = null; #again = false;
  constructor({ app, names, storage }) { this.#app = app; this.#names = names; this.#storage = storage; }
  get path() { return `/${this.#app}-sync.json`; }
  /** Holt, führt zusammen, meldet das Ergebnis über apply(state) und schreibt nur bei Unterschieden. Läuft schon einer, folgt danach noch einer. */
  run(getState, apply) {
    if (this.#running) { this.#again = true; return this.#running; }
    this.#running = this.#loop(getState, apply).finally(() => { this.#running = null; });
    return this.#running;
  }
  async #loop(getState, apply) { do { this.#again = false; await this.#once(getState, apply); } while (this.#again); }
  async #once(getState, apply) {
    const files = await this.#storage.find(this.path), texts = await Promise.all(files.map((f) => this.#storage.read(f.id)));
    const remote = texts.map((t) => SyncState.parse(t, this.#app, this.#names)), state = await getState(); // erst lesen, dann den aktuellen Stand holen: so geht keine Änderung verloren, die beim Warten passiert
    for (const r of remote) state.merge(r);
    await apply(state);
    const text = JSON.stringify({ app: this.#app, ...state.toJSON() });
    if (!remote.length || text !== JSON.stringify({ app: this.#app, ...remote[0].toJSON() })) await this.#storage.write(this.path, text, files[0]?.id);
  }
}
