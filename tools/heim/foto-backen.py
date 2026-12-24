#!/usr/bin/env python3
"""Macht aus einem fertig beleuchteten Blender-Haus (Ordner `web/` des Hausrundgangs: haus.glb, haus.json,
Lichtkarten) eine Foto-Welt für `src/heim/foto.ts`.

    foto-backen.py <ordner> <name> [--astcenc PFAD]

Schreibt nach ~/Documents/Zuhause-Daten/foto: <name>.raum (ASTC, Quest-App) und <name>.web.raum (JPEG, Browser),
dazu je Stockwerk eine Bühne in wohnungen/. Liegt im Ordner eine `raeume.json`, kommen Räume, Sichtbarkeit,
Merkpunkte und Zieldatei daher (eigene Wohnung). Aufbau: 'RAUM', u32 Kopflänge, Kopf (JSON), Daten.
Ecke: Ort 3f, Normale 3 i8 + 1, UV 2f, Licht-UV 2 u16 = 28 Byte.
"""
import argparse, collections, concurrent.futures as cf, io, json, os, pathlib, re, struct, subprocess, tempfile
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
P = argparse.ArgumentParser(); P.add_argument('ordner'); P.add_argument('name'); P.add_argument('--astcenc', default='astcenc'); A = P.parse_args()
ein = pathlib.Path(A.ordner); daten = pathlib.Path(os.environ.get('HEIM_DATEN', pathlib.Path.home() / 'Documents/Zuhause-Daten'))
(daten / 'foto').mkdir(parents=True, exist_ok=True); (daten / 'wohnungen').mkdir(exist_ok=True)
OG = 3.06
# Räume wie in app.js des Hausrundgangs: Kästen x0,x1,z0,z1, Höhe, Sonde, Lampengruppe
RAEUME = {
    'wohnen': ('Wohnen', [[0, 6.84, 0, 4.1], [3.89, 6.84, 4.1, 6.83]], 0, 2.5, [4.2, 1.35, 2.6], 0), 'flur': ('Flur', [[2.2, 3.72, 4.27, 10.26], [0, 2.2, 4.27, 5.4]], 0, 2.64, [2.95, 1.4, 7.4], 1),
    'arbeit': ('Arbeiten', [[3.83, 6.84, 7, 10.26]], 0, 2.64, [5, 1.4, 8.6], 2), 'wc': ('Gäste-WC', [[0, 2.09, 9.12, 10.26]], 0, 2.64, [1.3, 1.4, 9.8], 2), 'hwr': ('HWR', [[0, 2.09, 5.46, 9.01]], 0, 2.64, [1.2, 1.4, 7.8], 2),
    'eltern': ('Schlafzimmer', [[0, 3.72, 0, 4.16]], OG, OG + 2.6, [2, OG + 1.4, 2.7], 2), 'kind2': ('Kinderzimmer 2', [[3.83, 6.84, 0, 5.39]], OG, OG + 2.6, [4.9, OG + 1.4, 3.2], 2), 'kind': ('Kinderzimmer 1', [[3.83, 6.84, 5.5, 10.26]], OG, OG + 2.6, [5, OG + 1.4, 7.6], 2),
    'bad': ('Bad', [[0, 3.72, 6.71, 10.26]], OG, OG + 2.6, [2.3, OG + 1.4, 8.2], 0), 'flurO': ('Flur oben', [[0, 3.72, 4.27, 6.6]], OG, OG + 2.6, [2.9, OG + 1.4, 5.4], 1),
}
EIGEN = json.loads((ein / 'raeume.json').read_text()) if (ein / 'raeume.json').exists() else None  # andere Wohnung als das Haus
if EIGEN: RAEUME = {k: tuple(v) for k, v in EIGEN['raeume'].items()}
RN = [*RAEUME, 'aussen']; ATLAS = ['egS', 'egM', 'ogS', 'ogM', 'ext', 'gnd']; ART = r'^(dyn|mod|egS|egM|ogS|ogM|ext|gnd|glas|spiegel|zaun|innen)__'
b = (ein / 'haus.glb').read_bytes(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); bin_ = b[28 + n:]; H = json.loads((ein / 'haus.json').read_text())
sicht = json.loads((ein / 'sicht.json').read_text()) if (ein / 'sicht.json').exists() else {}
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; t = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    return np.frombuffer(bin_, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
def lokal(q):
    if 'matrix' in q: return np.array(q['matrix']).reshape(4, 4).T
    x, y, z, w = q.get('rotation', [0, 0, 0, 1]); s = q.get('scale', [1, 1, 1]); m = np.eye(4)
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * s
    m[:3, 3] = q.get('translation', [0, 0, 0]); return m
stoffe, skey, teile, V, I, tueren, tid2 = [], {}, [], [], [], [], {}; nv = ni = nr = 0; bilder = []; bkey = {}
def bild(roh, srgb, block, mips=True, schl=None):
    k = schl or (hash(roh), srgb)
    if k not in bkey: bkey[k] = len(bilder); bilder.append((roh, srgb, block, mips))
    return bkey[k]
def glbild(t, srgb):
    if t is None: return -1
    i = g['images'][g['textures'][t['index']]['source']]; v = g['bufferViews'][i['bufferView']]; o = v.get('byteOffset', 0); return bild(bin_[o:o + v['byteLength']], srgb, '6x6')
karten = [[bild((ein / f'lm_{k}_{w}.jpg').read_bytes(), False, '5x5', True, f'{k}{w}') if (ein / f'lm_{k}_{w}.jpg').exists() else -1 for w in ('tag', 'lampe', 'stimm')] for k in ATLAS]
def geh(i, M, wurzel):
    global nv, ni, nr
    q = g['nodes'][i]; M = M @ lokal(q)
    if re.match(ART, q.get('name', '')): wurzel = q
    if 'mesh' in q and wurzel:
        art, *rest = wurzel['name'].split('__'); frei = art in ('dyn', 'mod'); raum = wurzel.get('extras', {}).get('room') if frei else rest[0]; tid = 0 if frei or len(rest) < 2 or not rest[1].split('.')[0].isdigit() else int(rest[1].split('.')[0])
        raum = raum if raum in RN else 'aussen'
        for p in g['meshes'][q['mesh']]['primitives']:
            at = p['attributes']; o = acc(at['POSITION']); N = acc(at['NORMAL']); u = acc(at['TEXCOORD_0']); u1 = acc(at['TEXCOORD_1']) if 'TEXCOORD_1' in at else np.zeros_like(u); idx = acc(p['indices']).ravel()
            m = g['materials'][p['material']]; mn = re.sub(r'\.\d+$', '', m['name']); pb = m.get('pbrMetallicRoughness', {}); atl = ATLAS.index(art) if art in ATLAS else -1; ks = (mn, p['material'], raum, art)
            if ks not in skey:
                f = list(pb.get('baseColorFactor', [1, 1, 1, 1])); rau, met = pb.get('roughnessFactor', 1), pb.get('metallicFactor', 1)
                if f[3] == 1 and mn == 'glas': f[3] = .13
                if mn == 'glas': f = [.016, .02, .021, .13]; rau = .02
                if mn == 'zaun': f[3] = .45
                if art == 'innen' and mn == 'glaeser': f[3] = .45
                if mn in ('rasen', 'hecke'): f[:3] = [1, .9, .95]
                if mn == 'spiegel': f, rau, met = [.73, .74, .74, 1], .0, 1
                nt = m.get('normalTexture'); tex = pb.get('baseColorTexture')
                licht = {'licht': [1, .871, .686], 'spot': [1, .871, .686], 'lampenstoff': [1, .584, .254], 'nachtlicht': [1, .694, .352], 'fenster_nb': [1, .479, .162]}.get(mn)
                skey[ks] = len(stoffe); stoffe.append({'n': mn, 'ton': [round(x, 5) for x in f], 'bild': glbild(tex, True), 'norm': glbild(nt, False), 'ns': (nt or {}).get('scale', 1), 'rau': rau, 'met': met, 'karte': atl, 'og': int(art[0] == 'o' or RAEUME.get(raum, (0, 0, 0))[2] > 1), 'raum': RN.index(raum), 'umg': 1.25 if frei else .8, 'schnitt': int(m.get('alphaMode') == 'MASK' or (tex is not None and g['images'][g['textures'][tex['index']]['source']]['mimeType'] == 'image/png')), **({'licht': licht} if licht else {})})
            N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); e = np.zeros(len(o), np.dtype([('p', '<f4', 3), ('n', 'i1', 4), ('u', '<f4', 2), ('l', '<u2', 2)])); e['p'] = o; e['n'][:, :3] = np.round(N * 127); e['u'] = u; e['l'] = np.round(np.clip(u1, 0, 1) * 65535)
            V.append(e.tobytes()); I.append((idx.astype('<u4') + nv).tobytes()); w = o @ M[:3, :3].T + M[:3, 3]
            t = {'s': skey[ks], 'ab': ni, 'n': len(idx), 'raum': RN.index(raum), 'art': art, 'nr': nr, 'box': [round(float(x), 3) for x in (*w.min(0), *w.max(0))]}
            if not np.allclose(M, np.eye(4)): t['m'] = [round(float(x), 6) for x in M.T.ravel()]
            ex = wurzel.get('extras', {}); d = None
            if tid and tid < len(H['teile']) and H['teile'][tid]: d = tid2.setdefault(('t', tid), {**H['teile'][tid], 'moebel': 1, 'offen': 0})
            elif art == 'dyn' and ex.get('typ') in ('tuer', 'schub'): d = tid2.setdefault(('d', wurzel['name']), ex)
            if d is not None:
                if 'nr' not in d:
                    d['nr'] = len(tueren); tueren.append({'name': d.get('name', 'Tür'), 'raum': RN.index(raum), 'ort': [float(x) for x in M[:3, 3]], 'achse': d.get('achse') or 'y', 'w': np.radians(d.get('winkel') or 0), 'weg': d.get('weg'), 'offen': d.get('offen') or 0, 'moebel': d.get('moebel', 0), 'box': [9e9] * 3 + [-9e9] * 3})
                T = tueren[d['nr']]; t['tuer'] = d['nr']
                if art != 'innen': T['box'] = [min(a, c) for a, c in zip(T['box'][:3], t['box'][:3])] + [max(a, c) for a, c in zip(T['box'][3:], t['box'][3:])]
            teile.append(t); nv += len(o); ni += len(idx); nr += 1
    for c in q.get('children', []): geh(c, M, wurzel)
