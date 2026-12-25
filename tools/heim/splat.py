"""Aus einem Scan oder einem Video einen begehbaren Raum machen (Gaussian Splat).

    python3 tools/heim/splat.py <ordner>      # Ordner mit video.mp4 oder mit bilder/ und lagen.jsonl (Quest-Scan)

Ablauf: Bilder -> Merkmale und Paare (ALIKED + LightGlue auf der GPU) -> Kameralagen (COLMAP) -> Training
(Spirula). Von der Quest sind Kopflage, Linse und Tiefenpunkte bekannt, dann wird nur noch nachgebessert. Fertige
Schritte werden übersprungen, `splat.ply` ist das Ergebnis.

Werkzeuge liegen in Zuhause-Daten/splat: `venv` (torch, lightglue, opencv), `venv-karte` (pycolmap, scipy) und
`spirula/Spirula Studio.app`. Zwei Umgebungen, weil torch und pycolmap je ihr eigenes libomp mitbringen und sich abschießen.
"""
import itertools, json, math, os, shutil, signal, subprocess, sys, time
from pathlib import Path

WERK = Path(os.environ.get("SPLAT_WERK", Path.home() / "Documents/Zuhause-Daten/splat"))
SCHRITTE = int(os.environ.get("SPLAT_SCHRITTE", 30000))


def bilder_aus_video(o: Path):
    """Je Zeitfenster das schärfste Bild."""
    import cv2
    (o / "bilder").mkdir(exist_ok=True)
    v = cv2.VideoCapture(str(next(o.glob("*.mp4"))))
    hz, n = v.get(cv2.CAP_PROP_FPS), int(v.get(cv2.CAP_PROP_FRAME_COUNT))
    fenster = max(1, round(max(hz / 8, n / 900)))
    bestes, i = None, 0
    while True:
        ok, b = v.read()
        if ok:
            s = cv2.Laplacian(cv2.resize(cv2.cvtColor(b, cv2.COLOR_BGR2GRAY), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), cv2.CV_64F).var()
            if bestes is None or s > bestes[0]:
                bestes = (s, i, b)
        i += 1
        if bestes is not None and (not ok or i % fenster == 0):
            cv2.imwrite(str(o / "bilder" / f"{bestes[1]:05d}.jpg"), bestes[2], [cv2.IMWRITE_JPEG_QUALITY, 96])
            bestes = None
        if not ok:
            break
    ohne_menschen(o)


def lagen(o: Path):
    f = o / "lagen.jsonl"
    return {f"{x['nr']:04d}.jpg": x for x in map(json.loads, f.read_text().splitlines())} if f.exists() else None


def paare(o: Path, namen):
    L, P = lagen(o), set()
    if L:
        import numpy as np
        K = np.array([L[n]["kopf"] for n in namen])
        q, ab = K[:, 3:], np.array([L[n]["abschnitt"] for n in namen])
        v = -np.stack([2 * (q[:, 0] * q[:, 2] + q[:, 3] * q[:, 1]), 2 * (q[:, 1] * q[:, 2] - q[:, 3] * q[:, 0]), 1 - 2 * (q[:, 0] ** 2 + q[:, 1] ** 2)], 1)
        for i in range(len(namen)):
            d, w = np.linalg.norm(K[:, :3] - K[i, :3], axis=1), v @ v[i]
            guete = np.where((w > .35) & (d < 4) & (ab == ab[i]), w - .25 * d - .5 * (d < .08), -9)
            guete[i] = -9
            P |= {(min(i, int(j)), max(i, int(j))) for j in np.argsort(-guete)[:24] if guete[j] > -9}
    else:
        n = len(namen)
        P = {(i, i + d) for i in range(n) for d in (1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 24) if i + d < n}
    return sorted(P)


