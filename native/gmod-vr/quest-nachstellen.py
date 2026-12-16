#!/usr/bin/env python3
"""Eine Quest nachstellen, um Mac-Host und Garry's Mod ohne Brille zu prüfen
(docs/agents/gmod-vr.md, „Am Mac allein“).

Schickt 90 Posen je Sekunde an den Host (UDP 47800) — Kopf auf 1,7 m, Augen und Sichtfeld wie
eine Quest 3, Kopf dreht langsam hin und her —, nimmt die Videopakete an und gibt je Sekunde aus:
Bilder, Pose → Bild ganz da, Rendern/Kodieren laut Host. Mit --dump wird der Strom als H.264
(Annex B) gespeichert; `ffmpeg -i x.h264 -frames:v 1 x.png` zeigt, was die Quest bekäme.

  native/gmod-vr/quest-nachstellen.py --seconds=15 --dump=/tmp/gmod.h264
  native/gmod-vr/quest-nachstellen.py --stick=0,-1   # linken Stick nach vorn halten
  native/gmod-vr/quest-nachstellen.py --trigger      # rechten Abzug halten
  native/gmod-vr/quest-nachstellen.py --ablauf=haende.json   # Hände und Knöpfe nach Drehbuch

Drehbuch (--ablauf): Liste von Schlüsselbildern {"t": s, "links": [x, y, z], "rechts": [x, y, z],
"links.dreh": [gieren, nicken], "rechts.dreh": [...], "links.griff": 0/1, "rechts.griff": 0/1,
"rechts.abzug": 0/1, "links.abzug": 0/1}. Orte in Metern relativ zum Kopf (x rechts, y oben,
z zurück), Winkel in Grad (gieren links positiv, nicken hoch positiv). Orte und Winkel werden
zwischen den Schlüsselbildern linear verschoben, Knöpfe gelten ab ihrem Schlüsselbild. Mit
Drehbuch steht der Kopf still (--turn 0).
"""
import json
import argparse
import math
import socket
import statistics
import struct
import time

MAGIC = 0x52564742
HOST_PORT = 47800

ap = argparse.ArgumentParser()
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--seconds", type=float, default=10)
ap.add_argument("--turn", type=float, default=20, help="Kopf dreht ±so viele Grad")
ap.add_argument("--stick", default="0,0", help="linker Stick x,y (y negativ = vor)")
ap.add_argument("--rstick", default="0,0", help="rechter Stick x,y")
ap.add_argument("--trigger", action="store_true")
ap.add_argument("--dump", default="")
ap.add_argument("--ablauf", default="")
a = ap.parse_args()
lx, ly = (float(v) for v in a.stick.split(","))
script = json.load(open(a.ablauf)) if a.ablauf else None
if script:
  a.turn = 0
  a.seconds = max(a.seconds, script[-1]["t"] + 1)


def scripted(t):
  """Zustand des Drehbuchs zur Zeit t: Orte/Winkel verschoben, Knöpfe als Stufen."""
  st = {"links": [-0.2, -0.35, -0.35], "rechts": [0.2, -0.35, -0.35], "links.dreh": [0, 0], "rechts.dreh": [0, 0]}
  prev = None
  for k in script:
    if k["t"] <= t:
      for key, v in k.items():
        if key != "t":
          st[key] = v
      prev = k
    else:
      if prev:
        f = (t - prev["t"]) / (k["t"] - prev["t"])
        for key in ("links", "rechts", "links.dreh", "rechts.dreh"):
          if key in k:
            st[key] = [x + (y - x) * f for x, y in zip(st[key], k[key])]
      break
  return st
rx, ry = (float(v) for v in a.rstick.split(","))

sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind(("0.0.0.0", 0))
sock.setblocking(False)
sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 << 20)
dest = (a.host, HOST_PORT)

# Quest 3, etwa: Sichtfeld je Auge (links, rechts, oben, unten) in rad
FOV = [(-0.942, 0.698, 0.768, -0.873), (-0.698, 0.942, 0.768, -0.873)]
IPD = 0.064


def quat_yaw_pitch(yaw, pitch):
  # erst um y (Gieren), dann um x (Nicken)
  cy, sy = math.cos(yaw / 2), math.sin(yaw / 2)
  cp, sp = math.cos(pitch / 2), math.sin(pitch / 2)
  # q = qy * qx
  return (cy * sp, sy * cp, -sy * sp, cy * cp)


