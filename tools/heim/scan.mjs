/**
 * Raum scannen auf dem Mac: legt Bilder, Kopflagen und Tiefenpunkte in `Zuhause-Daten/scans/<id>` ab und meldet,
 * welche Stellen noch fehlen. Danach rechnet `splat.py` von selbst (`SPLAT.log` im selben Ordner).
 *
 * `bilder/<nr>.jpg`, `lagen.jsonl` (je Bild eine Zeile), `punkte.txt` (Kopf | Punkte in cm), `scan.json`.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { blick } from './rundgang.mjs';

export async function scanner({ daten, repo, esbuild, sagt, pruefe, melde }) {
  const b = await esbuild.build({ entryPoints: [join(repo, 'src/heim/scan.ts')], bundle: true, format: 'esm', write: false });
  const { Abdeckung } = await import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].contents).toString('base64')}`);
  const laufend = new Map(), nr = (n) => String(n).padStart(4, '0');

  function oeffne(id) {
    const o = join(daten, 'scans', id), neu = !existsSync(o);
    mkdirSync(join(o, 'bilder'), { recursive: true, mode: 0o700 });
    const alt = existsSync(join(o, 'lagen.jsonl')) ? readFileSync(join(o, 'lagen.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const s = { id, o, zahl: alt.length, nr: alt.length ? Math.max(...alt.map((x) => x.nr)) + 1 : 0, abschnitt: alt.length ? Math.max(...alt.map((x) => x.abschnitt)) : 0, A: new Abdeckung(), foto: null, kopf: [0, 1.6, 0], weg: { mensch: 0, unscharf: 0, dunkel: 0 }, zuletzt: Date.now(), gemeldet: 0, arbeit: Promise.resolve() };
    if (neu) sagt('Scan beginnt', id);
    laufend.set(id, s); return s;
  }
  const stand = (s) => ({ typ: 'scan', id: s.id, bilder: s.zahl, ...s.A.stand(s.kopf) });
  function zeige(g, s, sofort) { if (!sofort && Date.now() - s.gemeldet < 700) return; s.gemeldet = Date.now(); g.sende(stand(s)); }

  async function nimm(g, s, m) {
    const n = s.nr++, d = join(s.o, 'bilder', `${nr(n)}.jpg`), f = { nr: n, abschnitt: s.abschnitt, kopf: m.kopf, linse: m.linse, b: m.b, h: m.h };
    writeFileSync(d, Buffer.from(m.jpeg, 'base64'), { mode: 0o600 });
    const p = await pruefe(d), grund = p.fehler ? null : p.menschen ? 'mensch' : p.hell < 28 ? 'dunkel' : p.scharf < 3 ? 'unscharf' : null;
    if (grund) {
      rmSync(d); s.weg[grund]++;
      if (grund !== 'unscharf' && s.weg[grund] === 3) g.sende({ ...stand(s), hinweis: grund === 'dunkel' ? 'Es ist zu dunkel. Machst du mal Licht an?' : 'Da ist jemand im Bild. Solche Bilder lösche ich gleich.' });
      return;
    }
    appendFileSync(join(s.o, 'lagen.jsonl'), `${JSON.stringify({ ...f, auge: blick(f), hell: p.hell, scharf: p.scharf })}\n`, { mode: 0o600 });
    s.zahl++; s.foto = { zeit: Date.now(), blick: blick(f) }; zeige(g, s);
  }
  async function beende(s) {
    if (!laufend.delete(s.id)) return;
    await s.arbeit;
    writeFileSync(join(s.o, 'scan.json'), JSON.stringify({ zeit: new Date().toISOString(), bilder: s.zahl, abschnitte: s.abschnitt + 1, verworfen: s.weg, anteil: s.A.stand(s.kopf).anteil }, null, 1), { mode: 0o600 });
    sagt(`Scan fertig: ${s.zahl} Bilder, verworfen ${JSON.stringify(s.weg)}`);
    if (s.zahl >= 30) rechne(s.o); else melde('Das waren zu wenige Bilder für den Raum, versuch es noch einmal und geh langsamer.');
  }
  function rechne(o) {
    const log = openSync(join(o, 'SPLAT.log'), 'a', 0o600);
    const p = spawn(process.env.SPLAT_PYTHON ?? 'python3', ['-u', join(repo, 'tools/heim/splat.py'), o], { stdio: ['ignore', log, log] });
    sagt('Splat wird gerechnet', o);
    p.on('exit', (c, sig) => { sagt('Splat', c === 0 ? 'fertig' : `gescheitert (${c ?? sig})`); melde(c !== 0 ? 'Aus dem Scan ist nichts Brauchbares geworden, die Bilder sind aber noch da.' : 'Der gescannte Raum ist fertig gerechnet.'); });
    p.on('error', (e) => sagt('Splat', e.message));
  }
  // Brille abgesetzt oder Netz weg: nach zehn Minuten Stille zählt der Scan als beendet.
  setInterval(() => { for (const s of laufend.values()) if (Date.now() - s.zuletzt > 600_000) void beende(s); }, 30_000).unref();

  async function nachricht(g, m) {
    if (m.typ === 'scan') {
      const id = String(m.id ?? '').replace(/[^\w-]/g, '').slice(0, 40);
      if (m.an) { const s = laufend.get(id) ?? oeffne(id || new Date().toISOString().replace(/[:.]/g, '-')); g.scan = s; zeige(g, s, true); return true; }
      const s = g.scan; g.scan = null; g.sende({ typ: 'scan', id: '', bilder: 0, luecken: [], flaeche: [], anteil: 0 });
      if (s) await beende(s);
      return true;
    }
    const s = g.scan;
    if (!s) return false;
    s.zuletzt = Date.now();
    if (m.typ === 'neuerLauf') { s.abschnitt++; s.A.leere(); s.foto = null; return false; }
    if (m.typ === 'tiefe') {
      s.kopf = m.kopf.slice(0, 3);
      appendFileSync(join(s.o, 'punkte.txt'), `${s.abschnitt} ${m.kopf.map((x) => x.toFixed(4)).join(' ')} | ${m.p.join(' ')}\n`, { mode: 0o600 });
      s.A.messe(m.p.map((x) => x / 100), s.foto && Date.now() - s.foto.zeit < 700 ? s.foto.blick : null); zeige(g, s); return true;
    }
    if (m.typ === 'bild' && m.wozu === 'scan') { s.arbeit = s.arbeit.then(() => nimm(g, s, m)).catch((e) => sagt('Scanbild', e.message)); return true; }
    return m.typ === 'pfad';
  }
  /** Ein hochgeladenes Video: gleicher Weg, nur ohne Lagen und Tiefe. */
  function video(strom, fertig) {
    const o = join(daten, 'scans', new Date().toISOString().replace(/[:.]/g, '-')); mkdirSync(o, { recursive: true, mode: 0o700 });
    const f = createWriteStream(join(o, 'video.mp4'), { mode: 0o600 }); let n = 0;
    strom.on('data', (d) => { n += d.length; if (n > 4e9) strom.destroy(); });
    strom.on('aborted', () => { f.destroy(); rmSync(o, { recursive: true }); });
    strom.pipe(f); f.on('finish', () => { sagt(`Video da, ${n >> 20} MB`); rechne(o); fertig(); });
  }
  return { nachricht, video };
}
