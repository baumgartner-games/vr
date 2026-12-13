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