def rot(q, v):
  x, y, z, w = q
  tx = 2 * (y * v[2] - z * v[1])
  ty = 2 * (z * v[0] - x * v[2])
  tz = 2 * (x * v[1] - y * v[0])
  return (v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx))


def pose_packet(seq, t):
  yaw = math.radians(a.turn) * math.sin(t * 0.6)
  q = quat_yaw_pitch(yaw, math.radians(-5))
  head = (0.0, 1.7, 0.0) + q
  body = struct.pack("<Iqqf", seq, time.monotonic_ns(), time.monotonic_ns() + 20_000_000, 30.0)
  body += struct.pack("<7f", *head)
  body += struct.pack("<3f3ff", 0, 0, 0, 0, 0, 0, IPD)
  for e, dx in enumerate((-IPD / 2, IPD / 2)):
    off = rot(q, (dx, 0, 0))
    body += struct.pack("<7f4f", head[0] + off[0], head[1] + off[1], head[2] + off[2], *q, *FOV[e])
  st = scripted(t) if script else None
  for h in range(2):
    name = "links" if h == 0 else "rechts"
    hq = q
    if st:
      hand_off = rot(q, st[name])
      gy, gp = st[name + ".dreh"]
      hq = quat_yaw_pitch(math.radians(gy), math.radians(gp))
    else:
      hand_off = rot(q, ((-0.2 if h == 0 else 0.2), -0.35, -0.35))
    aim = (head[0] + hand_off[0], head[1] + hand_off[1], head[2] + hand_off[2]) + hq
    buttons = [0.0] * 7
    axes = [0.0, 0.0, lx, ly] if h == 0 else [0.0, 0.0, rx, ry]
    if h == 1 and a.trigger:
      buttons[0] = 1.0
    if st:
      buttons[0] = float(st.get(name + ".abzug", 0))
      buttons[1] = float(st.get(name + ".griff", 0))
    body += struct.pack("<B3x7f7f4f", 1, *aim, *buttons, *axes)
  assert len(body) == 320, len(body)
  return struct.pack("<IBBH", MAGIC, 3, 1, 0) + body


VIDEO_HDR = struct.Struct("<IBBH I HH I I q q IIII HH B3x")
frames = {}
done_ids = set()
lat, render, encode, nframes, nbytes = [], [], [], 0, 0
dump = open(a.dump, "wb") if a.dump else None
have_key = False
start = time.monotonic()
next_pose = start
last_report = start
seq = 0
while time.monotonic() - start < a.seconds:
  now = time.monotonic()
  if now >= next_pose:
    sock.sendto(pose_packet(seq, now - start), dest)
    seq += 1
    next_pose += 1 / 90
  try:
    while True:
      data = sock.recv(2048)
      if len(data) < VIDEO_HDR.size + 88 or struct.unpack_from("<I", data)[0] != MAGIC or data[4] != 4:
        continue
      (_, _, _, _, fid, chunk, chunks, fbytes, pseq, psend, macrx, wait_us, render_us, encode_us, total_us,
       w, h, flags) = VIDEO_HDR.unpack_from(data)
      payload = data[VIDEO_HDR.size + 88:]
      f = frames.setdefault(fid, {})
      f[chunk] = payload
      if len(f) == chunks and fid not in done_ids:
        done_ids.add(fid)
        blob = b"".join(f[i] for i in range(chunks))
        del frames[fid]
        nframes += 1
        nbytes += len(blob)
        if psend:
          lat.append((time.monotonic_ns() - psend) / 1e6)
        render.append(render_us / 1000)
        encode.append(encode_us / 1000)
        if flags & 1:
          have_key = True
        if dump and have_key:
          dump.write(blob)
        size = (w, h, "flach" if flags & 4 else "VR")
  except BlockingIOError:
    pass
  if now - last_report >= 1:
    last_report = now
    med = lambda v: statistics.median(v) if v else float("nan")
    print(f"[quest-nachgestellt] Bilder {nframes}/s, {nbytes * 8 / 1e6:.1f} Mbit/s, Pose → Bild ganz da {med(lat):.1f} ms, "
          f"Pose → aufgenommen (Spiel) {med(render):.1f} ms, kodieren {med(encode):.1f} ms"
          + (f", {size[0]}×{size[1]} {size[2]}" if nframes else ""))
    lat, render, encode, nframes, nbytes = [], [], [], 0, 0
  time.sleep(0.0005)
if dump:
  dump.close()
