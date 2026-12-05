// ============================================================================
// engine/61-monsters-core.js — 纯净的单位运动、碰撞推挤、卫兵战斗与生命周期钩子分发核心
// （零硬编码怪物分支：所有分裂、召唤、虚化、自爆、重踏特性均通过 def._hooks 分发）
// ============================================================================

function spawnMonster(type, o = {}) {
  const B = G.B, def = MON[type]; if (!def) return null;
  const hpMul = o.hpMul || 1, bt = B.bio.tints;
  const rt = (o.route !== undefined && B.routes && B.routes[o.route]) ? B.routes[o.route] : (B.routes ? B.routes[0] : B);
  const cv = rt.cave || B.cave;
  const m = {
    type, def, route: rt, rid: rt.id || 0,
    hp: def.hp * hpMul, maxHp: def.hp * hpMul, s: o.s === undefined ? cv.s + .1 + rnd() * .5 : o.s, lat: o.lat === undefined ? rr(-.85, .85) : o.lat,
    x: 0, y: 0, z: 0, yaw: 0, ph: rnd() * 6, mv: 1, vf: def.spd, spdNow: def.spd, spdMul: rr(.93, 1.07) * (o.spdMul || 1), spdK: 1, hopMul: 1, slowT: 0, slowF: 0,
    flash: 0, flinch: 0, atk: -1, cd: rr(.1, .5), foe: null, prog: 0, vis: false, dead: false, dying: 0, ks: 0, kl: 0, hop: rnd(), rad: def.rad * (o.radMul || 1), mass: def.mass,
    hitH: def.hitH, scale: def.scale * rr(.95, 1.05), fly: !!def.fly, torch: false, flame: null, tint: (bt && bt[type]) || def.tint || null, men: 0, struck: false, step: 0, alive: true, lI: 0, lx: 0, ly: 0, lz: 0, lseed: rnd() * 9, vx: 0, vz: 0, pop: o.pop || 0,
    haste: 0, hitAt: -9, beat: rnd() * 6, eth: false, gT: rnd() * 4, cast: 0, rage: false,
  };
  m.home = m.lane = m.lat;
  if (def.glow) { m.glowL = true; m.lI = def.glow; m.lCol = B.bio.wispHex || 0xb0a0ff; }
  for (const fn of def._hooks.onSpawn) fn(m, o, CTX);
  if (m.fly) {
    m.x = cv.x + rr(-.5, .5); m.z = cv.z + rr(-1, 1); m.y = cv.y + 2.2; m.s = cv.s + rr(0, .6);
    m.alt = rr(def.alt[0], def.alt[1]); m.side = rr(-1.1, 1.1) * (def.glow ? 1.4 : 1); m.vis = cv.kind !== 'fog';
  } else { const p = pathAt(rt, m.s, _ap); m.x = p.x - p.tz * m.lat; m.z = p.z + p.tx * m.lat; m.y = p.y; }
  if (m.vis) UI.sawMonster(type);
  G.mons.push(m); return m;
}

function removeMonster(m) { m.dead = true; m.alive = false; if (m.flame) { removeFlame(m.flame); m.flame = null; } if (m.foe) { m.foe = null; } }

function slowMonster(m, f, t) {
  if (m.def.boss) { f *= .4; t *= .6; }
  if (m.def.slowRes) f *= 1 - m.def.slowRes;
  m.slowF = Math.max(m.slowF, f); m.slowT = Math.max(m.slowT, t);
}

function hitMonster(m, dmg, kind, dx, dz, tower) {
  if (m.dead || m.hp <= 0) return false;
  const hit = { dmg, kind, dx, dz, tower, dodged: false };
  for (const fn of m.def._hooks.onHurt) { fn(m, hit, CTX); if (hit.dodged) return false; }
  dmg = hit.dmg;
  m.hp -= dmg; m.flash = 1; m.flinch = m.def.boss ? Math.max(m.flinch, .25) : 1; m.hitAt = G.t;
  const kb = (kind === 'blast' ? 2.6 : kind === 'sword' ? 1.3 : kind === 'arrow' ? .7 : .2) / Math.sqrt(m.mass);
  if (!m.fly && (dx || dz)) { const p = pathAt(m.route || G.B, m.s, _ap); m.ks += (dx * p.tx + dz * p.tz) * kb; m.kl += (-dx * p.tz + dz * p.tx) * kb; }
  if (tower) { tower.dealt += dmg; tower.recent += dmg; }
  if (m.hp <= 0) { killMonster(m, kind, dx, dz, tower); return true; }
  return false;
}

function dropCoins(x, y, z, bounty, n) {
  G.gold += bounty; const each = bounty / n;
  for (let i = 0; i < n; i++) {
    _tm.compose(_tv.set(x + rr(-.15, .15), y + .3, z + rr(-.15, .15)), _tq.set(rr(-1, 1), rr(-1, 1), rr(-1, 1), 1).normalize(), _ts.set(1, 1, 1));
    const d = addDebris(KIT.coin, _tm, null, rr(-1.6, 1.6), rr(3.6, 6.2), rr(-1.6, 1.6), rr(8, 16), 3, { coin: rr(.5, .8), bounce: .5 });
    if (d) d.value = each; else UI.goldShown += each;
  }
}

