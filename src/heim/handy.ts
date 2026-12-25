/**
 * Rundgang mit dem Handy (`/rundgang` am Mac-Server): Kamera an, durch die Wohnung gehen, Fotos entstehen von
 * selbst, wenn man stillhält und in eine neue Richtung schaut. Den Raum erkennt der Mac am Bild.
 */
interface Stand {
  raum?: string | null;
  hinweis?: string;
  raeume: { id: string; name: string; anteil: number; fotos: number }[];
}
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const k = new URLSearchParams(location.hash.slice(1)).get('k') ?? '',
  video = $<HTMLVideoElement>('bild'),
  lauf = `handy-${Date.now()}`;
let an = false,
  offen = 0,
  gier = 0,
  nick = 0,
  dreht = 99,
  ruhigSeit = Infinity,
  letztes = 0,
  hier: string | null = null,
  geschuettelt = 0;
/** Blickrichtungen seit dem letzten Raumwechsel. */
let gemacht: { gier: number; nick: number; zeit: number }[] = [];

function male(s: Stand): void {
  if (s.raum && s.raum !== hier) {
    hier = s.raum;
    // Neuer Raum: Alles, was älter ist, gehörte zum vorigen.
    gemacht = gemacht.filter((g) => Date.now() - g.zeit < 6000);
  }
  const r = s.raeume.find((x) => x.id === hier);
  if (r) {
    $('raum').textContent = r.name;
    $('text').textContent =
      r.anteil > 0.85
        ? 'Hier habe ich alles, weiter in den nächsten Raum.'
        : 'Dreh dich langsam weiter.';
  }
  if (s.hinweis) $('text').textContent = s.hinweis;
  $('liste').replaceChildren(
    ...s.raeume.map((x) => {
      const z = document.createElement('div'),
        n = document.createElement('span'),
        b = document.createElement('span'),
        i = document.createElement('i');
      z.className = 'r';
      n.textContent = `${x.name}${x.fotos ? `, ${x.fotos} Fotos` : ''}`;
      b.className = x.anteil > 0.85 ? 'b fertig' : 'b';
      i.style.width = `${Math.round(Math.min(1, x.anteil) * 100)}%`;
      b.append(i);
      z.append(n, b);
      return z;
    }),
  );
}
async function frage(pfad: string, daten?: object): Promise<void> {
  try {
    const a = await fetch(pfad, {
      headers: { 'x-schluessel': k },
      ...(daten ? { method: 'POST', body: JSON.stringify(daten) } : {}),
    });
    if (!a.ok) throw new Error(String(a.status));
    male((await a.json()) as Stand);
  } catch {
    $('text').textContent = 'Der Mac antwortet nicht.';
  }
}
const winkel = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

function knipse(): void {
  const c = document.createElement('canvas'),
    f = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
  c.width = Math.round(video.videoWidth * f);
  c.height = Math.round(video.videoHeight * f);
  c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height);
  letztes = Date.now();
  gemacht.push({ gier, nick, zeit: letztes });
  $('blitz').classList.add('an');
  setTimeout(() => $('blitz').classList.remove('an'), 120);
  offen++;
  void frage('/rundgang/foto', {
    lauf,
    gier,
    nick,
    jpeg: c.toDataURL('image/jpeg', 0.88).split(',')[1],
  }).finally(() => offen--);
}
function pruefe(): void {
  const t = Date.now();
  if (dreht > 14 || geschuettelt > 1.6) ruhigSeit = Infinity;
  else if (ruhigSeit === Infinity) ruhigSeit = t;
  // Nach 45 Sekunden zählt eine Richtung wieder als neu: Dann ist man meist woanders.
  const bekannt = gemacht.some(
    (g) => t - g.zeit < 45_000 && winkel(g.gier, gier) < 32 && Math.abs(g.nick - nick) < 28,
  );
  if (an && !document.hidden && offen < 3 && !bekannt && t - ruhigSeit > 350 && t - letztes > 1300)
    knipse();
}

$('los').addEventListener('click', () => {
  void (async () => {
    if (an) {
      an = false;
      $('los').textContent = 'Weitergehen';
      return;
    }
    try {
      // iPhones fragen erst nach einem Tipp, ob die Seite die Bewegung lesen darf.
      const D = [DeviceMotionEvent, DeviceOrientationEvent] as unknown as {
          requestPermission?: () => Promise<string>;
        }[],
        ja = await Promise.all(D.map(async (d) => (await d.requestPermission?.()) ?? 'granted'));
      if (ja.some((x) => x !== 'granted')) throw new Error('Bewegung nicht erlaubt');
      video.srcObject ??= await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } },
      });
      await video.play();
      await (navigator as { wakeLock?: { request(t: string): Promise<unknown> } }).wakeLock
        ?.request('screen')
        .catch(() => undefined);
      an = true;
      $('los').textContent = 'Pause';
    } catch (e) {
      $('text').textContent = `Kamera oder Bewegung fehlt: ${String(e)}`;
    }
  })();
});
addEventListener('devicemotion', (e) => {
  const r = e.rotationRate,
    a = e.acceleration;
  if (r) dreht = Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0);
  geschuettelt = a ? Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) : 0;
});
// Wohin die Rückkamera zeigt. Aus den drei Winkeln als Vektor, denn hochkant gehalten kippen die Winkel einzeln um.
addEventListener('deviceorientation', (e) => {
  const [a, b, g] = [e.alpha ?? 0, e.beta ?? 0, e.gamma ?? 0].map((w) => (w * Math.PI) / 180) as [
      number,
      number,
      number,
    ],
    x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g),
    y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  gier = (Math.atan2(x, y) * 180) / Math.PI;
  nick = (Math.asin(Math.max(-1, Math.min(1, -Math.cos(b) * Math.cos(g)))) * 180) / Math.PI;
});
setInterval(pruefe, 80);
void frage('/rundgang/stand');
