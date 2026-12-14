-- Hände wie in Half-Life: Alyx, Serverteil (docs/agents/gmod-vr.md, „Hände“). Der Client
-- (autorun/client/bgvr_haende.lua) schickt die Hände (Ort, Winkel) und was sie greifen; hier
-- folgen gegriffene Dinge der Hand über die Physik (ComputeShadowControl), fliegen beim Loslassen
-- mit der Geschwindigkeit der Hand weiter, und das Brecheisen trifft, wenn man es schwingt.
if not game.SinglePlayer() then return end

util.AddNetworkString("bgvr_hands")
util.AddNetworkString("bgvr_grab")

local MAX_MASS = 250         -- schwerer lässt sich nichts mit einer Hand heben (kg)
local GRAB_SLACK = 24        -- so weit darf die Hand vom Ding weg sein, wenn der Server es prüft
local THROW_WINDOW = 0.08    -- über so viele Sekunden wird die Handgeschwindigkeit gemittelt
local MELEE = { weapon_crowbar = 20, weapon_stunstick = 18 }   -- Länge bis zur Spitze (Einheiten)
local SWING_MIN = 110        -- ab so viel Einheiten/s (≈ 2,8 m/s) an der Spitze ist es ein Schlag

local cvDebug = CreateConVar("bgvr_haende_debug_sv", "0", FCVAR_NONE, "Greifen und Schläge ins Protokoll schreiben")
local function log(...) if cvDebug:GetBool() then print(string.format(...)) end end

local players = {}   -- [ply] = { hands = {{...}, {...}}, grabs = {}, hit = {} }

local function state(ply)
  local s = players[ply]
  if not s then
    s = { hands = { { hist = {} }, { hist = {} } }, grabs = {}, hit = {} }
    players[ply] = s
  end
  return s
end