for i in g['scenes'][g.get('scene', 0)]['nodes']: geh(i, np.eye(4), None)
# Himmel: Kugel, die der Shader mit dem Kopf mitnimmt
ku, kv = 32, 20; e = np.zeros((ku + 1) * (kv + 1), np.dtype([('p', '<f4', 3), ('n', 'i1', 4), ('u', '<f4', 2), ('l', '<u2', 2)])); ix = []
for j in range(kv + 1):
    for i in range(ku + 1):
        a, t = 2 * np.pi * (i / ku - .5), np.pi * (.5 - j / kv); k = j * (ku + 1) + i; e['p'][k] = [np.cos(t) * np.cos(a), np.sin(t), np.cos(t) * np.sin(a)]; e['u'][k] = [i / ku, j / kv]
        if i < ku and j < kv: ix += [k, k + 1, k + ku + 1, k + 1, k + ku + 2, k + ku + 1]
V.append(e.tobytes()); I.append((np.array(ix, '<u4') + nv).tobytes()); stoffe.append({'n': 'himmel', 'ton': [1, 1, 1, 1], 'bild': bild((ein / 'himmel.jpg').read_bytes(), True, '6x6', False), 'norm': -1, 'ns': 1, 'rau': 1, 'met': 0, 'karte': -1, 'og': 0, 'raum': RN.index('aussen'), 'umg': 1, 'schnitt': 0})
teile.append({'s': len(stoffe) - 1, 'ab': ni, 'n': len(ix), 'raum': RN.index('aussen'), 'art': 'himmel', 'nr': -1, 'box': [-999] * 3 + [999] * 3})

