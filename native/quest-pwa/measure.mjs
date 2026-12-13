// Misst eine Szene auf der echten Quest, im Quest Browser oder in der App (native/quest-pwa):
//
//   ANDROID_SERIAL=<Seriennummer> node native/quest-pwa/measure.mjs <browser|app> <webgl|webgpu> <haunting|orbitwerk> [out.png]
//
// Ablauf wie tools/perf-haunting-vr.mjs, aber über CDP am Quest Browser
// (adb forward tcp:9333 localabstract:chrome_devtools_remote; die Seite der App erscheint dort
// wie ein Tab). Dann 20 s `logcat -s VrApi`, Speicher aus `dumpsys meminfo -s`, Startzeit von
// `am start` bis die Welt da ist. Eine Zeile JSON auf stdout.
// Vorher: Brille wach, Licht an (ohne Raum-Tracking gibt es keine VR-Sitzung), Akku prüfen.
// Browser und App abwechselnd messen — die Brille wird warm.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [target, renderer, world, shot] = process.argv.slice(2);
if (!['browser', 'app'].includes(target)) throw new Error('browser|app');
const PKG = target === 'browser' ? 'com.oculus.browser' : 'de.baumgartner.vr.app';
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', timeout: 60000, maxBuffer: 1e8 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.error(`[${target}/${renderer}/${world}]`, ...a);
const url = `https://baumgartner-games.github.io/vr/?world=${world}&renderer=${renderer}#${world}`;

/** Der Dialog „Position im Raum wird gesucht" nimmt Tipper nur direkt nach dem Wecken an. */
function dismissGuardian() {
  for (let i = 0; i < 3; i++) {
    if (!/topResumedActivity.*GuardianDialogActivity/.test(adb('shell', 'dumpsys', 'activity', 'activities')))
      return i > 0;
    adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP');
    execFileSync('sleep', ['2']);
    adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
    adb('shell', 'am', 'broadcast', '-a', 'com.oculus.vrpowermanager.prox_close');
    // „Ohne Tracking fortfahren" (Koordinaten aus `uiautomator dump --windows`)
    adb('shell', 'input', 'tap', '250', '622');
    execFileSync('sleep', ['0.5']);
    adb('shell', 'input', 'tap', '250', '622');
    execFileSync('sleep', ['3']);
  }
  return true;
}

adb('shell', 'am', 'force-stop', 'de.baumgartner.vr.app');
adb('shell', 'am', 'force-stop', 'com.oculus.browser');
await sleep(2000);
adb('shell', 'am', 'broadcast', '-a', 'com.oculus.vrpowermanager.prox_close');
let guardian = dismissGuardian();

const t0 = Date.now();
adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${url}'`, PKG);
adb('forward', 'tcp:9333', 'localabstract:chrome_devtools_remote');
let page;
for (let i = 0; i < 240 && !page; i++) {
  try {
    const list = await (await fetch('http://localhost:9333/json')).json();
    page = list.find((p) => p.type === 'page' && p.url.includes('baumgartner-games'));
  } catch {}
  if (!page) await sleep(250);
  if (!page && i % 20 === 19) guardian = dismissGuardian() || guardian;
}
if (!page) throw new Error('keine Seite gefunden');
const tPage = Date.now() - t0;

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (pending.has(m.id)) pending.get(m.id)(m), pending.delete(m.id);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const ev = async (expression) => {
  const m = await send('Runtime.evaluate', { expression, awaitPromise: true, userGesture: true, returnByValue: true });
  return m.result?.exceptionDetails ? { error: m.result.exceptionDetails.exception?.description } : m.result?.result?.value;
};
const key = async (k) => {
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`, text: type === 'keyDown' ? k : undefined, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) });
    await sleep(150);
  }
};

const ready = world === 'haunting' ? '!!globalThis.bgvr?.world?.goToSuit' : '!!globalThis.bgvr?.world?.context';
for (let i = 0; i < 480 && (await ev(ready)) !== true; i++) await sleep(250);
const tReady = Date.now() - t0;
log('Seite nach', tPage, 'ms, Welt nach', tReady, 'ms');
await sleep(4000);
const info = await ev(`({ kind: bgvr.renderer.isWebGPURenderer ? 'webgpu' : 'webgl',
  standalone: matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches,
  ua: navigator.userAgent })`);

if (world === 'haunting') {
  await ev(`document.querySelector('[data-stand-up]')?.click()`);
  await sleep(500);
  await ev('bgvr.world.goToSuit()');
  await key('e');
  await sleep(3000);
}
let entered;
for (let i = 0; i < 2; i++) {
  entered = await ev('bgvr.enterVR().then(() => true, (e) => String(e))');
  await sleep(3000);
}
const presenting = await ev('bgvr.renderer.xr.isPresenting');
log('in VR:', presenting, entered);
if (world === 'haunting') {
  await ev('bgvr.world.testMission()');
  await sleep(8000);
  await ev(`(() => {
    const world = bgvr.world, cabinet = world.experience.cabinets[0];
    const at = cabinet.group.getWorldPosition(cabinet.at.clone());
    const turn = cabinet.group.getWorldQuaternion(new cabinet.group.quaternion.constructor());
    const spot = at.clone().addScaledVector(new cabinet.at.constructor(0, 0, 1).applyQuaternion(turn), 1.5);
    spot.y = 0;
    world.movePlayerTo(world.context, spot);
  })()`);
}
await sleep(10000);

adb('logcat', '-c');
adb('shell', 'am', 'broadcast', '-a', 'com.oculus.vrpowermanager.prox_close');
await sleep(20000);
const lines = adb('logcat', '-d', '-s', 'VrApi').split('\n').filter((l) => l.includes('FPS='));
const num = (l, re) => Number(l.match(re)?.[1] ?? NaN);
const rows = lines.map((l) => ({
  fps: num(l, /FPS=(\d+)/),
  hz: num(l, /FPS=\d+\/(\d+)/),
  appMs: num(l, /App=([\d.]+)ms/),
  gpu: num(l, /GPU%=([\d.]+)/),
  cpu: num(l, /CPU%=([\d.]+)/),
  stale: num(l, /Stale=(\d+)/),
}));
const avg = (k) => {
  const v = rows.map((r) => r[k]).filter((x) => !Number.isNaN(x));
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
};
const draws = await ev('bgvr.renderer.info?.render?.calls ?? null');
const mem = adb('shell', 'dumpsys', 'meminfo', '-s').split('Total PSS by OOM')[0];
const pss = [...mem.matchAll(/([\d,]+)K: ([\w.:]+) \(pid/g)]
  .filter((m) => /oculus\.browser|baumgartner/.test(m[2]))
  .map((m) => ({ proc: m[2], mb: Math.round(Number(m[1].replace(/,/g, '')) / 1024) }));
if (shot) fs.writeFileSync(shot, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e9 }));
await ev('bgvr.renderer.xr.getSession()?.end()');
console.log(
  JSON.stringify({
    target, renderer, world, info, presenting, entered, guardian, tPage, tReady,
    samples: rows.length, fps: avg('fps'), hz: avg('hz'), appMs: avg('appMs'), gpu: avg('gpu'), cpu: avg('cpu'),
    stale: rows.reduce((a, r) => a + (r.stale || 0), 0), draws,
    pssMB: pss.reduce((a, p) => a + p.mb, 0), pss,
  }),
);
ws.close();
process.exit(0);
