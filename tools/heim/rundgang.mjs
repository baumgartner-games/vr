/**
 * Rundgang auf dem Mac: ordnet Messwerte und Fotos den Räumen zu und führt Buch, was noch fehlt.
 * Rechnen tut `src/heim/rundgang.ts`, hier ist nur Ablage und Ablauf.
 *
 * Ablage in `Zuhause-Daten/raumfotos`: `<nr>.jpg` + `<nr>.json` (Kopflage, Linse, Lauf), `laeufe.json` (Lage je Lauf),
 * `punkte/<lauf>.txt` (Tiefenpunkte in cm), `STAND.json`. Fotos mit Menschen werden sofort verworfen.
 */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// --- Wo war die Kamera? ---
const mal = (a, c) => [a[3] * c[0] + a[0] * c[3] + a[1] * c[2] - a[2] * c[1], a[3] * c[1] - a[0] * c[2] + a[1] * c[3] + a[2] * c[0], a[3] * c[2] + a[0] * c[1] - a[1] * c[0] + a[2] * c[3], a[3] * c[3] - a[0] * c[0] - a[1] * c[1] - a[2] * c[2]];
export function blick(f) {
  const q = f.kopf.slice(3), l = f.linse ?? {}, [fx, fy] = l.innen ?? [], feld = l.feld ?? [f.b, f.h];
  let ort = f.kopf.slice(0, 3), dreh = q;
  // Das Bild ist ein Streifen aus der Mitte des quadratischen Sensors, volle Breite, weniger Höhe.
  // Die Drehung führt vom Kopf zur Linse, gebraucht wird die Gegenrichtung (nachgemessen am 25.12.2026, sonst 22° Fehler).
  // Meta gibt Ort und Drehung der Linse zum Kopf an, das Bild steht dort auf dem Kopf (y nach unten, z nach vorn).
  if (l.ort?.length === 3 && l.dreh?.length === 4) { const v = drehe(q, l.ort); ort = ort.map((x, i) => x + v[i]); dreh = mal(q, mal([-l.dreh[0], -l.dreh[1], -l.dreh[2], l.dreh[3]], [1, 0, 0, 0])); }
  return { ort, q: dreh, tx: fx ? feld[0] / 2 / fx : 0.73, ty: fy ? (feld[0] / f.b) * f.h / 2 / fy : 0.55 };
}
const drehe = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };

