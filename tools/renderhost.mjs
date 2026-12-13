/**
 * **Der Mac als Grafikkarte der Brille** — startet den Render-Host
 * (`src/remote/renderHost.ts`) in einem echten Chrome mit GPU.
 *
 *   npm run renderhost                       # Haunting, Code wird gewürfelt
 *   npm run renderhost -- --code=mond-riff   # fester Kopplungscode
 *   npm run renderhost -- --eye=1440x1440 --fps=90 --mbps=60 --mission
 *   npm run renderhost -- --client --seconds=30   # Messung am Mac: zweites
 *                                                   Fenster als nachgestellte Brille
 *
 * Ohne `--url` startet das Skript selbst einen Vite-Server (Port 5199) und
 * lädt die App von dort. Die Brille öffnet `remote.html` über https (GitHub
 * Pages oder ein Tunnel) und tippt den Code ein, der hier ausgegeben wird.
 *
 * Optionen:
 *   --code=…        Kopplungscode (Vorgabe: gewürfelt, wird ausgegeben)
 *   --world=…       Welt (Vorgabe `haunting`)
 *   --eye=WxH       Auflösung je Auge (Vorgabe 1024x1024 — Latenz vor Schärfe)
 *   --fps=90        höchstens so viele Bilder je Sekunde
 *   --fov=100       senkrechtes Sichtfeld je Auge in Grad
 *   --mbps=40       Ziel-Bitrate
 *   --codec=avc     `avc` (H.264) oder `hevc`
 *   --mission       Haunting: Anzug an, Übungsrunde (wie `npm run perf:haunting`)
 *   --client        zusätzlich eine nachgestellte Brille im zweiten Fenster, misst
 *   --seconds=20    mit `--client`: so lange messen, dann Tabelle und Ende
 *   --turn=90       mit `--client`: Kopfdrehung in Grad/s während der Messung
 *   --rmode=track   mit `--client`: den Rückfall-Weg (Videospur) messen
 *   --rhw=0         Encoder in Software (Vergleich)
 *   --predict=0     mit `--client`: ohne Vorhersage
 *   --chromium      Playwrights Chromium statt des installierten Chrome
 *   --native[=47810] für den nativen Host (`native/mac-host`, `--source=chrome`): Posen und
 *                    Bilder über WebSocket an 127.0.0.1 statt WebRTC (Quest: native App)
 */
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const args = new Map(
  process.argv.slice(2).map((value) => {
    const [key, ...rest] = value.replace(/^--/, '').split('=');
    return [key, rest.join('=') || 'true'];
  }),
);

const WORDS = [
  'mond',
  'riff',
  'falke',
  'kiesel',
  'otter',
  'segel',
  'zeder',
  'welle',
  'komet',
  'linde',
];
const pick = () => WORDS[Math.floor(Math.random() * WORDS.length)];
const code = args.get('code') ?? `${pick()}-${pick()}-${Math.floor(10 + Math.random() * 90)}`;
const world = args.get('world') ?? 'haunting';
const [eyeW, eyeH] = (args.get('eye') ?? '1024x1024').split('x').map(Number);
const fps = Number(args.get('fps') ?? 90);
const fov = Number(args.get('fov') ?? 100);
const mbps = Number(args.get('mbps') ?? 40);
const codec = args.get('codec') ?? 'avc';
const withClient = args.has('client');
const seconds = Number(args.get('seconds') ?? 20);
const turn = Number(args.get('turn') ?? 90);
const rmode = args.get('rmode') ?? '';

async function startVite() {
  const port = 5199;
  const vite = spawn('node_modules/.bin/vite', ['--port', String(port), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    vite.stdout.on('data', (data) => {
      if (String(data).includes('Local')) resolve();
    });
    vite.on('exit', (exitCode) => reject(new Error(`Vite beendet (${exitCode})`)));
  });
  process.on('exit', () => vite.kill());
  return { url: `http://localhost:${port}/`, vite };
}

const own = args.has('url') ? null : await startVite();
const base = (args.get('url') ?? own.url).replace(/\/?$/, '/');

