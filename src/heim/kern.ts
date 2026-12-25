/**
 * **Das Zuhause mit der Krabbe — eine Codebasis für Browser und Quest-App.**
 *
 * Alles, was entscheidet, steht hier: Wohnung, Wege, Krabben, Menü, Minispiele, Sprache mit dem Mac.
 * Was darunter zeichnet, ist austauschbar und dünn (`Buehne`): `web.ts` mit three.js/WebXR,
 * `native/heim/src/main.cpp` mit OpenXR + GLES und QuickJS. Kein DOM, kein three.js, keine Zeitgeber.
 */
import { drehe, farbe, gibtsImRegal, lage, Netz, regalNetz, type M4, type V3 } from './formen';
import { Krabbe, type Tun } from './krabbe';
import {
  bodenNetz,
  drin,
  eigenesNetz,
  modellSchluessel,
  moebelLage,
  wandNetz,
  Wege,
  type Moebel,
  type Punkt,
  type Wohnung,
} from './wohnung';
import { BEISPIEL } from './beispiel';
import { RC_AUTO } from './spiele';
import { Foto, type FotoBuehne, type FotoKopf } from './foto';
import { Rundgang, stand, versetze, type RundgangStand } from './rundgang';
import { HANDDATEN, HandMenue, Lauscher, SPITZE, Zug, Zwick, type Finger } from './haende';
import { Scan, VOLL, type ScanStand } from './scan';

/** Was jede Plattform können muss. */
export interface Buehne extends FotoBuehne {
  netz(id: number, v: Float32Array, i: Uint32Array): void;
  knoten(id: number, netz: number): void;
  /** Ein Schild (b × h Meter, Mitte im Ursprung, Blick nach +z) mit gemaltem Inhalt (`Bemalung` als JSON). */
  schild(id: number, b: number, h: number, bemalung: string): void;
  matrix(id: number, m: M4): void;
  /** Tönung und Deckkraft. 0 = unsichtbar, unter 0 = nur Tiefe (verdeckt, ohne gesehen zu werden). */
  farbe(id: number, r: number, g: number, b: number, a: number): void;
  weg(id: number): void;
  sende(text: string): void;
  /** Kamerabild der echten Umgebung statt Himmel. */
  durchsicht(an: boolean): void;
  mikrofon(an: boolean): void;
  /** Mikrofon offen halten, damit Aufnahmen ohne Verzug beginnen. */
  lauschen?(an: boolean): void;
  /** Lautstärke seit der letzten Frage, 0 bis 1. */
  pegel?(): number;
  /** Die Plattform zeigt keine Begrenzung, also passen wir selbst auf. */
  ohneGrenze?: boolean;
  /** Ein Bild der Kamera an den Mac, `wozu` kommt unverändert mit. */
  foto(wozu: string): void;
  /** Tiefenbilder der Umgebung an den Mac, so oft je Sekunde (0 = aus). Fehlt, wo es keinen Tiefensensor gibt. */
  tiefe?(jeSekunde: number): void;
  /** WAV als base64, von einem Ort aus. */
  ton(wav: string, x: number, y: number, z: number): void;
  oeffne(adresse: string): void;
}
export interface Bemalung {
  px: number;
  py: number;
  grund: string;
  k?: { x: number; y: number; b: number; h: number; f: string }[];
  z: { t: string; x: number; y: number; s: number; f: string; dick?: boolean }[];
}

/** Verwaltet Nummern und teilt gleiche Netze. */
export class Bau {
  private nr = 1;
  private netze = new Map<string, number>();
  constructor(readonly b: Buehne) {}
  netz(
    schluessel: string,
    bau: () => Netz | { v: Float32Array | number[]; i: Uint32Array | number[] },
  ): number {
    let id = this.netze.get(schluessel);
    if (id === undefined) {
      const n = bau();
      id = this.nr++;
      this.netze.set(schluessel, id);
      this.b.netz(id, Float32Array.from(n.v), Uint32Array.from(n.i));
    }
    return id;
  }
  knoten(netz: number, m?: M4): number {
    const id = this.nr++;
    this.b.knoten(id, netz);
    if (m) this.b.matrix(id, m);
    return id;
  }
  schild(b: number, h: number, w: Bemalung, id = this.nr++): number {
    this.b.schild(id, b, h, JSON.stringify(w));
    return id;
  }
  weg(id: number): void {
    this.b.weg(id);
  }
  neu(): void {
    this.netze.clear();
  }
}

/**
 * Eingabe je Bild, Lagen im Raum der Brille; Browser und App füllen dasselbe Feld: Kopf (Ort 3, Drehung 4), dann
 * je Hand (links, rechts) da (1, oder 0,5 = ohne sichtbaren Strahl), Lage 7, Abzug, Griff, Stick x, y, A/X, B/Y, Stick gedrückt.
 * Ab `HAENDE` folgen bloße Hände, je `HANDDATEN` Werte (`haende.ts`).
 */
export const HAENDE = 37;
export const EINGABE = HAENDE + 2 * HANDDATEN;
const HAND = 15;
interface Hand {
  an: boolean;
  strahl: boolean;
  ort: V3;
  q: number[];
  abzug: number;
  griff: number;
  sx: number;
  sy: number;
  a: boolean;
  b: boolean;
  stick: boolean;
}
interface Knopf {
  x: number;
  y: number;
  b: number;
  h: number;
  tu: () => void;
}
interface Schild {
  id: number;
  b: number;
  h: number;
  ort: V3;
  gier: number;
  px: number;
  py: number;
  knoepfe: Knopf[];
  an: boolean;
}
interface Aufgabe {
  sitzung: string;
  ort: string;
  text: string;
  seit: number;
  krabbe: Krabbe | null;
}
interface Spiel {
  name: string;
  titel: string;
  code: string;
  ding: number;
  ort: V3;
  lauf: SpielLauf | null;
}
export interface SpielLauf {
  bild(dt: number, hand: { sx: number; sy: number; sx2: number; sy2: number; abzug: number }): void;
  ende?(): void;
}

const NACHT = farbe('#ffffff');
const umbruch = (t: string, n: number): string[] => {
  const o: string[] = [];
  let z = '';
  for (const w of t.split(/\s+/)) {
    if ((z + ' ' + w).trim().length > n && z) {
      o.push(z);
      z = w;
    } else z = (z + ' ' + w).trim();
  }
  if (z) o.push(z);
  return o;
};

export class Kern {
  readonly bau: Bau;
  wohnung: Wohnung = BEISPIEL;
  wege = new Wege(BEISPIEL);
  private laufflaeche = new Wege(BEISPIEL, 0.1);
  krabbe!: Krabbe;
  /** Lage des Spielers: Raum der Brille → Wohnung. */
  readonly rig = new Float32Array([0, 0, 0, 0]);
  echt = false;
  xray = false;
  private zeit = 0;
  private raum: number[] = [];
  private wand = 0;
  private boden = 0;
  private decke = 0;
  private stuecke = new Map<string, number>();
  private fragen = new Map<string, Schild>();
  private aufgaben = new Map<string, Aufgabe>();
  private spiele = new Map<string, Spiel>();
  private spielAn: Spiel | null = null;
  private menue: Schild | null = null;
  private hm = new HandMenue();
  private finger: Finger[] = [0, 1].map(() => ({
    da: false,
    q: [0, 0, 0, 1],
    punkte: Array.from({ length: 26 }, () => [0, 0, 0] as V3),
  }));
  private gelenke: number[] = [];
  private druck = 0;
  private handGesehen = false;
  private handImBild = 0;
  private brett: Schild | null = null;
  private blase: Schild | null = null;
  private blaseBis = 0;
  private hinweis: Schild | null = null;
  private hinweisText = '';
  private strahl = 0;
  private punkt = 0;
  private schatten = 0;
  private kopf: V3 = [0, 1.6, 0];
  private kopfQ: number[] = [0, 0, 0, 1];
  private vorher = [new Float32Array(HAND), new Float32Array(HAND)];
  private naechstesTun = 6;
  private einmessen: { punkte: Punkt[] } | null = null;
  private verbunden = false;
  private redetMit = false;
  private foto: Foto | null = null;
  private orte: string[] = [];
  readonly rundgang = new Rundgang();
  private rahmen = new Map<number, { id: number; art: string }>();
  private fotostand = false;
  private karte: Schild | null = null;
  private begruesst = new Set<number>();
  /** Mit dem Stick bewegt: Dann steht man virtuell absichtlich woanders als in echt. */
  private gelaufen = false;
  private tiefeAn = 0;
  private scan: { lauf: Scan; stand: ScanStand; vorherEcht: boolean } | null = null;
  private fliesen: number[] = [];
  private kugel = 0;
  private ziel: number[] | null = null;
  private zwick = [new Zwick(), new Zwick()];
  private zug = new Zug();
  private lauscher = new Lauscher();
  private auto = false;
  private frisch = 0;
  /** So lange redet die Krabbe selbst, das soll sie sich nicht anhören. */
  private tonBis = 0;
  private platz: V3 | null = null;
  private schutz = false;
  private freigabe: { id: string; text: string } | null = null;

