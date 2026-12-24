// Bilder einer Foto-Welt: node tools/heim/foto-bilder.mjs <ziel-ordner> [ort] [name:x:z:nach-x:nach-z:neigung[:abend] …]. Braucht den laufenden Server.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
const [ziel = '/tmp', ort = 'Haus unten', ...blicke] = process.argv.slice(2), k = readFileSync(join(homedir(), 'Documents/Zuhause-Daten/schluessel'), 'utf8').trim();
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] }), s = await b.newPage({ viewport: { width: 1280, height: 800 } });
let fehler = 0;
s.on('pageerror', (e) => { fehler++; console.log('FEHLER', e.message); });
s.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 600)); });
await s.goto(`http://localhost:8461/?test#k=${k}`);
await s.waitForFunction('window.heim?.verbunden');
await s.evaluate((o) => window.heim.sende({ typ: 'ort', name: o }), ort);
await s.waitForFunction('window.heim.foto?.kopf', null, { timeout: 60000 });
await s.waitForTimeout(2500);
const bild = async (n, g, ni, x, z) => { await s.evaluate(`zeige(${g},${ni},${x},${z})`); await s.waitForTimeout(1800); await s.screenshot({ path: `${ziel}/${n}.png` }); };
for (const q of blicke) {
  const [n, x, z, nx, nz, ni = -0.12, abend] = q.split(':'); await s.evaluate(`heim.foto.licht(${!!abend})`); if (abend) await s.waitForTimeout(1500);
  await bild(n, Math.atan2(x - nx, z - nz), ni, x, z);
}
if (blicke.length) { console.log('Fehler:', fehler); await b.close(); process.exit(); }
await bild('f1', 0.73, -0.08, 4.3, 3.75);
await bild('f2', -2.4, -0.12, 1.6, 1.2);
await s.evaluate('heim.foto.licht(true)'); await s.waitForTimeout(2500);
await bild('f3', 0.73, -0.08, 4.3, 3.75);
await bild('f4', -2.4, -0.12, 1.6, 1.2);
await s.evaluate('heim.foto.licht(false)');
if (ort === 'Haus unten') {
  await s.evaluate(`heim.krabbe.x=3.1;heim.krabbe.z=2.9;heim.krabbe.weg=[];heim.krabbe.blick=[4.3,3.9];heim.krabbe.tun='winkt';heim.naechstesTun=1e9;heim.sage('Hier wohnen wir bald. Halte A und sprich mit mir.')`);
  await bild('f5', 0.85, -0.45, 4.2, 3.9);
  await s.evaluate('heim.foto.kopf.tueren.forEach((t,i)=>{if(t.moebel&&t.raum===0)heim.foto.schalte(i)})');
  await bild('f6', 0.9, -0.2, 3.4, 3.4);
  await s.evaluate(`heim.foto.kopf.tueren.forEach((t,i)=>{if(t.moebel&&t.raum===0)heim.foto.schalte(i)});heim.nachricht('{"typ":"xray","an":true}')`);
  await bild('f7', 0.73, -0.08, 4.3, 3.75);
}
console.log('Fehler:', fehler); await b.close();
