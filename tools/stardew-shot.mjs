/**
 * **Bild vom Stardew-Diorama** — öffnet `stardew.html` gegen das laufende
 * Spiel (Mod `native/stardew-vr-mod/`, `npm run dev`), wartet, bis Karte und
 * Figuren da sind, lässt die Figur auf Wunsch ein Stück laufen und schießt.
 *
 *   node tools/stardew-shot.mjs <basis-url> <ausgabe.png> [tisch|kopf] [laufen-ms] [sim]
 *
 * `laufen-ms` > 0 drückt so lange den Stick nach vorn (Fernsteuerung
 * `bgvrStardew.fern`) — der Beweis, dass die Eingabe im Spiel ankommt.
 * `sim` öffnet mit `?xr=sim` und betritt die nachgestellte Quest.
 */
import { chromium } from 'playwright';

const [base = 'http://localhost:5173/', out = 'stardew.png', ansicht = 'tisch', laufen = '0', sim] =
  process.argv.slice(2);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.SMOKE_EXECUTABLE || undefined,
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', (m) => {
  if (m.type() === 'error') console.log('Konsole:', m.text());
});
await page.goto(
  `${base}stardew.html?ansicht=${ansicht}&zoom=${process.env.ZOOM ?? 0.06}${sim ? '&xr=sim' : ''}`,
);
await page.waitForFunction(
  () => globalThis.bgvrStardew?.version > 0 && globalThis.bgvrStardew.nachrichten > 10,
  null,
  { timeout: 30000 },
);
const vorher = await page.evaluate(() => globalThis.bgvrStardew.zustand.figuren.find((f) => f.ich));
if (Number(laufen) > 0) {
  await page.evaluate(
    (s) => (globalThis.bgvrStardew.fern.stick = s),
    JSON.parse(process.env.STICK ?? '[0,-1]'),
  );
  await page.waitForTimeout(Number(laufen));
  await page.evaluate(() => (globalThis.bgvrStardew.fern.stick = [0, 0]));
  await page.waitForTimeout(600);
}
const nachher = await page.evaluate(() =>
  globalThis.bgvrStardew.zustand.figuren.find((f) => f.ich),
);
if (sim) {
  await page.evaluate(() => globalThis.bgvrStardew.enterVR());
  await page.waitForTimeout(1500);
}
await page.waitForTimeout(800);
await page.screenshot({ path: out });
const z = await page.evaluate(() => {
  const s = globalThis.bgvrStardew;
  return { ort: s.zustand.ort, zeit: s.zustand.zeit, fps: s.fps, version: s.version };
});
console.log(JSON.stringify({ ...z, vorher, nachher }));
await browser.close();
