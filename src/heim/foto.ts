/**
 * **Fotorealistische Welt** (`tools/heim/foto-backen.py`): Blender hat das Licht berechnet, hier stehen Shader,
 * Belichtung, Räume und Türen für beide Bühnen. Die Bühne lädt nur Puffer und Bilder und malt.
 *
 * Vorspann der Bühne vor `FOTO_VS`: `VP` (Blickmatrix), dazu die Uniforms aus `FOTO_KOPF`.
 */
import { type M4, type V3 } from './formen';
import type { Punkt } from './wohnung';

export interface FotoStoff {
  n: string;
  ton: number[];
  bild: number;
  norm: number;
  ns: number;
  rau: number;
  met: number;
  karte: number;
  og: number;
  raum: number;
  umg: number;
  schnitt: number;
  licht?: number[];
}
export interface FotoTeil {
  s: number;
  ab: number;
  n: number;
  raum: number;
  art: string;
  nr: number;
  box: number[];
  m?: number[];
  tuer?: number;
}
interface Tuer {
  name: string;
  raum: number;
  ort: number[];
  achse: 'x' | 'y' | 'z';
  w: number;
  weg: number[] | null;
  offen: number;
  moebel: number;
  box: number[];
}
interface FotoRaum {
  id: string;
  name: string;
  kaesten: number[][];
  y0: number;
  y1: number;
  sonde: number[];
  gruppe: number;
  og: number;
  licht: { tag: number[]; lampe: number[]; stimm: number[] } | null;
  sicht: number[] | null;
}
export interface FotoKopf {
  name: string;
  v: [number, number];
  i: [number, number];
  bilder: {
    b: number;
    h: number;
    srgb: number;
    mips: number;
    stufen: [number, number][];
    art?: string;
    block?: number;
  }[];
  karten: number[][];
  stoffe: FotoStoff[];
  teile: FotoTeil[];
  tueren: Tuer[];
  raeume: FotoRaum[];
}

/** Was eine Bühne für Foto-Welten zusätzlich kann. */
export interface FotoBuehne {
  /** Lädt die Datei und meldet sich mit `Kern.fotoDa(kopf)`, sobald gemalt werden kann. */
  fotoLade(name: string, vs: string, fs: string): void;
  /** `FOTO_WERTE` Zahlen, Bedeutung wie in `FOTO_KOPF`. */
  fotoWerte(w: Float32Array): void;
  fotoTeil(teil: number, an: boolean, m: M4 | null): void;
  fotoLeucht(stoff: number, r: number, g: number, b: number): void;
  /** Spiegelungen je Raum neu aufnehmen (nach Lichtwechsel). */
  fotoSonden(): void;
}

