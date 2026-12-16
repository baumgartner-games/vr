#!/usr/bin/env python3
# Falsche Quest: prüft Belegungen ohne Brille (docs/agents/spielemenue.md, „Maus aus der Quest“).
#   falsche-quest.py <spiel-id|-> <ablauf.json>
# Ablauf: [[sekunde, {"zeiger":[u,v], "rechts.abzug":1, "links.stick.x":-1, …}], …] — der jeweils letzte
# Zustand gilt bis zum nächsten. Wird zum Client des Hosts (Port 47800); „-“ wählt kein Spiel.
import socket, struct, sys, time, json
MAGIC=0x52564742
sock=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); sock.setblocking(False)
host=('127.0.0.1',47800)
def hdr(kind,flags=0): return struct.pack('<IBBH',MAGIC,kind,1,flags)
steps=json.load(open(sys.argv[2]))
BTN={'abzug':0,'griff':1,'stickdruck':3,'a':4,'x':4,'b':5,'y':5}
def pose(seq,st):
  now=time.monotonic_ns()
  b=hdr(3)+struct.pack('<Iqqf',seq,now,now+30_000_000,40.0)
  b+=struct.pack('<7f',0,1.6,0,0,0,0,1)+struct.pack('<3f',0,0,0)*2+struct.pack('<f',0.063)
  for e in range(2): b+=struct.pack('<7f',(-0.03 if e==0 else 0.03),1.6,0,0,0,0,1)+struct.pack('<4f',-0.94,0.70,0.77,-0.96)
  for h,name in enumerate(['links','rechts']):
    btn=[0.0]*7; ax=[0.0]*4
    for k,v in st.items():
      if not k.startswith(name+'.'): continue
      part=k.split('.')[1:]
      if part[0]=='stick': ax[2 if part[1]=='x' else 3]=(v if part[1]=='x' else -v)
      elif part[0]=='menue': btn[2]=v
      else: btn[BTN[part[0]]]=v
    b+=struct.pack('<B3x',1)+struct.pack('<7f',(-0.2 if h==0 else 0.2),1.2,-0.3,0,0,0,1)+struct.pack('<7f',*btn)+struct.pack('<4f',*ax)
  z=st.get('zeiger',[-1,-1]); b+=struct.pack('<4f',-1,-1,z[0],z[1])
  return b
if sys.argv[1]!='-':
  for i in range(3): sock.sendto(pose(i,{}),host); time.sleep(0.05)
  sock.sendto(hdr(10)+sys.argv[1].encode(),host)
t0=time.time(); seq=10; end=steps[-1][0]+0.5; i=0; st={}
while time.time()-t0<end:
  t=time.time()-t0
  while i<len(steps) and steps[i][0]<=t: st=steps[i][1]; i+=1; print(f'{t:6.1f}s {st}',flush=True)
  sock.sendto(pose(seq,st),host); seq+=1
  try:
    while True: sock.recv(70000)
  except BlockingIOError: pass
  time.sleep(1/72)