function killMonster(m, kind, dx, dz, tower) {
  const B = G.B, def = m.def, dth = def.death; if (tower) tower.kills++;
  if (def.boss) { m.dying = 1.9; m.hp = 0; m.foe = null; G.slowmo = 1.4; sfx('roar', m.x, m.z, 1, 1); if (typeof DIRECTOR !== 'undefined') DIRECTOR.emit('onBossDying', m); return; }
  G.slain++; G.waveKills++;
  const ix = (dx || 0) * 2.2, iz = (dz || 0) * 2.2, up = kind === 'blast' ? 1.7 : 1, sc = m.scale, vis = inView(m.x, m.y + 1, m.z, 10.0);
  if (dth === 'bones') { if (vis) shatter(e => rigMonster(e), m, [ix, 1.2 * up, iz], { spread: kind === 'blast' ? 2.6 : 1.5, up }); sfx('boneRattle', m.x, m.z, .8, rnd()); if (vis) fxDust(m.x, m.y + .1, m.z, 3, .6, { a: .35 }); }
  else if (dth === 'fur') { if (vis) shatter(e => rigMonster(e), m, [ix, 2.2 * up, iz], { spread: 1.2, life: .6 }); sfx('ratSqueal', m.x, m.z, .55, rnd()); if (vis) fxDust(m.x, m.y + .1, m.z, 2, .4, { a: .3 }); }
  else if (dth === 'bat') { if (vis) shatter(e => rigMonster(e), m, [ix + m.vx * .5, .5, iz + m.vz * .5], { spread: 1.0, life: .7 }); sfx('batScreech', m.x, m.z, .6, rnd()); }
  else if (dth === 'flesh') { if (vis) shatter(e => rigMonster(e), m, [ix, 1.6 * up, iz], { spread: 1.5, life: .7, up }); sfx('squelch', m.x, m.z, .7, .5); if (vis) fxDust(m.x, m.y + .1, m.z, 3 + Math.round(sc * 2), .5 * sc + .3, { a: .35 }); FX.decals.add(B.heightAt, m.x, m.z, .5 * sc + .3, .03, .012, .012, .6, 16); }
  else if (dth === 'bug') { if (vis) shatter(e => rigMonster(e), m, [ix, 1.8 * up, iz], { spread: 1.6, life: .55 }); sfx('squelch', m.x, m.z, .5, .9); FX.decals.add(B.heightAt, m.x, m.z, .35 * sc + .15, .02, .03, .012, .6, 14); if (vis) for (let i = 0; i < 3; i++) fxSmoke(m.x, m.y + .15, m.z, rr(-1, 1), rr(.4, 1), rr(-1, 1), rr(.3, .6), .25 * sc, .4, .14, .22, .1, .45, { drag: 3 }); }
  else if (dth === 'rock') {
    if (vis) shatter(e => rigMonster(e), m, [ix + m.vx * .4, 1.4 * up, iz + m.vz * .4], { spread: 1.8, life: .9 }); sfx('hammer', m.x, m.z, 1, rnd()); if (vis) fxDust(m.x, m.y + .2, m.z, 6 + Math.round(sc * 3), .7 * sc, { speed: 2.4 });
    if (vis) for (let i = 0; i < 5; i++) { _tm.compose(_tv.set(m.x + rr(-.3, .3) * sc, m.y + rr(.2, 1) * sc, m.z + rr(-.3, .3) * sc), _tq.identity(), _ts.setScalar(rr(.6, 1.2))); addDebris(KIT.rubble, _tm, m.tint, rr(-2.5, 2.5) + ix, rr(2, 4.5), rr(-2.5, 2.5) + iz, rr(3, 9), rr(2.5, 4)); }
  }
  else if (dth === 'ghost') { if (vis) shatter(e => rigMonster(e), m, [ix * .4, 2.2, iz * .4], { spread: .8, life: .45 }); sfx('batScreech', m.x, m.z, .45, .1); if (vis) { fxTimed(5, m.x, m.y + .8, m.z, 2.4, 2.4, .5, 1.1, 2.2, .9, .3); for (let i = 0; i < 6; i++) fxSmoke(m.x + rr(-.2, .2), m.y + rr(.2, 1.2), m.z + rr(-.2, .2), rr(-.5, .5), rr(.6, 1.6), rr(-.5, .5), rr(.6, 1.1), .4, .7, .3, .42, .6, .4, { drag: 1.5, rise: .3 }); } }
  else if (dth === 'wisp') { const c = m.tint || [1, 1, 1]; fxTimed(5, m.x, m.y, m.z, 1.5, 1.5, c[0] * 2, c[1] * 2, c[2] * 2, .9, .22); fxSparks(m.x, m.y, m.z, 7, 3.2, c[0] * 2.4, c[1] * 2.4, c[2] * 2.4, { size: .05, grav: 2 }); sfx('ignite', m.x, m.z, .35, rnd()); }
  else {
    const big = sc > .85, n = big ? 14 : 7;
    for (let i = 0; i < n; i++) { _tm.compose(_tv.set(m.x + rr(-.2, .2) * sc, m.y + rr(.1, .5) * sc, m.z + rr(-.2, .2) * sc), _tq.identity(), _ts.setScalar(rr(.8, 1.8) * sc)); addDebris(KIT.goo, _tm, null, rr(-3, 3) + ix, rr(2, 5.5), rr(-3, 3) + iz, 0, 2, { goo: 1 }); }
    FX.decals.add(B.heightAt, m.x, m.z, .95 * sc + .2, .012, .034, .014, .75, 22);
    fxTimed(4, m.x, m.y + .08, m.z, 2.6 * sc, 2.6 * sc, .25, .8, .2, .6, .3, { ground: true });
    for (let i = 0; i < 5; i++) fxSmoke(m.x, m.y + .3, m.z, rr(-1, 1), rr(.5, 1.5), rr(-1, 1), rr(.4, .8), .35 * sc, .5, .12, .3, .12, .5, { drag: 3 });
    sfx('squelch', m.x, m.z, .8, big ? .8 : .2);
  }
  if (m.torch && m.flame) fxEmbers(m.flame.x, m.flame.y, m.flame.z, 8, .15);
  dropCoins(m.x, m.y + m.hitH * .6, m.z, Math.round(def.bounty * G.bountyMul), clamp(Math.round(def.bounty / 3), 1, 6));
  const killInfo = { kind, dx, dz, tower };
  removeMonster(m);
  for (const fn of def._hooks.onDeath) fn(m, killInfo, CTX);
}