const browser = await chromium.launch({
  headless: false,
  ...(args.has('chromium') ? {} : { channel: 'chrome' }),
  args: [
    // Das Fenster darf hinten liegen, ohne gedrosselt zu werden.
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

/** Ein eigenes Fenster je Seite — ein Tab im Hintergrund bekäme keine Bilder. */
async function windowPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  return context.newPage();
}

const host = await windowPage(eyeW * 2, eyeH);
host.on('console', (message) => {
  const text = message.text();
  if (text.includes('[fernrender]')) console.log(text);
  else if (message.type() === 'error') console.log(`[host-fehler] ${text}`);
});
const nativePort = args.has('native')
  ? args.get('native') === 'true'
    ? 47810
    : Number(args.get('native'))
  : 0;
const extraHost =
  ['rhw']
    .filter((k) => args.has(k))
    .map((k) => `&${k}=${args.get(k)}`)
    .join('') + (nativePort ? `&rnative=${nativePort}` : '');
const query = `renderhost=${encodeURIComponent(code)}&rfps=${fps}&rfov=${fov}&rmbps=${mbps}&rcodec=${codec}${extraHost}`;
await host.goto(`${base}?${query}#${world}`);
await host.waitForFunction(() => globalThis.bgvr?.world && globalThis.bgvrHost, null, {
  timeout: 120000,
});
await host.waitForTimeout(3000);
const standUp = host.locator('[data-stand-up]').first();
if (await standUp.count()) await standUp.click().catch(() => {});
if (args.has('mission') && world === 'haunting') {
  await host.evaluate(() => globalThis.bgvr.world.goToSuit?.());
  await host.waitForTimeout(2000);
}
// Zweimal: Der erste Versuch kommt manchmal, bevor die Simulation bereit ist.
for (let i = 0; i < 2; i++) {
  await host.evaluate(() => globalThis.bgvr.enterVR()).catch(() => {});
  await host.waitForTimeout(2000);
}
if (args.has('mission') && world === 'haunting') {
  await host.evaluate(() => globalThis.bgvr.world.testMission?.());
  await host.waitForTimeout(6000);
}
const presenting = await host.evaluate(() => globalThis.bgvr.renderer.xr.isPresenting);
console.log(
  `\nRender-Host läuft: ${world}, ${eyeW * 2}×${eyeH}, bis ${fps} fps, ${mbps} Mbit/s, ${codec}`,
);
console.log(`XR-Sitzung: ${presenting ? 'ja' : 'NEIN — bgvr.enterVR() schlug fehl'}`);
if (nativePort) {
  console.log(`\n  Nativ: Posen und Bilder über 127.0.0.1:${nativePort} (WebCodecs, H.264)`);
  console.log('  Quest: native App starten (docs/agents/fernrendern.md, „Native App“).\n');
} else {
  console.log(`\n  Kopplungscode:  ${code}\n`);
  console.log(
    'In der Brille: remote.html öffnen, Code eintippen, Suchen, Verbinden, VR starten.\n',
  );
}

if (withClient) {
  const client = await windowPage(1280, 720);
  client.on('console', (message) => {
    if (message.type() === 'error' || message.text().includes('[fernrender]')) {
      console.log(`[client] ${message.text()}`);
    }
  });
  const extra = `${rmode ? `&rmode=${rmode}` : ''}${args.get('predict') === '0' ? '&predict=0' : ''}`;
  await client.goto(`${base}remote.html?xr=sim&code=${encodeURIComponent(code)}${extra}`);
  await client.waitForFunction(() => globalThis.bgvrRemoteApi?.hosts.size > 0, null, {
    timeout: 60000,
  });
  await client.evaluate(async () => {
    const api = globalThis.bgvrRemoteApi;
    const [peer] = [...api.hosts.keys()];
    await api.connect(peer);
  });
  await client.waitForFunction(() => !document.querySelector('#vr').disabled, null, {
    timeout: 30000,
  });
  await client.evaluate(async () => {
    globalThis.bgvrXr.stereoEnabled = true;
    await globalThis.bgvrRemoteApi.enterVR();
  });
  // Den Kopf drehen — sonst misst die Vorhersage nichts.
  await client.evaluate((degPerSecond) => {
    const device = globalThis.bgvrXr;
    const started = performance.now();
    setInterval(() => {
      const t = (performance.now() - started) / 1000;
      // Hin und her, ±45°, mit `degPerSecond` in der Mitte.
      const amplitude = Math.PI / 4;
      const omega = (degPerSecond * Math.PI) / 180 / amplitude;
      const yaw = amplitude * Math.sin(omega * t);
      device.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
    }, 4);
  }, turn);
  const samples = [];
  for (let s = 0; s < seconds; s++) {
    await client.waitForTimeout(1000);
    const values = await client.evaluate(() => globalThis.bgvrRemote);
    if (values) samples.push(values);
  }
  await client.screenshot({
    path: process.env.RENDERHOST_SHOT ?? 'node_modules/.cache/renderhost-client.png',
  });
  const tail = samples.slice(Math.floor(samples.length / 3));
  const mean = (pick) => {
    const list = tail
      .map(pick)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    return list.length ? (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1) : '–';
  };
  const c = (key) => mean((v) => v.values[key]);
  const h = (key) => mean((v) => v.hostStats[key]);
  console.log('\n| Stufe | ms (Median, Mittel über die Sekunden) |\n| --- | --- |');
  for (const [key, label] of [
    ['poseUp', 'Pose hinauf'],
    ['render', 'Rendern (Host)'],
    ['encode', 'Kodieren (Host)'],
    ['wait', 'Warten (Host)'],
    ['transfer', 'Übertragen'],
    ['decode', 'Dekodieren'],
    ['ready', 'Pose → dekodiert'],
    ['display', 'bis Anzeige'],
    ['total', 'Pose → Bild'],
  ]) {
    console.log(`| ${label} | ${c(key)} |`);
  }
  console.log(
    `\nHost: ${h('rendered')} Bilder/s gerendert, ${h('encoded')} kodiert, ${h('mbps')} Mbit/s, Render ${h('renderMs')} ms, Encode ${h('encodeMs')} ms`,
  );
  console.log(
    `Client: XR ${c('xrFps')} fps, gezeigt ${c('shownFps')} Bilder/s, dekodiert ${c('decodedFps')}/s, ${c('mbps')} Mbit/s, RTT ${c('rttMs')} ms, Reprojektion ${c('reprojDeg')}°, verloren ${tail.at(-1)?.values.lost ?? '–'}`,
  );
  console.log(`Letzte Zeile Host: ${JSON.stringify(tail.at(-1)?.hostStats ?? {})}`);
  await browser.close();
  own?.vite.kill();
  process.exit(0);
}
