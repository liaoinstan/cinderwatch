// Player orders, autonomous contact and lifecycle of the stage hero.
const HERO_CHASE = 3.25, HERO_SCAN = 3.0;

function spawnStageHero(B) {
  const def = SOLDIER[G.heroId ?? G.stage?.heroId ?? BATTLE_DEFAULTS.heroId], gate = B.gate;
  if (!def?.hero || !gate) return null;
  const r = B.routes.find(route => route.gate === gate), a = {}, candidates = [];
  if (r) for (let s = 2.25; s < 12; s += .65) {
    pathAt(r, r.L - s, a);
    for (const lat of [0, -.65, .65, -1.25, 1.25]) candidates.push([a.x - a.tz * lat, a.z + a.tx * lat, Math.atan2(-a.tx, -a.tz)]);
  }
  // A custom keep need not have a route ending at it. Search its exterior first.
  for (let d = 2; d < 13; d++) for (const side of [0, -1, 1, -2, 2, -3, 3]) {
    candidates.push([gate.x + (B.mirrored ? d : side), gate.z + (B.mirrored ? side : d), B.mirrored ? HPI : 0]);
  }
  for (const [x, z, yaw] of candidates) {
    const y = groundFloor(B, x, z, def.rad);
    if (!Number.isFinite(y)) continue;
    return { def, isHero: true, alive: true, gone: false, dead: false, x, z, y, yaw, holdX: x, holdZ: z,
      scale: def.scale, rad: def.rad, mass: def.mass, hp: def.hp, maxHp: def.hp, dmg: def.dmg,
      ph: 0, mv: 0, atk: -1, cd: 0, flash: 0, flinch: 0, foes: 0, combatAt: G.t, scan: 0, target: null, order: null };
  }
  return null;
}
function respawnStageHero(fallen) {
  const selected = UI.heroSelected === fallen;
  UI.heroSelected = null;
  if (G.phase !== 'play' || !stageBattle()?.heroRespawn) return;
  const hero = G.hero = spawnStageHero(G.B);
  if (!hero) return;
  hero.respawnUntil = G.t + 2;
  if (selected) UI.heroSelected = hero;
}
function heroMoveTo(x, z) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return null;
  const path = planGroundOrder(G.B, h, x, z);
  if (!path) return null;
  if (h.atk >= 0) h.cd = Math.max(h.cd, .18);
  h.atk = -1; h.target = null; h.scan = 0;
  const goal = path[path.length - 1];
  h.holdX = goal.x; h.holdZ = goal.z; h.order = { path, at: 0 };
  return { ...goal, y: groundFloor(G.B, goal.x, goal.z, h.rad), adjusted: goal.x !== x || goal.z !== z };
}
function heroWalk(h, x, z, dt) {
  const dx = x - h.x, dz = z - h.z, len = Math.hypot(dx, dz), step = Math.min(h.def.spd * dt, len);
  if (step <= 1e-5) return 0;
  const nx = h.x + dx / len * step, nz = h.z + dz / len * step;
  if (!groundLineClear(G.B, h.x, h.z, nx, nz, h.rad, h.y)) return 0;
  h.y = groundFloor(G.B, nx, nz, h.rad); h.x = nx; h.z = nz; h.ph += step * 5.4;
  h.yaw = angDamp(h.yaw, Math.atan2(dx, dz), 14, dt);
  return step;
}
function heroSees(m) { return m && !m.dead && m.vis && !m.fly && !m.eth && m.hp > 0 && !m.dying; }
function heroContact(h, m, reach) {
  if (dist2(h.x, h.z, m.x, m.z) > reach * reach || Math.abs(h.y - m.y) > .72) return false;
  return groundLineClear(G.B, h.x, h.z, m.x, m.z, 0, h.y);
}
function monsterCanEngageHero(m, h, reach) {
  return G.phase === 'play' && h && !h.dead && !m.def.slip && heroSees(m) && heroContact(h, m, reach);
}
function heroApproach(h, m) {
  if (!heroSees(m) || dist2(h.holdX, h.holdZ, m.x, m.z) > HERO_CHASE ** 2) return null;
  const d = Math.hypot(m.x - h.x, m.z - h.z), reach = h.rad + m.rad + h.def.reach;
  const u = Math.max(0, 1 - (reach - .06) / Math.max(.001, d));
  const x = lerp(h.x, m.x, u), z = lerp(h.z, m.z, u);
  if (!groundLineClear(G.B, h.x, h.z, x, z, h.rad, h.y) || !groundLineClear(G.B, x, z, m.x, m.z, 0)) return null;
  return { x, z, reach, d };
}
function updateHero(dt) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return;
  h.flash = Math.max(0, h.flash - dt * 7); h.flinch = Math.max(0, h.flinch - dt * 4.5); h.cd -= dt;
  let moved = 0;
  if (h.order) {
    const o = h.order, p = o.path[o.at];
    moved = heroWalk(h, p.x, p.z, dt);
    if (dist2(h.x, h.z, p.x, p.z) <= 1e-10) { if (++o.at >= o.path.length) h.order = null; }
    else if (!moved && dt > 0) { h.order = null; h.holdX = h.x; h.holdZ = h.z; UI.heroBlocked(); }
  } else {
    let m = h.target, p = m && heroApproach(h, m);
    if (!p) { h.target = m = null; if (h.atk >= 0) { h.atk = -1; h.cd = .18; } }
    h.scan -= dt;
    if (!m && h.scan <= 0) {
      h.scan = .18; let best = HERO_SCAN ** 2;
      forNearMons(h.x, h.z, HERO_SCAN, q => {
        const d = dist2(h.x, h.z, q.x, q.z);
        if (d >= best) return;
        const next = heroApproach(h, q);
        if (next) { best = d; h.target = m = q; p = next; }
      });
    }
    if (m) {
      h.yaw = angDamp(h.yaw, Math.atan2(m.x - h.x, m.z - h.z), 14, dt);
      if (h.atk >= 0) {
        h.atk += dt / h.def.atkT;
        if (h.atk >= .5 && !h.struck) { h.struck = true; if (heroContact(h, m, p.reach + .16)) strike(h, m, h.dmg, true); }
        if (h.atk >= 1) { h.atk = -1; h.cd = .28; }
      } else if (p.d > p.reach) moved = heroWalk(h, p.x, p.z, dt);
      else if (h.cd <= 0) { h.atk = 0; h.struck = false; }
    } else if (dist2(h.x, h.z, h.holdX, h.holdZ) > .05 ** 2) {
      moved = heroWalk(h, h.holdX, h.holdZ, dt);
      if (!moved && dt > 0) { h.holdX = h.x; h.holdZ = h.z; }
    }
  }
  h.onRoad = G.B.dRoadAt(h.x, h.z) < ROAD_HALF + .25;
  h.mv = damp(h.mv, moved > 0 ? 1 : 0, 13, dt);
}
