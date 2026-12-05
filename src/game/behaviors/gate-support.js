// Autonomous reinforcements share the friendly-unit combat, not barracks ownership.
const SUPPORT_SPEED = 1.9, SUPPORT_SCAN = 6, SUPPORT_BOW_RANGE = 7.5;
const SUPPORT_LANES = [0, -.55, .55], _supportPath = {};

function resetGateSupport(config) {
  G.gateSupport = null;
  if (!config) return;
  const roster = Array.from(new Set(config.roster), id => {
    const def = SOLDIER[id];
    if (!def || def.hero || !(def.hp > 0 && def.dmg > 0) || !['melee', 'bow'].includes(def.attack))
      throw new Error('Invalid gate support soldier: ' + id);
    return def;
  });
  if (roster.length < 2) throw new Error('Gate support needs two distinct soldier types');
  const B = G.B;
  // Alternate gates, rotating through each gate's routes across dispatches.
  const queues = B.gates.map(g => B.routes.filter(r => r.gate === g));
  const routes = [];
  for (let i = 0; queues.some(q => q[i]); i++) for (const q of queues) if (q[i]) routes.push(q[i]);
  if (routes.length) G.gateSupport = { config, roster, timer: config.interval, nextRoute: 0, routes, squads: [] };
}

function supportSlot(squad, i, out) {
  const row = Math.floor(i / 3), lat = SUPPORT_LANES[i % 3];
  pathAt(squad.route, squad.s + row * .68, out);
  out.x -= out.tz * lat; out.z += out.tx * lat;
  return out;
}
function addSupportSquad(state, size) {
  const route = state.routes[state.nextRoute]; state.nextRoute = (state.nextRoute + 1) % state.routes.length;
  // Draw without replacement for the guaranteed mixed pair, then fill any remaining places.
  // With two definitions this uses exactly the same rolls as the original mixed squad.
  const roster = state.roster, n = roster.length;
  const a = n === 2 ? 0 : Math.floor(rnd() * n), b = n === 2 ? 1 : (a + 1 + Math.floor(rnd() * (n - 1))) % n;
  const front = [], rear = [];
  for (let i = 0; i < size; i++) {
    const def = roster[i === 0 ? a : i === 1 ? b : Math.floor(rnd() * n)];
    (def.attack === 'bow' ? rear : front).push(def);
  }
  // Leave room for the rear ranks outside the gate and turn before entering the lair.
  const home = Math.max(0, route.L - 2.8), turn = Math.min(home, (route.cave.visS ?? route.cave.s) + 1);
  const squad = { route, home, turn, s: home, dir: -1, meleeTarget: null, meleeS: home, bowTarget: null, scan: 0, members: [] };
  state.squads.push(squad);
  for (let i = 0; i < size; i++) {
    const ranged = i >= front.length, def = ranged ? rear[i - front.length] : front[i];
    const slot = ranged ? Math.ceil(front.length / 3) * 3 + i - front.length : i;
    const p = supportSlot(squad, slot, _supportPath);
    const f = { isMan: true, isSupport: true, def, squad, slot, ranged, x: p.x, z: p.z, y: p.y + .03,
      yaw: Math.atan2(-p.tx, -p.tz), ph: 0, mv: 0, atk: -1, draw: 0, pitch: 0,
      hp: def.hp, maxHp: def.hp, dmg: def.dmg, rad: .24, mass: 5, scale: def.scale ?? def.scaleAtLevel(0), tint: def.tint,
      target: null, cd: rr(.25, .8), struck: false, dead: false, gone: false, alive: true, onRoad: true,
      torch: false, flash: 0, flinch: 0, foes: 0, combatAt: G.t };
    squad.members.push(f); G.men.push(f);
  }
}
function supportCanTarget(m) {
  return m && !m.dead && m.hp > 0 && !m.dying && !m.eth && m.vis;
}
function supportContact(f, m, reach) {
  return Math.abs(f.y - m.y) <= .9 && dist2(f.x, f.z, m.x, m.z) <= reach * reach;
}
function scanSupportTargets(s, hasMelee, hasBow) {
  const { x, z } = pathAt(s.route, s.s, _supportPath);
  const radius = hasBow ? SUPPORT_SCAN : 3.6;
  let meleeD = radius ** 2, bowD = radius ** 2;
  s.meleeTarget = s.bowTarget = null;
  forNearMons(x, z, radius, m => {
    if (!supportCanTarget(m)) return;
    const d = dist2(x, z, m.x, m.z);
    if (hasBow && d < bowD) { bowD = d; s.bowTarget = m; }
    if (!hasMelee || m.fly || d >= meleeD) return;
    let ms = m.s;
    if (m.route !== s.route || m.pursuit) {
      // Other routes can share this stretch. Project locally, not across the map.
      ms = pathNear(s.route, m.x, m.z, s.s, Math.ceil((radius + 1) / PATH_STEP)).s;
      if (!supportContact(pathAt(s.route, ms, _supportPath), m, ROAD_HALF + .2)) return;
    }
    if (Math.abs(ms - s.s) > radius + 1) return;
    meleeD = d; s.meleeTarget = m; s.meleeS = ms;
  });
}
function updateGateSupport(dt) {
  const state = G.gateSupport;
  if (!state || G.phase !== 'play') return;
  let count = 0;
  for (let i = state.squads.length - 1; i >= 0; i--) {
    const s = state.squads[i];
    let hasMelee = false, hasBow = false, marchRate = Infinity;
    for (let j = s.members.length - 1; j >= 0; j--) {
      const f = s.members[j];
      if (f.gone || f.dead) swapRemove(s.members, j);
      else {
        if (f.ranged) hasBow = true; else hasMelee = true;
        marchRate = Math.min(marchRate, f.aura?.move ?? 1); // Keep the formation with its slowest member.
      }
    }
    if (!s.members.length) { swapRemove(state.squads, i); continue; }
    count += s.members.length;
    if (!hasMelee || !supportCanTarget(s.meleeTarget)) s.meleeTarget = null;
    if (!hasBow || !supportCanTarget(s.bowTarget)) s.bowTarget = null;
    s.scan -= dt;
    if (s.scan <= 0) { scanSupportTargets(s, hasMelee, hasBow); s.scan = .22; }
    const step = SUPPORT_SPEED * marchRate * dt;
    if (s.meleeTarget) {
      const m = s.meleeTarget;
      if (m.route === s.route && !m.pursuit) s.meleeS = m.s;
      const delta = s.meleeS - s.s, gap = m.rad + .48;
      s.s = clamp(s.s + clamp(delta - clamp(delta, -gap, gap), -step, step), s.turn, s.home);
    } else if (!s.bowTarget) {
      s.s = clamp(s.s + s.dir * step, s.turn, s.home);
      if (s.s === s.turn) s.dir = 1;
      else if (s.s === s.home) s.dir = -1;
    }
  }
  state.timer -= dt;
  if (state.timer > 0) return;
  const { interval, min, max, cap } = state.config, room = cap - count, minSize = Math.max(2, min);
  if (Math.min(room, max) < minSize) { state.timer = 2.5; return; }
  addSupportSquad(state, Math.floor(rr(minSize, Math.min(room, max) + 1)));
  state.timer = interval;
}
function supportThink(f, dt) {
  const s = f.squad, ranged = f.ranged, m = ranged ? s.bowTarget : s.meleeTarget;
  const p = supportSlot(s, f.slot, _supportPath);
  const active = G.phase === 'play' && supportCanTarget(m);
  f.target = active ? m : null;
  const reach = active ? m.rad + f.rad + .72 : 0;
  const d = active && ranged ? Math.hypot(m.x - f.x, m.z - f.z) : Infinity;
  const fighting = active && (ranged ? d <= SUPPORT_BOW_RANGE : supportContact(f, m, reach));
  let gx = p.x, gz = p.z;
  if (active && !ranged) {
    if (fighting) { gx = f.x; gz = f.z; }
    else if (s.meleeS >= s.turn && s.meleeS <= s.home && supportContact(f, m, 2.6)) { gx = m.x; gz = m.z; }
  }
  const dx = gx - f.x, dz = gz - f.z, dl = Math.hypot(dx, dz);
  const step = dl > .065 ? Math.min(dl, (fighting && ranged ? SUPPORT_SPEED : 2.5) * (f.aura?.move ?? 1) * dt) : 0;
  if (step > 0) {
    f.x += dx / dl * step; f.z += dz / dl * step; f.ph += step * 6;
  }
  f.mv = damp(f.mv, step > 0 ? 1 : 0, 10, dt);
  const face = fighting ? Math.atan2(m.x - f.x, m.z - f.z) : dl > .065 ? Math.atan2(dx, dz) : f.yaw;
  f.yaw = angDamp(f.yaw, face, 12, dt);
  const B = G.B;
  if (f._px !== f.x || f._pz !== f.z) {
    f._px = f.x; f._pz = f.z;
    f.onRoad = B.dRoadAt(f.x, f.z) <= ROAD_HALF + .35;
    f.y = f.onRoad ? B.yRoadAt(f.x, f.z) + .03 : B.heightAt(f.x, f.z);
  }
  const attackDt = dt * (f.aura?.attackRate ?? 1);
  f.cd -= attackDt;
  if (ranged) {
    f.release=Math.max(0,(f.release||0)-dt/.22);
    f.draw = fighting && f.cd < .34 ? Math.min(1, f.draw + attackDt * 3.8) : Math.max(0, f.draw - dt * 5);
    const pitch = fighting ? clamp(Math.atan2(m.y + m.hitH - (f.y + 1), d) * .7 + .2, -.5, .6) : 0;
    f.pitch = damp(f.pitch, pitch, 10, dt);
    if (fighting && f.cd <= 0 && f.draw >= .95) {
      f.cd = rr(1, 1.3); f.draw = 0; f.release=1;
      shootArrow(f.x + Math.sin(f.yaw) * .3, f.y + 1, f.z + Math.cos(f.yaw) * .3, m, f.dmg, null);
      sfx('bow', f.x, f.z, .55, rnd());
    }
  } else if (f.atk >= 0) {
    f.atk += attackDt / .62;
    if (f.atk >= .5 && !f.struck) { f.struck = true; if (active && supportContact(f, m, reach)) strike(f, m, f.dmg, true); }
    if (f.atk >= 1) { f.atk = -1; f.cd = rr(.55, .8); }
  } else if (fighting && f.cd <= 0) {
    f.atk = 0; f.struck = false;
  }
  f.flash = Math.max(0, f.flash - dt * 7); f.flinch = Math.max(0, f.flinch - dt * 4.5);
}
