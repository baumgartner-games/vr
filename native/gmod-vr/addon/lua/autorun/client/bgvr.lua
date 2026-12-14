-- Garry's Mod in der Quest 3, gerendert auf dem Mac (docs/agents/gmod-vr.md).
--
-- Der Mac-Host (native/mac-host, --source=gmod) reicht die Posen der Quest an das binäre Modul
-- gmcl_bgvr weiter. Dieses Skript rendert damit je Bild beide Augen nebeneinander ins Fenster,
-- schreibt oben links einen Streifen mit der Posennummer dazu (der Host liest ihn aus dem
-- aufgenommenen Fenster und gibt der Quest die Augen mit, mit denen gerendert wurde) und macht
-- aus Sticks und Knöpfen Eingaben für die Spielfigur.
--
-- Aktiv nur, solange Posen ankommen — sonst bleibt das Spiel wie immer.

if not system.IsOSX() and not system.IsLinux() and not system.IsWindows() then return end

local ok, err = pcall(require, "bgvr")
if not ok or not bgvr then
  print("[bgvr] Modul gmcl_bgvr fehlt oder lädt nicht: " .. tostring(err))
  return
end
if not bgvr.ok then print("[bgvr] UDP-Port 47801 belegt — läuft das Spiel zweimal?") end

local SCALE = 39.37        -- Einheiten je Meter (1 Einheit ≈ 1 Zoll, wie die Figuren von HL2)
local EYE_HEIGHT = 64      -- Augenhöhe der Spielfigur über den Füßen, stehend
local MAX_LEAN = 20        -- so weit darf der Kopf der Figur vorauseilen, dann wird er zurückgeholt
local TURN = 30            -- Grad je Schritt des rechten Sticks
local STICK_SPEED = 190    -- Einheiten je Sekunde mit dem linken Stick
local STRIP_BLOCK = 8      -- Breite eines Blocks im Streifen (Pixel), 4 Pixel hoch

local cvStrip = CreateClientConVar("bgvr_strip", "1", false, false, "Posenstreifen oben links zeichnen")
local cvLaser = CreateClientConVar("bgvr_laser", "1", false, false, "Zielstrahl aus der rechten Hand")
local cvFovDeg = CreateClientConVar("bgvr_fovdeg", "0", false, false, "Nur zum Prüfen: fov fest vorgeben")
local cvVm = CreateClientConVar("bgvr_viewmodel", "1", false, false, "Waffe an der rechten Hand zeigen")
local cvTilt = CreateClientConVar("bgvr_test_neigung", "0", false, false,
  "Nur zum Prüfen mit liegender Brille: Blick um so viele Grad nach unten kippen")

local vr = {
  active = false,
  lastPose = 0,          -- RealTime() der letzten Pose
  seq = 0,
  anchor = nil,          -- Weltpunkt, auf den der Ursprung des Quest-Raums fällt (nur x/y)
  yaw = 0,               -- Drehung des Quest-Raums in der Welt (Grad)
  heightRef = nil,       -- Kopfhöhe (m) beim Kalibrieren = EYE_HEIGHT
  eyes = {},             -- je Auge { pos = Vector, ang = Angle }
  head = nil,            -- Kopf in der Welt
  hands = {},            -- je Hand { valid, pos, ang, buttons = {}, axes = {} }
  prevButtons = { {}, {} },
  turnLatch = false,
  tanX = 1, tanY = 1,
  frames = 0, poses = 0, statT = RealTime(),
}
BGVR = vr  -- zum Nachsehen in der Konsole (lua_run_cl PrintTable(BGVR))

-- Quaternion (x, y, z, w) dreht v.
local function qrot(qx, qy, qz, qw, vx, vy, vz)
  local tx = 2 * (qy * vz - qz * vy)
  local ty = 2 * (qz * vx - qx * vz)
  local tz = 2 * (qx * vy - qy * vx)
  return vx + qw * tx + (qy * tz - qz * ty),
         vy + qw * ty + (qz * tx - qx * tz),
         vz + qw * tz + (qx * ty - qy * tx)