def merkmale(o: Path):
    import numpy as np, torch
    from lightglue import ALIKED, LightGlue
    from lightglue.utils import load_image
    namen = sorted(p.name for p in (o / "bilder").glob("*.jpg"))
    dev, t = "mps" if torch.backends.mps.is_available() else "cpu", time.time()
    # Feste Punktzahl, halbe Genauigkeit und ganze Stapel: auf der GPU ein Vielfaches schneller als Paar für Paar.
    zieh = ALIKED(max_num_keypoints=2048, detection_threshold=-1).eval().to(dev)
    passt = LightGlue(features="aliked", depth_confidence=-1, width_confidence=-1, mp=False).eval().to(dev).half()
    M = {}

    def vergleiche(P, punkte, stapel, was):
        P = [p for p in P if p not in M]
        for k in range(0, len(P), stapel):
            S = P[k : k + stapel]
            nimm = lambda j: {"image_size": torch.cat([F[p[j]]["image_size"] for p in S]).half(), **{n: torch.cat([F[p[j]][n][:, :punkte] for p in S]).half() for n in ("keypoints", "descriptors")}}
            for p, m in zip(S, passt({"image0": nimm(0), "image1": nimm(1)})["matches"]):
                if len(m) >= 15:
                    M[p] = m.cpu().numpy().astype(np.uint32)
        print(f"{was}: {len(P)} Paare, {len(M)} passen, {time.time() - t:.0f} s", flush=True)

    with torch.no_grad():
        F = [zieh.extract(load_image(o / "bilder" / n).to(dev), resize=1024) for n in namen]
        print(f"Merkmale: {len(F)} Bilder, {time.time() - t:.0f} s", flush=True)
        vergleiche(paare(o, namen), 2048, 32, "Nachbarn")
        if not lagen(o):  # Rundwege: Kommt später derselbe Ort noch einmal? Erst grob, dann um die Treffer herum genau.
            vor, n = set(M), len(namen)
            vergleiche(list(itertools.combinations(range(0, n, 6), 2)), 1024, 64, "Wiedersehen grob")
            grob = [p for p in M if p not in vor]
            for p in grob:
                if len(M[p]) < 25:
                    del M[p]
            rund = {(a + i, b + j) for a, b in grob if (a, b) in M for i in (-4, -2, 0, 2, 4) for j in (-4, -2, 0, 2, 4) if 0 <= a + i < b + j < n}
            for p in grob:
                M.pop(p, None)
            vergleiche(sorted(rund), 2048, 32, "Wiedersehen genau")
    np.savez(o / "paare.npz", namen=np.array(namen), **{f"k{i}": f["keypoints"][0].cpu().numpy() + .5 for i, f in enumerate(F)}, **{f"m{a}_{b}": m for (a, b), m in M.items()})


def datenbank(o: Path, kamera, gilt=lambda a, b, n: True):
    """Merkmale und Paare in eine COLMAP-Datenbank, danach geometrisch geprüft."""
    import numpy as np, pycolmap
    z, db = np.load(o / "paare.npz"), o / "db.db"
    db.unlink(missing_ok=True)
    namen = [str(n) for n in z["namen"]]
    with pycolmap.Database.open(db) as d:
        k = d.write_camera(kamera)
        kamera.camera_id = k
        r = pycolmap.Rig()
        r.add_ref_sensor(kamera.sensor_id)
        rid = d.write_rig(r)
        ids = []
        for i, n in enumerate(namen):
            b = pycolmap.Image(name=n, camera_id=k)
            b.image_id = d.write_image(b)
            f = pycolmap.Frame()
            f.rig_id = rid
            f.add_data_id(b.data_id)
            d.write_frame(f)
            d.write_keypoints(b.image_id, z[f"k{i}"].astype(np.float32))
            ids.append(b.image_id)
        zeilen = []
        for m in z.files:
            if m[0] == "m":
                a, b = map(int, m[1:].split("_"))
                if not gilt(a, b, len(z[m])):
                    continue
                d.write_matches(ids[a], ids[b], z[m])
                zeilen.append(f"{namen[a]} {namen[b]}")
    (o / "paare.txt").write_text("\n".join(zeilen))
    pycolmap.verify_matches(db, o / "paare.txt")
    return namen, ids


FOLGE = 24  # Bilder so nah in der Zeit zeigen sicher denselben Ort


