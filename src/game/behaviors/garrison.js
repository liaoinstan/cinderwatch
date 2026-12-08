// Barracks own the rally point, unit level, and replacements.
function barracksStats(tower) {
  const def=tower.def, levels=def.soldierLevels ??= [];
  return levels[tower.lvl] ??= combatStats(def.garrisonStats[tower.lvl],SOLDIER[def.soldierId].stats);
}
function spawnFootman(tower) {
  const d = tower.def, def = SOLDIER[d.soldierId], lvl = tower.lvl, door = tower.w(tower.mounts.door, {});
  const used = tower.men.map(f => f.slot); let slot = 0; while (used.includes(slot)) slot++;
  const f = {
    isMan: true, def, tower, level:lvl+1, slot, x: door.x, y: door.y, z: door.z, yaw: tower.yaw, ph: 0, mv: 0, atk: -1, flinch: 0, flash: 0,
    rad: .26, mass: 7, s: tower.pad.s, lat: 0, onRoad: false, state: 'march', target: null, cd: rr(.2, .6), torch: slot === 0, gone: false, dead: false, vf: 0, scale: def.scaleAtLevel(lvl),
    struck: false, alive: true, lI: slot === 0 ? 32 : 0, lx: 0, ly: 0, lz: 0, lseed: rnd() * 9, flame: null, leave: false, lvlUp: false, weapon: null, shield: null, age: 0, foes: 0, hitAt: -Infinity,
  };
  installAllyStats(f,barracksStats(tower));
  if (f.torch) f.flame = addFlame({ x: door.x, y: -50, z: door.z, size: .34, embers: .45, glow: .8 });
  tower.men.push(f); G.men.push(f); return f;
}

function slotPos(f, out) {
  const B = G.B, pad = f.tower.pad, rt = pad.route || B, n = f.tower.def.n[f.tower.lvl], lat = (n === 2 ? [-.48, .48] : [-.66, 0, .66])[f.slot % n] || 0;
  const p = pathAt(rt, pad.s, out); p.x += -p.tz * lat; p.z += p.tx * lat; return p;
}
const _fp = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
function footmanThink(f, dt) {
  const B = G.B, tw = f.tower, pad = tw.pad; f.age += dt;
  if (f.lvlUp) { f.lvlUp = false; f.level=tw.lvl+1; const r = f.hp / f.maxHp; installAllyStats(f,barracksStats(tw),Math.max(r,.6)); f.scale = f.def.scaleAtLevel(tw.lvl); }
  if (!tw.alive) f.leave = true;
  let gx, gz, face = null, speed = unitMoveSpeed(f), fighting = false;
  const rally = slotPos(f, _fp), rx = pad.rx !== undefined ? pad.rx : rally.x, rz = pad.rz !== undefined ? pad.rz : rally.z;
  if (f.leave) { f.gone = true; f.alive = false; if (f.flame) { removeFlame(f.flame); f.flame = null; } fxDust(f.x, f.y + .3, f.z, 4, .6); return; }
  let m = f.target;
  if (m && (m.dead || m.hp <= 0 || dist2(m.x, m.z, rx, rz) > 4.2 * 4.2 || m.dying)) { if (m.foe === f) m.foe = null; m.men = Math.max(0, m.men - 1); m = f.target = null; }
  if (!m && f.state !== 'march') {
    let best = null, bd = 1e9;
    forNearMons(f.x, f.z, 3.8, q => {
      if (q.dead || q.fly || q.hp <= 0 || !q.vis || q.dying || q.eth) return;
      if (dist2(q.x, q.z, rx, rz) > 3.5 * 3.5) return;
      const d = dist2(f.x, f.z, q.x, q.z) + q.men * 6;
      if (d < bd) { bd = d; best = q; }
    });
    if (best) { m = f.target = best; best.men++; }
  }
  if (m) {
    const p = pathAt(m.route || B, m.s, _ap), reach = m.rad + f.rad + .14;
    gx = m.x + p.tx * reach; gz = m.z + p.tz * reach;
    const d = Math.hypot(m.x - f.x, m.z - f.z);
    face = Math.atan2(m.x - f.x, m.z - f.z);
    if (d < reach + .3) { fighting = true; if (!m.foe && !m.def.slip) m.foe = f; if (d < reach + .12) { gx = f.x; gz = f.z; } }
  } else { gx = rally.x; gz = rally.z; if (f.state === 'march' && Math.hypot(gx - f.x, gz - f.z) < .2) f.state = 'ready'; }
  const dx = gx - f.x, dz = gz - f.z, dl = Math.hypot(dx, dz);
  if (dl > .06) { const st = Math.min(dl, speed * dt); f.x += dx / dl * st; f.z += dz / dl * st; f.ph += st * 6.2; f.mv = damp(f.mv, 1, 12, dt); if (!fighting) face = Math.atan2(dx, dz); }
  else { f.mv = damp(f.mv, 0, 10, dt); if (!m) face = Math.atan2(-(pad.rtx || rally.tx || 0), -(pad.rtz || rally.tz || 1)); }
  if (face !== null) f.yaw = angDamp(f.yaw, face, 12, dt);
  const attackDt = dt * f.stats.meleeSpeed;
  f.cd -= attackDt;
  if (f.atk >= 0) {
    f.atk += attackDt / .58;
    if (f.atk >= .5 && !f.struck) { f.struck = true; if (m && !m.dead && Math.hypot(m.x - f.x, m.z - f.z) < m.rad + f.rad + .75) strike(f, m, f.dmg, true); }
    if (f.atk >= 1) { f.atk = -1; f.cd = rr(.3, .5); }
  } else if (fighting && f.cd <= 0) { f.atk = 0; f.struck = false; }
  f.flash = Math.max(0, f.flash - dt * 7); f.flinch = Math.max(0, f.flinch - dt * 4.5);
  if (f._px !== f.x || f._pz !== f.z) {
    f._px = f.x; f._pz = f.z;
    const dRd = B.dRoadAt(f.x, f.z); f.onRoad = dRd < ROAD_HALF + .35;
    f.y = f.onRoad && B.yRoadAt ? B.yRoadAt(f.x, f.z) + .03 : B.heightAt(f.x, f.z);
  }
}