end

-- OpenXR (x rechts, y oben, z zurück) → Source (x vorn, y links, z oben)
local function xr2src(x, y, z) return Vector(-z, -x, y) end

-- Ort im Quest-Raum (Meter) → Welt.
local function worldPos(x, y, z)
  local ply = LocalPlayer()
  local v = xr2src(x, y, z) * SCALE
  v.z = 0
  v:Rotate(Angle(0, vr.yaw, 0))
  local feet = IsValid(ply) and ply:GetPos() or vector_origin
  return Vector(vr.anchor.x + v.x, vr.anchor.y + v.y, feet.z + EYE_HEIGHT + (y - vr.heightRef) * SCALE)
end

local function worldAng(qx, qy, qz, qw)
  local fx, fy, fz = qrot(qx, qy, qz, qw, 0, 0, -1)
  local ux, uy, uz = qrot(qx, qy, qz, qw, 0, 1, 0)
  local f, u = xr2src(fx, fy, fz), xr2src(ux, uy, uz)
  local rot = Angle(0, vr.yaw, 0)
  f:Rotate(rot)
  u:Rotate(rot)
  local a = f:AngleEx(u)
  local tilt = cvTilt:GetFloat()
  if tilt ~= 0 then a:RotateAroundAxis(a:Right(), -tilt) end
  return a
end

-- Den Quest-Raum so legen, dass der Kopf über der Figur steht und nach `yaw` blickt.
local function recenter(t)
  local ply = LocalPlayer()
  if not IsValid(ply) then return end
  vr.heightRef = t[3]
  -- Blickrichtung der Figur übernehmen …
  vr.yaw = 0
  vr.yaw = ply:EyeAngles().y - worldAng(t[5], t[6], t[7], t[8]).y
  -- … und den Kopf genau über die Figur stellen.
  local hx, hy, hz = t[2], t[3], t[4]
  vr.anchor = Vector(0, 0, 0)
  local probe = worldPos(hx, hy, hz)
  vr.anchor = ply:GetPos() - Vector(probe.x, probe.y, 0)
end

-- Die Pose auspacken: seq, Kopf (7), ipd, Augen 2 × 11, Hände 2 × (gültig + 18).
local function unpackPose(t)
  local ply = LocalPlayer()
  if not IsValid(ply) then vr.head = nil return end
  if not vr.anchor or not vr.heightRef then recenter(t) end
  vr.seq = t[1]
  vr.head = { pos = worldPos(t[2], t[3], t[4]), ang = worldAng(t[5], t[6], t[7], t[8]) }
  local i = 10
  local tx, ty = 0, 0
  for e = 1, 2 do
    local l, r, u, d = t[i + 7], t[i + 8], t[i + 9], t[i + 10]
    vr.eyes[e] = { pos = worldPos(t[i], t[i + 1], t[i + 2]), ang = worldAng(t[i + 3], t[i + 4], t[i + 5], t[i + 6]),
      tl = math.tan(-l), tr = math.tan(r), tu = math.tan(u), td = math.tan(-d) }
    tx = math.max(tx, math.tan(-l), math.tan(r))
    ty = math.max(ty, math.tan(u), math.tan(-d))
    i = i + 11
  end
  vr.wantTanX, vr.wantTanY = tx, ty
  for h = 1, 2 do
    local hand = vr.hands[h] or { buttons = {}, axes = {} }
    hand.valid = t[i] ~= 0
    if hand.valid then
      hand.pos = worldPos(t[i + 1], t[i + 2], t[i + 3])
      hand.ang = worldAng(t[i + 4], t[i + 5], t[i + 6], t[i + 7])
    end
    for b = 1, 7 do hand.buttons[b] = t[i + 7 + b] end
    for a = 1, 4 do hand.axes[a] = t[i + 14 + a] end
    vr.hands[h] = hand
    i = i + 19
  end
end

local function pressed(h, b)
  local hand = vr.hands[h]
  return hand and (hand.buttons[b] or 0) > 0.5
end

local function justPressed(h, b)
  return pressed(h, b) and not vr.prevButtons[h][b]