def karte_video(o: Path):
    """Kahle Räume sehen sich zu ähnlich: Erst nur entlang der Zeit rechnen, dann Wiedersehen nur dort glauben, wo
    die Orte auch im ersten Modell beieinander liegen. Sonst fallen etwa zwei Stockwerke aufeinander."""
    import cv2, numpy as np, pycolmap
    h, w = cv2.imread(str(next((o / "bilder").glob("*.jpg")))).shape[:2]
    alt, brenn = None, .6 * max(w, h)
    params = [brenn, brenn, w / 2, h / 2, 0, 0, 0, 0]
    for runde in range(2):
        kam = pycolmap.Camera(model="OPENCV", width=w, height=h, params=params, has_prior_focal_length=runde > 0)
        if alt is None:
            gilt = lambda a, b, n: b - a <= FOLGE or (b - a <= 100 and n >= 60)  # eben erst dort gewesen
        else:
            C, V = alt
            schritt = np.median([np.linalg.norm(C[a] - C[a + 1]) for a in C if a + 1 in C])
            # `schritt` ist der Weg zwischen zwei Bildern, rund 12 cm beim Gehen mit 8 Bildern je Sekunde.
            gilt = lambda a, b, n: b - a <= FOLGE or (b - a <= 100 and n >= 60) or (a in C and b in C and np.linalg.norm(C[a] - C[b]) < (14 + 6 * runde) * schritt and V[a] @ V[b] > .3)
        namen, ids = datenbank(o, kam, gilt)
        (o / "roh").mkdir(exist_ok=True)
        # Schritt für Schritt ist langsamer als `global_mapping`, hält aber Böden eben und Winkel gerade.
        opt = pycolmap.IncrementalPipelineOptions()
        opt.min_num_matches = 25
        opt.multiple_models = False
        opt.ba_refine_extra_params = opt.ba_refine_focal_length = runde == 0
        R = pycolmap.incremental_mapping(o / "db.db", o / "bilder", o / "roh", opt)
        r = max(R.values(), key=lambda r: r.num_reg_images())
        for i in [i for i, b in r.images.items() if b.has_pose and b.num_points3D < 20]:
            r.deregister_frame(r.image(i).frame_id)  # ein Bild ohne Halt landet sonst irgendwo
        nr = {i: k for k, i in enumerate(ids)}
        B = {nr[i]: b for i, b in r.images.items() if b.has_pose}
        alt = {k: b.projection_center() for k, b in B.items()}, {k: b.cam_from_world().rotation.matrix()[2] for k, b in B.items()}
        params = list(next(iter(r.cameras.values())).params)
        (o / f"roh/runde{runde}").mkdir(exist_ok=True)
        r.write(o / f"roh/runde{runde}")
        print(f"Runde {runde}: {[x.num_reg_images() for x in R.values()]} Bilder, {r.num_points3D()} Punkte, Fehler {r.compute_mean_reprojection_error():.2f} px, Brennweite {params[0]:.0f}", flush=True)
    return r


def aufrichten(r):
    """Ein Video kennt weder Lot noch Meter: Der Boden wird waagerecht, die Augenhöhe beim Filmen gilt als 1,5 m."""
    import numpy as np, pycolmap
    B = [b for b in r.images.values() if b.has_pose]
    C, R = np.array([b.projection_center() for b in B]), np.array([b.cam_from_world().rotation.matrix() for b in B])
    P = np.array([p.xyz for p in r.points3D.values() if p.track.length() >= 4 and p.error < 2])
    # Niemand kippt das Handy lange zur Seite: Die waagerechte Bildkante liegt immer in der Ebene.
    auf = np.linalg.svd(R[:, 0])[2][2]
    auf *= np.sign(-(R[:, 1] @ auf).mean())
    kopf = np.median(C @ auf)
    for _ in range(8):  # der größte flache Haufen Punkte unter dem Kopf ist der Boden
        h = P @ auf
        u = h[h < kopf]
        z, k = np.histogram(u, np.linspace(np.percentile(u, 1), kopf, 160))
        j = np.convolve(z, [1, 1, 1], "same").argmax()
        N = P[abs(h - (k[j] + k[j + 1]) / 2) < 1.5 * (k[1] - k[0])]
        n = np.linalg.svd(N - N.mean(0), full_matrices=False)[2][2]
        n *= np.sign(n @ auf)
        if n @ auf < .985:
            break
        auf, kopf = n, np.median(C @ n)
    boden = np.median(N @ auf)
    x = np.cross(auf, [0, 0, 1] if abs(auf[2]) < .9 else [1, 0, 0])
    x /= np.linalg.norm(x)
    D, s = np.stack([x, auf, np.cross(x, auf)]), 1.5 / np.median(C @ auf - boden)
    r.transform(pycolmap.Sim3d(float(s), pycolmap.Rotation3d(D), -s * D @ (C.mean(0) - auf * (C.mean(0) @ auf - boden))))
    print(f"Aufgerichtet, Raum {np.ptp((C @ D.T)[:, 0]) * s:.1f} x {np.ptp((C @ D.T)[:, 2]) * s:.1f} m gelaufen", flush=True)