function finishBoss(m) {
  G.slain++; G.waveKills++;
  shatter(e => rigMonster(e), m, [0, 2.5, 0], { spread: 3.4, up: 1.5, life: 1.5, hold: .25 });
  fxDust(m.x, m.y + .2, m.z, 26, 2.4, { speed: 4.5, life: 1.6 }); fxExplosion(m.x, m.y + 1, m.z, .9); FX.shake = 1.2;
  FX.decals.add(G.B.heightAt, m.x, m.z, 2.6, .02, .017, .015, .8, 60);
  sfx('bossDie', m.x, m.z, 1.2, 1);
  dropCoins(m.x, m.y + 1.4, m.z, Math.round(m.def.bounty * G.bountyMul), 26);
  G.bossDown = true;
  for (const fn of m.def._hooks.onDeath) fn(m, { kind: 'bossFinish', dx: 0, dz: 0, tower: null }, CTX);
  if (typeof DIRECTOR !== 'undefined') DIRECTOR.emit('onBossDie', m);
  removeMonster(m);
}

function rigMonster(m) { return RIGS[m.type](m); }

const _hbarPool = [];
function pushHbar(x, y, z, f, boss, man, name, hero = false) {
  const i = G.hbars.length;
  let b = _hbarPool[i];
  if (!b) b = _hbarPool[i] = { x: 0, y: 0, z: 0, f: 0, boss: false, man: false, name: null, hero: false };
  b.x = x; b.y = y; b.z = z; b.f = f; b.boss = boss; b.man = man; b.name = name; b.hero = hero;
  G.hbars.push(b);
}

function drawMonster(m, t) {
  const M = rigMonster(m), ey = EYES[m.type], c = m.def.eye, sc = m.scale, tw = .8 + .2 * Math.sin(t * 9 + m.lseed * 7);
  if (ey && c) {
    for (const sg of [-1, 1]) { _tv.set(sg * ey[0], ey[1], ey[2]).applyMatrix4(M); FX.add.push(_tv.x, _tv.y, _tv.z, ey[3] * sc * 1.5, ey[3] * sc * 1.5, 0, 0, c[0], c[1], c[2], tw, 0, 0, 0, 0); }
    _tv.set(0, ey[1], ey[2]).applyMatrix4(M); FX.add.push(_tv.x, _tv.y, _tv.z, ey[3] * sc * 9, ey[3] * sc * 9, 0, 0, c[0] * .3, c[1] * .3, c[2] * .3, .5 * tw, 2, 0, 0, 0);
  }
  for (const fn of m.def._hooks.onDraw) fn(m, t, tw, M, CTX);
  if (m.torch && m.flame) { const p = RIGOUT.torch; m.flame.x = p.x; m.flame.y = p.y; m.flame.z = p.z; m.lx = p.x; m.ly = p.y + .2; m.lz = p.z; }
  if (m.slowT > 0 && rnd() < .2) { const a = rnd() * TAU; fxBolt([m.x, m.y + m.hitH, m.z], [m.x + Math.cos(a) * m.rad * 1.4, m.y + m.hitH + rr(-.3, .4), m.z + Math.sin(a) * m.rad * 1.4], .08, [.4, .65, 1.3], .028); }
  if (m.vis) pushHbar(m.x, m.y + m.def.top * sc / m.def.scale + .22, m.z, sat(m.hp / m.maxHp), !!m.def.boss, false, m.def.boss ? I18N.mon(m.type).name : null);
}