end

-- Einmal je Bild: neue Posen holen, Stick-Laufen und Drehen in den Quest-Raum rechnen.
local lastUpdate = RealTime()
local hintsBefore
local function setActive(on)
  vr.active = on
  -- Die Hinweise von Sandbox stehen als flaches Fenster nur über einem Auge: solange VR läuft, aus.
  if on then
    hintsBefore = GetConVar("cl_showhints") and GetConVar("cl_showhints"):GetString()
    RunConsoleCommand("cl_showhints", "0")
  elseif hintsBefore then
    RunConsoleCommand("cl_showhints", hintsBefore)
  end
end

hook.Add("ShutDown", "bgvr", function() if vr.active then setActive(false) end end)

local function update()
  local n = bgvr.Poll()
  -- Befehle vom Mac (zum Prüfen ohne Tastatur), z. B. „map d1_trainstation_01“
  local c = bgvr.Command and bgvr.Command()
  while c do
    print("[bgvr] Befehl: " .. c)
    if c:match("^map ") or c:match("^changelevel ") then
      net.Start("bgvr_cmd")
      net.WriteString(c)
      net.SendToServer()
    elseif IsValid(LocalPlayer()) then
      LocalPlayer():ConCommand(c)
    end
    c = bgvr.Command()
  end
  local now = RealTime()
  local dt = math.min(now - lastUpdate, 0.1)
  lastUpdate = now
  if n > 0 then
    local t = { bgvr.Pose() }
    if #t >= 69 then
      if not vr.active then
        setActive(true)
        vr.anchor, vr.heightRef = nil, nil
        print("[bgvr] Posen kommen an — VR an")
      end
      vr.lastPose = now
      vr.poses = vr.poses + n
      -- Knöpfe des vorigen Stands merken (Flanken)
      for h = 1, 2 do
        local hand = vr.hands[h]
        if hand then for b = 1, 7 do vr.prevButtons[h][b] = (hand.buttons[b] or 0) > 0.5 end end
      end
      unpackPose(t)
    end
  end
  if vr.active and now - vr.lastPose > 2 then
    setActive(false)
    print("[bgvr] keine Posen mehr — VR aus")
  end
  if not vr.active or not vr.head then return end
  local ply = LocalPlayer()
  if not IsValid(ply) then return end

  -- Linker Stick drücken: Raum neu ausrichten (Höhe und Ort).
  if justPressed(1, 4) then vr.anchor, vr.heightRef = nil, nil return end

  -- Rechter Stick seitlich: in Schritten drehen, um den Kopf herum.
  local rx = vr.hands[2] and vr.hands[2].axes[3] or 0
  if math.abs(rx) > 0.7 and not vr.turnLatch then
    vr.turnLatch = true
    local before = vr.head.pos
    vr.yaw = vr.yaw + (rx > 0 and -TURN or TURN)
    -- Der Kopf soll an seinem Ort bleiben: Anker um den Kopf drehen.
    local rel = vr.anchor - before
    rel.z = 0
    rel:Rotate(Angle(0, rx > 0 and -TURN or TURN, 0))
    vr.anchor = Vector(before.x + rel.x, before.y + rel.y, 0)
  elseif math.abs(rx) < 0.3 then
    vr.turnLatch = false
  end

  -- Linker Stick: laufen, bezogen auf die Blickrichtung des Kopfes.
  local lx = vr.hands[1] and vr.hands[1].axes[3] or 0
  local ly = vr.hands[1] and vr.hands[1].axes[4] or 0
  if math.abs(lx) > 0.15 or math.abs(ly) > 0.15 then
    local yawAng = Angle(0, vr.head.ang.y, 0)
    local speed = STICK_SPEED * ((lx * lx + ly * ly) > 0.9 and 1.8 or 1)
    local move = (yawAng:Forward() * -ly + yawAng:Right() * lx) * speed * dt
    vr.anchor = vr.anchor + Vector(move.x, move.y, 0)
  end

  -- Läuft der Kopf der Figur zu weit voraus (Wand, Treppe, gestoßen): Raum zurückholen.
  local p = ply:GetPos()
  local off = Vector(vr.head.pos.x - p.x, vr.head.pos.y - p.y, 0)
  local len = off:Length()
  if len > 300 then
    vr.anchor = vr.anchor - off  -- Sprung (neue Karte, Wiederbeleben): Kopf zurück über die Figur
  elseif len > MAX_LEAN then
    local back = off * ((len - MAX_LEAN) / len)
    vr.anchor = vr.anchor - back
  end
