// Player orders, autonomous contact and lifecycle of the stage hero.
const HERO_CHASE = 3.25, HERO_SCAN = 3.0;

// Simulation-space release point: no dependence on the last rendered pose or camera.
const _heroEmitter = {};
function heroSpellOrigin(h) {
  const [dx,dy,dz]=h.def.motion.socket, sn=Math.sin(h.yaw), cs=Math.cos(h.yaw), k=h.scale;
  _heroEmitter.x=h.x+k*(dx*cs+dz*sn); _heroEmitter.y=h.y+k*dy; _heroEmitter.z=h.z+k*(dz*cs-dx*sn);
  return _heroEmitter;
}

function spawnStageHero(B) {
  const def = SOLDIER[G.heroId ?? G.stage?.heroId ?? BATTLE_DEFAULTS.heroId], gate = B.gate;
  if (!def?.hero || !gate) return null;
  ensureHeroKit(def);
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
function cancelHeroAttack(h) {
  if (h.atk >= 0) {
    const ranged = h.def.ranged;
    const remaining = ranged?.continuousBow ? (1-h.atk)*h.def.atkT/(h.shotRate ?? 1) : (1-h.atk)*h.def.atkT+.28;
    h.cd = Math.max(h.cd, ranged && h.struck ? remaining : .18);
  }
  h.atk = -1; h.struck = false;
}
function heroMoveTo(x, z) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return null;
  const path = planGroundOrder(G.B, h, x, z);
  if (!path) return null;
  cancelHeroAttack(h);
  const ranged = h.def.ranged;
  if (ranged?.sidearm) { h.weaponMode = 'melee'; h.meleeGoal = null; h.threatScanAt = 0; }
  if (ranged?.sidearm || ranged?.continuousBow) h.draw = h.release = 0;
  h.target = null; h.scan = 0;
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
  return { x, z, reach };
}
// Both dedicated melee heroes and sidearms use the same contact, swing and recovery.
function advanceHeroMelee(h, m, p, dt) {
  h.yaw = angDamp(h.yaw, Math.atan2(m.x - h.x, m.z - h.z), 14, dt);
  if (h.atk >= 0) {
    h.atk += dt / h.def.atkT;
    if (h.atk >= .5 && !h.struck) { h.struck = true; if (heroContact(h, m, p.reach + .16)) strike(h, m, h.dmg, true); }
    if (h.atk >= 1) { h.atk = -1; h.cd = .28; }
  } else if (dist2(h.x,h.z,m.x,m.z) > p.reach*p.reach) return heroWalk(h, p.x, p.z, dt);
  else if (h.cd <= 0) { h.atk = 0; h.struck = false; }
  return 0;
}
function returnHeroToPost(h, dt) {
  if (dist2(h.x, h.z, h.holdX, h.holdZ) <= .05 ** 2) return 0;
  const moved = heroWalk(h, h.holdX, h.holdZ, dt);
  if (!moved && dt > 0) { h.holdX = h.x; h.holdZ = h.z; }
  return moved;
}
// Per-life simulation clock. A 5s period / 3s duration means [5,8), [10,13), ... .
// Neither a target nor a selection is required; there is no bank of unused shots.
function tickVolleyWindow(h,cfg,dt) {
  h.volleyClock = (h.volleyClock ?? 0) + dt;
  const t = h.volleyClock + 1e-9;
  h.volleyActive = t >= cfg.period && t % cfg.period < cfg.duration;
  h.shotRate = h.volleyActive ? cfg.rate : 1;
}
function updateHeroBowPose(h,m,drawing) {
  h.draw = drawing && !h.struck ? sat(h.atk*2) : 0;
  h.release = drawing && h.struck ? sat(2-2*h.atk) : 0;
  if (drawing && m) h.pitch = clamp(Math.atan2(m.y+m.hitH-(h.y+1),Math.hypot(m.x-h.x,m.z-h.z))*.7+.2,-.5,.6);
}
// Unlike single casts, recovery is already in the bow cycle. Carry the fraction to
// the next draw so a short rapid shot does not lose a simulation frame every cycle.
function advanceContinuousBow(h,weapon,m,dt) {
  if (!m || h.cd > 0) {h.atk=-1; h.struck=false; updateHeroBowPose(h,null,false); return;}
  const start=Math.max(0,h.atk), end=start+dt*(h.shotRate ?? 1)/h.def.atkT;
  if (Math.floor(end+.5)>Math.floor(start+.5)) weapon.fire(h,m,weapon);
  h.atk=end%1; h.struck=h.atk>=.5;
  updateHeroBowPose(h,m,true);
}
function updateRangedHero(h, spell, dt) {
  const r = spell.range, r2 = r * r;
  let m = h.target;
  if (m && (m.dead || !m.vis || m.hp <= 0 || m.dying || (!spell.air && m.fly) || dist2(h.x,h.z,m.x,m.z) > r2)) h.target = m = null;
  if (!m && h.atk >= 0 && !h.struck) { h.atk = -1; h.cd = .18; }
  h.scan -= dt;
  const ready = h.cd <= 0 && (!h.nextDrawAt || G.t >= h.nextDrawAt);
  if ((!m || (spell.sidearm && ready)) && h.atk < 0 && h.scan <= 0) {
    h.scan = .18; let best = Infinity;
    forNearMons(h.x, h.z, r, q => {
      if (q.dead || !q.vis || q.hp <= 0 || q.dying || (!spell.air && q.fly)) return;
      const d = dist2(h.x, h.z, q.x, q.z);
      if (d <= r2 && d <= best) { best = d; h.target = m = q; }
    });
  }
  if (m) h.yaw = angDamp(h.yaw, Math.atan2(m.x-h.x, m.z-h.z), 14, dt);
  if (spell.continuousBow) { advanceContinuousBow(h,spell,m,dt); return; }
  if (h.atk >= 0) {
    h.atk += dt / h.def.atkT;
    if (!h.struck && m && h.atk >= .5) {
      h.struck = true;
      spell.fire(h, m, spell);
      // Measured release-to-release. Switching weapons or issuing orders cannot reload a fired arrow.
      if (spell.interval) h.nextDrawAt = G.t + spell.interval - h.def.atkT*.5;
    }
    if (h.atk >= 1) { h.atk = -1; h.cd = .28; }
  } else if (m && ready) {
    h.atk = 0; h.struck = false;
  }
}
function updateSidearmHero(h, weapon, dt) {
  const radius = weapon.sidearm.range, old = h.meleeGoal;
  const lost = old && (!heroSees(h.target) || Math.abs(h.y-h.target.y) > .72 || dist2(h.x,h.z,h.target.x,h.target.z) > radius*radius);
  // Keep a committed sword swing. Otherwise check the local grid periodically, and once
  // before releasing an arrow so a threat arriving between scans can interrupt the draw.
  const releasing = !old && h.atk >= 0 && !h.struck && h.atk + dt/h.def.atkT >= .5;
  if (lost || ((!old || h.atk < 0) && (G.t >= (h.threatScanAt ?? 0) || releasing))) {
    h.threatScanAt = G.t + .12;
    let nearest = null, goal = null, best = radius*radius;
    forNearMons(h.x, h.z, radius, q => {
      if (!heroSees(q) || Math.abs(h.y-q.y) > .72) return;
      const d = dist2(h.x,h.z,q.x,q.z);
      if (d > best) return;
      // No pursuit beyond the post's leash, but always defend a foe already within sword reach.
      const reach = h.rad + q.rad + h.def.reach;
      const p = d > reach*reach ? heroApproach(h,q) : heroContact(h,q,reach) ? {x:h.x,z:h.z,reach} : null;
      if (p) { nearest = q; best = d; goal = p; }
    });
    if (goal || old) {
      if (!old || nearest !== h.target) cancelHeroAttack(h);
      h.target = nearest; h.meleeGoal = goal; h.scan = 0;
    }
  }
  if (h.meleeGoal) {
    h.weaponMode = 'melee'; h.draw = h.release = 0;
    return advanceHeroMelee(h,h.target,h.meleeGoal,dt);
  }
  updateRangedHero(h,weapon,dt);
  const bow = !!h.target || h.atk >= 0;
  h.weaponMode = bow ? 'bow' : 'melee';
  updateHeroBowPose(h,h.target,bow && h.atk >= 0);
  return bow ? 0 : returnHeroToPost(h,dt);
}
function updateHero(dt, allowPassive=true) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return;
  h.flash = Math.max(0, h.flash - dt * 7); h.flinch = Math.max(0, h.flinch - dt * 4.5); h.cd -= dt;
  const passive = allowPassive && dt>0 && !G.paused ? h.def.passive : null;
  passive?.beforeAttack?.(h,dt);
  let moved = 0;
  if (h.order) {
    const o = h.order, p = o.path[o.at];
    moved = heroWalk(h, p.x, p.z, dt);
    if (dist2(h.x, h.z, p.x, p.z) <= 1e-10) { if (++o.at >= o.path.length) h.order = null; }
    else if (!moved && dt > 0) { h.order = null; h.holdX = h.x; h.holdZ = h.z; UI.heroBlocked(); }
  } else if (h.def.ranged?.sidearm) {
    moved = updateSidearmHero(h, h.def.ranged, dt);
  } else if (h.def.ranged) {
    updateRangedHero(h, h.def.ranged, dt);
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
    moved = m ? advanceHeroMelee(h,m,p,dt) : returnHeroToPost(h,dt);
  }
  passive?.tick?.(h,dt);
  h.onRoad = G.B.dRoadAt(h.x, h.z) < ROAD_HALF + .25;
  h.mv = damp(h.mv, moved > 0 ? 1 : 0, 13, dt);
}