function spawnFootman(tower) {
  const d = tower.def, lvl = tower.lvl, door = tower.w(tower.mounts.door, {});
  const used = tower.men.map(f => f.slot); let slot = 0; while (used.includes(slot)) slot++;
  const f = {
    isMan: true, tower, slot, x: door.x, y: door.y, z: door.z, yaw: tower.yaw, ph: 0, mv: 0, atk: -1, flinch: 0, flash: 0, hp: d.hp[lvl], maxHp: d.hp[lvl], dmg: d.dmg[lvl],
    rad: .26, mass: 7, s: tower.pad.s, lat: 0, onRoad: false, state: 'march', target: null, cd: rr(.2, .6), torch: slot === 0, gone: false, dead: false, vf: 0, scale: SOLDIER.footman.scaleAtLevel(lvl),
    struck: false, alive: true, lI: slot === 0 ? 32 : 0, lx: 0, ly: 0, lz: 0, lseed: rnd() * 9, flame: null, leave: false, lvlUp: false, weapon: null, shield: null, age: 0, foes: 0, combatAt: G.t,
  };
  if (f.torch) f.flame = addFlame({ x: door.x, y: -50, z: door.z, size: .34, embers: .45, glow: .8 });
  tower.men.push(f); G.men.push(f); return f;
}
function killFootman(f, dx, dz) {
  f.dead = true; f.alive = false; f.gone = true; if (f.flame) { fxEmbers(f.flame.x, f.flame.y, f.flame.z, 6, .1); removeFlame(f.flame); f.flame = null; }
  if (f.target && !f.target.dead) { if (f.tower) f.target.men = Math.max(0, f.target.men - 1); if (f.target.foe === f) f.target.foe = null; }
  if (f.isHero) f.target = f.order = null;
  shatter((f.def || SOLDIER.footman).model, f, [(dx || 0) * 1.6, .8, (dz || 0) * 1.6], { spread: .9, life: .8 });
  fxDust(f.x, f.y + .1, f.z, 3, .5, { a: .35 }); sfx('footmanDie', f.x, f.z, .8);
  if (f.isHero) respawnStageHero(f);
}
function hitAlly(f, dmg, dx, dz) {
  if (f.dead || (f.isHero && f.respawnUntil > G.t)) return;
  f.hp -= dmg; f.flash = f.flinch = 1; f.combatAt = G.t;
  if (f.hp <= 0) killFootman(f, dx, dz);
}
const ALLY_REGEN_DELAY = 4, GUARD_REGEN_RATE = .08, HERO_REGEN_RATE = .16;
function updateAllyRegen(f, dt) {
  if (f.dead || f.hp >= f.maxHp || G.phase !== 'play') return;
  const target = f.target;
  if (f.foes > 0 || f.atk >= 0 || (target && !target.dead && target.hp > 0)) { f.combatAt = G.t; return; }
  const elapsed = G.t - f.combatAt - ALLY_REGEN_DELAY;
  if (elapsed > 0) f.hp = Math.min(f.maxHp, f.hp + f.maxHp * (f.isHero ? HERO_REGEN_RATE : GUARD_REGEN_RATE) * Math.min(dt, elapsed));
}
function slotPos(f, out) {
  const B = G.B, pad = f.tower.pad, rt = pad.route || B, n = f.tower.def.n[f.tower.lvl], lat = (n === 2 ? [-.48, .48] : [-.66, 0, .66])[f.slot % n] || 0;
  const p = pathAt(rt, pad.s, out); p.x += -p.tz * lat; p.z += p.tx * lat; return p;
}
const _fp = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
function footmanThink(f, dt) {
  const B = G.B, tw = f.tower, pad = tw.pad; f.age += dt;
  if (f.lvlUp) { f.lvlUp = false; const d = tw.def, r = f.hp / f.maxHp; f.maxHp = d.hp[tw.lvl]; f.hp = f.maxHp * Math.max(r, .6); f.dmg = d.dmg[tw.lvl]; f.scale = SOLDIER.footman.scaleAtLevel(tw.lvl); }
  if (!tw.alive) f.leave = true;
  let gx, gz, face = null, speed = 2.1, fighting = false;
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
  f.cd -= dt;
  if (f.atk >= 0) {
    f.atk += dt / .58;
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
function strike(a, b, dmg, byMan) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, big = !!(a.def && a.def.boss);
  const my = a.y + (byMan ? .85 : (a.hitH || .7) * (big ? .6 : 1)) + .1;
  const rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw), se = Math.sin(CAM.elev), ux = -se * Math.sin(CAM.yaw), uz = -se * Math.cos(CAM.yaw);
  const rot = Math.atan2(dx * ux + dz * uz, dx * rx + dz * rz);
  const blade = byMan || (a.def && a.def.blade) || big;
  if (blade) fxTimed(7, mx, my, mz, big ? 4.2 : 1.55, big ? 4.2 : 1.55, byMan ? 2.2 : 2.0, byMan ? 2.2 : 1.7, byMan ? 2.4 : 1.3, .9, .2, { rot });
  if (byMan) { const metal = !!b.def.armor || (b.def.death === 'bones' && rnd() < .4); fxSparks(b.x - dx / l * b.rad, my, b.z - dz / l * b.rad, metal ? 7 : 3, 3.6, 3, 2.3, 1.2, { size: .055, grav: 7 }); sfx(metal ? 'clash' : 'slash', mx, mz, .7, rnd()); hitMonster(b, dmg, 'sword', dx / l, dz / l, a.tower); if (a.tower) a.tower.recent += dmg * .5; }
  else {
    for (const fn of a.def._hooks.onAttack) fn(a, b, CTX);
    if (big) { fxDust(b.x, b.y + .1, b.z, 10, 1.4, { speed: 3 }); FX.shake = Math.min(1.2, FX.shake + .5); sfx('bossStep', b.x, b.z, 1, 1); fxTimed(4, b.x, b.y + .08, b.z, 4.5, 4.5, 1.2, .9, .6, .5, .35, { ground: true }); }
    const hitList = big ? G.men.filter(f => !f.dead && Math.hypot(f.x - b.x, f.z - b.z) < 1.5) : [b];
    const h = G.hero;
    if (big && h && !h.dead && dist2(h.x, h.z, b.x, b.z) < 1.5 ** 2 && heroContact(h, a, a.rad + h.rad + 1.7)) hitList.push(h);
    for (const f of hitList) {
      if (!f.torch && rnd() < .65) { fxSparks(f.x - dx / l * .2, my, f.z - dz / l * .2, 5, 3.2, 3, 2.3, 1.3, { size: .055, grav: 7 }); if (f === b) sfx('clash', mx, mz, .6, rnd()); } else if (f === b) sfx('slash', mx, mz, .55, rnd());
      hitAlly(f, dmg, dx / l, dz / l);
    }
  }
}
function drawFootman(f) {
  (f.def || SOLDIER.footman).model(f);
  if (f.torch && f.flame) { const p = RIGOUT.torch; f.flame.x = p.x; f.flame.y = p.y; f.flame.z = p.z; f.lx = p.x; f.ly = p.y + .2; f.lz = p.z; }
  if (f.hp < f.maxHp) pushHbar(f.x, f.y + 1.55 * f.scale, f.z, sat(f.hp / f.maxHp), false, true, null);
}

