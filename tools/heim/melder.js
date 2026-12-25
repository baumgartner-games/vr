// Fehlermelder für alle Seiten, die der eigene Mac ausliefert (`server.mjs` setzt ihn in jede Seite, vor allem anderen).
// Schickt Fehler samt letzter Schritte an `/fehler`, zeigt sie lesbar an und merkt beim nächsten Laden, wenn der Browser
// die Seite hart beendet hat (Speicher voll): Dafür gibt es kein Ereignis, nur eine Marke, die niemand mehr wegräumt.
(() => {
  const MARKE = `laeuft:${location.pathname}`,
    spur = [],
    gemeldet = new Set();
  let stufe = 'start',
    kasten = null;
  const sauber = (t) => String(t ?? '').replace(/\bk=[^&\s"')]+/g, 'k=…');
  const lies = () => {
    try {
      return JSON.parse(sessionStorage.getItem(MARKE) ?? 'null');
    } catch {
      return null;
    }
  };
  const merke = () => {
    try {
      sessionStorage.setItem(MARKE, JSON.stringify({ t: Date.now(), stufe, spur }));
    } catch {
      /* privater Modus */
    }
  };
  const loesche = () => {
    try {
      sessionStorage.removeItem(MARKE);
    } catch {
      /* privater Modus */
    }
  };
  const schritt = (t, neu) => {
    spur.push(`${new Date().toTimeString().slice(0, 8)} ${sauber(t).slice(0, 120)}`);
    if (spur.length > 20) spur.shift();
    if (neu) stufe = sauber(t).slice(0, 60);
    if (document.visibilityState !== 'hidden') merke();
  };
  function zeige(text, bericht) {
    if (!document.body)
      return void addEventListener('DOMContentLoaded', () => zeige(text, bericht), { once: true });
    kasten?.remove();
    kasten = document.createElement('div');
    kasten.setAttribute('role', 'alert');
    kasten.style.cssText =
      'position:fixed;z-index:99999;left:12px;right:12px;top:max(12px,env(safe-area-inset-top));max-width:520px;margin:auto;padding:14px 16px;border-radius:12px;background:#7a1f1f;color:#fff;font:16px/1.4 system-ui,sans-serif';
    const p = document.createElement('p');
    p.style.cssText = 'margin:0 0 10px;overflow-wrap:anywhere';
    p.textContent = text;
    kasten.append(p);
    const knopf = (t, f) => {
      const b = document.createElement('button');
      b.textContent = t;
      b.style.cssText =
        'min-height:44px;margin:0 8px 0 0;padding:0 14px;border:0;border-radius:10px;background:#fff;color:#3a1010;font:inherit';
      b.onclick = () => f(b);
      kasten.append(b);
    };
    knopf('Neu laden', () => location.reload());
    knopf('Kopieren', (b) => {
      navigator.clipboard?.writeText(JSON.stringify(bericht, null, 1)).then(
        () => (b.textContent = 'Kopiert'),
        () => (b.textContent = 'Geht hier nicht'),
      );
    });
    knopf('Schließen', () => kasten.remove());
    document.body.append(kasten);
  }
  function melde(m, mehr = {}, still = false) {
    const text = sauber(m).slice(0, 300);
    if (/ResizeObserver/.test(text) || gemeldet.has(text) || gemeldet.size > 20) return;
    gemeldet.add(text);
    const b = {
      m: text,
      stufe,
      seite: location.pathname,
      bild: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
      spur: [...spur],
      ...mehr,
    };
    if (b.stack) b.stack = sauber(b.stack).slice(0, 1500);
    fetch('/fehler', { method: 'POST', body: JSON.stringify(b), keepalive: true }).catch(() => {});
    if (!still) zeige(`Fehler: ${text}`, b);
  }
  addEventListener(
    'error',
    (e) => {
      const z = e.target;
      if (z && z !== window) return melde(`Datei lädt nicht: ${z.src || z.href || z.tagName}`);
      melde(e.message || e.error || 'Fehler', {
        stack: e.error?.stack,
        zeile: `${e.lineno}:${e.colno}`,
      });
    },
    true,
  );
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r?.name === 'AbortError') return;
    // Ohne Fingertipp verweigert der Browser Ton und Kamera: kein Fehler der Seite.
    melde(`Promise: ${r?.message ?? r}`, { stack: r?.stack }, r?.name === 'NotAllowedError');
  });
  addEventListener(
    'webglcontextlost',
    () => melde('Der Browser hat das 3D-Bild beendet, meist ist der Speicher voll.'),
    true,
  );
  addEventListener(
    'click',
    (e) => {
      const b = e.target?.closest?.('button,a');
      if (b) schritt(`tippt ${(b.innerText || b.title || b.id).trim().slice(0, 40)}`);
    },
    true,
  );

  const alt = lies(),
    // Nach einem harten Ende lädt der Browser sofort oder der Mensch bald neu. Älteres war ein geschlossenes Fenster.
    hart = Boolean(alt && Date.now() - alt.t < 120_000);
  schritt('start');
  addEventListener('pagehide', loesche);
  document.addEventListener('visibilitychange', () =>
    document.visibilityState === 'hidden' ? loesche() : merke(),
  );
  setInterval(() => document.visibilityState !== 'hidden' && merke(), 5000);
  window.melder = { schritt, melde, hart };
  if (hart)
    melde('Die Seite ist beim letzten Mal abgestürzt. Der Bericht liegt jetzt auf dem Mac.', {
      art: 'absturz',
      davor: alt.stufe,
      davorSpur: alt.spur,
    });
})();