def astc(k):
    roh, srgb, block, mips = bilder[k]; im = Image.open(io.BytesIO(roh)); im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB'); w, h = im.size; o = []; tmp = tempfile.mkdtemp(); s = 0
    while True:
        q = im if s == 0 else im.resize((max(1, w >> s), max(1, h >> s)), Image.BOX, reducing_gap=None); q.save(f'{tmp}/a.png'); subprocess.run([A.astcenc, '-cs' if srgb else '-cl', f'{tmp}/a.png', f'{tmp}/a.astc', block, '-medium', '-silent', '-j', '2'], check=True); o.append(open(f'{tmp}/a.astc', 'rb').read()[16:])
        if not mips or max(w >> s, h >> s) <= 4: break
        s += 1
    return w, h, o
with cf.ThreadPoolExecutor(6) as ex: fertig = list(ex.map(astc, range(len(bilder))))
raeume = [{'id': k, 'name': n, 'kaesten': ks, 'y0': y0, 'y1': y1, 'sonde': so, 'gruppe': gr, 'og': int(y0 > 1), 'licht': H['licht'].get(k)} for k, (n, ks, y0, y1, so, gr) in RAEUME.items()] + [{'id': 'aussen', 'name': 'Draußen', 'kaesten': [], 'y0': -9, 'y1': 99, 'sonde': [9, 2.2, 14], 'gruppe': 0, 'og': 0, 'licht': None}]
if EIGEN: sicht = {k: sorted({t['nr'] for t in teile if t['nr'] >= 0 and RN[t['raum']] in v}) for k, v in EIGEN['sicht'].items()}
for r in raeume: r['sicht'] = sicht.get(r['id'])
def schreibe(web):
    dat, tx = bytearray(), []
    def dazu(x):
        while len(dat) % 16: dat.append(0)
        o = len(dat); dat.extend(x); return o
    vo, io_ = dazu(b''.join(V)), dazu(b''.join(I))
    for (roh, srgb, block, mips), (w, h, stufen) in zip(bilder, fertig):
        tx.append({'b': w, 'h': h, 'srgb': int(srgb), 'mips': int(mips), **({'stufen': [[dazu(roh), len(roh)]], 'art': 'image/png' if roh[:4] == b'\x89PNG' else 'image/jpeg'} if web else {'stufen': [[dazu(x), len(x)] for x in stufen], 'block': int(block[0])})})
    k = json.dumps({'name': A.name, 'v': [vo, nv + len(e)], 'i': [io_, ni + len(ix)], 'bilder': tx, 'karten': karten, 'stoffe': stoffe, 'teile': teile, 'tueren': tueren, 'raeume': raeume}, separators=(',', ':'), ensure_ascii=False).encode(); k += b' ' * (-(len(k) + 8) % 16)
    z = daten / 'foto' / f"{A.name}{'.web' if web else ''}.raum"; z.write_bytes(b'RAUM' + struct.pack('<I', len(k)) + k + dat); print(z.name, z.stat().st_size >> 20, 'MB, Kopf', len(k) >> 10, 'KB')