  constructor(private readonly b: Buehne) {
    this.bau = new Bau(b);
    this.strahl = this.bau.knoten(
      this.bau.netz('strahl', () =>
        new Netz().stab([0, 0, 0], [0, 0, -1], 0.002, 0.001, [1, 1, 1], 6),
      ),
    );
    this.punkt = this.bau.knoten(
      this.bau.netz('punkt', () =>
        new Netz().kugel(0, 0, 0, 0.012, 0.012, 0.012, [1, 0.85, 0.3], 10),
      ),
    );
    this.druck = this.bau.knoten(
      this.bau.netz('druck', () =>
        new Netz().kiste(-0.5, -0.5, 0, 0.5, 0.5, 0.002, [1, 0.62, 0.38]),
      ),
    );
    this.b.farbe(this.druck, 1, 1, 1, 0);
    this.schatten = this.bau.knoten(
      this.bau.netz('schatten', () =>
        new Netz().kugel(0, 0, 0, 0.2, 0.001, 0.15, [0.1, 0.07, 0.05], 20),
      ),
    );
    this.b.farbe(this.schatten, 1, 1, 1, 0.3);
    this.lade(BEISPIEL);
    this.spielDazu('rc-auto', 'RC-Auto', RC_AUTO);
  }

  // --- Wohnung ------------------------------------------------------------------

  lade(w: Wohnung): void {
    for (const id of [...this.raum, ...this.stuecke.values()]) this.b.weg(id);
    for (const s of this.fragen.values()) this.b.weg(s.id);
    this.raum = [];
    this.stuecke.clear();
    this.fragen.clear();
    const neu = w !== this.wohnung || !this.krabbe;
    this.wohnung = w;
    this.neueWege();
    if (!w.foto) this.foto?.zeige(false);
    else {
      if (this.foto?.name !== w.foto.name) this.foto = new Foto(this.b, w.foto.name);
      this.foto.versatz = w.foto.versatz;
    }
    const k = `${w.name}${this.zeit}`;
    this.wand = this.bau.knoten(
      this.bau.netz(`wand${k}`, () => wandNetz(w)),
      lage(0, 0, 0),
    );
    this.boden = this.bau.knoten(
      this.bau.netz(`boden${k}`, () => bodenNetz(w)),
      lage(0, 0, 0),
    );
    this.decke = this.bau.knoten(
      this.bau.netz(`decke${k}`, () => {
        const n = new Netz();
        for (const r of w.raeume) n.flaeche(r.ecken, w.hoehe, farbe('#f7f5f0'), true);
        return n;
      }),
      lage(0, 0, 0),
    );
    this.raum = [this.wand, this.boden, this.decke];
    for (const m of w.moebel) this.stelle(m);
    if (neu) {
      const s = this.wege.naechster(...w.start);
      this.rig[0] = s[0];
      this.rig[2] = s[1];
      if (!this.krabbe)
        this.krabbe = new Krabbe(
          this.bau,
          0,
          this.wege.naechster(s[0] - 0.9, s[1] - 0.9),
          'Krabbe',
        );
      else [this.krabbe.x, this.krabbe.z] = this.wege.naechster(s[0] - 0.9, s[1] - 0.9);
      this.krabbe.blick = s;
    }
    for (const s of this.spiele.values()) this.legeHin(s);
    this.ansicht();
    this.maleBrett();
  }
  private neueWege(): void {
    this.wege = new Wege(this.wohnung);
    this.laufflaeche = new Wege(this.wohnung, 0.1);
  }
  private stelle(m: Moebel): void {
    const alt = this.stuecke.get(m.id);
    if (alt !== undefined) this.b.weg(alt);
    const s = modellSchluessel(m),
      id = this.bau.knoten(
        this.bau.netz(s, () => (gibtsImRegal(m.modell) ? regalNetz(m.modell) : eigenesNetz(m))),
        moebelLage(m),
      );
    this.stuecke.set(m.id, id);
    this.toene(
      id,
      this.unsichtbar(m) ? 0 : this.echt && !this.xray ? -1 : this.xray && m.behaelter ? 0.35 : 1,
    );
    const f = this.fragen.get(m.id);
    if (f) {
      this.b.weg(f.id);
      this.fragen.delete(m.id);
    }
    if (m.behaelter && !m.inhalt) {
      const g = (m.dreh * Math.PI) / 180,
        t = m.t / 2 + 0.06;
      const q = this.schild(
        0.2,
        0.2,
        {
          px: 128,
          py: 128,
          grund: '#f0a020e6',
          z: [{ t: '?', x: 40, y: 96, s: 92, f: '#1b1512', dick: true }],
        },
        [m.x + Math.sin(g) * t, (m.y ?? 0) + m.h * 0.6, m.z + Math.cos(g) * t],
        g,
      );
      q.knoepfe = [{ x: 0, y: 0, b: 128, h: 128, tu: () => this.hineinsehen(m) }];
      this.fragen.set(m.id, q);
    }
  }
  private hineinsehen(m: Moebel): void {
    const v = this.davor(m);
    this.krabbe.gehe(this.wege, v, 'schaut', [m.x, m.z]);
    this.sage(
      `${m.name}: Da kenne ich den Inhalt noch nicht. Mach auf und schau hinein, dann drück A.`,
    );
    this.schauen = m.id;
  }
  private schauen: string | null = null;
  /** Der Platz vor einem Möbel. */
  davor(m: Moebel): Punkt {
    const g = (m.dreh * Math.PI) / 180,
      t = m.t / 2 + 0.4;
    return this.wege.naechster(m.x + Math.sin(g) * t, m.z + Math.cos(g) * t);
  }
  finde(ort: string): Moebel | undefined {
    const o = ort.toLowerCase(),
      M = this.wohnung.moebel;
    return (
      M.find((m) => m.id === o) ??
      M.find((m) => m.name.toLowerCase() === o) ??
      M.find((m) => m.name.toLowerCase().includes(o) || o.includes(m.id))
    );
  }
  /** In der Foto-Welt ist die Einrichtung schon im Bild, nur Deko kommt dazu. */
  private unsichtbar(m: Moebel): boolean {
    return Boolean(this.wohnung.foto) && !m.id.startsWith('deko');
  }
  /** Die Bühne hat eine Foto-Welt geladen. */
  fotoDa(kopf: FotoKopf): void {
    if (this.foto?.name === kopf.name) {
      this.foto.da(kopf);
      this.ansicht();
    }
  }
  private toene(id: number, a: number): void {
    this.b.farbe(id, NACHT[0], NACHT[1], NACHT[2], a);
  }
  /** Virtuell, echt (nur Overlay, Wände verdecken unsichtbar) und Röntgenblick. */
  private ansicht(): void {
    this.maleRahmen();
    if (this.wohnung.foto) {
      this.foto!.zeige(!this.echt, this.xray ? 0.3 : 1);
      for (const id of [this.wand, this.boden, this.decke]) this.toene(id, 0);
      for (const m of this.wohnung.moebel)
        this.toene(this.stuecke.get(m.id)!, this.unsichtbar(m) || this.echt ? 0 : 1);
      return;
    }
    this.toene(this.wand, this.xray ? 0.16 : this.echt ? -1 : 1);
    this.toene(this.boden, this.echt ? 0 : 1);
    this.toene(this.decke, this.echt || this.xray ? 0 : 1);
    for (const m of this.wohnung.moebel)
      this.toene(
        this.stuecke.get(m.id)!,
        this.echt ? (this.xray ? 0.45 : -1) : this.xray && m.behaelter ? 0.4 : 1,
      );
  }

  // --- Schilder -----------------------------------------------------------------

  private schild(
    b: number,
    h: number,
    w: Bemalung,
    ort: V3,
    gier: number,
    alt?: Schild | null,
  ): Schild {
    const id = this.bau.schild(b, h, w, alt?.id);
    this.b.matrix(id, lage(ort[0], ort[1], ort[2], gier));
    return { id, b, h, ort, gier, px: w.px, py: w.py, knoepfe: [], an: true };
  }
  private maleBrett(): void {
    const t = this.finde('schreibtisch') ?? this.wohnung.moebel[0];
    if (!t) return;
    const g = (t.dreh * Math.PI) / 180,
      A = [...this.aufgaben.values()].slice(-5);
    const z: Bemalung['z'] = [
      { t: 'Was ich gerade mache', x: 28, y: 56, s: 34, f: '#ffffff', dick: true },
      {
        t: this.verbunden ? 'mit dem Mac verbunden' : 'ohne Mac, nur Ansicht',
        x: 28,
        y: 92,
        s: 20,
        f: this.verbunden ? '#8fe0a0' : '#ffb35c',
      },
    ];
    A.forEach((a, i) => {
      z.push({ t: `${a.ort}`, x: 28, y: 142 + i * 58, s: 20, f: '#ffcf6b', dick: true });
      z.push({ t: umbruch(a.text, 46)[0] ?? '', x: 28, y: 168 + i * 58, s: 23, f: '#ffffff' });
    });
    if (!A.length) z.push({ t: 'Gerade ist Pause.', x: 28, y: 160, s: 26, f: '#c8d0dc' });
    const h = 1.95;
    this.brett = this.schild(
      1.2,
      0.9,
      { px: 640, py: 480, grund: '#1a2130f2', z },
      [
        t.x - Math.sin(g) * (t.t / 2 - 0.08),
        h > this.wohnung.hoehe - 0.5 ? 1.8 : h - 0.15,
        t.z - Math.cos(g) * (t.t / 2 - 0.08),
      ],
      g,
      this.brett,
    );
  }
  sage(text: string, ton?: string): void {
    const Z = umbruch(text, 34).slice(0, 8),
      py = 40 + Z.length * 38,
      h = py / 640;
    this.blase = this.schild(
      0.8,
      h,
      {
        px: 512,
        py,
        grund: '#fffdf6f5',
        z: Z.map((t, i) => ({ t, x: 22, y: 44 + i * 38, s: 27, f: '#2a2320' })),
      },
      [0, 0, 0],
      0,
      this.blase,
    );
    this.blaseBis = this.zeit + Math.max(4, text.length * 0.075);
    if (!this.krabbe.unterwegs) this.krabbe.tun = 'redet';
    if (ton) {
      this.b.ton(ton, this.krabbe.x, 0.4, this.krabbe.z);
      this.tonBis = this.zeit + (ton.length * 0.75) / 44100 + 0.4;
    }
  }
  private zeigeHinweis(t: string): void {
    if (t === this.hinweisText) return;
    this.hinweisText = t;
    if (!t) {
      if (this.hinweis) this.b.farbe(this.hinweis.id, 1, 1, 1, 0);
      return;
    }
    const Z = umbruch(t, 40).slice(0, 4),
      py = 24 + Z.length * 34;
    this.hinweis = this.schild(
      0.5,
      (0.5 * py) / 512,
      {
        px: 512,
        py,
        grund: '#10151ed9',
        z: Z.map((x, i) => ({ t: x, x: 18, y: 36 + i * 34, s: 24, f: '#ffffff' })),
      },
      [0, 0, 0],
      0,
      this.hinweis,
    );
    this.b.farbe(this.hinweis.id, 1, 1, 1, 1);
  }