const _units = [];
const S_CELL = 2.5, S_MASK = 2047, _sHead = new Int32Array(2048), _sStamp = new Int32Array(2048);
let _sTick = 1;
const U_CELL = 2.5, U_MASK = 63, _uHead = new Int32Array(4096), _uStamp = new Int32Array(4096);
let _uTick = 1;

// Broad phase for monster/guard interception only. Store each guard in the cells
// of possible attackers within GUARD_REACH, so each query reads just one list.
// Append in G.men order: first-contact and equal-gap choices must not change.
const GUARD_CELL = 8, GUARD_REACH = 4, GUARD_MASK = 63;
const guardBuckets = new Array(4096), usedGuardBuckets = [], noGuards = [];
function guardCellKey(cx, cz) { return (cx & GUARD_MASK) | ((cz & GUARD_MASK) << 6); }
function indexRoadGuards(men) {
  let maxRadius = 0;
  for (const f of men) {
    if (f.dead || !f.onRoad) continue;
    maxRadius = Math.max(maxRadius, f.rad);
    const x0 = Math.floor((f.x - GUARD_REACH) / GUARD_CELL), x1 = Math.floor((f.x + GUARD_REACH) / GUARD_CELL);
    const z0 = Math.floor((f.z - GUARD_REACH) / GUARD_CELL), z1 = Math.floor((f.z + GUARD_REACH) / GUARD_CELL);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const key = guardCellKey(x, z), bucket = guardBuckets[key] || (guardBuckets[key] = []);
      if (!bucket.length) usedGuardBuckets.push(bucket);
      bucket.push(f);
    }
  }
  return maxRadius;
}
function nearbyRoadGuards(m, tangent, maxRadius, men) {
  // pathAt interpolates tangents; they need not have unit length. Only narrow the
  // search if the complete original interception rectangle fits our world radius.
  const along = 1.85 + m.rad, side = m.rad + maxRadius + (m.def.boss ? .95 : .35);
  const norm2 = tangent.tx * tangent.tx + tangent.tz * tangent.tz;
  if (!(along*along + side*side <= GUARD_REACH*GUARD_REACH * norm2)) return men;
  return guardBuckets[guardCellKey(Math.floor(m.x/GUARD_CELL), Math.floor(m.z/GUARD_CELL))] || noGuards;
}

