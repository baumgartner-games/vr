-- Hände wie in Half-Life: Alyx (docs/agents/gmod-vr.md, „Hände“): mit dem Griff Dinge packen,
-- halten, werfen; die linke Hand am Vordergriff führt lange Waffen; das Brecheisen trifft, wenn
-- man es schwingt. Hier nur Erkennen und Melden — Physik und Schaden rechnet der Server
-- (autorun/server/bgvr_haende_sv.lua), mit den Händen, die dieses Skript ihm schickt.
--
-- Läuft nach bgvr.lua (alphabetisch) und liest dessen Zustand aus der globalen Tabelle BGVR.

local vr = BGVR
if not vr then return end

local GRAB_REACH = 9        -- so nah (Einheiten ≈ Zoll) muss die Hand an der Oberfläche sein
local SEND_HZ = 90

local cvDebug = CreateClientConVar("bgvr_haende_debug", "0", false, false, "Greifen ins Protokoll schreiben")

vr.grab = { nil, nil }       -- je Hand: gegriffenes Ding (Entity) oder nil
vr.twoHanding = false
local wasGrip = { false, false }

local function grip(h)
  local hand = vr.hands[h]
  return hand and hand.valid and (hand.buttons[2] or 0) > 0.5
end

-- Was liegt griffbereit an der Hand? Physikobjekte, Waffen ohne Besitzer, Gegenstände.
local function candidate(h)
  local hand = vr.hands[h]
  if not hand or not hand.valid then return nil end
  local ply = LocalPlayer()
  local best, bestD
  for _, e in ipairs(ents.FindInSphere(hand.pos, GRAB_REACH + 48)) do
    if IsValid(e) and e ~= ply and not e:IsPlayer() and e ~= ply:GetViewModel()
      and not (e:IsWeapon() and IsValid(e:GetOwner()))
      and (e:GetMoveType() == MOVETYPE_VPHYSICS or e:IsWeapon()) then
      local d = e:NearestPoint(hand.pos):Distance(hand.pos)
      if d <= GRAB_REACH and (not bestD or d < bestD) then best, bestD = e, d end
    end
  end
  return best
end
vr.grabCandidate = candidate

local function sendGrab(h, ent, on)
  net.Start("bgvr_grab")
  net.WriteUInt(h, 2)
  net.WriteBool(on)
  net.WriteEntity(on and ent or NULL)
  net.SendToServer()
  if cvDebug:GetBool() then
    print(string.format("[bgvr] Hand %d %s %s", h, on and "greift" or "lässt los", tostring(ent)))
  end
end

local lastSent = 0
hook.Add("Think", "bgvr_haende", function()
  if not vr.active then
    for h = 1, 2 do
      if vr.grab[h] then sendGrab(h, vr.grab[h], false) vr.grab[h] = nil end
    end
    vr.twoHanding = false
    return
  end
  local ply = LocalPlayer()
  if not IsValid(ply) then return end

  -- Hände an den Server (Ort, Winkel), daraus rechnet er Halten, Werfen und Schläge.
  local now = RealTime()
  if now - lastSent >= 1 / SEND_HZ then
    lastSent = now
    net.Start("bgvr_hands", true)
    for h = 1, 2 do
      local hand = vr.hands[h]
      local ok = hand and hand.valid and hand.pos ~= nil
      net.WriteBool(ok)
      if ok then
        net.WriteVector(hand.pos)
        net.WriteAngle(hand.ang)
      end
    end
    net.SendToServer()
  end

  for h = 1, 2 do
    local g = grip(h)
    if g and not wasGrip[h] then
      local wep = ply:GetActiveWeapon()
      if h == 1 and vr.nearForegrip(vr.hands[2], vr.hands[1]) and IsValid(wep)
        and vr.aimAngle and wep.GetClass and (function()
          local c = wep:GetClass()
          return c == "weapon_smg1" or c == "weapon_ar2" or c == "weapon_shotgun" or c == "weapon_crossbow"
            or c == "weapon_rpg" or c == "weapon_annabelle"
        end)() then
        vr.twoHanding = true
        if cvDebug:GetBool() then print("[bgvr] zweihändig") end
      else
        local e = candidate(h)
        if e then
          vr.grab[h] = e
          sendGrab(h, e, true)
        end
      end
    elseif not g and wasGrip[h] then
      if h == 1 then vr.twoHanding = false end
      if vr.grab[h] then
        sendGrab(h, vr.grab[h], false)
        vr.grab[h] = nil
      end
    end
    if vr.grab[h] and not IsValid(vr.grab[h]) then vr.grab[h] = nil end
    wasGrip[h] = g
  end
end)

-- Rückmeldung: Was die Hand greifen würde, leuchtet; die Hand selbst ist ein kleiner Punkt.
local glow = Material("sprites/light_glow02_add")
-- Kein halo.Add: es kopiert den ganzen Bildschirm und macht beim Rendern je Auge (RenderView mit
-- x/y) das Bild weiß. Stattdessen das Ding noch einmal getönt darüber zeichnen.
local tint = Material("models/debug/debugwhite")
local function overlay(e, c)
  render.MaterialOverride(tint)
  render.SetColorModulation(c.r / 255, c.g / 255, c.b / 255)
  render.SetBlend(0.35)
  e:DrawModel()
  render.SetBlend(1)
  render.SetColorModulation(1, 1, 1)
  render.MaterialOverride(nil)
end

hook.Add("PostDrawTranslucentRenderables", "bgvr_haende", function(depth, sky, sky3d)
  if not vr.active or sky or sky3d then return end
  for h = 1, 2 do
    if IsValid(vr.grab[h]) then
      overlay(vr.grab[h], Color(255, 200, 60))
    elseif not (h == 1 and vr.twoHanding) then
      local e = candidate(h)
      if e then overlay(e, Color(120, 220, 255)) end
    end
  end
  render.SetMaterial(glow)
  local ply = LocalPlayer()
  for h = 1, 2 do
    local hand = vr.hands[h]
    if hand and hand.valid and not (h == 2 and IsValid(ply) and IsValid(ply:GetActiveWeapon())) then
      local c = vr.grab[h] and Color(255, 200, 60) or (candidate(h) and Color(120, 220, 255) or Color(255, 255, 255, 120))
      render.DrawSprite(hand.pos, 3, 3, c)
    end
  end
  -- Vordergriff: wo die linke Hand hin muss
  local right, left = vr.hands[2], vr.hands[1]
  if right and right.valid and left and left.valid and not vr.twoHanding and IsValid(ply)
    and IsValid(ply:GetActiveWeapon()) and vr.nearForegrip then
    local c = ply:GetActiveWeapon():GetClass()
    if c == "weapon_smg1" or c == "weapon_ar2" or c == "weapon_shotgun" or c == "weapon_crossbow" or c == "weapon_rpg" then
      local fg = right.pos + right.ang:Forward() * 14
      if left.pos:Distance(fg) < 24 then
        render.DrawSprite(fg, 2.5, 2.5, vr.nearForegrip(right, left) and Color(120, 220, 255) or Color(255, 255, 255, 90))
      end
    end
  end
end)

print("[bgvr] Hände geladen")