def ohne_menschen(o: Path):
    """Wer durchs Bild läuft, wird sonst zum Geist. `bildpruefung` gehört zum Rundgang und bleibt auf dem Mac."""
    p = WERK.parent / "bau/bildpruefung"
    B = sorted((o / "bilder").glob("*.jpg"))
    if not p.exists():
        return
    aus = subprocess.run([p], input="\n".join(map(str, B)) + "\n", capture_output=True, text=True).stdout.splitlines()
    weg = [b for b, z in zip(B, aus) if json.loads(z).get("menschen")]
    if len(weg) < len(B) / 2:
        for b in weg:
            b.unlink()
        print(f"{len(weg)} von {len(B)} Bildern mit Menschen weggelassen", flush=True)


def karte_scan(o: Path, L):
    """Die Bilder allein ergeben die genaueste Form, die Brille kennt Maßstab, Lot und Ort. Also frei rechnen, auf die
    gemessenen Lagen legen und nur wer sich an keiner Stelle festhalten konnte, behält seine gemessene Lage."""
    import numpy as np, pycolmap
    from scipy.spatial.transform import Rotation
    teil = max({x["abschnitt"] for x in L.values()}, key=lambda a: sum(x["abschnitt"] == a for x in L.values()))
    e = next(iter(L.values()))
    b, h, innen = e["b"], e["h"], e.get("linse", {}).get("innen")
    fb, fh = e.get("linse", {}).get("feld") or [b, h]
    m = b / fb
    f = [innen[0] * m, innen[1] * m, innen[2] * m, innen[3] * m - (fh * m - h) / 2] if innen else [b / 1.46, b / 1.46, b / 2, h / 2]
    kam = pycolmap.Camera(model="OPENCV", width=b, height=h, params=[*f, 0, 0, 0, 0])
    namen, ids = datenbank(o, kam)
    wahr = {}
    for n in namen:
        if L[n]["abschnitt"] == teil:
            a = L[n]["auge"]
            wahr[n] = (np.array(a["ort"]), Rotation.from_quat(a["q"]).as_matrix() * [1, -1, -1])  # OpenGL -> COLMAP
    (o / "roh").mkdir(exist_ok=True)
    opt = pycolmap.IncrementalPipelineOptions()
    opt.ba_refine_principal_point = False
    G = pycolmap.incremental_mapping(o / "db.db", o / "bilder", o / "roh", opt)
    lage = {n: (v[0], v[1], False) for n, v in wahr.items()}
    teile = 0
    for r in sorted(G.values(), key=lambda r: -r.num_reg_images()):
        B = [i for i in r.images.values() if i.has_pose and i.name in wahr]
        if len(B) < 8:
            continue
        # Drehung aus allen Blickrichtungen, Maßstab und Ort danach robust aus den Orten.
        R = Rotation.from_matrix([wahr[i.name][1] @ i.cam_from_world().rotation.matrix() for i in B])
        gut = np.ones(len(B), bool)
        for _ in range(5):
            D = R[gut].mean()
            gut = (R * D.inv()).magnitude() < np.radians(3)
            if gut.sum() < 8:
                break
        if gut.sum() < 8:
            continue
        D = D.as_matrix()
        C, W = np.array([i.projection_center() for i in B]) @ D.T, np.array([wahr[i.name][0] for i in B])
        for _ in range(8):
            c, w = C[gut].mean(0), W[gut].mean(0)
            s = ((C[gut] - c) * (W[gut] - w)).sum() / ((C[gut] - c) ** 2).sum()
            t = w - s * c
            d = np.linalg.norm(s * C + t - W, axis=1)
            gut = d < max(.02, 2.5 * np.median(d))
        if not .02 > np.median(d) > 0 or not teile and gut.sum() < 8:
            continue
        if not teile:  # die Linse kommt vom größten Stück
            kam.params = next(iter(r.cameras.values())).params
        teile += 1
        # Auch Bilder von vor dem Absetzen der Brille kommen so in denselben Raum.
        for i in r.images.values():
            if i.has_pose and not (i.name in lage and lage[i.name][2]):
                ort, dreh = s * D @ i.projection_center() + t, D @ i.cam_from_world().rotation.matrix().T
                # Zwei ähnliche Ecken verwechselt: Dann hat die Brille recht.
                if i.name in wahr and (np.linalg.norm(ort - wahr[i.name][0]) > .1 or Rotation.from_matrix(dreh @ wahr[i.name][1].T).magnitude() > np.radians(4)):
                    continue
                lage[i.name] = (ort, dreh, True)
        print(f"Stück mit {r.num_reg_images()} Bildern: {np.median(d) * 100:.1f} cm neben den Lagen der Brille, Fehler {r.compute_mean_reprojection_error():.2f} px", flush=True)
    frei = sum(v[2] for v in lage.values())
    if frei < len(lage) / 2:
        print("WARNUNG: Die Bilder passen kaum zusammen, es bleibt bei den gemessenen Lagen", flush=True)
    grob = o / "grob"
    shutil.rmtree(grob, ignore_errors=True)  # alte .bin gingen sonst vor den neuen .txt
    grob.mkdir()
    Z = []
    for n, i in zip(namen, ids):
        if n in lage:
            ort, R, _ = lage[n]
            q, t = Rotation.from_matrix(R.T).as_quat(), -R.T @ ort
            Z.append(f"{i} {q[3]} {q[0]} {q[1]} {q[2]} {t[0]} {t[1]} {t[2]} {kam.camera_id} {n}\n\n")
    (grob / "cameras.txt").write_text(f"{kam.camera_id} OPENCV {b} {h} {' '.join(map(str, kam.params))}\n")
    (grob / "images.txt").write_text("".join(Z))
    (grob / "points3D.txt").write_text("")
    r = pycolmap.triangulate_points(pycolmap.Reconstruction(grob), o / "db.db", o / "bilder", grob, True, pycolmap.IncrementalPipelineOptions())
    print(f"{r.num_points3D()} Punkte, Fehler {r.compute_mean_reprojection_error():.2f} px, {frei} Lagen aus den Bildern, {len(lage) - frei} wie gemessen", flush=True)
    tiefenpunkte(o, r, teil)
    return r


