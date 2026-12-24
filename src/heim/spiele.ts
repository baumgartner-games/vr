/** Mitgelieferte Minispiele als Text, im selben Format wie die, die auf dem Mac dazukommen (`tools/heim/server.mjs`). */
export const RC_AUTO = `
const auto = api.regal('auto'), o = api.ort(), s = api.naechster(o[0] + 0.8, o[2] + 0.6);
let x = s[0], z = s[1], g = 0, v = 0, lenk = 0;
return {
  bild(dt, h) {
    const gas = Math.max(-1, Math.min(1, -h.sy + h.abzug));
    v += (gas * 2.2 - v) * Math.min(1, dt * 2.5);
    lenk += (-h.sx2 - (Math.abs(h.sx) > 0.2 ? h.sx : 0) - lenk) * Math.min(1, dt * 8);
    g += lenk * v * dt * 2.4;
    const nx = x + Math.sin(g) * v * dt, nz = z + Math.cos(g) * v * dt;
    if (api.frei(nx, nz)) { x = nx; z = nz; } else v *= -0.35;
    api.setze(auto, api.lage(x, 0, z, g, 0, 0, 0.15, 0.13, 0.29));
  },
};`;
