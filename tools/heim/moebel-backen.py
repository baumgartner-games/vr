#!/usr/bin/env python3
"""Backt Modelle aus dem Regal (public/models/kaykit) in src/heim/moebel.json: ein Netz je Modell, Farbe je Ecke
statt Textur. So lesen Browser (three.js) und Quest-App (GLES) dieselben Daten. Braucht nur Pillow."""
import base64, io, json, math, os, struct, subprocess
from PIL import Image
W = os.path.join(os.path.dirname(__file__), '..', '..')
K = os.path.join(W, 'public/models/kaykit/')
F, R = 'furniture-bits/', 'restaurant-bits/'
LISTE = {
    'sofa': F + 'couch_pillows', 'sessel': F + 'armchair_pillows', 'bett': F + 'bed_double_A', 'bett1': F + 'bed_single_A',
    'schrank': F + 'cabinet_medium', 'kommode': F + 'cabinet_small', 'stuhl': F + 'chair_A_wood',
    'buerostuhl': F + 'chair_desk_A', 'lampe': F + 'lamp_standing', 'tischlampe': F + 'lamp_table',
    'regal': F + 'shelf_B_large_decorated', 'teppich': F + 'rug_rectangle_A', 'tisch': F + 'table_medium_long',
    'couchtisch': F + 'table_low', 'kaktus': F + 'cactus_medium_A', 'buecher': F + 'book_set',
    'herd': R + 'stove_multi', 'kuehlschrank': R + 'fridge_A', 'spuele': R + 'kitchencounter_sink', 'kueche': R + 'kitchencounter_straight_A',
    'auto': 'city-builder-bits/car_hatchback', 'rechner': 'block-bits/computer',
}
GR = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
AN = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def lade(pfad):
    if pfad.endswith('.glb'):
        d = open(pfad, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]
        j = json.loads(d[20:20 + n]); return j, [d[28 + n:], base64.b64decode(ENTPACKT[pfad])]
    j = json.load(open(pfad)); o = os.path.dirname(pfad)
    return j, [open(os.path.join(o, b['uri']), 'rb').read() for b in j['buffers']]

def feld(j, B, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; c = GR[a['componentType']]; n = AN[a['type']]
    z = struct.calcsize(c); s = v.get('byteStride') or z * n; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); d = B[v.get('buffer', 0)]
    r = [struct.unpack_from('<%d%s' % (n, c), d, o + k * s) for k in range(a['count'])]
    if a.get('normalized'):
        m = {'B': 255, 'H': 65535, 'b': 127, 'h': 32767}[c]; r = [tuple(x / m for x in t) for t in r]
    return r

def matrix(n):
    if 'matrix' in n: m = n['matrix']; return [[m[c * 4 + r] for c in range(4)] for r in range(3)]
    x, y, z, w = n.get('rotation', (0, 0, 0, 1)); s = n.get('scale', (1, 1, 1)); t = n.get('translation', (0, 0, 0))
    q = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[q[r][c] * s[c] for c in range(3)] + [t[r]] for r in range(3)]
def mal(a, b): return [[sum(a[r][k] * b[k][c] for k in range(3)) + (a[r][3] if c == 3 else 0) for c in range(4)] for r in range(3)]
b64 = lambda f, w: base64.b64encode(struct.pack('<%d%s' % (len(w), f), *w)).decode()

def backe(pfad):
    j, B = lade(pfad); bilder = {}
    def bild(t):
        if t not in bilder:
            im = j['images'][j['textures'][t]['source']]
            if 'bufferView' in im:
                v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); d = B[v.get('buffer', 0)][o:o + v['byteLength']]
            elif im['uri'].startswith('data:'): d = base64.b64decode(im['uri'].split(',')[1])
            else: d = open(os.path.join(os.path.dirname(pfad), im['uri']), 'rb').read()
            bilder[t] = Image.open(io.BytesIO(d)).convert('RGB')
        return bilder[t]
    P, N, C, I = [], [], [], []
    def geh(i, m):
        n = j['nodes'][i]; m = mal(m, matrix(n))
        if 'mesh' in n:
            for p in j['meshes'][n['mesh']]['primitives']:
                a = p['attributes']; pos = feld(j, B, a['POSITION']); nor = feld(j, B, a['NORMAL']); mt = j['materials'][p['material']].get('pbrMetallicRoughness', {}) if 'material' in p else {}
                f = mt.get('baseColorFactor', (1, 1, 1, 1)); t = mt.get('baseColorTexture'); uv = feld(j, B, a['TEXCOORD_0']) if t and 'TEXCOORD_0' in a else None
                b0 = len(P) // 3; im = bild(t['index']) if uv else None
                for k, (v, u) in enumerate(zip(pos, nor)):
                    P.extend(sum(m[r][c] * v[c] for c in range(3)) + m[r][3] for r in range(3))
                    q = [sum(m[r][c] * u[c] for c in range(3)) for r in range(3)]; l = math.hypot(*q) or 1; N.extend(x / l for x in q)
                    if im:
                        x, y = uv[k]; c = im.getpixel((min(im.width - 1, int(x % 1 * im.width)), min(im.height - 1, int(y % 1 * im.height))))
                    else: c = [round(255 * (x ** (1 / 2.2))) for x in f[:3]]
                    C.extend(c[:3])
                I.extend(b0 + x[0] for x in (feld(j, B, p['indices']) if 'indices' in p else [(k,) for k in range(len(pos))]))
        for c in n.get('children', []): geh(c, m)
    for i in j['scenes'][j.get('scene', 0)]['nodes']: geh(i, [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]])
    mn = [min(P[k::3]) for k in range(3)]; mx = [max(P[k::3]) for k in range(3)]; g = [max(1e-6, mx[k] - mn[k]) for k in range(3)]
    # Einheitskiste: x und z um 0 (-0,5 bis 0,5), y von 0 bis 1. Die Größe kommt aus der Wohnung.
    q = [round(((P[k] - mn[k % 3]) / g[k % 3]) * 65535) for k in range(len(P))]
    assert len(P) // 3 < 65536
    return {'m': [round(x, 3) for x in g], 'p': b64('H', q), 'n': b64('b', [round(x * 127) for x in N]), 'c': b64('B', C), 'i': b64('H', I)}

aus = {}
ENTPACKT = json.loads(subprocess.run(['node', os.path.join(os.path.dirname(__file__), 'entpacken.mjs')] + [K + p + '.glb' for p in LISTE.values()], capture_output=True, check=True, text=True).stdout)
for n, p in LISTE.items():
    q = K + p + '.glb'
    aus[n] = backe(q); print(n, aus[n]['m'], len(aus[n]['i']) * 3 // 4 // 6)
z = os.path.join(W, 'src/heim/moebel.json'); json.dump(aus, open(z, 'w'), separators=(',', ':')); print(os.path.getsize(z) // 1024, 'KB')