export async function rundgang({ daten, repo, esbuild, sagt, schaue, zuVoll = 1500 }) {
  const gd = join(daten, 'grundriss.json');
  if (!existsSync(gd)) return null;
  const b = await esbuild.build({ entryPoints: [join(repo, 'src/heim/rundgang.ts')], bundle: true, format: 'esm', write: false });
  const K = await import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].contents).toString('base64')}`);
  const G = JSON.parse(readFileSync(gd, 'utf8')), plan = new K.Plan(G), F = K.flaechen(plan), O = join(daten, 'raumfotos');
  for (const o of ['', 'punkte']) mkdirSync(join(O, o), { recursive: true, mode: 0o700 });
  const lies = (n, sonst) => (existsSync(join(O, n)) ? JSON.parse(readFileSync(join(O, n), 'utf8')) : sonst), schreibe = (n, x) => writeFileSync(join(O, n), JSON.stringify(x, null, 1), { mode: 0o600 });
  const laeufe = lies('laeufe.json', {}), einst = lies('einstellung.json', { an: true }), fotos = readdirSync(O).filter((f) => /^\d.*\.json$/.test(f)).sort().map((f) => lies(f));

  // --- Bild prüfen, bleibt auf diesem Mac ---
  const prog = join(daten, 'bau/bildpruefung'), quelle = join(repo, 'tools/heim/bildpruefung.swift');
  let pruefer = null; const wartet = [];
  if (!existsSync(prog) || statSync(prog).mtimeMs < statSync(quelle).mtimeMs) try { execFileSync('swiftc', ['-O', quelle, '-o', prog], { stdio: 'ignore', timeout: 180_000 }); } catch { sagt('Bildprüfung lässt sich nicht bauen, Rundgang-Fotos werden nicht behalten'); }
  function pruefe(f) {
    if (!existsSync(prog)) return Promise.resolve({ fehler: true });
    if (!pruefer) { pruefer = spawn(prog, [], { stdio: ['pipe', 'pipe', 'ignore'] }); let r = ''; pruefer.stdout.on('data', (d) => { r += d; const Z = r.split('\n'); r = Z.pop(); for (const l of Z) wartet.shift()?.(JSON.parse(l)); }); pruefer.on('exit', () => { pruefer = null; for (const w of wartet.splice(0)) w({ fehler: true }); }); }
    return new Promise((ok) => { wartet.push(ok); pruefer.stdin.write(`${f}\n`); });
  }

  function ordne() {
    const B = [];
    for (const f of fotos) {
      const r = laeufe[f.lauf]?.rig;
      if (!f.kopf) continue;
      if (!r) { f.raum = null; continue; }
      const c = K.blickIn(r, blick(f)), i = plan.raum(c.ort[0], c.ort[2]);
      f.raum = i < 0 ? null : G.raeume[i].id; f.wo = { ort: c.ort.map((x) => +x.toFixed(3)), q: c.q.map((x) => +x.toFixed(5)), tx: +c.tx.toFixed(4), ty: +c.ty.toFixed(4) };
      B.push(c);
    }
    return K.zaehle(plan, F, B);
  }
  let zahl = ordne();
  /** Handy ohne Ortsmessung: zählt, in wie viele Richtungen je Raum schon geschaut wurde (8 je Umdrehung). */
  const handy = (id) => new Set(fotos.filter((f) => f.gier !== undefined && f.raum === id).map((f) => ((Math.round(f.gier / 45) % 8) + 8) % 8)).size;
  const raeume = () => K.stand(plan, F, zahl).map((s) => { const h = handy(s.id); return { ...s, fotos: fotos.filter((f) => f.raum === s.id).length, anteil: Math.max(s.hat / s.soll, h / 8), handy: h }; });
  function merke() { zahl = ordne(); schreibe('STAND.json', { zeit: new Date().toISOString(), hoehe: Object.values(laeufe).map((l) => l.hoehe).filter(Boolean), raeume: raeume(), offen: fotos.filter((f) => !f.raum).length }); }
  const fuer = (g, hinweis) => ({ typ: 'rundgang', an: einst.an, grundriss: G, zahl, arbeit: arbeit(), rig: (g.lauf && laeufe[g.lauf]?.rig) ?? null, ...(hinweis ? { hinweis } : {}) });
  /** Wer am Modell arbeitet, schreibt `raumfotos/arbeit.json` {"raum":"bad","text":"Fliesen"} und löscht es danach. Älter als sechs Stunden zählt nicht. */
  function arbeit() {
    try { const d = join(O, 'arbeit.json'); if (Date.now() - statSync(d).mtimeMs > 6 * 3600e3) return null; const a = JSON.parse(readFileSync(d, 'utf8')); return G.raeume.some((r) => r.id === a.raum) ? { raum: a.raum, text: String(a.text ?? '').slice(0, 60) } : null; } catch { return null; }
  }
  let woran = JSON.stringify(arbeit());
  setInterval(() => { const n = JSON.stringify(arbeit()); if (n !== woran) { woran = n; melde(); } }, 3000).unref();
  const gaeste = new Set(), melde = (g, h) => { for (const x of gaeste) if (x.rundDran) x.sende(fuer(x, x === g ? h : undefined)); };

  function neuerLauf(g) { g.lauf = null; g.ortung = null; g.tipps = 0; g.gesagt = new Set(); }
  function anfang(g) { if (g.lauf) return; g.lauf = new Date().toISOString().replace(/[:.]/g, '-'); g.ortung = new K.Ortung(plan); g.gerechnet = 0; }
  /** Rechnet höchstens alle zwei Sekunden, bei bekannter Lage alle fünf. */
  function rechne(g) {
    const o = g.ortung, t = Date.now();
    if (t - g.gerechnet < (o.lage?.sicher ? 5000 : 2000)) return;
    const t0 = performance.now(), l = o.rechne(); g.gerechnet = Date.now();
    if (!l) return;
    const alt = laeufe[g.lauf]?.rig, h = o.hoehe();
    if (!g.log || t - g.log > 15_000) { g.log = t; sagt(`Ortung ${l.sicher ? 'sicher' : 'unsicher'}, Güte ${l.guete.toFixed(2)}, Vorsprung ${l.abstand.toFixed(2)}, ${o.zahl} Punkte, ${Math.round(performance.now() - t0)} ms${h ? `, Raumhöhe ${h}` : ''}`); }
    if (l.sicher) {
      const weit = alt ? Math.hypot(alt[0] - l.rig[0], alt[2] - l.rig[2]) + Math.abs(alt[3] - l.rig[3]) : 9;
      if (weit < 0.03 && laeufe[g.lauf].hoehe === (h ?? laeufe[g.lauf].hoehe)) return;
      laeufe[g.lauf] = { rig: l.rig, guete: +l.guete.toFixed(3), hoehe: h ?? laeufe[g.lauf]?.hoehe };
    } else if (alt) delete laeufe[g.lauf]; // verlaufen: lieber nichts behaupten
    else return;
    schreibe('laeufe.json', laeufe); merke(); melde();
  }

  const beschreibung = G.raeume.map((r) => `${r.id} (${r.name})`).join(', ');
  async function raumAus(jpeg) { const a = await schaue(jpeg, `In welchem Raum wurde das aufgenommen? Zur Wahl stehen: ${beschreibung}. Antworte nur mit der Kennung vor der Klammer, oder mit "unklar".`); return G.raeume.findIndex((r) => new RegExp(`\\b${r.id}\\b`).test(a)); }
  let nr = 0;
  async function behalte(f, jpeg) {
    if (fotos.length >= zuVoll) return { grund: 'voll' };
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${nr++ % 100}`, d = join(O, `${id}.jpg`);
    writeFileSync(d, Buffer.from(jpeg, 'base64'), { mode: 0o600 });
    const p = await pruefe(d), grund = p.fehler ? 'Prüfung' : p.menschen ? 'mensch' : p.hell < 28 ? 'dunkel' : p.scharf < 3 ? 'unscharf' : null;
    if (grund) { rmSync(d); sagt(`Rundgang-Foto verworfen: ${grund}`, JSON.stringify(p)); return { grund }; }
    Object.assign(f, { id, zeit: new Date().toISOString(), hell: p.hell, scharf: p.scharf }); fotos.push(f); schreibe(`${id}.json`, f);
    return { f };
  }
  const SATZ = { dunkel: 'Hier ist es zu dunkel für Fotos. Machst du mal Licht an?', mensch: 'Da war jemand im Bild, das Foto habe ich gleich gelöscht.' };

  return {
    begruesse(g) { neuerLauf(g); g.rundDran = true; gaeste.add(g); g.sende(fuer(g)); },
    weg(g) { gaeste.delete(g); },
    async nachricht(g, m) {
      if (m.typ === 'rundgang') { einst.an = Boolean(m.an); schreibe('einstellung.json', einst); melde(g, einst.an ? 'Gut, beim Laufen mache ich fehlende Fotos.' : 'Gut, ich mache keine Fotos mehr von selbst.'); return true; }
      if (m.typ === 'neuerLauf') { neuerLauf(g); g.sende(fuer(g)); return true; }
      if (!['pfad', 'tiefe'].includes(m.typ) && !(m.typ === 'bild' && m.wozu === 'rundgang')) return false;
      if (!einst.an) return true;
      anfang(g);
      if (m.typ === 'pfad') { g.ortung.gehe(m.kopf); rechne(g); return true; }
      if (m.typ === 'tiefe') { const p = m.p.map((x) => x / 100); g.ortung.messe(m.kopf, p); appendFileSync(join(O, 'punkte', `${g.lauf}.txt`), `${m.kopf.map((x) => x.toFixed(3)).join(' ')} | ${m.p.join(' ')}\n`, { mode: 0o600 }); rechne(g); return true; }
      const { ortung, lauf } = g, r = await behalte({ lauf, kopf: m.kopf, linse: m.linse, b: m.b, h: m.h }, m.jpeg);
      if (r.grund) { const s = SATZ[r.grund]; if (s && !g.gesagt.has(r.grund)) { g.gesagt.add(r.grund); g.sende(fuer(g, s)); } return true; }
      // Reichen die Messwerte nicht, hilft ein Blick aufs Bild: Küche oder Bad erkennt man sofort.
      if (!laeufe[lauf] && g.tipps < 6) { g.tipps++; const i = await raumAus(m.jpeg).catch(() => -1); if (i >= 0 && g.ortung === ortung) { ortung.tipp.push({ ort: m.kopf.slice(0, 3), raum: i }); sagt(`Foto sieht nach ${G.raeume[i].name} aus`); } }
      merke(); melde(); return true;
    },
    /** Handy im Browser: Bild und Blickrichtung, den Raum erkennt Claude am Bild. */
    async handy(m) {
      if (!einst.an) return { hinweis: 'Fotos beim Laufen sind ausgeschaltet.' };
      const r = await behalte({ lauf: String(m.lauf).replace(/[^\w-]/g, '').slice(0, 40), gier: Number(m.gier) || 0, nick: Number(m.nick) || 0, handy: true }, m.jpeg);
      if (r.grund) return { hinweis: SATZ[r.grund] ?? 'Verwackelt, halte kurz still.' };
      const i = await raumAus(m.jpeg).catch(() => -1);
      if (i >= 0) { r.f.raum = G.raeume[i].id; r.f.raumAusBild = true; schreibe(`${r.f.id}.json`, r.f); }
      merke(); return { raum: i < 0 ? null : G.raeume[i].id };
    },
    raeume,
    pruefe,
  };
}