  // --- Menü ---------------------------------------------------------------------

  private oeffneMenue(anHand = false): void {
    let E: [string, () => void][] = [
      [
        this.echt ? 'Virtuelle Wohnung' : 'Echte Wohnung (Kamera)',
        () => {
          this.echt = !this.echt;
          this.b.durchsicht(this.echt);
          this.ansicht();
          if (this.echt) this.stelleUns();
        },
      ],
      [
        this.xray ? 'Röntgenblick aus' : 'Röntgenblick an',
        () => {
          this.xray = !this.xray;
          this.ansicht();
        },
      ],
      ...(this.wohnung.foto
        ? [
            [this.foto!.abend ? 'Tag' : 'Abend', () => this.foto!.licht(!this.foto!.abend)] as [
              string,
              () => void,
            ],
          ]
        : []),
      ...this.orte
        .filter((o) => o !== this.wohnung.name)
        .slice(0, 3)
        .map((o): [string, () => void] => [
          `Gehe nach: ${o}`,
          () => this.sende({ typ: 'ort', name: o }),
        ]),
      ...(this.b.pegel
        ? [
            [
              this.auto ? 'Automatisch zuhören: an' : 'Automatisch zuhören: aus',
              () => this.stelleAuto(!this.auto),
            ] as [string, () => void],
          ]
        : []),
      ['Krabbe, komm her', () => this.komm()],
      ['Dekoriere etwas', () => this.dekoriere()],
      [
        'Schau, was ich sehe',
        () => {
          this.b.foto('sehen');
          this.sage('Ich schaue mit.');
        },
      ],
      ...(this.rundgang.plan
        ? ([
            [
              this.rundgang.an ? 'Fotos beim Laufen ausschalten' : 'Fotos beim Laufen einschalten',
              () => this.sende({ typ: 'rundgang', an: !this.rundgang.an }),
            ],
            ['Was fehlt noch an Fotos?', () => this.berichte()],
            ...(this.echt
              ? []
              : [
                  [
                    this.fotostand ? 'Fotostand ausblenden' : 'Fotostand an den Wänden zeigen',
                    () => {
                      this.fotostand = !this.fotostand;
                      this.maleRahmen();
                    },
                  ],
                ]),
          ] as [string, () => void][])
        : []),
      ['Neu einmessen', () => this.starteEinmessen()],
      ['Spiele-Welten im Browser', () => this.b.oeffne('https://baumgartner-games.github.io/vr/')],
    ];
    if (this.scan) E.splice(0, E.length, ['Scan beenden', () => this.beendeScan()]);
    else E.unshift(['Neuen Raum scannen', () => this.starteScan()]);
    const f = this.freigabe;
    if (f)
      E.unshift(
        [
          `Erlauben: ${f.text}`.slice(0, 40),
          () => {
            this.sende({ typ: 'freigabe', id: f.id, ja: true });
            this.freigabe = null;
          },
        ],
        [
          'Ablehnen',
          () => {
            this.sende({ typ: 'freigabe', id: f.id, ja: false });
            this.freigabe = null;
          },
        ],
      );
    // An der Hand ist wenig Platz, und Einmessen braucht einen Controller.
    if (anHand) E = E.filter(([t]) => !/einmessen|im Browser/.test(t)).slice(0, 8);
    const H = 62,
      B = anHand ? 0.25 : 0.62,
      py = 84 + E.length * H,
      w: Bemalung = {
        px: 512,
        py,
        grund: '#1a2130f5',
        k: [],
        z: [{ t: 'Zuhause', x: 26, y: 54, s: 34, f: '#ffffff', dick: true }],
      };
    E.forEach(([t], i) => {
      w.k!.push({ x: 16, y: 78 + i * H, b: 480, h: H - 8, f: f && i < 2 ? '#7a4a20' : '#2c3850' });
      w.z.push({ t, x: 34, y: 78 + i * H + 36, s: 25, f: '#ffffff' });
    });
    const g = this.kopfGier(),
      d = 0.95,
      h = (B * py) / 512;
    this.menue = this.schild(
      B,
      h,
      w,
      [
        this.kopf[0] - Math.sin(g) * d,
        Math.max(h / 2 + 0.3, this.kopf[1] - 0.2),
        this.kopf[2] - Math.cos(g) * d,
      ],
      g,
      this.menue,
    );
    this.b.farbe(this.menue.id, 1, 1, 1, 1);
    this.menue.knoepfe = E.map(([, tu], i) => ({
      x: 16,
      y: 78 + i * H,
      b: 480,
      h: H - 8,
      tu: () => {
        this.schliesseMenue();
        tu();
      },
    }));
    if (!anHand && this.hm.hand >= 0) this.hm.zu();
    this.maleKarte();
  }
  private schliesseMenue(): void {
    this.b.farbe(this.druck, 1, 1, 1, 0);
    if (this.hm.hand >= 0) this.hm.zu();
    if (this.menue) {
      this.menue.an = false;
      this.b.farbe(this.menue.id, 1, 1, 1, 0);
      this.maleKarte();
    }
  }
  menueKnopf(): void {
    if (this.menue?.an) this.schliesseMenue();
    else this.oeffneMenue();
  }
  /** Bloße Hände: zeichnen, Menü an der Handfläche, Tippen mit dem anderen Zeigefinger. */
  private gehHaende(dt: number, e: Float32Array): void {
    if (e.length < EINGABE) return;
    this.finger.forEach((f, i) => {
      const o = HAENDE + i * HANDDATEN,
        g = this.rig[3]! / 2,
        s = Math.sin(g),
        c = Math.cos(g),
        [x, y, z, w] = [e[o + 1]!, e[o + 2]!, e[o + 3]!, e[o + 4]!];
      f.da = e[o]! > 0;
      if (!f.da) return;
      f.q = [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y];
      for (let j = 0; j < 26; j++)
        f.punkte[j] = this.inWelt([e[o + 5 + 3 * j]!, e[o + 6 + 3 * j]!, e[o + 7 + 3 * j]!]);
    });
    if (!this.handGesehen && this.finger.some((f) => f.da)) {
      this.handGesehen = true;
      this.zeigeHinweis(
        'Handfläche zu dir: Menü. Daumen und Zeigefinger zusammen und ziehen: laufen. Daumen und Mittelfinger halten: mit mir sprechen.',
      );
      this.hinweisBis = this.zeit + 15;
    }
    this.maleHaende();
    this.greife(dt, e);
    // Ein Menü, das per Knopf oder vom Mac kam, bleibt frei im Raum stehen.
    if (this.menue?.an && this.hm.hand < 0) return;
    const M = this.menue,
      r = this.hm.bild(dt, this.finger, this.kopf, M?.b ?? 0.25, M?.h ?? 0.3);
    if (r === 'auf') this.oeffneMenue(true);
    if (r === 'zu') this.schliesseMenue();
    if (this.hm.hand < 0 || !this.menue) return;
    const m = this.menue,
      l = this.hm.lage,
      t = this.hm.zeigt,
      k =
        t &&
        m.knoepfe.find(
          (q) =>
            t.u * m.px >= q.x &&
            t.u * m.px <= q.x + q.b &&
            t.w * m.py >= q.y - 4 &&
            t.w * m.py <= q.y + q.h + 4,
        );
    this.b.matrix(m.id, lage(l.ort[0], l.ort[1], l.ort[2], l.gier, l.nick));
    this.b.farbe(this.druck, 1, 1, 1, k ? 1 : 0);
    if (k) {
      const x = ((k.x + 7) / m.px - 0.5) * m.b,
        y = (0.5 - (k.y + k.h / 2) / m.py) * m.h,
        [a, b] = [Math.cos(l.gier), Math.sin(l.gier)],
        [c, s] = [Math.cos(l.nick), Math.sin(l.nick)],
        z = 0.002;
      this.b.matrix(
        this.druck,
        lage(
          l.ort[0] + a * x + b * s * y + b * c * z,
          l.ort[1] + c * y - s * z,
          l.ort[2] - b * x + a * s * y + a * c * z,
          l.gier,
          l.nick,
          0,
          (14 / m.px) * m.b,
          (k.h / m.py) * m.h,
          1,
        ),
      );
    }
    if (r === 'tipp' && k) k.tu();
  }
  private greife(dt: number, e: Float32Array): void {
    const sprach = this.zwick.some((z) => z.an === 'sprechen');
    this.zwick.forEach((z, i) => z.bild(dt, this.finger[i]!, this.hm.hand < 0));
    const spricht = this.zwick.some((z) => z.an === 'sprechen');
    if (spricht && !sprach) this.sprich();
    if (!spricht && sprach) this.sprichEnde();
    if (this.echt || this.spielAn || this.einmessen) {
      this.zug.bild([null, null]);
      return;
    }
    const vorher = this.zug.weit,
      H = this.zwick.map((z, i): V3 | null => {
        const o = HAENDE + i * HANDDATEN + 8; // Handgelenk, das wackelt beim Zwicken am wenigsten
        return z.an === 'greifen' ? [e[o]!, e[o + 1]!, e[o + 2]!] : null;
      }),
      z = this.zug.bild(H);
    if (this.zug.weit < 0.03) {
      // Kurz gezwickt und nicht gezogen: Das war ein Klick auf das, worauf die Hand zeigt.
      if (this.griffWar && !H[0] && !H[1] && vorher < 0.03) this.handKlick = true;
      this.griffWar = Boolean(H[1]) && !H[0];
      return;
    }
    this.griffWar = false;
    this.gelaufen = true;
    if (z.dreh) this.drehe(-z.dreh, e);
    const g = this.rig[3]!,
      k = 2.6;
    this.schiebe(
      -(z.x * Math.cos(g) + z.z * Math.sin(g)) * k,
      -(-z.x * Math.sin(g) + z.z * Math.cos(g)) * k,
    );
  }
  private griffWar = false;
  private handKlick = false;