/** w[0] Tag, [1] Tag innen, [2] Decke EG, [3] Decke OG, [4] übrige Lampen EG, [5] OG, [6] warm + Belichtung, [7] Versatz + Abend, [8] an, Deckkraft. */
export const FOTO_WERTE = 36;
const FOTO_KOPF = `uniform highp vec4 W[9];uniform highp vec4 ton,art,art2;`;
/** art = rau, metall, Umgebung, Stärke der Normalen. art2 = Lichtkarte (0 keine, 1 Tag, 2 Tag + Lampen), Obergeschoss, Himmel, Ausschnitt. */
export const FOTO_VS = `
in vec3 position;in vec3 normal;in vec2 uv;in vec2 uv1;
${FOTO_KOPF}uniform mat4 modelMatrix;uniform highp vec3 auge;
out highp vec3 vW;out vec3 vN;out highp vec2 vT;out highp vec2 vL;
void main(){vT=uv;vL=uv1;vN=mat3(modelMatrix)*normal;vec4 w=art2.z>.5?vec4(position*50.+auge,1.):modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=VP*vec4(w.xyz+W[7].xyz,1.);if(art2.z>.5)gl_Position.z=gl_Position.w*.99999;}`;
export const FOTO_FS = `precision mediump float;
in highp vec3 vW;in vec3 vN;in highp vec2 vT;in highp vec2 vL;out vec4 o;
${FOTO_KOPF}uniform highp vec3 auge,bMin,bMax,bPos;uniform vec3 leucht;uniform sampler2D bild,norm,kTag,kLampe,kStimm;uniform mediump samplerCube sonde;
vec3 agx(vec3 e){highp vec3 c=e;
 c=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956)*c;
 c=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859)*c;
 c=clamp((log2(max(c,1e-10))+12.47393)/16.499999,0.,1.);highp vec3 x2=c*c,x4=x2*x2;
 c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
 c=pow(max(c,0.),vec3(1.28));c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.22);
 c=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405)*c;
 c=pow(max(c,0.),vec3(2.2));
 return clamp(mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187)*c,0.,1.);}
void main(){
 vec4 b=texture(bild,vT);if(art2.w>.5&&b.a<.5)discard;
 vec3 f=ton.rgb*b.rgb,c;
 if(art2.z>.5){vec3 n=normalize(vW-auge);c=b.rgb*1.35;float l=dot(c,vec3(.3,.6,.1));vec3 g=mix(vec3(.62,.30,.16),vec3(.10,.15,.32),smoothstep(-.02,.45,n.y));c=mix(c*W[0].rgb,l*g*.16+g*.045*smoothstep(-.05,.1,n.y),W[7].w);}
 else{
  vec3 V=normalize(auge-vW),N=normalize(vN);if(dot(N,V)<0.)N=-N;
  vec3 lT=vec3(0.),d;
  if(art2.x>.5){
   lT=pow(texture(kTag,vL).rgb,vec3(3.5))*5.*(art2.x>1.5?W[1].rgb:W[0].rgb);
   if(art2.x>1.5)lT+=W[6].rgb*(dot(pow(texture(kLampe,vL).rgb,vec3(3.5))*4.,mix(W[2].rgb,W[3].rgb,art2.y))+dot(pow(texture(kStimm,vL).rgb,vec3(3.5))*2.,mix(W[4].rgb,W[5].rgb,art2.y)));
   d=lT;
  }else d=textureLod(sonde,N,5.).rgb*art.z;
  c=f*(1.-art.y)*d+leucht;
  if(W[8].z<.5){
   if(art.w>0.){highp vec3 q0=dFdx(vW),q1=dFdy(vW);highp vec2 s0=dFdx(vT),s1=dFdy(vT);vec3 k=texture(norm,vT).xyz*2.-1.;k.xy*=vec2(art.w,-art.w);
    highp vec3 e1=cross(q1,N),e0=cross(N,q0),T=e1*s0.x+e0*s1.x,B=e1*s0.y+e0*s1.y;highp float t=max(dot(T,T),dot(B,B));t=t==0.?0.:inversesqrt(t);N=normalize(T*(k.x*t)+B*(k.y*t)+N*k.z);}
   float z=max(dot(N,V),0.),r=max(art.x,.04);highp vec3 R=reflect(-V,N),h,g;R+=vec3(lessThan(abs(R),vec3(1e-4)))*1e-4;h=(bMax-vW)/R;g=(bMin-vW)/R;h=max(h,g);
   R=vW+R*max(min(min(h.x,h.y),h.z),.01)-bPos;
   vec3 s=textureLod(sonde,R,r*(1.7-.7*r)*5.5).rgb*(art2.x>.5?clamp(dot(lT,vec3(.33))*6.,.25,1.):art.z);
   vec4 q=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);vec2 a=vec2(-1.04,1.04)*(min(q.x*q.x,exp2(-9.28*z))*q.x+q.y)+q.zw;
   vec3 S=s*(mix(vec3(.04),f,art.y)*a.x+a.y);
   c+=S;}
 }
 if(W[8].z>.5){o=vec4(c,1.);return;}
 c=agx(c*W[6].w);o=vec4(mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c)),1.)*(ton.a*W[8].y);
}`;

const ZEITEN = {
  tag: {
    t: [3.2, 3.2, 3.2],
    ti: [3.2, 3.2, 3.2],
    warm: [1.04, 0.95, 0.84],
    k: 0.32,
    s: 0.32,
    decke: 1,
  },
  abend: {
    t: [0.075, 0.055, 0.052],
    ti: [0.0006, 0.0007, 0.0012],
    warm: [1.06, 0.92, 0.75],
    k: 1,
    s: 1.4,
    decke: 0,
  },
};