end

-- **Zweihändig** (wie in Half-Life: Alyx): Greift die linke Hand den Vordergriff einer langen
-- Waffe (linker Griff nahe vor der rechten Hand), zielt die Waffe von der rechten zur linken Hand.
local TWO_HANDED = {
  weapon_smg1 = true, weapon_ar2 = true, weapon_shotgun = true, weapon_crossbow = true,
  weapon_rpg = true, weapon_annabelle = true,
}
local FOREGRIP = 14   -- Einheiten vor der rechten Hand liegt der Vordergriff
local FOREGRIP_REACH = 10

local function twoHandWeapon(ply)
  local wep = IsValid(ply) and ply:GetActiveWeapon()
  return IsValid(wep) and TWO_HANDED[wep:GetClass()] or false
end

local function nearForegrip(right, left)
  return right and right.valid and left and left.valid
    and left.pos:Distance(right.pos + right.ang:Forward() * FOREGRIP) < FOREGRIP_REACH
end
vr.nearForegrip = nearForegrip

-- Blick- und Zielwinkel der Waffe: rechte Hand, zweihändig von rechts nach links.
local function aimAngle(ply)
  local right, left = vr.hands[2], vr.hands[1]
  if not right or not right.valid then return nil end
  if vr.twoHanding and left and left.valid and twoHandWeapon(ply) then
    local dir = left.pos - right.pos
    if dir:LengthSqr() > 4 then
      local a = dir:Angle()
      a.r = right.ang.r
      return a
    end
  end
  return right.ang
end
vr.aimAngle = aimAngle

-- **Die Mündung**: Ursprung von Schuss und Zielstrahl. Am liebsten der Anhängepunkt „muzzle“
-- des ViewModels (das hängt per CalcViewModelView an der Hand, unten), solange er plausibel nah
-- an der Hand liegt; sonst ein Stück vor der Hand auf ihrer Zeigerichtung. Die Richtung ist
-- immer die der Hand — so zeigen Laser und Kugel auf dasselbe.
local MUZZLE_FALLBACK = 8   -- Einheiten (≈ Zoll) vor der Hand
local function muzzle(ply, right)
  local dir = (aimAngle(ply) or right.ang):Forward()
  local wep = IsValid(ply) and ply:GetActiveWeapon()
  local vm = IsValid(ply) and ply:GetViewModel()
  if cvVm:GetBool() and IsValid(wep) and IsValid(vm) then
    local id = vm:LookupAttachment("muzzle")
    local att = id and id > 0 and vm:GetAttachment(id)
    if att and att.Pos:DistToSqr(right.pos) < 40 * 40 then return att.Pos, dir end
  end
  return right.pos + dir * MUZZLE_FALLBACK, dir
end
vr.muzzle = muzzle

-- Der Server lässt Kugeln aus der Mündung fliegen (bgvr_sv.lua, EntityFireBullets). Er bekommt
-- sie mit jedem Eingabetakt; im Einzelspieler kostet das nichts.
local lastMuzzleSent = 0
local function sendMuzzle(ply, right)
  local now = RealTime()
  if now - lastMuzzleSent < 1 / 120 then return end
  lastMuzzleSent = now
  local pos, dir = muzzle(ply, right)
  net.Start("bgvr_muzzle", true)
  net.WriteVector(pos)
  net.WriteVector(dir)
  net.SendToServer()
end