schreibe(False); schreibe(True)

# Bühnen: Räume zum Laufen, Hindernisse, unsichtbare Merkpunkte für die Krabbe
def stoffbox(namen, raum):
    B = [t['box'] for t in teile if stoffe[t['s']]['n'] in namen and t['raum'] == RN.index(raum)]
    return [min(x[i] for x in B) for i in range(3)] + [max(x[i] for x in B) for i in range(3, 6)] if B else None
def buehne(name, R, hin, moe, start, versatz, datei, hoehe=2.6):
    w = {'name': name, 'hoehe': hoehe, 'raeume': [{'name': v[0], 'boden': '#c9a57a', 'ecken': [[k[0] - .1, k[2] - .1], [k[1] + .1, k[2] - .1], [k[1] + .1, k[3] + .1], [k[0] - .1, k[3] + .1]]} for _, v in R for k in v[1]], 'waende': [], 'hindernisse': hin, 'moebel': moe, 'start': start, 'blick': 0, 'foto': {'name': A.name, 'versatz': versatz}}
    datei.write_text(json.dumps(w, ensure_ascii=False, indent=1)); print(name, len(hin), 'Hindernisse', len(moe), 'Merkpunkte')
if EIGEN: buehne(EIGEN['name'], [*RAEUME.items()], [[c[0], c[1], c[4], c[5]] for c in H['col'] if c[2] < 1.7 and c[3] > .27], EIGEN['moebel'], EIGEN['start'], [0, 0, 0], daten / EIGEN['datei'], EIGEN['hoehe'])
for og, y in () if EIGEN else ((0, 0), (1, OG)):
    R = [(k, v) for k, v in RAEUME.items() if (v[2] > 1) == bool(og)]; hin = [[c[0], c[1], c[4], c[5]] for c in H['col'] if c[2] < y + 1.7 and c[3] > y + .27] + [[0, 2.205, 4.27, 6.595]]; moe = []
    if not og:
        for id_, name, bx, dreh in (('sofa', 'Sofa', stoffbox(['sofa'], 'wohnen'), 0), ('schreibtisch', 'Schreibtisch', stoffbox(['screen'], 'arbeit'), 0), *((('kuehl', T['name'], T['box'], 90),) if (T := next((t for t in tueren if 'ühlschrank' in t['name']), None)) else ())):
            if bx: moe.append({'id': id_, 'name': name, 'modell': 'marke', 'x': round((bx[0] + bx[3]) / 2, 2), 'z': round((bx[2] + bx[5]) / 2, 2), 'dreh': dreh, 'b': round(bx[3] - bx[0], 2), 'h': round(bx[4], 2), 't': round(bx[5] - bx[2], 2)})
    n = 'oben' if og else 'unten'; buehne(f'Haus {n}', R, hin, moe, [3.2, 5.2] if og else [4.3, 3.75], [0, -y, 0], daten / 'wohnungen' / f'{A.name}-{n}.json')
print(len(teile), 'Teile', len(stoffe), 'Stoffe', len(tueren), 'Türen', len(bilder), 'Bilder')