export class Foto {
  kopf: FotoKopf | null = null;
  abend = false;
  versatz: V3 = [0, 0, 0];
  private readonly w = new Float32Array(FOTO_WERTE);
  private belichtung = 1;
  private an = false;
  private deckkraft = 1;
  private raum = -1;
  private auf: number[] = [];
  private ziel: number[] = [];
  private teileVon: number[][] = [];
  private zuletzt = '';

  constructor(
    private readonly b: FotoBuehne,
    public name: string,
  ) {
    b.fotoLade(name, FOTO_VS, FOTO_FS);
  }

  da(kopf: FotoKopf): void {
    this.kopf = kopf;
    this.auf = kopf.tueren.map((t) => t.offen);
    this.ziel = [...this.auf];
    this.teileVon = kopf.tueren.map(() => []);
    kopf.teile.forEach((t, i) => {
      if (t.tuer !== undefined) this.teileVon[t.tuer]!.push(i);
    });
    this.raum = -1;
    kopf.tueren.forEach((_, i) => this.stelle(i));
    this.licht(this.abend);
  }
  zeige(an: boolean, deckkraft = 1): void {
    this.an = an;
    this.deckkraft = deckkraft;
    if (this.kopf) this.sicht();
  }
  licht(abend: boolean): void {
    this.abend = abend;
    const z = abend ? ZEITEN.abend : ZEITEN.tag,
      w = this.w;
    w.set(z.t, 0);
    w.set(z.ti, 4);
    for (let i = 0; i < 3; i++) {
      w[8 + i] = w[12 + i] = z.k * z.decke;
      w[16 + i] = w[20 + i] = z.s;
    }
    w.set(z.warm, 24);
    w[31] = abend ? 1 : 0;
    this.kopf?.stoffe.forEach((s, i) => {
      if (!s.licht) return;
      const k =
        s.n === 'nachtlicht'
          ? 0.15
          : s.n === 'fenster_nb'
            ? abend
              ? 0.35
              : 0
            : (abend ? 3 : 2.2) *
              (s.n === 'lampenstoff' ? 0.28 : 1) *
              (s.n === 'spot' ? z.decke : 1);
      this.b.fotoLeucht(i, s.licht[0]! * k, s.licht[1]! * k, s.licht[2]! * k);
    });
    if (this.kopf) this.b.fotoSonden();
  }
  raumVon(x: number, y: number, z: number): number {
    const R = this.kopf!.raeume;
    for (const rand of [0.06, 0.3])
      for (let i = 0; i < R.length; i++) {
        const r = R[i]!;
        if (
          y > r.y0 - 0.1 &&
          y < r.y1 + 0.3 &&
          r.kaesten.some(
            (k) => x >= k[0]! - rand && x <= k[1]! + rand && z >= k[2]! - rand && z <= k[3]! + rand,
          )
        )
          return i;
      }
    return R.length - 1;
  }
  private hell(i: number): number {
    const r = this.kopf!.raeume[i]!,
      z = this.abend ? ZEITEN.abend : ZEITEN.tag;
    if (!r.licht) return this.abend ? 9 : 1;
    const l = (a: number[]): number => a[0]! * 0.3 + a[1]! * 0.6 + a[2]! * 0.1;
    let e = l(r.licht.tag) * z.ti[1]!;
    for (let k = 0; k < 3; k++) e += z.k * (r.licht.lampe[k]! * z.decke + r.licht.stimm[k]!);
    return Math.min(this.abend ? 15 : 9, 1.632 / (e + 0.012) ** 0.82);
  }
  /** Einmal je Bild, `kopf` in der Wohnung. */
  bild(dt: number, kopf: V3): void {
    if (!this.kopf) return;
    const r = this.raumVon(
      kopf[0] - this.versatz[0],
      kopf[1] - this.versatz[1],
      kopf[2] - this.versatz[2],
    );
    const erst = this.raum < 0,
      h = this.hell(r);
    if (r !== this.raum) {
      this.raum = r;
      this.sicht();
    }
    this.belichtung = erst ? h : this.belichtung + (h - this.belichtung) * (1 - Math.exp(-dt * 3));
    this.auf.forEach((a, i) => {
      const z = this.ziel[i]!;
      if (a !== z) {
        this.auf[i] = Math.abs(z - a) < 0.004 ? z : a + (z - a) * (1 - Math.exp(-dt * 7));
        this.stelle(i);
        if (a === 0 || this.auf[i] === 0) this.sicht();
      }
    });
    this.w[27] = this.belichtung;
    this.w.set(this.versatz, 28);
    this.w[32] = this.an ? 1 : 0;
    this.w[33] = this.deckkraft;
    this.b.fotoWerte(this.w);
  }
  private sicht(): void {
    const K = this.kopf!,
      r = K.raeume[this.raum],
      S = r?.sicht ? new Set(r.sicht) : null;
    const offen = new Set<number>();
    K.tueren.forEach((t, i) => {
      if (t.moebel && (this.auf[i]! > 0 || this.ziel[i]! > 0)) offen.add(t.raum);
    });
    // Röntgenblick: Hülle und Garten weg, dafür liegt offen, was in den Schränken ist.
    const roh = this.deckkraft < 1;
    let neu = '';
    const an = K.teile.map((t) => {
      const s =
        this.an &&
        (t.nr < 0 || !S || S.has(t.nr)) &&
        !(roh && /^(ext|gnd|himmel)$/.test(t.art)) &&
        (roh ||
          t.art !== 'innen' ||
          (t.tuer !== undefined ? this.auf[t.tuer]! > 0 : offen.has(t.raum)));
      neu += s ? 1 : 0;
      return s;
    });
    an.forEach((s, i) => {
      if (this.zuletzt[i] !== neu[i]) this.b.fotoTeil(i, s, null);
    });
    this.zuletzt = neu;
  }
  private stelle(i: number): void {
    const t = this.kopf!.tueren[i]!,
      a = this.auf[i]!,
      g = t.weg ? 0 : t.w * a,
      c = Math.cos(g),
      s = Math.sin(g),
      v = t.weg ?? [0, 0, 0];
    const R =
      t.achse === 'x'
        ? [1, 0, 0, 0, c, s, 0, -s, c]
        : t.achse === 'z'
          ? [c, s, 0, -s, c, 0, 0, 0, 1]
          : [c, 0, -s, 0, 1, 0, s, 0, c];
    const m = Float32Array.from([
      R[0]!,
      R[1]!,
      R[2]!,
      0,
      R[3]!,
      R[4]!,
      R[5]!,
      0,
      R[6]!,
      R[7]!,
      R[8]!,
      0,
      t.ort[0]! + v[0]! * a,
      t.ort[1]! + v[1]! * a,
      t.ort[2]! + v[2]! * a,
      1,
    ]);
    for (const k of this.teileVon[i]!)
      this.b.fotoTeil(k, this.zuletzt[k] === '1', m as unknown as M4);
  }
  schalte(i: number): void {
    this.ziel[i] = this.ziel[i]! > 0.5 ? 0 : 1;
  }
  tuerName(i: number): string {
    return `${this.kopf!.tueren[i]!.name} ${this.ziel[i]! > 0.5 ? 'schließen' : 'öffnen'}`;
  }
  /** Die nächste Tür oder Klappe am Strahl. */
  trifft(o: V3, d: V3, weit: number): { nr: number; t: number } | null {
    if (!this.kopf || !this.an) return null;
    let best: { nr: number; t: number } | null = null;
    this.kopf.tueren.forEach((t, nr) => {
      if (!t.moebel && !t.weg && !t.w) return;
      let a = 0,
        b = best?.t ?? weit;
      for (let k = 0; k < 3; k++) {
        const p = o[k]! - this.versatz[k]!,
          v = Math.abs(d[k]!) < 1e-6 ? 1e-6 : d[k]!,
          x = (t.box[k]! - 0.01 - p) / v,
          y = (t.box[k + 3]! + 0.01 - p) / v;
        a = Math.max(a, Math.min(x, y));
        b = Math.min(b, Math.max(x, y));
      }
      if (a < b && a > 0) best = { nr, t: a };
    });
    return best;
  }
  /** Freie Fläche vor einer Tür, für die Krabbe. */
  ort(i: number): Punkt {
    const b = this.kopf!.tueren[i]!.box;
    return [(b[0]! + b[3]!) / 2 + this.versatz[0], (b[2]! + b[5]!) / 2 + this.versatz[2]];
  }
}
