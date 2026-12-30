// Quelle: https://github.com/baumgartner-software/baumgartner-sync. Nur dort ändern. In den Projekten liegen Kopien, neu holen mit holen.mjs (siehe README).
// Baumgartner Sync, automatischer Teil: gleicht beim Öffnen, nach Änderungen, beim Zurückkehren und wieder mit Netz ab.
// Braucht baumgartner-sync.js. Texte und Aussehen (Klasse .bsync) bestimmt die App.
import { CLIENT_ID, DriveStorage, GoogleLogin, Sync, SyncState } from './baumgartner-sync.js';

export const TEXTS_DE = {
  offer: 'Mit Google auf allen Geräten abgleichen', login: 'Mit Google anmelden', sync: 'Jetzt abgleichen', off: 'Abmelden', running: 'Gleicht ab …', done: (time) => `✓ Mit Google abgeglichen, ${time} Uhr`, expired: (time) => `Zuletzt abgeglichen: ${time} Uhr. Google möchte eine neue Anmeldung.`,
  errors: {
    login: '', closed: 'Das Google Fenster wurde geschlossen. Es wurde nichts abgeglichen.', popup: 'Dein Browser hat das Google Fenster blockiert. Erlaube Pop-ups für diese Seite und tippe noch einmal.',
    denied: 'Ohne die Freigabe geht der Abgleich nicht. Setze im Google Fenster den Haken und tippe noch einmal.', offline: 'Gerade keine Verbindung. Deine Änderungen bleiben auf dem Gerät und kommen später nach.',
    format: 'Die Datei im Google Drive ist nicht lesbar. Es wurde nichts geändert.', newer: 'Ein anderes Gerät nutzt schon eine neuere Version. Lade diese Seite neu.', other: 'Der Abgleich hat gerade nicht geklappt. Auf diesem Gerät ist nichts verloren.',
  },
};
export const TEXTS_EN = {
  offer: 'Sync all devices with Google', login: 'Sign in with Google', sync: 'Sync now', off: 'Sign out', running: 'Syncing …', done: (time) => `✓ Synced with Google, ${time}`, expired: (time) => `Last synced: ${time}. Google asks you to sign in again.`,
  errors: {
    login: '', closed: 'The Google window was closed. Nothing was synced.', popup: 'Your browser blocked the Google window. Allow pop-ups for this page and tap again.', denied: 'Sync needs your permission. Tick the box in the Google window and tap again.',
    offline: 'No connection right now. Your changes stay on this device and will follow later.', format: 'The file in Google Drive cannot be read. Nothing was changed.', newer: 'Another device already uses a newer version. Reload this page.', other: 'Sync did not work this time. Nothing is lost on this device.',
  },
};