function updateUnits(dt) {
  R.stepDt = dt;
  const B = G.B, mons = G.mons, men = G.men, maxLatBase = ROAD_HALF + .04;
  for (let i = men.length - 1; i >= 0; i--) { const f = men[i]; if (f.gone) { swapRemove(men, i); continue; } if (f.isSupport) supportThink(f, dt); else footmanThink(f, dt); if (f.gone) swapRemove(men, i); }
  _units.length = 0;
  _sTick = (_sTick + 1) | 0; if (_sTick <= 0) { _sStamp.fill(0); _sTick = 1; }
  const U = _units;
  const addS = u => {
    const idx = U.length; U.push(u);
    if (u.isMan) return;
    const sb = (((u.rid || 0) << 9) + Math.max(0, Math.floor(u.s / S_CELL))) & S_MASK;
    u._sNext = _sStamp[sb] === _sTick ? _sHead[sb] : -1;
    _sHead[sb] = idx; _sStamp[sb] = _sTick;
  };
  for (const m of mons) { m.haste = 0; m.spdK = 1; m.hopMul = 1; if (!m.dead && !m.fly && !m.eth) addS(m); }
  for (const f of men) if (!f.dead && f.onRoad) addS(f);
  const nu = U.length;
  const useGuardIndex = men.length >= 16 && mons.length >= 16;
  let maxGuardRadius = null; // Build lazily, after guards move and only if a monster needs it.
  for (const m of mons) {
    if (m.dead) continue;
    m.flash = Math.max(0, m.flash - dt * 7); m.flinch = Math.max(0, m.flinch - dt * 4.2);
    if (m.slowT > 0) { m.slowT -= dt; if (m.slowT <= 0) m.slowF = 0; }
    if (m.fly) { for (const fn of m.def._hooks.onTick) fn(m, dt, CTX); if (!m.dead) updateBat(m, dt); continue; }
    const rt = m.route || B, rL = rt.L, rOff = (m.rid || 0) << 9;
    const def = m.def, maxLat = Math.max(0, maxLatBase - m.rad * .7);
    if (m.dying > 0) {
      m.dying -= dt; m.flinch = .5 + .5 * Math.sin(m.dying * 22); m.mv = 0; m.atk = -1; m.y -= dt * .12;
      if (rnd() < dt * 14) fxDust(m.x + rr(-.8, .8), m.y + rr(.4, 2.6), m.z + rr(-.8, .8), 1, .7, { a: .4 });
      if (m.dying <= 0) finishBoss(m); continue;
    }
    const foe = m.foe;
    if (foe && (foe.dead || foe.gone ||
      (foe.isHero && !monsterCanEngageHero(m, foe, m.rad + foe.rad + (def.boss ? 1.07 : .52))) ||
      (foe.isSupport && (m.eth || !supportContact(foe, m, m.rad + foe.rad + (def.boss ? 1.4 : .8)))))) m.foe = null;
    if (m.cast > 0) m.cast = Math.max(0, m.cast - dt * 1.1);
    for (const fn of def._hooks.onTick) { fn(m, dt, CTX); if (m.dead) break; }
    if (m.dead) continue;
    const want = def.spd * m.spdMul * (1 - m.slowF) * (1 + m.haste) * m.spdK;
    let v = want * m.hopMul, obstacle = null, og = 9;
    const sb0 = Math.max(0, Math.floor(m.s / S_CELL));
    const pCur = pathAt(rt, m.s, _ap), h = G.hero;
    if (!m.foe && h && monsterCanEngageHero(m, h, m.rad + h.rad + (def.boss ? .96 : .38))) m.foe = h;
    if (!m.foe && !m.eth && !def.slip) {
      let candidates = men;
      if (useGuardIndex) {
        if (maxGuardRadius === null) maxGuardRadius = indexRoadGuards(men);
        candidates = nearbyRoadGuards(m, pCur, maxGuardRadius, men);
      }
      for (const f of candidates) {
        if (f.dead || !f.onRoad || (!def.boss && f.foes >= 2)) continue;
        const dx = f.x - m.x, dz = f.z - m.z, along = dx * pCur.tx + dz * pCur.tz, side = Math.abs(-dx * pCur.tz + dz * pCur.tx);
        if (along > -.25 && along < 1.85 + m.rad && side < m.rad + f.rad + (def.boss ? .95 : .35)) {
          if (def.boss) { m.foe = f; break; }
          const gap = along - (m.rad + f.rad), lim = Math.max(0, gap * 2.6);
          if (lim < v) { v = lim; obstacle = f; og = gap; }
          if (gap < .32) { m.foe = f; break; }
        }
      }
    }
    if (def.boss) {
      if (m.foe) v *= .55;
    } else if (m.foe) v = 0;
    else if (!m.eth) {
      for (let sb = sb0; sb <= sb0 + 2; sb++) {
        const bk = (rOff + sb) & S_MASK; if (_sStamp[bk] !== _sTick) continue;
        for (let j = _sHead[bk]; j >= 0; j = U[j]._sNext) {
          const o = U[j]; if (o === m || o.rid !== m.rid) continue; const ds = o.s - m.s; if (ds <= 0 || ds > 1.7 + m.rad + o.rad) continue;
          if (Math.abs(o.lat - m.lat) > (m.rad + o.rad) * .92) continue;
          const gap = ds - (m.rad + o.rad), lim = Math.max(0, (o.vf || 0) + gap * 2.6);
          if (lim < v) { v = lim; obstacle = o; og = gap; }
        }
      }
    }
    if (!m.foe && obstacle && obstacle.isMan && og < .3 && obstacle.foes < 2) m.foe = obstacle;
    if (obstacle && v < want * .55 && !m.foe) {
      if (m.laneT === undefined || m.laneT <= 0) {
        m.laneT = .35; const first = rnd() < .5 ? 1 : -1;
        for (const d of [first * .5, -first * .5, first * 1.0, -first * 1.0]) {
          const cand = clamp(m.lat + d, -maxLat, maxLat); if (Math.abs(cand - m.lat) < .2) continue; let free = true;
          for (let sb = Math.max(0, sb0 - 1); sb <= sb0 + 1 && free; sb++) {
            const bk = (rOff + sb) & S_MASK; if (_sStamp[bk] !== _sTick) continue;
            for (let j = _sHead[bk]; j >= 0 && free; j = U[j]._sNext) {
              const o = U[j]; if (o === m || o.rid !== m.rid) continue; const ds = o.s - m.s; if (ds < -.5 - o.rad || ds > 1.3 + o.rad) continue;
              if (Math.abs(o.lat - cand) < (m.rad + o.rad) * .97) free = false;
            }
          }
          if (free) { m.lane = cand; break; }
        }
      } else m.laneT -= dt;
    } else if (!obstacle) m.lane = damp(m.lane, m.home, .25, dt);
    m.vf = v; m.spdNow = damp(m.spdNow, want * (m.foe ? (def.boss ? .55 : 0) : 1), 3, dt);
    const kd = Math.exp(-7 * dt); m.s += v * dt + m.ks * dt; m.lat += m.kl * dt; m.ks *= kd; m.kl *= kd;
    m.lat += clamp(m.lane - m.lat, -1.3 * dt, 1.3 * dt); m.lat = clamp(m.lat, -maxLat, maxLat); m.s = Math.max(.3, m.s);
    const moved = v * dt;
    if (def.death === 'fur' || def.death === 'bug') m.ph += moved * (def.boss ? 2.4 : def.death === 'bug' ? 9 / Math.sqrt(m.scale) : 7.5 / m.scale); else if (def.boss) m.ph += moved * 6.0 / m.scale * 1.15; else m.ph += moved * 5.6 / (m.scale || 1);
    m.mv = damp(m.mv, sat(v / (want * .5 + .01)), 10, dt);
    m.cd -= dt;
    if (m.atk >= 0) {
      m.atk += dt / def.atkT * 1.7;
      if (m.atk >= .5 && !m.struck) { m.struck = true; const f = m.foe; if (f && !f.dead && Math.hypot(f.x - m.x, f.z - m.z) < m.rad + f.rad + (def.boss ? 1.4 : .8)) strike(m, f, def.dmg * G.dmgMul, false); }
      if (m.atk >= 1) { m.atk = -1; m.cd = def.atkT * rr(.35, .5); }
    } else if (m.foe && m.cd <= 0) { m.atk = 0; m.struck = false; if (def.boss) sfx('roar', m.x, m.z, .5, .7); }
    if (def.boss && v > .05) { const st = Math.floor(m.ph / PI); if (st !== m.step) { m.step = st; const p = pathAt(rt, m.s, _ap), sd = (st & 1) ? 1 : -1; const fxp = m.x - p.tz * sd * .5, fzp = m.z + p.tx * sd * .5; fxDust(fxp, m.y + .05, fzp, 7, 1.0, { speed: 2.2 }); FX.shake = Math.min(1.1, FX.shake + .4); sfx('bossStep', m.x, m.z, 1, .6); FX.decals.add(B.heightAt, fxp, fzp, .55, .02, .017, .015, .5, 9); } }
    if (m.s >= rL - .35) { leak(m); continue; }
  }
  // Positions may change in the separation pass below. Retain storage, not units.
  for (const bucket of usedGuardBuckets) bucket.length = 0;
  usedGuardBuckets.length = 0;
  for (const f of men) f.foes = 0;
  if (G.hero) G.hero.foes = 0;
  for (const m of mons) if (!m.dead && m.foe) m.foe.foes++;
  for (const m of mons) { if (m.dead || m.fly) continue; const rt = m.route || B, p = pathAt(rt, m.s, _ap); m.x = p.x - p.tz * m.lat; m.z = p.z + p.tx * m.lat; m.y = p.y + .02 - (m.dying > 0 ? (1.9 - m.dying) * .15 : 0); m._tx = p.tx; m._tz = p.tz; m._x0 = m.x; m._z0 = m.z; }
  _uTick = (_uTick + 1) | 0; if (_uTick <= 0) { _uStamp.fill(0); _uTick = 1; }
  for (let i = 0; i < nu; i++) {
    const u = U[i]; if (u.dead) continue;
    const cx = Math.floor(u.x / U_CELL) & U_MASK, cz = Math.floor(u.z / U_CELL) & U_MASK, b = cx | (cz << 6);
    u._uNext = _uStamp[b] === _sTick ? -1 : -1;
    u._uNext = _uStamp[b] === _uTick ? _uHead[b] : -1;
    _uHead[b] = i; _uStamp[b] = _uTick;
  }
  for (let i = 0; i < nu; i++) {
    const a = U[i]; if (a.dead) continue;
    const cx0 = Math.floor(a.x / U_CELL), cz0 = Math.floor(a.z / U_CELL);
    for (let dzCell = -1; dzCell <= 1; dzCell++) {
      const row = ((cz0 + dzCell) & U_MASK) << 6;
      for (let dxCell = -1; dxCell <= 1; dxCell++) {
        const bk = ((cx0 + dxCell) & U_MASK) | row;
        if (_uStamp[bk] !== _uTick) continue;
        for (let j = _uHead[bk]; j >= 0; j = U[j]._uNext) {
          if (j <= i) continue;
          const b = U[j]; if (b.dead) continue;
          const dx = b.x - a.x, dz = b.z - a.z, rs = a.rad + b.rad, d2 = dx * dx + dz * dz;
          if (d2 >= rs * rs || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), ov = (rs - d) * .6, ma = a.isMan ? (a.target ? 9 : 4) : a.mass, mb = b.isMan ? (b.target ? 9 : 4) : b.mass, wa = mb / (ma + mb), wb = ma / (ma + mb);
          a.x -= dx / d * ov * wa; a.z -= dz / d * ov * wa; b.x += dx / d * ov * wb; b.z += dz / d * ov * wb;
        }
      }
    }
  }
  for (const m of mons) {
    if (m.dead || m.fly) continue;
    const rt = m.route || B, cv = rt.cave || B.cave;
    const dx = m.x - m._x0, dz = m.z - m._z0, maxLat = Math.max(0, maxLatBase - m.rad * .7);
    if (dx || dz) { m.s = Math.max(.3, m.s + clamp(dx * m._tx + dz * m._tz, -.12, .12)); m.lat = clamp(m.lat + (-dx * m._tz + dz * m._tx), -maxLat, maxLat); }
    const p = pathAt(rt, m.s, _ap); m.x = p.x - p.tz * m.lat; m.z = p.z + p.tx * m.lat;
    let yaw = Math.atan2(p.tx, p.tz); if (m.foe) yaw = Math.atan2(m.foe.x - m.x, m.foe.z - m.z);
    m.yaw = angDamp(m.yaw, yaw, m.def.boss ? 4 : 9, dt);
    m.prog = m.s / rt.L;
    if (!m.vis) {
      const emerge = cv.kind === 'fog' ? (B.playSdfAt(m.x, m.z) <= 1.6 || m.s > (cv.visS || 12)) : (m.s > cv.s + 1.7);
      if (emerge) { m.vis = true; UI.sawMonster(m.type); }
    }
    if (m.pop > 0) m.pop = Math.max(0, m.pop - dt * 3);
  }
}
function updateBat(m, dt) {
  const B = G.B, rt = m.route || B, cv = rt.cave || B.cave, gt = rt.gate || B.gate;
  const goal = gt.keep ? B.beacon : { x: gt.x, y: gt.y + 2.2, z: gt.z };
  const def = m.def, v = def.spd * m.spdMul * (1 - m.slowF);
  m.s = Math.min(rt.L, m.s + v * dt);
  const f = clamp(m.s / PATH_STEP, 0, rt.n - 1.001), i = Math.floor(f), u = f - i, dxp = rt.ax[i + 1] - rt.ax[i], dzp = rt.az[i + 1] - rt.az[i], dl = Math.hypot(dxp, dzp) || 1;
  const lat = m.side + Math.sin(G.t * (def.glow ? 2.6 : 1.7) + m.lseed * 3) * (def.glow ? .7 : .45), e = sat((m.s - (rt.L - 6)) / 6), e2 = e * e * (3 - 2 * e);
  const tx = lerp(lerp(rt.ax[i], rt.ax[i + 1], u) - dzp / dl * lat, goal.x, e2), tz = lerp(lerp(rt.az[i], rt.az[i + 1], u) + dxp / dl * lat, goal.z, e2);
  let vx = (tx - m.x) * 4, vz = (tz - m.z) * 4; const sp = Math.hypot(vx, vz), cap = v * 2.2 + .5; if (sp > cap) { vx *= cap / sp; vz *= cap / sp; }
  m.vx = damp(m.vx, vx, 8, dt); m.vz = damp(m.vz, vz, 8, dt); m.x += m.vx * dt; m.z += m.vz * dt;
  const ground = B.heightAt(m.x, m.z), k = sat((m.s - cv.s - 1.5) / 2.5);
  let top = Math.max(B.topAt(m.x, m.z), B.topAt(m.x + m.vx * .45, m.z + m.vz * .45));
  for (const t of G.towers) if (t.alive && dist2(t.x, t.z, m.x + m.vx * .3, m.z + m.vz * .3) < 3.2) top = Math.max(top, t.y + (t.mounts ? t.mounts.top : 2.5) + .4);
  let wantY = Math.max(ground + m.alt, lerp(ground + m.alt, top + (def.glow ? .45 : .7), k)) + (def.glow ? Math.sin(G.t * 2.3 + m.lseed * 5) * .3 : 0);
  wantY = lerp(wantY, goal.y - .2, e2 * e2);
  m.y = damp(m.y, wantY, wantY > m.y ? 5 : 2.2, dt); if (sp > .05) m.yaw = angDamp(m.yaw, Math.atan2(m.vx, m.vz), 8, dt); m.ph += dt * def.flap;
  m.prog = m.s / rt.L * .98;
  if (!m.vis && (B.playSdfAt(m.x, m.z) <= 2.2 || m.s > (cv.visS || cv.s + 1.7))) { m.vis = true; UI.sawMonster(m.type); }
  if (e >= 1 && (dist2(goal.x, goal.z, m.x, m.z) < .8 || (m.endT = (m.endT || 0) + dt) > 3)) leak(m);
}
function leak(m) {
  const B = G.B, gt = (m.route && m.route.gate) || B.gate, n = m.def.lives;
  G.lives = Math.max(0, G.lives - n); G.leaks++; G.waveLeaks++; G.leakTypes[m.type] = (G.leakTypes[m.type] || 0) + n;
  LT.beaconGutter = 1; UI.hurt = 1;
  if (m.fly) { fxSparks(m.x, m.y, m.z, 14, 5, 3, 1.4, .4); fxSmoke(m.x, m.y, m.z, 0, 1, 0, 1.2, .5, .8, .2, .2, .2, .6); }
  else { for (let i = 0; i < 6; i++) fxSmoke(m.x + rr(-.3, .3), m.y + rr(.2, 1), m.z + rr(-.3, .3), rr(-.4, .4), rr(.2, .8), rr(-.4, .4), rr(.6, 1.2), .5, .7, .05, .05, .07, .7, { drag: 2 }); }
  fxEmbers(B.beacon.x, B.beacon.y, B.beacon.z, 26, .5);
  if (!gt.keep) fxEmbers(gt.x, gt.y + 2.0, gt.z, 18, .4);
  sfx('leak', gt.x, gt.z, 1);
  if (typeof DIRECTOR !== 'undefined') DIRECTOR.emit('onLeak', m, gt);
  removeMonster(m);
}