net.Receive("bgvr_hands", function(_, ply)
  local s = state(ply)
  local now = SysTime()
  for h = 1, 2 do
    local hand = s.hands[h]
    hand.valid = net.ReadBool()
    if hand.valid then
      hand.pos, hand.ang = net.ReadVector(), net.ReadAngle()
      local hist = hand.hist
      hist[#hist + 1] = { pos = hand.pos, ang = hand.ang, t = now }
      while #hist > 2 and now - hist[1].t > 0.25 do table.remove(hist, 1) end
    end
  end
end)

-- Geschwindigkeit eines Punkts in Handkoordinaten (lokal) über die letzten THROW_WINDOW Sekunden.
local function velocity(hand, localPoint)
  local hist = hand.hist
  local last = hist[#hist]
  if not last then return vector_origin end
  local first = last
  for i = #hist, 1, -1 do
    first = hist[i]
    if last.t - first.t >= THROW_WINDOW then break end
  end
  local dt = last.t - first.t
  if dt < 0.005 then return vector_origin end
  local a = LocalToWorld(localPoint or vector_origin, angle_zero, first.pos, first.ang)
  local b = LocalToWorld(localPoint or vector_origin, angle_zero, last.pos, last.ang)
  return (b - a) / dt
end

-- Bei Ragdolls das Knochenstück, das der Hand am nächsten ist.
local function nearestPhys(ent, pos)
  local n = ent:GetPhysicsObjectCount()
  if n <= 1 then return ent:GetPhysicsObject() end
  local best, bestD
  for i = 0, n - 1 do
    local p = ent:GetPhysicsObjectNum(i)
    if IsValid(p) then
      local d = p:GetPos():DistToSqr(pos)
      if not bestD or d < bestD then best, bestD = p, d end
    end
  end
  return best
end

local function release(ply, s, h, throw)
  local g = s.grabs[h]
  if not g then return end
  s.grabs[h] = nil
  if IsValid(g.ent) then
    if IsValid(g.phys) and throw then
      local v = velocity(s.hands[h], g.localPos)
      g.phys:SetVelocity(v)
      log("[bgvr] Hand %d wirft %s mit %.0f Einheiten/s", h, tostring(g.ent), v:Length())
    end
    local ent, group = g.ent, g.group
    timer.Simple(0.4, function() if IsValid(ent) then ent:SetCollisionGroup(group) end end)
  end
end

net.Receive("bgvr_grab", function(_, ply)
  local h, on, ent = net.ReadUInt(2), net.ReadBool(), net.ReadEntity()
  if h < 1 or h > 2 then return end
  local s = state(ply)
  if not on then release(ply, s, h, true) return end
  local hand = s.hands[h]
  if not IsValid(ent) or not hand.valid then return end
  if ent:NearestPoint(hand.pos):Distance(hand.pos) > GRAB_SLACK then
    log("[bgvr] Hand %d: %s zu weit weg", h, tostring(ent))
    return
  end
  -- Waffen und Gegenstände: aufnehmen wie beim Darüberlaufen.
  if ent:IsWeapon() then
    if not IsValid(ent:GetOwner()) then
      ply:PickupWeapon(ent)
      log("[bgvr] Hand %d nimmt Waffe %s", h, ent:GetClass())
    end
    return
  end
  if ent:GetClass():match("^item_") then
    ent:Use(ply, ply, USE_ON, 1)
    log("[bgvr] Hand %d nimmt %s", h, ent:GetClass())
    return
  end
  local phys = nearestPhys(ent, hand.pos)
  if not IsValid(phys) or not phys:IsMoveable() then return end
  if phys:GetMass() > MAX_MASS then
    log("[bgvr] Hand %d: %s zu schwer (%.0f kg)", h, tostring(ent), phys:GetMass())
    return
  end
  -- Die andere Hand hält es schon: übergeben.
  local other = s.grabs[3 - h]
  if other and other.ent == ent then s.grabs[3 - h] = nil end
  release(ply, s, h, false)
  local lp, la = WorldToLocal(phys:GetPos(), phys:GetAngles(), hand.pos, hand.ang)
  s.grabs[h] = { ent = ent, phys = phys, localPos = lp, localAng = la, group = ent:GetCollisionGroup() }
  -- Gehaltenes stößt die eigene Figur nicht weg.
  ent:SetCollisionGroup(COLLISION_GROUP_DEBRIS_TRIGGER)
  phys:Wake()
  log("[bgvr] Hand %d greift %s (%.0f kg)", h, tostring(ent), phys:GetMass())
end)

local function swing(ply, s, now)
  local wep = ply:GetActiveWeapon()
  local len = IsValid(wep) and MELEE[wep:GetClass()]
  local hand = s.hands[2]
  if not len or not hand.valid or #hand.hist < 2 then s.lastTip = nil return end
  local tip = LocalToWorld(Vector(len, 0, 0), angle_zero, hand.pos, hand.ang)
  local prev = s.lastTip
  s.lastTip = tip
  if not prev then return end
  local v = velocity(hand, Vector(len, 0, 0))
  local speed = v:Length()
  if speed < SWING_MIN then return end
  local tr = util.TraceHull({
    start = prev, endpos = tip, mins = Vector(-2, -2, -2), maxs = Vector(2, 2, 2),
    filter = ply, mask = MASK_SHOT_HULL,
  })
  if not tr.Hit then return end
  local target = tr.Entity
  local key = IsValid(target) and target or "welt"
  if s.hit[key] and now - s.hit[key] < 0.35 then return end
  s.hit[key] = now
  local dmg = math.Clamp(10 + (speed - SWING_MIN) / 8, 10, 60)
  if IsValid(target) then
    local info = DamageInfo()
    info:SetDamage(dmg)
    info:SetAttacker(ply)
    info:SetInflictor(wep)
    info:SetDamageType(wep:GetClass() == "weapon_stunstick" and bit.bor(DMG_CLUB, DMG_SHOCK) or DMG_CLUB)
    info:SetDamagePosition(tr.HitPos)
    info:SetDamageForce(v:GetNormalized() * speed * 40)
    target:TakeDamageInfo(info)
    local phys = target:GetPhysicsObject()
    if IsValid(phys) and not target:IsNPC() then phys:ApplyForceOffset(v * math.min(phys:GetMass(), 50) * 0.5, tr.HitPos) end
    sound.Play(target:IsNPC() and "Weapon_Crowbar.Melee_Hit" or "Weapon_Crowbar.Melee_HitWorld", tr.HitPos)
  else
    sound.Play("Weapon_Crowbar.Melee_HitWorld", tr.HitPos)
  end
  local fx = EffectData()
  fx:SetOrigin(tr.HitPos)
  fx:SetNormal(tr.HitNormal)
  fx:SetEntity(IsValid(target) and target or game.GetWorld())
  fx:SetSurfaceProp(tr.SurfaceProps or 0)
  fx:SetDamageType(DMG_CLUB)
  util.Effect("Impact", fx)
  log("[bgvr] Schlag %.0f Einheiten/s → %s, Schaden %.0f", speed, tostring(target), dmg)
end

hook.Add("Tick", "bgvr_haende", function()
  local now = SysTime()
  for ply, s in pairs(players) do
    if not IsValid(ply) then
      players[ply] = nil
    else
      for h = 1, 2 do
        local g = s.grabs[h]
        local hand = s.hands[h]
        if g then
          if not IsValid(g.ent) or not IsValid(g.phys) or not hand.valid or now - (hand.hist[#hand.hist] or { t = 0 }).t > 0.5 then
            release(ply, s, h, false)
          else
            local pos, ang = LocalToWorld(g.localPos, g.localAng, hand.pos, hand.ang)
            -- Weit von der Hand (hängt fest, Wand dazwischen): loslassen statt durch die Welt reißen.
            if g.phys:GetPos():Distance(pos) > 60 then
              release(ply, s, h, false)
            else
              g.phys:Wake()
              g.phys:ComputeShadowControl({
                secondstoarrive = 0.05, pos = pos, angle = ang,
                maxangular = 5000, maxangulardamp = 10000,
                maxspeed = 3000, maxspeeddamp = 10000,
                dampfactor = 0.8, teleportdistance = 0, deltatime = FrameTime(),
              })
            end
          end
        end
      end
      swing(ply, s, now)
    end
  end
end)

-- Zum Prüfen ohne Brille (quest-nachstellen.py --ablauf): bgvr_test_ding <modell> [vor] [links] [hoch]
-- stellt ein Physikobjekt relativ zur Figur hin (Einheiten, Blickrichtung der Figur), Standard
-- dort, wo die nachgestellte linke Hand ist. bgvr_test_wo schreibt Ort und Tempo des letzten hin.
local lastTest
concommand.Add("bgvr_test_ding", function(ply, _, args)
  if not IsValid(ply) then return end
  local model = args[1] or "models/props_junk/watermelon01.mdl"
  local fwd, left, up = tonumber(args[2]) or 14, tonumber(args[3]) or 8, tonumber(args[4]) or 50
  local yaw = Angle(0, ply:EyeAngles().y, 0)
  local pos = ply:GetPos() + yaw:Forward() * fwd - yaw:Right() * left + Vector(0, 0, up)
  local e = ents.Create("prop_physics")
  e:SetModel(model)
  e:SetPos(pos)
  e:Spawn()
  local p = e:GetPhysicsObject()
  if IsValid(p) then p:EnableMotion(true) p:Wake() p:EnableGravity(args[5] ~= "schwebt") end
  lastTest = e
  print(string.format("[bgvr] Testding %s bei %s", tostring(e), tostring(pos)))
end)
concommand.Add("bgvr_test_wo", function()
  if not IsValid(lastTest) then print("[bgvr] Testding weg") return end
  local p = lastTest:GetPhysicsObject()
  print(string.format("[bgvr] Testding bei %s, Tempo %.0f", tostring(lastTest:GetPos()), IsValid(p) and p:GetVelocity():Length() or -1))
end)