export class AutoSync {
  #app; #names; #read; #write; #store; #login; #sync; #state; #timer = 0; #delay; #views = new Set();
  on = false; ready = false; busy = false; error = ''; last = 0;
  /**
   * read(): Map von Listenname auf Map (Schlüssel auf Wert), der jetzige Stand auf diesem Gerät. Darf ein Promise sein.
   * write(name, werte): übernimmt den zusammengeführten Stand einer Liste. Darf Schlüssel zurückgeben, die noch nicht übernommen werden konnten, sie kommen beim nächsten Mal wieder.
   */
  constructor({ app, names, read, write, store = globalThis.localStorage, delay = 1500, clientId = CLIENT_ID, storage }) {
    this.#app = app; this.#names = names; this.#read = read; this.#write = write; this.#store = store; this.#delay = delay;
    this.#login = new GoogleLogin({ clientId, key: `${app}-sync-google`, store });
    this.storage = storage ?? new DriveStorage(this.#login); this.#sync = new Sync({ app, names, storage: this.storage });
    this.on = this.#get('on') === 'yes'; this.last = Number(this.#get('last')) || 0;
    try { this.#state = SyncState.parse(this.#get('state'), app, names); } catch { this.#state = null; }
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.sync(); }); addEventListener('online', () => void this.sync()); }
  }
  get signedIn() { return this.on && this.#login.token !== null; }
  /** Nach jeder Änderung auf diesem Gerät aufrufen. Ohne Anmeldung kostet das nichts. */
  changed() { if (!this.signedIn) return; clearTimeout(this.#timer); this.#timer = setTimeout(() => void this.sync(), this.#delay); }
  async sync() {
    if (!this.signedIn) { this.#show(); return; }
    clearTimeout(this.#timer); this.busy = true; this.#show();
    const skipped = new Map();
    try {
      await this.#sync.run(() => this.#local(), async (state) => { skipped.clear(); for (const n of this.#names) for (const k of (await this.#write(n, state.values(n), state)) ?? []) skipped.set(JSON.stringify([n, k]), [n, k]); this.#merged = state; });
      // Was hier noch nicht angekommen ist, gilt als unbekannt. Sonst sähe es beim nächsten Mal aus wie gelöscht
      for (const [n, k] of skipped.values()) { const alt = this.#state?.lists.get(n).get(k); if (alt) this.#merged.lists.get(n).set(k, alt); else this.#merged.lists.get(n).delete(k); }
      this.#state = this.#merged; this.#set('state', JSON.stringify({ app: this.#app, ...this.#state.toJSON() })); this.error = ''; this.last = Date.now(); this.#set('last', String(this.last));
    } catch (e) { this.error = e.code ?? 'other'; if (!e.code) console.error('Baumgartner Sync', e); }
    this.busy = false; this.#show();
  }
  #merged = null;
  /** Letzter gemeinsamer Stand, ergänzt um alles, was sich hier seitdem geändert hat. Beim allerersten Mal gilt Vorhandenes als älteste Änderung. */
  async #local() {
    const now = this.#state ? Date.now() : 1, s = new SyncState(this.#names), values = await this.#read();
    if (this.#state) s.merge(this.#state);
    for (const n of this.#names) s.record(n, values.get(n) ?? new Map(), now);
    return s;
  }
  /** Lädt das Anmeldeskript von Google. Erst danach ist der Knopf aktiv. */
  prepare() { return GoogleLogin.prepare().then(() => { if (!this.ready) { this.ready = true; this.#show(); } }, () => { this.error = 'offline'; this.#show(); }); }
  /** Direkt aus einem Tippen heraus aufrufen. */
  signIn() { return this.#login.request().then(() => { this.on = true; this.#set('on', 'yes'); return this.sync(); }, (e) => { this.error = e.code ?? 'other'; this.#show(); }); }
  /** Abmelden: ab jetzt gleicht dieses Gerät nichts mehr ab. Alle Daten bleiben auf dem Gerät und im Google Drive. */
  signOut() { this.#login.forget(); clearTimeout(this.#timer); this.on = false; this.error = ''; this.last = 0; this.#set('on', ''); this.#set('last', ''); this.#show(); }
  /**
   * Knopf samt Meldung. full: mit „Abmelden“. Vor dem ersten Tippen lädt die Seite nichts von Google, darum braucht das Einschalten zweimal Tippen: anbieten, dann anmelden.
   */
  view({ texts = TEXTS_DE, full = false, locale = 'de-DE', button = () => document.createElement('button') } = {}) {
    const box = document.createElement('div'); box.className = 'bsync'; const v = { wanted: full || this.on };
    const knopf = (text, tun, disabled = false) => { const b = button(); b.type = 'button'; b.textContent = text; b.disabled = disabled; b.addEventListener('click', tun); return b; };
    v.draw = () => {
      if (v.shown && !box.isConnected) { this.#views.delete(v); return; }
      if (box.isConnected) v.shown = true;
      const da = this.signedIn, teile = [];
      if ((v.wanted || this.on) && !da && !this.ready && !v.asked) { v.asked = true; void this.prepare(); }
      if (!da && !v.wanted && !this.on) teile.push(knopf(texts.offer, () => { v.wanted = true; v.asked = false; v.draw(); }));
      else if (!da) teile.push(knopf(this.on ? texts.sync : texts.login, () => void this.signIn(), !this.ready));
      else if (full) teile.push(knopf(texts.sync, () => void this.sync(), this.busy));
      if (full && this.on) teile.push(knopf(texts.off, () => this.signOut()));
      const text = this.error ? texts.errors[this.error] ?? texts.errors.other : this.busy ? texts.running : this.on && this.last ? (da ? texts.done : texts.expired)(AutoSync.#time(this.last, locale)) : '';
      if (text) { const p = document.createElement('p'); p.setAttribute('role', 'status'); p.textContent = text; teile.push(p); }
      box.replaceChildren(...teile);
    };
    this.#views.add(v); v.draw(); return box;
  }
  /** Uhrzeit, bei einem anderen Tag mit Datum */
  static #time(ms, locale) { const d = new Date(ms), heute = d.toDateString() === new Date().toDateString(); return d.toLocaleString(locale, { ...(!heute && { day: 'numeric', month: 'long' }), hour: '2-digit', minute: '2-digit' }); }
  #show() { for (const v of this.#views) v.draw(); }
  #get(k) { try { return this.#store.getItem(`${this.#app}-sync-${k}`); } catch { return null; } }
  #set(k, v) { try { if (v) this.#store.setItem(`${this.#app}-sync-${k}`, v); else this.#store.removeItem(`${this.#app}-sync-${k}`); } catch { /* privater Modus oder voll */ } }
}