  // --- Sprechen -----------------------------------------------------------------

  private sprich(): void {
    if (this.redetMit) return;
    this.redetMit = true;
    this.b.mikrofon(true);
    this.zeigeHinweis('Ich höre zu …');
    this.hinweisBis = this.zeit + 60;
    this.krabbe.blick = [this.kopf[0], this.kopf[2]];
  }
  private sprichEnde(): void {
    if (!this.redetMit) return;
    this.redetMit = false;
    this.b.mikrofon(false);
    this.zeigeHinweis('Moment …');
    this.hinweisBis = this.zeit + 12;
    this.frisch = 99;
  }
  private stelleAuto(an: boolean): void {
    this.auto = an;
    this.lauscher = new Lauscher();
    this.b.lauschen?.(an);
    this.sende({ typ: 'zuhoeren', an });
    if (an) this.b.mikrofon(true);
    this.frisch = 0;
    this.sage(
      an ? 'Ich höre jetzt immer zu. Rede einfach los.' : 'Ich höre nur noch zu, wenn du es sagst.',
    );
  }
  private gehAuto(dt: number): void {
    if (!this.auto || !this.b.pegel || (this.redetMit && !this.lauscher.an)) return;
    const p = this.b.pegel();
    if (this.zeit < this.tonBis) {
      this.frisch = 99;
      return;
    }
    const r = this.lauscher.bild(dt, p);
    if (r === 'los') {
      if (this.frisch > 2) this.b.mikrofon(true);
      this.redetMit = true;
      this.zeigeHinweis('Ich höre zu …');
      this.hinweisBis = this.zeit + 60;
    }
    if (r === 'ende') this.sprichEnde();
    // Solange niemand redet, fängt die Aufnahme immer wieder neu an. Der Satzanfang bleibt so drauf.
    this.frisch += dt;
    if (!this.lauscher.an && this.frisch > 2 && p < 0.012) {
      this.frisch = 0;
      this.b.mikrofon(true);
    }
  }
  /** Ohne Begrenzung der Brille: Wer in der virtuellen Wohnung zu weit läuft, sieht die echte. */
  private gehSchutz(e: Float32Array): void {
    if (!this.b.ohneGrenze) return;
    const k: V3 = [e[0]!, e[1]!, e[2]!],
      d = this.platz ? Math.hypot(k[0] - this.platz[0], k[2] - this.platz[2]) : 0;
    if (this.schutz) {
      // Per Menü bewusst zurück ins Virtuelle: Dann gilt der neue Platz.
      if (!this.echt) {
        this.schutz = false;
        this.platz = k;
      } else if (d < 0.6) {
        this.schutz = false;
        this.schalteEcht(false);
      } else {
        this.zeigeHinweis(
          'Achtung, echte Wände. Geh einen Schritt zurück, dann geht es virtuell weiter.',
        );
        this.hinweisBis = this.zeit + 0.5;
      }
    } else if (this.echt || !this.platz) this.platz = k;
    else if (d > 1) {
      this.schutz = true;
      this.schalteEcht(true);
    }
  }
  private schalteEcht(an: boolean): void {
    this.echt = an;
    this.b.durchsicht(an);
    this.ansicht();
  }
  /** In der virtuellen Wohnung die ganze Hand, im Kamerabild nur die Fingerspitze, die gerade tippt. */
  private maleHaende(): void {
    if (!this.gelenke.length) {
      if (!this.finger.some((f) => f.da)) return;
      const n = this.bau.netz('gelenk', () =>
        new Netz().kugel(0, 0, 0, 0.008, 0.008, 0.008, [0.95, 0.72, 0.6], 8),
      );
      this.gelenke = Array.from({ length: 52 }, () => this.bau.knoten(n));
    }
    this.gelenke.forEach((id, i) => {
      const h = i < 26 ? 0 : 1,
        j = i % 26,
        f = this.finger[h]!,
        da = f.da && (this.echt ? j === SPITZE && this.hm.hand === 1 - h : true);
      this.b.farbe(id, 1, 1, 1, da ? 1 : 0);
      if (da) this.b.matrix(id, lage(...f.punkte[j]!));
    });
  }
  komm(): void {
    const g = this.kopfGier(),
      z: Punkt = [this.kopf[0] - Math.sin(g) * 1.1, this.kopf[2] - Math.cos(g) * 1.1];
    this.krabbe.gehe(this.wege, z, 'winkt', [this.kopf[0], this.kopf[2]]);
    this.naechstesTun = this.zeit + 25;
  }
  /** Stellt eine Kleinigkeit an eine freie Stelle am Rand eines Raums. */
  dekoriere(modell?: string): void {
    const W: [string, string, number, number, number][] = [
      ['kaktus', 'Kaktus', 0.35, 0.6, 0.35],
      ['lampe', 'Stehlampe', 0.4, 1.5, 0.4],
      ['buecher', 'Bücherstapel', 0.32, 0.22, 0.24],
      ['sessel', 'Sessel', 0.8, 0.8, 0.8],
    ];
    const [m, name, b, h, t] = W.find((x) => x[0] === modell) ?? W[Math.floor(Math.random() * 3)]!;
    for (let i = 0; i < 400; i++) {
      const r = this.wohnung.raeume[Math.floor(Math.random() * this.wohnung.raeume.length)]!,
        X = r.ecken.map((e) => e[0]),
        Z = r.ecken.map((e) => e[1]);
      const x = Math.min(...X) + Math.random() * (Math.max(...X) - Math.min(...X)),
        z = Math.min(...Z) + Math.random() * (Math.max(...Z) - Math.min(...Z));
      if (!drin(r.ecken, x, z) || !this.wege.begehbar(x, z)) continue;
      // Am Rand, aber nicht im Weg: auf einer Seite dicht an etwas, auf der anderen viel Platz.
      const k = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].map(([a, c]) => this.wege.begehbar(x + a! * 0.25, z + c! * 0.25));
      if (k.filter((q) => !q).length !== 2 || k[0] === k[1]) continue;
      const neu: Moebel = {
        id: `deko${Math.floor(Math.random() * 1e9)}`,
        name,
        modell: m,
        x: Math.round(x * 100) / 100,
        z: Math.round(z * 100) / 100,
        dreh: Math.floor(Math.random() * 360),
        b,
        h,
        t,
      };
      const vor = this.wege.naechster(x, z);
      this.krabbe.gehe(this.wege, vor, 'winkt', [this.kopf[0], this.kopf[2]]);
      this.wohnung.moebel.push(neu);
      this.stelle(neu);
      this.neueWege();
      this.sende({ typ: 'moebel', moebel: neu });
      this.sage(`${r.name}: ${name}. Schön, oder?`);
      return;
    }
    this.sage('Hier ist schon alles voll.');
  }

  // --- Einmessen: echte und virtuelle Wohnung übereinander --------------------------

  private starteEinmessen(): void {
    if (!this.echt) {
      this.sage('Einmessen geht nur mit Blick auf die echte Wohnung.');
      return;
    }
    this.einmessen = { punkte: [] };
    this.sage(
      `Halte den rechten Controller in die Ecke 1 von ${this.wohnung.raeume[0]!.name} und zieh den Abzug, danach Ecke 2.`,
    );
  }
  /** Echt und virtuell übereinander: am liebsten von selbst, sonst mit zwei Ecken. */
  private stelleUns(): void {
    if (this.wohnung.name !== this.rundgang.plan?.g.name || !this.rundgang.an) {
      this.starteEinmessen();
      return;
    }
    this.gelaufen = false;
    if (this.rundgang.rig) this.uebernimm(this.rundgang.rig);
    else
      this.sage('Lauf ein bisschen herum und schau dich um, dann finde ich heraus, wo wir sind.');
  }
  private uebernimm(rig: ArrayLike<number>): void {
    for (const i of [0, 2, 3]) this.rig[i] = rig[i]!;
  }

  // --- Rundgang: fehlende Fotos entstehen beim Herumlaufen ---------------------------

  private stelleRundgang(m: RundgangStand): void {
    const R = this.rundgang,
      vorher = R.rig;
    R.setze(m);
    const hier = this.wohnung.name === R.plan?.g.name;
    if (R.rig && hier && !this.gelaufen && !this.einmessen) {
      const d = Math.hypot(R.rig[0]! - this.rig[0]!, R.rig[2]! - this.rig[2]!),
        g = Math.abs(R.rig[3]! - this.rig[3]!);
      // Kleine Verbesserungen würden nur ruckeln.
      if (!vorher || d > 0.04 || g > 0.015) this.uebernimm(R.rig);
    }
    this.stelleTiefe();
    this.maleRahmen();
    if (m.hinweis) this.sage(m.hinweis);
  }
  private stelleTiefe(): void {
    const R = this.rundgang,
      n = !this.verbunden ? 0 : this.scan ? 3 : !R.an ? 0 : R.rig ? 0.5 : 3;
    if (n === this.tiefeAn) return;
    this.tiefeAn = n;
    this.b.tiefe?.(n);
  }
  /**
   * Der Fotostand auf Wänden, Boden und Decke: orange = noch kein Foto, gelb = eins zu wenig, blau = daran wird
   * gerade gearbeitet. Was reicht, bleibt frei. In der echten Wohnung immer, virtuell auf Wunsch.
   */
  private maleRahmen(): void {
    const R = this.rundgang,
      an =
        R.an &&
        !this.scan &&
        (this.echt ? R.rig !== null && !this.gelaufen : this.fotostand) &&
        this.wohnung.name === R.plan?.g.name,
      hier = this.echt ? R.raum : -1;
    R.F.forEach((f, i) => {
      const n = R.zahl[i] ?? 0,
        arbeit = R.arbeit !== null && R.plan!.g.raeume[f.raum]!.id === R.arbeit.raum,
        // In echt nur der eigene Raum: Durch Wände hindurch wären die Rahmen nur Gewirr.
        zeigen = an && (hier < 0 ? !this.echt : f.raum === hier),
        // Bei Arbeit im Raum reicht der Boden als Zeichen, der Fotostand der Wände bleibt lesbar.
        blau = arbeit && f.art === 'boden',
        art = !zeigen ? '' : blau ? 'arbeit' : n >= f.soll ? '' : n ? 'wenig' : 'nichts',
        alt = this.rahmen.get(i);
      if ((alt?.art ?? '') === art) return;
      if (alt) this.b.weg(alt.id);
      this.rahmen.delete(i);
      if (!art) return;
      const [x, y, z] = f.mitte,
        [nx, ny, nz] = f.n;
      const id = this.bau.knoten(
        this.bau.netz(`rahmen${f.b.toFixed(2)},${f.h.toFixed(2)}`, () => rahmenNetz(f.b, f.h)),
        f.art === 'wand'
          ? lage(x + nx * 0.04, y, z + nz * 0.04, Math.atan2(nx, nz))
          : lage(x, y + ny * 0.03, z, 0, (-ny * Math.PI) / 2),
      );
      const c = farbe(art === 'arbeit' ? '#3fa9ff' : art === 'wenig' ? '#ffd23f' : '#ff7a2f');
      this.b.farbe(id, c[0], c[1], c[2], art === 'arbeit' ? 0.7 : 0.5);
      this.rahmen.set(i, { id, art });
    });
    this.maleKarte();
  }
  /** Kleiner Grundriss neben dem Menü: Fotostand je Raum, wo wir stehen und woran gerade gearbeitet wird. */
  private maleKarte(): void {
    const R = this.rundgang,
      M = this.menue;
    if (!M?.an || !R.plan || this.hm.hand >= 0) {
      if (this.karte) this.b.farbe(this.karte.id, 1, 1, 1, 0);
      return;
    }
    const G = R.plan.g,
      S = stand(R.plan, R.F, R.zahl),
      K = G.raeume.flatMap((r) => r.kaesten),
      x0 = Math.min(...K.map((k) => k[0]!)),
      x1 = Math.max(...K.map((k) => k[1]!)),
      z0 = Math.min(...K.map((k) => k[2]!)),
      z1 = Math.max(...K.map((k) => k[3]!)),
      px = 512,
      m = Math.min(464 / (x1 - x0), 560 / (z1 - z0)),
      oben = 78,
      py = Math.round(oben + (z1 - z0) * m + 118),
      ox = (px - (x1 - x0) * m) / 2,
      w: Bemalung = {
        px,
        py,
        grund: '#1a2130f5',
        k: [],
        z: [{ t: 'Fotostand', x: 26, y: 50, s: 32, f: '#ffffff', dick: true }],
      };
    G.raeume.forEach((r, i) => {
      const s = S[i]!,
        q = s.hat / s.soll,
        arbeit = R.arbeit?.raum === r.id,
        f = arbeit ? '#2f7fc4' : q > 0.85 ? '#3f8f5a' : q > 0 ? '#a8842a' : '#a24d22';
      for (const [a, b, c, d] of r.kaesten as [number, number, number, number][])
        w.k!.push({
          x: ox + (a - x0) * m,
          y: oben + (c - z0) * m,
          b: (b - a) * m,
          h: (d - c) * m,
          f,
        });
      const [a, , c] = [...r.kaesten].sort(
        (u, v) => (v[1]! - v[0]!) * (v[3]! - v[2]!) - (u[1]! - u[0]!) * (u[3]! - u[2]!),
      )[0] as [number, number, number];
      const tx = ox + (a - x0) * m + 10,
        ty = oben + (c - z0) * m + 24;
      w.z.push({ t: umbruch(r.name, 12)[0]!, x: tx, y: ty, s: 17, f: '#ffffff', dick: true });
      w.z.push({ t: `${Math.round(q * 100)} %`, x: tx, y: ty + 20, s: 17, f: '#ffffff' });
    });
    const hier = this.echt || !this.gelaufen ? R.raum : -1;
    if (hier >= 0) {
      const o = ox + (this.kopf[0] - x0) * m,
        u = oben + (this.kopf[2] - z0) * m;
      w.k!.push({ x: o - 9, y: u - 9, b: 18, h: 18, f: '#ffffff' });
    }
    const y = py - 88;
    w.z.push({
      t: R.arbeit
        ? umbruch(`In Arbeit: ${R.arbeit.text}`, 44)[0]!
        : 'Gerade wird an keinem Raum gearbeitet.',
      x: 26,
      y,
      s: 20,
      f: R.arbeit ? '#8fcbff' : '#c8d0dc',
    });
    (
      [
        ['#a24d22', 'fehlt'],
        ['#a8842a', 'zu wenig'],
        ['#3f8f5a', 'reicht'],
        ['#2f7fc4', 'in Arbeit'],
      ] as const
    ).forEach(([f, t], i) => {
      w.k!.push({ x: 26 + i * 118, y: y + 30, b: 18, h: 18, f });
      w.z.push({ t, x: 50 + i * 118, y: y + 46, s: 18, f: '#ffffff' });
    });
    const b = 0.56,
      h = (b * py) / px,
      weit = M.b / 2 + b / 2 + 0.03,
      g = M.gier;
    this.karte = this.schild(
      b,
      h,
      w,
      [
        M.ort[0] + Math.cos(g) * weit,
        Math.max(h / 2 + 0.3, M.ort[1] + M.h / 2 - h / 2),
        M.ort[2] - Math.sin(g) * weit,
      ],
      g,
      this.karte,
    );
    this.b.farbe(this.karte.id, 1, 1, 1, 1);
  }
  private gehRundgang(dt: number, e: Float32Array): void {
    const R = this.rundgang,
      vorher = R.raum,
      k: V3 = [e[0]!, e[1]!, e[2]!],
      q = [e[3]!, e[4]!, e[5]!, e[6]!];
    if (!this.verbunden) return;
    const t = R.bild(dt, k, q);
    if (t.weg) this.sende({ typ: 'pfad', kopf: k });
    if (t.foto) {
      this.b.foto('rundgang');
      const s = R.raum < 0 ? null : stand(R.plan!, R.F, R.zahl)[R.raum]!;
      if (!this.hinweisBis || this.zeit > this.hinweisBis) {
        this.zeigeHinweis(s ? `Foto, ${s.name}: ${s.hat} von ${s.soll}` : 'Foto');
        this.hinweisBis = this.zeit + 1.5;
      }
    }
    if (R.raum === vorher) return;
    this.maleRahmen();
    if (R.raum < 0 || this.begruesst.has(R.raum)) return;
    this.begruesst.add(R.raum);
    const s = stand(R.plan!, R.F, R.zahl)[R.raum]!,
      fehlt = s.soll - s.hat;
    if (fehlt > s.soll * 0.15)
      this.sage(
        `Wir sind hier: ${s.name}. Mir fehlen noch ${fehlt} von ${s.soll} Ansichten, schau dich ruhig um.`,
      );
  }
  private berichte(): void {
    const R = this.rundgang;
    if (!R.plan) return;
    const S = stand(R.plan, R.F, R.zahl);
    this.sage(
      `${R.raum < 0 ? 'Ich weiß noch nicht, wo wir sind.' : `Wir sind hier: ${S[R.raum]!.name}.`} ${S.map((s) => `${s.name} ${Math.round((100 * s.hat) / s.soll)} %`).join(', ')}.`,
    );
  }

  // --- Neuen Raum scannen ------------------------------------------------------------

  private starteScan(): void {
    if (!this.verbunden) {
      this.sage('Dafür brauche ich den Mac, und der antwortet gerade nicht.');
      return;
    }
    const stand = { id: '', bilder: 0, luecken: [], flaeche: [], anteil: 0 };
    this.scan = { lauf: new Scan(), stand, vorherEcht: this.echt && !this.schutz };
    this.schutz = false;
    this.echt = true;
    this.b.durchsicht(true);
    this.ansicht();
    this.stelleTiefe();
    this.sende({ typ: 'scan', an: true });
    this.sage(
      'Geh langsam an den Wänden entlang und schau in den Raum, dann einmal quer durch. Am Boden siehst du, was schon reicht: grün ist gut, gelb halb, rot fehlt. Die orange Kugel zeigt, wohin du als Nächstes schauen sollst. Zum Schluss Menü und Scan beenden, mit bloßen Händen: Handfläche zu dir drehen.',
    );
  }
  private beendeScan(): void {
    const s = this.scan;
    if (!s) return;
    this.scan = null;
    this.sende({ typ: 'scan', an: false });
    this.maleStand(null);
    this.zeigeHinweis('');
    this.echt = s.vorherEcht;
    this.b.durchsicht(this.echt);
    this.ansicht();
    this.stelleTiefe();
    this.sage(
      s.stand.bilder < 30
        ? `Das waren nur ${s.stand.bilder} Bilder, daraus wird noch kein Raum.`
        : `${s.stand.bilder} Bilder sind auf dem Mac. Ich baue den Raum daraus und sage Bescheid.`,
    );
  }
  private stelleScan(m: ScanStand & { hinweis?: string }): void {
    if (!this.scan || !m.id) return;
    this.scan.stand = m;
    this.maleStand(m);
    if (m.hinweis) this.sage(m.hinweis);
  }
  /** Der Boden zeigt, was schon gut aufgenommen ist, eine Kugel, wo man als Nächstes hinschauen soll. */
  private maleStand(s: ScanStand | null): void {
    const F = s?.flaeche ?? [],
      n = F.length / 3;
    while (this.fliesen.length < n)
      this.fliesen.push(
        this.bau.knoten(
          this.bau.netz('fliese', () =>
            new Netz().kiste(-0.14, 0, -0.14, 0.14, 0.004, 0.14, [1, 1, 1]),
          ),
        ),
      );
    this.fliesen.forEach((id, i) => {
      if (i >= n) {
        this.b.farbe(id, 1, 1, 1, 0);
        return;
      }
      const p = versetze(this.rig, [F[3 * i]! / 100, 0.01, F[3 * i + 1]! / 100]),
        g = F[3 * i + 2]!,
        c = farbe(g >= 70 ? '#35c46a' : g >= 30 ? '#ffd23f' : '#ff5a3c');
      this.b.matrix(id, lage(p[0], p[1], p[2], this.rig[3]!));
      this.b.farbe(id, c[0], c[1], c[2], 0.55);
    });
    if (!this.kugel)
      this.kugel = this.bau.knoten(
        this.bau.netz('ziel', () =>
          new Netz().kugel(0, 0, 0, 0.06, 0.06, 0.06, [1, 0.55, 0.2], 16),
        ),
      );
    // Beim selben Ziel bleiben, bis es erledigt ist, sonst springt die Kugel dauernd weiter.
    const L = s?.luecken ?? [],
      Z = Array.from({ length: L.length / 4 }, (_, i) => L.slice(4 * i, 4 * i + 4));
    this.ziel =
      Z.find(
        (z) => this.ziel && z[0] === this.ziel[0] && z[1] === this.ziel[1] && z[2] === this.ziel[2],
      ) ??
      Z.find((z) => z[1]! > 20 && z[1]! < 230) ??
      null;
    this.b.farbe(this.kugel, 1, 1, 1, this.ziel ? 1 : 0);
    if (this.ziel) {
      const p = versetze(this.rig, [this.ziel[0]! / 100, this.ziel[1]! / 100, this.ziel[2]! / 100]);
      this.b.matrix(this.kugel, lage(p[0], p[1], p[2]));
    }
  }
  private gehScan(dt: number, e: Float32Array): void {
    const s = this.scan!;
    if (!this.verbunden) {
      this.zeigeHinweis('Scan wartet, der Mac ist gerade nicht da.');
      return;
    }
    // Hände vor der Kamera landen sonst als Schmierer im Raum.
    const v = drehe(this.kopfQ, [0, 0, -1]),
      davor = this.finger.some((f) => {
        const p = f.punkte[0]!,
          d = [p[0] - this.kopf[0], p[1] - this.kopf[1], p[2] - this.kopf[2]] as const;
        return f.da && d[0] * v[0] + d[1] * v[1] + d[2] * v[2] > 0.68 * Math.hypot(...d);
      });
    this.handImBild = davor ? this.handImBild + dt : 0;
    if (!davor && s.lauf.bild(dt, [e[0]!, e[1]!, e[2]!], [e[3]!, e[4]!, e[5]!, e[6]!]))
      this.b.foto('scan');
    // Was man gerade gesagt hat, geht vor.
    if (this.hinweisBis) return;
    this.zeigeHinweis(
      this.handImBild > 1.5 && this.hm.hand < 0
        ? 'Nimm die Hände aus dem Bild, dann geht es weiter.'
        : s.lauf.hastig > 0.7
          ? 'Etwas langsamer, sonst verwackelt es.'
          : `Scan: ${s.stand.bilder} Bilder, ${Math.round(s.stand.anteil * 100)} % fertig. ${s.stand.bilder >= VOLL || s.stand.anteil > 0.85 ? 'Das reicht, du kannst beenden.' : !this.ziel ? '' : this.ziel[3] ? 'Schau die Kugel noch von einer anderen Stelle an.' : 'Schau zur orangen Kugel.'}`,
    );
  }

  private messe(roh: V3): void {
    const e = this.einmessen!;
    e.punkte.push([roh[0], roh[2]]);
    if (e.punkte.length < 2) return;
    const [p, q] = e.punkte as [Punkt, Punkt],
      [a, b] = this.wohnung.raeume[0]!.ecken as [Punkt, Punkt];
    const g = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.atan2(q[0] - p[0], q[1] - p[1]);
    this.rig[3] = g;
    this.rig[0] = a[0] - (p[0] * Math.cos(g) + p[1] * Math.sin(g));
    this.rig[2] = a[1] - (-p[0] * Math.sin(g) + p[1] * Math.cos(g));
    const f = Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - Math.hypot(q[0] - p[0], q[1] - p[1]));
    this.einmessen = null;
    this.sage(
      f < 0.12
        ? 'Passt, wir stehen in derselben Wohnung.'
        : `Die Ecken liegen ${Math.round(f * 100)} cm daneben. Miss lieber noch einmal.`,
    );
  }

  // --- Minispiele ----------------------------------------------------------------

  /** `code` ist der Rumpf einer Funktion `(api) => SpielLauf`. Kommt mit dem Kern oder vom Mac. */
  spielDazu(name: string, titel: string, code: string): void {
    const alt = this.spiele.get(name);
    if (alt) this.b.weg(alt.ding);
    const n = this.bau.netz('fernbedienung', () => {
      const N = new Netz(),
        g = farbe('#2b3240'),
        r = farbe('#e8623a');
      return N.kiste(-0.08, 0, -0.045, 0.08, 0.03, 0.045, g)
        .stab([-0.045, 0.03, 0], [-0.045, 0.055, 0], 0.006, 0.006, g)
        .kugel(-0.045, 0.06, 0, 0.014, 0.01, 0.014, r, 10)
        .stab([0.045, 0.03, 0], [0.045, 0.055, 0], 0.006, 0.006, g)
        .kugel(0.045, 0.06, 0, 0.014, 0.01, 0.014, r, 10)
        .stab([0.06, 0.03, -0.035], [0.07, 0.16, -0.05], 0.003, 0.002, g);
    });
    const s: Spiel = { name, titel, code, ding: this.bau.knoten(n), ort: [0, 0, 0], lauf: null };
    this.spiele.set(name, s);
    this.legeHin(s);
  }
  private legeHin(s: Spiel): void {
    const t = this.finde('couchtisch') ?? this.finde('tisch') ?? this.wohnung.moebel[0],
      i = [...this.spiele.keys()].indexOf(s.name);
    s.ort = t
      ? [
          t.x - t.b * 0.28 + (i % 3) * 0.24,
          (t.y ?? 0) + t.h,
          t.z + (Math.floor(i / 3) - 0.3) * 0.14,
        ]
      : [this.wohnung.start[0], 0.8, this.wohnung.start[1] - 0.5];
    this.b.matrix(s.ding, lage(s.ort[0], s.ort[1], s.ort[2], 0.3));
  }
  starteSpiel(name: string): void {
    const s = this.spiele.get(name);
    if (!s) return;
    this.beendeSpiel();
    const eigene: number[] = [];
    const api = {
      Netz,
      farbe,
      lage,
      wohnung: this.wohnung,
      begehbar: (x: number, z: number) => this.wege.begehbar(x, z),
      frei: (x: number, z: number) => this.laufflaeche.begehbar(x, z),
      naechster: (x: number, z: number) => this.wege.naechster(x, z),
      ort: () => [...s.ort],
      kopf: () => [...this.kopf],
      ding: (n: Netz) => {
        const id = this.bau.knoten(
          this.bau.netz(`spiel${name}${this.zeit}${eigene.length}`, () => n),
        );
        eigene.push(id);
        return id;
      },
      regal: (m: string) => {
        const id = this.bau.knoten(this.bau.netz(m, () => regalNetz(m)));
        eigene.push(id);
        return id;
      },
      setze: (id: number, m: M4) => this.b.matrix(id, m),
      toene: (id: number, r: number, g: number, bl: number, a: number) =>
        this.b.farbe(id, r, g, bl, a),
      sage: (t: string) => this.sage(t),
      hinweis: (t: string) => this.zeigeHinweis(t),
    };
    try {
      // Eigene und vom Nutzer freigegebene Spiele, vorher in einem Prozess ohne Rechte geprüft (`server.mjs`).
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const l = (new Function('api', code(s.code)) as (a: typeof api) => SpielLauf)(api);
      s.lauf = {
        bild: (dt, h) => l.bild(dt, h),
        ende: () => {
          l.ende?.();
          for (const id of eigene) this.b.weg(id);
        },
      };
      this.spielAn = s;
      this.sage(`${s.titel} läuft. Griff drücken beendet es.`);
    } catch (e) {
      for (const id of eigene) this.b.weg(id);
      this.sage(`${s.titel} startet nicht: ${String(e)}`);
    }
  }
  beendeSpiel(): void {
    const s = this.spielAn;
    if (!s) return;
    this.spielAn = null;
    try {
      s.lauf?.ende?.();
    } catch {
      /* fremder Code */
    }
    s.lauf = null;
    this.zeigeHinweis('');
  }

  // --- Mac ------------------------------------------------------------------------

  private sende(m: object): void {
    this.b.sende(JSON.stringify(m));
  }
  verbindung(an: boolean): void {
    this.verbunden = an;
    this.stelleTiefe();
    if (an) this.sende({ typ: 'hallo', wer: 'kern' });
    // Netz war kurz weg: denselben Scan weiterführen.
    if (an && this.scan) this.sende({ typ: 'scan', an: true, id: this.scan.stand.id });
    this.maleBrett();
  }
  nachricht(text: string): void {
    const m = JSON.parse(text) as { typ: string } & Record<string, unknown>;
    const s = (k: string): string => {
      const v = m[k];
      return typeof v === 'string' ? v : '';
    };
    switch (m.typ) {
      case 'wohnung':
        this.lade(m['wohnung'] as Wohnung);
        break;
      case 'taetig':
        this.taetig(s('sitzung'), s('ort'), s('text'));
        break;
      case 'fertig':
        this.fertig(s('sitzung'));
        break;
      case 'sprich':
        this.sage(s('text'), m['ton'] as string | undefined);
        break;
      case 'rundgang':
        this.stelleRundgang(m as unknown as RundgangStand);
        break;
      // Von der App: Der Nullpunkt der Brille hat sich verschoben.
      case 'neuerRaum':
        this.platz = null;
        this.rundgang.neuerRaum();
        this.scan?.lauf.neuerRaum();
        this.sende({ typ: 'neuerLauf' });
        this.stelleTiefe();
        break;
      case 'scan':
        this.stelleScan(m as unknown as ScanStand);
        break;
      case 'scanne':
        if (m['an'] === Boolean(this.scan)) break;
        if (m['an']) this.starteScan();
        else this.beendeScan();
        break;
      case 'fotostand':
        this.fotostand = Boolean(m['an']);
        this.maleRahmen();
        break;
      case 'gehoert':
        this.zeigeHinweis(`Du: ${s('text')}`);
        this.hinweisBis = this.zeit + 9;
        break;
      case 'gehe':
        this.schicke(s('ort'));
        break;
      case 'komm':
        this.komm();
        break;
      case 'xray':
        this.xray = Boolean(m['an']);
        this.ansicht();
        break;
      case 'licht':
        this.foto?.licht(Boolean(m['abend']));
        break;
      case 'orte':
        this.orte = m['orte'] as string[];
        break;
      case 'echt':
        this.echt = Boolean(m['an']);
        this.b.durchsicht(this.echt);
        this.ansicht();
        break;
      case 'menue':
        this.menueKnopf();
        break;
      // Der Mac darf nur sichtbar mitschauen: Die Krabbe sagt es immer dazu.
      case 'foto':
        this.sage('Ich schaue kurz mit.');
        this.b.foto(s('wozu') || 'sehen');
        break;
      case 'deko':
        this.dekoriere(s('modell'));
        break;
      case 'moebel': {
        const n = m['moebel'] as Moebel,
          i = this.wohnung.moebel.findIndex((x) => x.id === n.id);
        if (i < 0) this.wohnung.moebel.push(n);
        else this.wohnung.moebel[i] = n;
        this.stelle(n);
        this.neueWege();
        break;
      }
      case 'spiel':
        this.spielDazu(s('name'), s('titel'), s('code'));
        if (m['neu']) this.sage(`Ich habe dir ein neues Spiel hingelegt: ${s('titel')}.`);
        break;
      case 'freigabe':
        this.freigabe = { id: s('id'), text: s('text') };
        this.sage(`Darf ich? ${s('text')}. Die Antwort steht im Menü.`);
        this.oeffneMenue();
        break;
    }
  }
  private hinweisBis = 0;
  schicke(ort: string, dann: Tun = 'schaut'): void {
    const m = this.finde(ort);
    if (!m) return;
    // Steht das Ding auf einem anderen, zählt der Platz vor dem unteren.
    this.krabbe.gehe(this.wege, this.davor(m), dann, [m.x, m.z]);
    this.naechstesTun = this.zeit + 20;
  }
  private taetig(sitzung: string, ort: string, text: string): void {
    let a = this.aufgaben.get(sitzung);
    if (!a) {
      const frei = [...this.aufgaben.values()].filter((x) => x.krabbe).length,
        erste = ![...this.aufgaben.values()].some((x) => x.krabbe === this.krabbe);
      a = {
        sitzung,
        ort: '',
        text,
        seit: this.zeit,
        krabbe: erste
          ? this.krabbe
          : frei < 5
            ? new Krabbe(
                this.bau,
                1 + (this.helfer++ % 4),
                [this.krabbe.x, this.krabbe.z],
                'Helfer',
              )
            : null,
      };
      if (a.krabbe && a.krabbe !== this.krabbe) a.krabbe.gross = 0.95;
      this.aufgaben.set(sitzung, a);
    }
    const m = this.finde(ort),
      k = a.krabbe;
    if (k && m && a.ort !== m.name) {
      const p = this.davor(m),
        n = [...this.aufgaben.values()].filter((x) => x !== a && x.ort === m.name).length,
        q = (m.dreh * Math.PI) / 180,
        s = n ? (n % 2 ? 0.45 : -0.45) * Math.ceil(n / 2) : 0;
      k.gehe(
        this.wege,
        [p[0] + Math.cos(q) * s, p[1] - Math.sin(q) * s],
        m.id === 'schreibtisch' || m.id === 'rechner' ? 'tippt' : 'schaut',
        [m.x, m.z],
      );
    }
    a.ort = m?.name ?? ort;
    a.text = text;
    a.seit = this.zeit;
    this.maleBrett();
  }
  private helfer = 0;
  private fertig(sitzung: string): void {
    const a = this.aufgaben.get(sitzung);
    if (!a) return;
    if (a.krabbe && a.krabbe !== this.krabbe) a.krabbe.weg_();
    this.aufgaben.delete(sitzung);
    this.naechstesTun = this.zeit + 4;
    this.maleBrett();
  }

  // --- Bild ------------------------------------------------------------------------

  private kopfGier(): number {
    const v = drehe(this.kopfQ, [0, 0, -1]);
    return Math.atan2(-v[0], -v[2]);
  }
  private inWelt(p: V3): V3 {
    const g = this.rig[3]!,
      c = Math.cos(g),
      s = Math.sin(g);
    return [
      p[0] * c + p[2] * s + this.rig[0]!,
      p[1] + this.rig[1]!,
      -p[0] * s + p[2] * c + this.rig[2]!,
    ];
  }
  private lageWelt(e: Float32Array, o: number): { ort: V3; q: number[]; roh: V3 } {
    const g = this.rig[3]! / 2,
      s = Math.sin(g),
      c = Math.cos(g),
      x = e[o + 3]!,
      y = e[o + 4]!,
      z = e[o + 5]!,
      w = e[o + 6]!,
      roh: V3 = [e[o]!, e[o + 1]!, e[o + 2]!];
    return {
      roh,
      ort: this.inWelt(roh),
      q: [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y],
    };
  }
  private leseHand(e: Float32Array, i: number): Hand & { roh: V3 } {
    const o = 7 + i * HAND,
      l = this.lageWelt(e, o + 1);
    return {
      an: e[o]! > 0,
      strahl: e[o]! > 0.9,
      ort: l.ort,
      q: l.q,
      roh: l.roh,
      abzug: e[o + 8]!,
      griff: e[o + 9]!,
      sx: e[o + 10]!,
      sy: e[o + 11]!,
      a: e[o + 12]! > 0.5,
      b: e[o + 13]! > 0.5,
      stick: e[o + 14]! > 0.5,
    };
  }

  bild(dt: number, e: Float32Array): Float32Array {
    dt = Math.min(dt, 0.1);
    this.zeit += dt;
    const k = this.lageWelt(e, 0);
    this.kopf = k.ort;
    this.kopfQ = k.q;
    const L = this.leseHand(e, 0),
      R = this.leseHand(e, 1),
      neu = (i: number, f: number, s = 0.6): boolean =>
        e[7 + i * HAND + f]! > s && this.vorher[i]![f]! <= s,
      los = (i: number, f: number): boolean =>
        e[7 + i * HAND + f]! <= 0.5 && this.vorher[i]![f]! > 0.5;

    if (this.spielAn?.lauf) {
      if (neu(0, 9) || neu(1, 9)) this.beendeSpiel();
      else
        try {
          this.spielAn.lauf.bild(dt, { sx: L.sx, sy: L.sy, sx2: R.sx, sy2: R.sy, abzug: R.abzug });
        } catch (x) {
          const n = this.spielAn.titel;
          this.beendeSpiel();
          this.sage(`${n} ist abgestürzt: ${String(x)}`);
        }
    } else if (!this.echt) this.laufe(dt, L, R, e);

    if (neu(1, 13, 0.5) || neu(0, 13, 0.5)) this.menueKnopf();
    // A halten = sprechen. Steht eine Frage nach einem Schrank an, macht A das Foto.
    if (neu(1, 12, 0.5)) {
      if (this.schauen) {
        this.b.foto(this.schauen);
        this.schauen = null;
        this.sage('Danke, ich sehe es mir an.');
      } else {
        this.sprich();
      }
    }
    if (los(1, 12)) this.sprichEnde();
    this.gehAuto(dt);
    this.gehSchutz(e);

    if (this.einmessen) {
      if (neu(1, 8)) this.messe(R.roh);
    } else if (this.scan || this.hm.hand >= 0) this.zeige({ ...R, an: false }, false);
    else this.zeige(R, this.finger[1]!.da ? this.handKlick : neu(1, 8));
    this.handKlick = false;

    this.gehHaende(dt, e);
    if (this.scan) this.gehScan(dt, e);
    else this.gehRundgang(dt, e);
    this.foto?.bild(dt, this.kopf);
    this.lebe();
    this.krabbe.bild(dt);
    this.b.matrix(this.schatten, lage(this.krabbe.x, 0.004, this.krabbe.z));
    for (const a of this.aufgaben.values())
      if (a.krabbe && a.krabbe !== this.krabbe) a.krabbe.bild(dt);
    if (this.blase) {
      const o: V3 = [this.krabbe.x, 0.62 + this.blase.h / 2, this.krabbe.z],
        g = Math.atan2(this.kopf[0] - o[0], this.kopf[2] - o[2]);
      const da = this.zeit < this.blaseBis;
      this.b.matrix(this.blase.id, lage(o[0], o[1], o[2], g));
      if (da !== this.blase.an) {
        this.blase.an = da;
      }
      this.b.farbe(this.blase.id, 1, 1, 1, da ? 1 : 0);
      if (!da && this.krabbe.tun === 'redet') this.krabbe.tun = 'steht';
    }
    if (this.hinweis && this.hinweisText) {
      const g = this.kopfGier(),
        v = drehe(this.kopfQ, [0, -0.3, -0.95]);
      this.b.matrix(
        this.hinweis.id,
        lage(this.kopf[0] + v[0], this.kopf[1] + v[1], this.kopf[2] + v[2], g, -0.25),
      );
      if (this.hinweisBis && this.zeit > this.hinweisBis) {
        this.hinweisBis = 0;
        this.zeigeHinweis('');
      }
    }
    this.vorher[0]!.set(e.subarray(7, 7 + HAND));
    this.vorher[1]!.set(e.subarray(7 + HAND, 7 + 2 * HAND));
    return this.rig;
  }
  private laufe(dt: number, L: Hand, R: Hand, e: Float32Array): void {
    const l = Math.hypot(L.sx, L.sy);
    if (l > 0.15) {
      this.gelaufen = true;
      const g = this.kopfGier(),
        v = 1.7 * dt,
        dx = (L.sx * Math.cos(g) + L.sy * Math.sin(g)) * v,
        dz = (-L.sx * Math.sin(g) + L.sy * Math.cos(g)) * v;
      this.schiebe(dx, dz);
    }
    if (Math.abs(R.sx) > 0.7 && Math.abs(this.vorher[1]![10]!) <= 0.7) {
      this.gelaufen = true;
      this.drehe(-Math.sign(R.sx) * (Math.PI / 6), e);
    }
  }
  private schiebe(dx: number, dz: number): void {
    const [x, , z] = this.kopf,
      fest = !this.laufflaeche.begehbar(x, z);
    if (fest || this.laufflaeche.begehbar(x + dx, z)) this.rig[0]! += dx;
    if (fest || this.laufflaeche.begehbar(x, z + dz)) this.rig[2]! += dz;
  }
  /** Um den eigenen Kopf drehen. */
  private drehe(um: number, e: Float32Array): void {
    this.rig[3]! += um;
    const n = this.inWelt([e[0]!, e[1]!, e[2]!]);
    this.rig[0]! += this.kopf[0] - n[0];
    this.rig[2]! += this.kopf[2] - n[2];
  }
  /** Zeigen mit der rechten Hand: Schilder, Spiele, Schränke, Krabbe. */
  private zeige(R: Hand, klick: boolean): void {
    if (!R.an) {
      this.b.farbe(this.strahl, 1, 1, 1, 0);
      this.b.farbe(this.punkt, 1, 1, 1, 0);
      return;
    }
    const d = drehe(R.q, [0, 0, -1]),
      o = R.ort;
    let weit = 5,
      tu: (() => void) | null = null,
      name = '';
    for (const s of [this.menue, ...this.fragen.values()]) {
      if (!s?.an) continue;
      const nx = Math.sin(s.gier),
        nz = Math.cos(s.gier),
        v = d[0] * nx + d[2] * nz;
      if (v > -1e-3) continue;
      const t = ((s.ort[0] - o[0]) * nx + (s.ort[2] - o[2]) * nz) / v;
      if (t < 0 || t > weit) continue;
      const px = o[0] + d[0] * t - s.ort[0],
        py = o[1] + d[1] * t - s.ort[1],
        pz = o[2] + d[2] * t - s.ort[2],
        u = (px * nz - pz * nx) / s.b + 0.5,
        w = 0.5 - py / s.h;
      if (u < 0 || u > 1 || w < 0 || w > 1) continue;
      weit = t;
      name = '';
      const k = s.knoepfe.find(
        (q) => u * s.px >= q.x && u * s.px <= q.x + q.b && w * s.py >= q.y && w * s.py <= q.y + q.h,
      );
      tu = k?.tu ?? null;
    }
    const kugel = (m: V3, r: number, n: string, f: (() => void) | null): void => {
      const x = m[0] - o[0],
        y = m[1] - o[1],
        z = m[2] - o[2],
        t = x * d[0] + y * d[1] + z * d[2];
      if (t < 0 || t > weit || Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t) > r) return;
      weit = t;
      tu = f;
      name = n;
    };
    if (!this.menue?.an) {
      for (const s of this.spiele.values())
        if (s !== this.spielAn)
          kugel([s.ort[0], s.ort[1] + 0.04, s.ort[2]], 0.11, `${s.titel} spielen`, () =>
            this.starteSpiel(s.name),
          );
      kugel([this.krabbe.x, 0.22, this.krabbe.z], 0.24, 'Krabbe', () => {
        this.krabbe.blick = [this.kopf[0], this.kopf[2]];
        this.krabbe.tun = 'winkt';
        this.sage(
          this.verbunden
            ? 'Hallo! Halte A und sprich mit mir.'
            : 'Hallo! Der Mac ist gerade nicht da, ich passe hier auf.',
        );
      });
      for (const m of this.wohnung.moebel)
        if (m.inhalt)
          kugel(
            [m.x, (m.y ?? 0) + m.h / 2, m.z],
            Math.min(m.b, m.h) * 0.45,
            `${m.name}: ${m.inhalt.join(', ') || 'leer'}`,
            null,
          );
    }
    const tuer = this.menue?.an ? null : this.foto?.trifft(o, d, weit);
    if (tuer) {
      weit = tuer.t;
      name = this.foto!.tuerName(tuer.nr);
      tu = () => this.foto!.schalte(tuer.nr);
    }
    this.b.farbe(this.strahl, 1, 1, 1, R.strahl ? 0.5 : 0);
    const g = Math.atan2(-d[0], -d[2]);
    this.b.matrix(
      this.strahl,
      lage(
        o[0],
        o[1],
        o[2],
        g,
        Math.asin(Math.max(-1, Math.min(1, d[1]))),
        0,
        1,
        1,
        Math.min(weit, 3),
      ),
    );
    this.b.farbe(this.punkt, 1, 1, 1, weit < 5 ? 1 : 0);
    this.b.matrix(this.punkt, lage(o[0] + d[0] * weit, o[1] + d[1] * weit, o[2] + d[2] * weit));
    if (!this.hinweisBis && !this.redetMit && !this.spielAn) this.zeigeHinweis(name);
    if (klick && tu) (tu as () => void)();
  }
  /** Wenn nichts ansteht, stromert die Krabbe herum. */
  private lebe(): void {
    if (
      this.zeit < this.naechstesTun ||
      this.krabbe.unterwegs ||
      [...this.aufgaben.values()].some((a) => a.krabbe === this.krabbe)
    )
      return;
    this.naechstesTun = this.zeit + 9 + Math.random() * 14;
    const M = this.wohnung.moebel,
      m = M[Math.floor(Math.random() * M.length)];
    if (m)
      this.krabbe.gehe(this.wege, this.davor(m), Math.random() < 0.3 ? 'winkt' : 'schaut', [
        m.x,
        m.z,
      ]);
  }
}
/** Rahmen b × h um den Ursprung, Blick nach +z, mit einem Kreuz: So bleibt die Wand dahinter sichtbar. */
const rahmenNetz = (b: number, h: number): Netz => {
  const n = new Netz(),
    w = [1, 1, 1] as [number, number, number],
    x = b / 2 - 0.05,
    y = h / 2 - 0.05,
    d = 0.025;
  n.kiste(-x, y - d, 0, x, y, 0.004, w).kiste(-x, -y, 0, x, d - y, 0.004, w);
  n.kiste(-x, d - y, 0, d - x, y - d, 0.004, w).kiste(x - d, d - y, 0, x, y - d, 0.004, w);
  const l = Math.min(x, y) * 0.25;
  return n.kiste(-l, -d / 2, 0, l, d / 2, 0.004, w).kiste(-d / 2, -l, 0, d / 2, l, 0.004, w);
};
/** Spiele dürfen als `api => { … }` oder nur als Rumpf kommen. */
const code = (c: string): string =>
  /^\s*(\(?\s*api\s*\)?\s*=>|function)/.test(c)
    ? `return (${c.trim().replace(/;$/, '')})(api);`
    : c;