-- Eingaben: Laufen folgt dem Kopf, Zielen der rechten Hand.
hook.Add("CreateMove", "bgvr", function(cmd)
  if not vr.active or not vr.head then return end
  local ply = LocalPlayer()
  if not IsValid(ply) then return end
  local right = vr.hands[2]
  local aimAng = aimAngle(ply) or vr.head.ang
  local view = Angle(aimAng.p, aimAng.y, 0)
  cmd:SetViewAngles(view)
  if right and right.valid then sendMuzzle(ply, right) end

  -- Die Figur läuft dem Kopf hinterher (in 0,1 s), dazu der Stick.
  local p = ply:GetPos()
  local want = Vector(vr.head.pos.x - p.x, vr.head.pos.y - p.y, 0) / 0.1
  local lx, ly = vr.hands[1] and vr.hands[1].axes[3] or 0, vr.hands[1] and vr.hands[1].axes[4] or 0
  local sprint = (lx * lx + ly * ly) > 0.9
  local maxSpeed = sprint and 400 or 250
  if want:Length() > maxSpeed then want = want:GetNormalized() * maxSpeed end
  if want:Length() < 8 then want = Vector(0, 0, 0) end
  local yawView = Angle(0, view.y, 0)
  cmd:SetForwardMove(want:Dot(yawView:Forward()))
  cmd:SetSideMove(want:Dot(yawView:Right()))
  cmd:SetUpMove(0)

  local buttons = 0
  if pressed(2, 1) then buttons = bit.bor(buttons, IN_ATTACK) end
  local wep = ply:GetActiveWeapon()
  local gravity = IsValid(wep) and wep:GetClass() == "weapon_physcannon"
  -- Rechter Griff: was die Hand hält, hält sie (bgvr_haende); sonst wie gewohnt benutzen/aufheben.
  if pressed(2, 2) and not (vr.grab and vr.grab[2]) then
    buttons = bit.bor(buttons, gravity and IN_ATTACK2 or IN_USE)
  end
  if pressed(1, 1) then buttons = bit.bor(buttons, IN_ATTACK2) end
  if sprint then buttons = bit.bor(buttons, IN_SPEED) end
  if pressed(2, 5) then buttons = bit.bor(buttons, IN_JUMP) end
  if pressed(2, 4) then buttons = bit.bor(buttons, IN_RELOAD) end
  local ry = right and right.axes[4] or 0
  if ry > 0.7 then buttons = bit.bor(buttons, IN_DUCK) end
  if pressed(1, 5) then buttons = bit.bor(buttons, IN_USE) end
  cmd:SetButtons(buttons)
  if justPressed(1, 6) then cmd:SetImpulse(100) end  -- Y: Taschenlampe

  -- B: nächste Waffe
  if justPressed(2, 6) and not vr.switched then
    vr.switched = true
    local weps = ply:GetWeapons()
    table.sort(weps, function(a, b)
      if a:GetSlot() ~= b:GetSlot() then return a:GetSlot() < b:GetSlot() end
      return a:GetSlotPos() < b:GetSlotPos()
    end)
    local idx = 0
    for k, w in ipairs(weps) do if w == wep then idx = k end end
    local nextWep = weps[(idx % #weps) + 1]
    if IsValid(nextWep) then cmd:SelectWeapon(nextWep) end
  elseif not pressed(2, 6) then
    vr.switched = false
  end
end)

-- Fürs Zielen mit der Hand: Kugeln, Gravity Gun und +use gehen von EyePos in Blickrichtung,
-- die Blickrichtung ist die rechte Hand (oben). Das Bild zeigt der Kopf (unten).

-- Die Waffe an die rechte Hand.
hook.Add("CalcViewModelView", "bgvr", function(wep, vm, oldPos, oldAng, pos, ang)
  if not vr.active or not cvVm:GetBool() then return end
  local right = vr.hands[2]
  if not right or not right.valid then return end
  local a = aimAngle(LocalPlayer()) or right.ang
  -- Die Modelle von HL2 hängen unten rechts vor dem Auge; um so viel zurück, dass der Griff in der Hand liegt.
  local p = right.pos - a:Forward() * 6 - a:Right() * 4 + a:Up() * 5
  return p, a
end)

-- Sichtfeld je Auge: genau das (asymmetrische) der Quest. Source rechnet einen symmetrischen
-- Kegel (fov waagerecht, aspect) und schneidet mit offcenter (in Pixeln des Ausschnitts w × h,
-- laut Wiki „top“ und „bottom“ vertauscht: top = wo die Unterkante beginnt, natürlich 0) den Ausschnitt
-- heraus — so landet jedes Pixel im sichtbaren Bereich (symmetrisch verschenkte man ≈ 25 %).
-- Der Host gibt der Quest dieselben Augen zurück (GmodSource.swift). bgvr_symmetrisch 1: wie früher.
local cvSym = CreateClientConVar("bgvr_symmetrisch", "0", false, false, "Sichtfeld symmetrisch (alt)")
local function eyeView(eye, ew, h)
  if cvSym:GetBool() then
    local w, h = ScrW() / 2, ScrH()
    local a = w / h
    local ty = math.max(vr.wantTanY or 1, (vr.wantTanX or 1) / a)
    vr.tanX, vr.tanY = ty * a, ty
    return math.deg(2 * math.atan(vr.tanX)), a, nil
  end
  local W, H = math.max(eye.tl, eye.tr), math.max(eye.tu, eye.td)
  vr.tanX, vr.tanY = W, H
  -- Anteile des symmetrischen Kegels (0 = links/unten, 1 = rechts/oben) → Pixel des Ausschnitts.
  -- Der volle Kegel (fov waagerecht, aspect = W/H) läge über ew × h; offcenter wählt den Teil.
  local l, r = (W - eye.tl) / (2 * W), (W + eye.tr) / (2 * W)
  local b, t = (H - eye.td) / (2 * H), (H + eye.tu) / (2 * H)
  return math.deg(2 * math.atan(W)), W / H, { left = l * ew, right = r * ew, top = b * h, bottom = t * h }
end

local function drawStrip()
  if not cvStrip:GetBool() then return end
  local s = vr.seq % 65536
  local bits = bit.bor(s, bit.lshift(bit.band(bit.bnot(s), 0xffff), 16))
  cam.Start2D()
  surface.SetDrawColor(255, 255, 255)
  surface.DrawRect(0, 0, STRIP_BLOCK, 4)
  surface.SetDrawColor(0, 0, 0)
  surface.DrawRect(STRIP_BLOCK, 0, STRIP_BLOCK, 4)
  for i = 0, 31 do
    local on = bit.band(bit.rshift(bits, i), 1) == 1
    if on then surface.SetDrawColor(255, 255, 255) else surface.SetDrawColor(0, 0, 0) end
    surface.DrawRect((i + 2) * STRIP_BLOCK, 0, STRIP_BLOCK, 4)
  end
  cam.End2D()
end

local rendering = false
hook.Add("RenderScene", "bgvr", function(origin, angles, fovIn)
  update()
  if not vr.active or not vr.head or rendering then return end
  rendering = true
  local w, h = ScrW(), ScrH()
  local fovDeg
  local ew = math.floor(w / 2)
  render.Clear(0, 0, 0, 255, true, true)
  for e = 1, 2 do
    local eye = vr.eyes[e]
    local aspect, offcenter
    fovDeg, aspect, offcenter = eyeView(eye, ew, h)
    if cvFovDeg:GetFloat() > 0 then fovDeg = cvFovDeg:GetFloat() end
    render.RenderView({
      origin = eye.pos, angles = eye.ang,
      x = (e - 1) * ew, y = 0, w = ew, h = h,
      fov = fovDeg, aspect = aspect, offcenter = offcenter,
      viewmodelfov = fovDeg,
      drawhud = false, drawmonitors = true, drawviewmodel = cvVm:GetBool(),
      znear = 2, znearviewmodel = 1,
      dopostprocess = true,
      bloomtone = true,
    })
  end
  vr.renderedSeq = vr.seq
  drawStrip()
  vr.frames = vr.frames + 1
  local now = RealTime()
  if now - vr.statT >= 1 then
    local ply = LocalPlayer()
    bgvr.Send(string.format("fps %d, Posen %d, Bild %dx%d, fov %.1f° (tan %.3f/%.3f), Karte %s, Waffe %s, Figur bei %s, Leben %d",
      vr.frames, vr.poses, w, h, fovDeg, vr.tanX, vr.tanY, game.GetMap(),
      IsValid(ply) and IsValid(ply:GetActiveWeapon()) and ply:GetActiveWeapon():GetClass() or "-",
      IsValid(ply) and string.format("%d %d %d", ply:GetPos().x, ply:GetPos().y, ply:GetPos().z) or "-",
      IsValid(ply) and ply:Health() or 0))
    vr.frames, vr.poses, vr.statT = 0, 0, now
  end
  rendering = false
  return true
end)

-- Der flache HUD gehört nicht über beide Augen; Lebenspunkte und Munition stehen an der linken Hand.
hook.Add("HUDShouldDraw", "bgvr", function(name)
  if vr.active and name ~= "CHudGMod" and name ~= "CHudMenu" then return false end
end)

local laserMat = Material("cable/redlaser")
hook.Add("PostDrawTranslucentRenderables", "bgvr", function(depth, sky, sky3d)
  if not vr.active or sky or sky3d then return end
  local ply = LocalPlayer()
  local right, left = vr.hands[2], vr.hands[1]
  if cvLaser:GetBool() and right and right.valid then
    local from, dir = muzzle(ply, right)
    local tr = util.TraceLine({ start = from, endpos = from + dir * 4096, filter = ply, mask = MASK_SHOT })
    render.SetMaterial(laserMat)
    render.DrawBeam(from, tr.HitPos, 0.4, 0, 1, Color(255, 60, 60, 200))
  end
  if left and left.valid and IsValid(ply) then
    local a = Angle(left.ang.p, left.ang.y, left.ang.r)
    a:RotateAroundAxis(a:Right(), -90)
    a:RotateAroundAxis(a:Up(), 90)
    cam.Start3D2D(left.pos + left.ang:Up() * 2, a, 0.03)
    local wep = ply:GetActiveWeapon()
    local ammo = IsValid(wep) and wep:Clip1() >= 0 and (wep:Clip1() .. " / " .. ply:GetAmmoCount(wep:GetPrimaryAmmoType())) or ""
    draw.SimpleText("+" .. ply:Health() .. "  ◈" .. ply:Armor(), "DermaLarge", 0, 0, Color(255, 200, 60), TEXT_ALIGN_CENTER, TEXT_ALIGN_BOTTOM)
    draw.SimpleText(ammo, "DermaLarge", 0, 36, Color(255, 200, 60), TEXT_ALIGN_CENTER, TEXT_ALIGN_BOTTOM)
    cam.End3D2D()
  end
end)

-- Prüfen, ob das Sichtfeld stimmt (bgvr_fovmarker in der Konsole): drei Lichtpunkte je Auge,
-- 30° rechts, 30° oben und geradeaus. Im Fensterbild müssen sie bei
-- x = w/4 · (1 + tan 30° / tanX) bzw. y = h/2 · (1 − tan 30° / tanY) liegen (Mitte jedes Auges).
local markers = false
concommand.Add("bgvr_fovmarker", function() markers = not markers end)
local spriteMat = Material("sprites/light_glow02_add")
hook.Add("PostDrawTranslucentRenderables", "bgvr_fovmarker", function(depth, sky, sky3d)
  if not markers or sky or sky3d or not vr.active then return end
  local o, a = EyePos(), EyeAngles()
  local t = math.tan(math.rad(30))
  render.SetMaterial(spriteMat)
  cam.IgnoreZ(true)  -- auch hinter Wänden sichtbar
  for _, d in ipairs({ a:Forward(), a:Forward() + a:Right() * t, a:Forward() + a:Up() * t }) do
    render.DrawSprite(o + d * 200, 12, 12, Color(255, 0, 255))
  end
  cam.IgnoreZ(false)
end)

print("[bgvr] geladen — wartet auf Posen vom Mac-Host (UDP 47801)")
