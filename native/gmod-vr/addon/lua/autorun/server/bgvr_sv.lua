-- Kartenwechsel für bgvr (docs/agents/gmod-vr.md): Clientseitiges Lua darf „map“ nicht ausführen,
-- darum reicht bgvr.lua solche Befehle hierher. Nur im Einzelspieler.
if not game.SinglePlayer() then return end
util.AddNetworkString("bgvr_cmd")
net.Receive("bgvr_cmd", function()
  local c = net.ReadString()
  local name, arg = c:match("^(%S+)%s+(%S+)$")
  if (name == "map" or name == "changelevel") and arg and arg:match("^[%w_%-]+$") then
    game.ConsoleCommand(name .. " " .. arg .. "\n")
  end
end)

-- **Schuss aus dem Lauf.** bgvr.lua schickt mit jedem Eingabetakt die Mündung der Waffe an der
-- rechten Hand (Ort + Zeigerichtung). Kugeln starten dann dort statt am Auge der Figur. Steckt
-- die Mündung in einer Wand (Hand durch die Wand gestreckt), startet die Kugel vor der Wand —
-- durch Wände schießen geht so nicht. Ältere Angaben als eine halbe Sekunde gelten nicht mehr
-- (VR aus, Pause): dann schießt die Figur wie gewohnt.
util.AddNetworkString("bgvr_muzzle")
local cvDebug = CreateConVar("bgvr_muzzle_debug", "0", FCVAR_NONE, "Jeden Schuss mit Ursprung ins Protokoll schreiben")
local muzzles = {}
net.Receive("bgvr_muzzle", function(_, ply)
  local pos, dir = net.ReadVector(), net.ReadVector()
  if dir:LengthSqr() < 0.5 then return end
  muzzles[ply] = { pos = pos, dir = dir:GetNormalized(), t = CurTime() }
end)

hook.Add("EntityFireBullets", "bgvr_muzzle", function(ent, data)
  if not ent:IsPlayer() then return end
  local m = muzzles[ent]
  if not m or CurTime() - m.t > 0.5 then return end
  local eye = ent:EyePos()
  -- Nur glauben, was in Reichweite der Arme liegt.
  if m.pos:DistToSqr(eye) > 60 * 60 then return end
  local tr = util.TraceLine({ start = eye, endpos = m.pos, filter = ent, mask = MASK_SHOT })
  data.Src = tr.Hit and (tr.HitPos + tr.HitNormal * 1) or m.pos
  data.Dir = m.dir
  if cvDebug:GetBool() then
    print(string.format("[bgvr] Schuss aus %s (Auge %s, %.1f vom Auge, Wand %s)", tostring(data.Src), tostring(eye), data.Src:Distance(eye), tostring(tr.Hit)))
  end
  return true
end)