def tiefenpunkte(o: Path, r, teil):
    """Punkte des Tiefensensors als Anfang fürs Training. An kahlen Wänden ist das alles, was es gibt."""
    import cv2, numpy as np
    f = o / "punkte.txt"
    if not f.exists():
        return
    P = [np.fromstring(z.split("|")[1], sep=" ").reshape(-1, 3) / 100 for z in f.read_text().splitlines() if int(z.split(" ", 1)[0]) == teil]
    if not P:
        return
    P = np.concatenate(P)
    _, i, n = np.unique(np.floor(P / .04).astype(int), axis=0, return_inverse=True, return_counts=True)
    i = i.ravel()
    M = np.stack([np.bincount(i, P[:, k]) / n for k in range(3)], 1)[n >= 2]
    M = M[np.random.default_rng(0).permutation(len(M))[:150_000]]
    farbe, zahl = np.zeros((len(M), 3)), np.zeros(len(M))
    for b in list(r.images.values())[:: max(1, len(r.images) // 150)]:
        T, K = b.cam_from_world().matrix(), b.camera.calibration_matrix()
        c = M @ T[:, :3].T + T[:, 3]
        u = (c @ K.T)[:, :2] / np.maximum(c[:, 2:], 1e-6)
        gut = (c[:, 2] > .3) & (c[:, 2] < 5) & (u >= 0).all(1) & (u[:, 0] < b.camera.width - 1) & (u[:, 1] < b.camera.height - 1)
        bild = cv2.imread(str(o / "bilder" / b.name))[..., ::-1]
        farbe[gut] += bild[u[gut, 1].astype(int), u[gut, 0].astype(int)]
        zahl[gut] += 1
    import pycolmap
    for p, q in zip(M[zahl > 0], (farbe[zahl > 0] / zahl[zahl > 0, None]).astype(np.uint8)):
        r.add_point3D(p, pycolmap.Track(), q)
    print(f"{int((zahl > 0).sum())} Punkte vom Tiefensensor dazu", flush=True)


def farben(o: Path, r):
    """Licht an, Wolke weg, Belichtung der Kamera: Dieselbe Stelle soll in allen Bildern gleich aussehen, sonst
    malt das Training den Unterschied als Schleier in den Raum. Gesucht ist je Bild und Farbe ein Faktor."""
    import cv2, numpy as np
    B = [b for b in r.images.values() if b.has_pose and b.num_points3D >= 15]
    X, I, J = [], [], []
    for i, b in enumerate(B):
        bild = cv2.GaussianBlur(cv2.imread(str(o / "bilder" / b.name)), (0, 0), 4)
        for p in b.points2D:
            if p.has_point3D() and r.point3D(p.point3D_id).track.length() >= 3:
                x, y = int(min(max(p.xy[0], 0), bild.shape[1] - 1)), int(min(max(p.xy[1], 0), bild.shape[0] - 1))
                if 8 < bild[y, x].min() and bild[y, x].max() < 245:
                    X.append(bild[y, x]), I.append(i), J.append(p.point3D_id)
    if len(X) < 500:
        return
    X, I, J = np.log(np.array(X, float)), np.array(I), np.unique(J, return_inverse=True)[1]
    g, w = np.zeros((len(B), 3)), np.ones(len(X))
    for _ in range(300):
        pj = np.stack([np.bincount(J, w * (X[:, k] - g[I, k])) for k in range(3)], 1) / np.bincount(J, w)[:, None]
        d = X - pj[J]
        # Der kleine Zusatz hält Bilder fest, die mit den anderen kaum etwas gemeinsam haben.
        g = np.stack([np.bincount(I, w * d[:, k], len(B)) for k in range(3)], 1) / (np.bincount(I, w, len(B)) + 2)[:, None]
        w = 1 / np.maximum(.08, np.abs(d - g[I]).mean(1))
    vorher = np.median(np.abs(X - (np.stack([np.bincount(J, X[:, k]) for k in range(3)], 1) / np.bincount(J)[:, None])[J]))
    nachher = np.median(np.abs(X - g[I] - pj[J]))
    hell = g.mean(1)
    ziel = np.median(g[hell >= np.quantile(hell, .6)], 0)  # so wie bei eingeschaltetem Licht
    for i, b in enumerate(B):
        f = o / "satz/images" / b.name
        k = np.clip(np.exp(ziel - g[i]), .4, 3)
        cv2.imwrite(str(f), np.clip(cv2.imread(str(f)) * k, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 95])
    print(f"Farben angeglichen: Unterschied je Stelle {vorher * 100:.0f} % -> {nachher * 100:.0f} %, Faktoren {np.exp(ziel - g).min():.2f} bis {np.exp(ziel - g).max():.2f}", flush=True)


def karte(o: Path):
    import pycolmap
    pycolmap.logging.minloglevel = 2
    L = lagen(o)
    r = karte_scan(o, L) if L else karte_video(o)
    if not L:
        aufrichten(r)
    (o / "modell").mkdir(exist_ok=True)
    r.write(o / "modell")
    opt = pycolmap.UndistortCameraOptions()
    pycolmap.undistort_images(o / "satz", o / "modell", o / "bilder", undistort_options=opt)
    ziel = o / "satz/sparse/0"
    ziel.mkdir(parents=True, exist_ok=True)
    for f in (o / "satz/sparse").glob("*.bin"):
        f.rename(ziel / f.name)
    farben(o, r)


def training(o: Path):
    """Spirula schätzt zu jedem Bild Tiefe und Oberflächen, das hält kahle Wände ruhig, und trainiert dann."""
    app, riegel = WERK / "spirula/Spirula Studio.app/Contents/MacOS/spirula", WERK / "cache/nur-hier.dylib"
    riegel.parent.mkdir(exist_ok=True)
    subprocess.run(["cc", "-O1", "-dynamiclib", Path(__file__).with_name("nur-hier.c"), "-o", riegel], check=True)
    satz = o / "training"
    shutil.rmtree(satz, ignore_errors=True)  # Tiefen von anderen Bildern würden sonst weiter gelten
    (satz / "images").mkdir(parents=True)
    (satz / "sparse").symlink_to(o / "satz/sparse")
    for b in (o / "satz/images").iterdir():
        (satz / "images" / b.name).symlink_to(b)
    subprocess.run([app, "geometry", satz, "--depth", "--lang", "de"], check=True)
    p = subprocess.Popen([app, "train", "3dgs", "--data", satz, "--output-dir-prefix", satz, "--output-dir-name", "aus", "--cap-max", "1000000", "--num-iterations", str(SCHRITTE), "--max-resolution", "1600",
                          "--depth-supervision-weight", "0.01", "--normal-supervision-weight", "0.01", "--lang", "de"],
                         env={**os.environ, "DYLD_INSERT_LIBRARIES": str(riegel)}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    fertig = False
    try:
        for z in p.stdout:
            print(z, end="", flush=True)
            if z.startswith("Training abgeschlossen"):  # danach liefe die Live-Ansicht ewig weiter
                fertig = True
                p.send_signal(signal.SIGINT)
    finally:
        if p.poll() is None and not fertig:
            p.kill()
        p.wait()
    if not fertig:
        raise SystemExit(f"Spirula ist ausgestiegen ({p.returncode})")
    (o / "splat.ply").unlink(missing_ok=True)
    os.link(satz / "aus/aus.ply", o / "splat.ply")


def ablegen(o: Path):
    """In die Liste der begehbaren Räume (`/splat` am Mac-Server). Start ist, wo auch gefilmt wurde."""
    import struct
    ziel = o.parents[1] / "splats"
    if o.parent.name != "scans" or not ziel.exists():
        return
    # images.bin: Anzahl, dann je Bild Nummer, Drehung (w x y z), Verschiebung. Das erste Bild reicht.
    f = (o / "satz/sparse/0/images.bin").read_bytes()
    w, x, y, z, *t = struct.unpack_from("<7d", f, 12)
    R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    ort = [-sum(R[k][i] * t[k] for k in range(3)) for i in range(3)]
    (ziel / f"{o.name}.ply").unlink(missing_ok=True)
    os.link(o / "splat.ply", ziel / f"{o.name}.ply")
    art = "Scan" if lagen(o) else "Video"
    (ziel / f"{o.name}.json").write_text(json.dumps({"titel": f"{art} vom {o.name[8:10]}.{o.name[5:7]}.", "teile": [f"{o.name}.ply"], "orte": [{"name": "Zum Anfang", "ort": [ort[0], 0, ort[2]], "gier": math.atan2(-R[2][0], -R[2][2])}]}))


def alles(o: Path):
    def ruf(umgebung, schritt, ergebnis):
        if (o / ergebnis).exists():
            return
        t = time.time()
        subprocess.run([WERK / umgebung / "bin/python", "-W", "ignore", "-u", __file__, o, schritt], check=True)
        print(f"== {schritt}: {time.time() - t:.0f} s", flush=True)
    if not (o / "bilder").exists():
        ruf("venv", "bilder", "bilder")
    ruf("venv", "merkmale", "paare.npz")
    ruf("venv-karte", "karte", "satz/sparse/0/images.bin")
    ruf("venv", "training", "splat.ply")
    ablegen(o)


if __name__ == "__main__":
    ordner = Path(sys.argv[1]).resolve()
    {"alles": alles, "bilder": bilder_aus_video, "merkmale": merkmale, "karte": karte, "training": training}[sys.argv[2] if len(sys.argv) > 2 else "alles"](ordner)
