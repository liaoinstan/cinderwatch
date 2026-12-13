// ============================================================================
// engine/combat/units.js — 纯净的单位运动、碰撞推挤、卫兵战斗与生命周期钩子分发核心
// （零硬编码怪物分支：所有分裂、召唤、虚化、自爆、重踏特性均通过 def._hooks 分发）
// ============================================================================

function spawnMonster(type, o = {}) {
  const B = G.B, def = MON[type]; if (!def) return null;
  const hpMul = o.hpMul || 1, bt = B.bio.tints;
  const rt = (o.route !== undefined && B.routes && B.routes[o.route]) ? B.routes[o.route] : (B.routes ? B.routes[0] : B);
  const cv = rt.cave || B.cave;
  const level=o.level ?? G.stage?.progression?.monsterLevel ?? (G.level+1);
  if (!Number.isSafeInteger(level) || level<1) throw Error('Invalid monster level: '+level);
  const base=statsAtLevel(def,level);
  const stats=hpMul===1 ? base : combatStats({maxHp:base.maxHp*hpMul,regenFlat:base.regenFlat*hpMul},base);
  const m = { stats, level, hpMul, killXp:o.rewardXp===false ? 0 : (def.baseKillXp ?? 0)*level,
    type, def, route: rt, rid: rt.id || 0,
    hp: stats.maxHp, maxHp: stats.maxHp, s: o.s === undefined ? cv.s + .1 + rnd() * .5 : o.s, lat: o.lat === undefined ? rr(-.85, .85) : o.lat,
    x: 0, y: 0, z: 0, yaw: 0, ph: rnd() * 6, mv: 1, vf: stats.moveSpeed, spdNow: stats.moveSpeed, spdMul: rr(.93, 1.07) * (o.spdMul || 1), spdK: 1, hopMul: 1, slowT: 0, slowF: 0,
    flash: 0, flinch: 0, atk: -1, cd: rr(.1, .5), foe: null, prog: 0, vis: false, dead: false, dying: 0, ks: 0, kl: 0, hop: rnd(), rad: def.rad * (o.radMul || 1), mass: def.mass,
    hitH: def.hitH, scale: def.scale * rr(.95, 1.05), fly: !!def.fly, torch: false, flame: null, tint: (bt && bt[type]) || def.tint || null, men: 0, struck: false, step: 0, alive: true, lI: 0, lx: 0, ly: 0, lz: 0, lseed: rnd() * 9, vx: 0, vz: 0, pop: o.pop || 0,
    haste: 0, hitAt: -Infinity, beat: rnd() * 6, eth: false, gT: rnd() * 4, cast: 0, rage: false,
  };
  const walks=def.motion?.walks;
  if (walks) m.walkClip=walks[Math.floor((m.ph/6)*walks.length)]; // existing uniform birth roll, no gameplay RNG consumed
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

function hitMonster(m, dmg, kind, dx, dz, tower, school="physical") {
  if (m.dead || m.hp <= 0) return false;
  const hooks=m.def._hooks.onHurt;
  if (hooks.length) {
    const hit={dmg,kind,school,dx,dz,tower,dodged:false};
    for (const fn of hooks) { fn(m,hit,CTX); if (hit.dodged) return false; }
    dmg=hit.dmg;
  }
  dmg=takeUnitDamage(m,dmg,school,G.t);
  if (dmg<=0) return false;
  m.flash = 1; m.flinch = m.def.boss ? Math.max(m.flinch, .25) : 1;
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
  if (m.dead || m.dying) return;
  awardMonsterXp(m);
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
  fxDust(m.x, m.y + .2, m.z, 26, 2.4, { speed: 4.5, life: 1.6 }); EFFECTS['explosion'].play(m, .9, 1); FX.shake = 1.2;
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
function pushHbar(x, y, z, f, boss, man, name, hero = false, cast = -1, member = false) {
  const i = G.hbars.length;
  let b = _hbarPool[i];
  if (!b) b = _hbarPool[i] = { x: 0, y: 0, z: 0, f: 0, boss: false, man: false, name: null, hero: false };
  b.x = x; b.y = y; b.z = z; b.f = f; b.boss = boss; b.man = man; b.name = name; b.hero = hero; b.cast = cast;
  b.member = member;
  G.hbars.push(b);
}

function monsterBarY(m) { return m.y + m.def.top * m.scale / m.def.scale + .22; }
function drawMonster(m, t, showHbar) {
  const M = drawFocusableModel(m, rigMonster), ey = EYES[m.type], c = m.def.eye, sc = m.scale, tw = .8 + .2 * Math.sin(t * 9 + m.lseed * 7);
  if (ey && c) {
    for (const sg of [-1, 1]) { _tv.set(sg * ey[0], ey[1], ey[2]).applyMatrix4(M); FX.add.push(_tv.x, _tv.y, _tv.z, ey[3] * sc * 1.5, ey[3] * sc * 1.5, 0, 0, c[0], c[1], c[2], tw, 0, 0, 0, 0); }
    _tv.set(0, ey[1], ey[2]).applyMatrix4(M); FX.add.push(_tv.x, _tv.y, _tv.z, ey[3] * sc * 9, ey[3] * sc * 9, 0, 0, c[0] * .3, c[1] * .3, c[2] * .3, .5 * tw, 2, 0, 0, 0);
  }
  for (const fn of m.def._hooks.onDraw) fn(m, t, tw, M, CTX);
  if (m.torch && m.flame) { const p = RIGOUT.torch; m.flame.x = p.x; m.flame.y = p.y; m.flame.z = p.z; m.lx = p.x; m.ly = p.y + .2; m.lz = p.z; }
  if (m.slowT > 0) EFFECTS['slow-static'].play(m);
  if (showHbar && m.vis) pushHbar(m.x, monsterBarY(m), m.z, sat(m.hp / m.maxHp), !!m.def.boss, false, m.def.boss ? I18N.mon(m.type).name : null);
}

function strike(a, b, dmg, byMan) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, big = !!(a.def && a.def.boss);
  const my = a.y + (byMan ? .85 : (a.hitH || .7) * (big ? .6 : 1)) + .1;
  const rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw), se = Math.sin(CAM.elev), ux = -se * Math.sin(CAM.yaw), uz = -se * Math.cos(CAM.yaw);
  const rot = Math.atan2(dx * ux + dz * uz, dx * rx + dz * rz);
  const blade = byMan || (a.def && a.def.blade) || big;
  if (blade) fxTimed(7, mx, my, mz, big ? 4.2 : 1.55, big ? 4.2 : 1.55, byMan ? 2.2 : 2.0, byMan ? 2.2 : 1.7, byMan ? 2.4 : 1.3, .9, .2, { rot });
  if (byMan) { const metal = !!b.def.metalBody || (b.def.death === 'bones' && rnd() < .4); fxSparks(b.x - dx / l * b.rad, my, b.z - dz / l * b.rad, metal ? 7 : 3, 3.6, 3, 2.3, 1.2, { size: .055, grav: 7 }); sfx(metal ? 'clash' : 'slash', mx, mz, .7, rnd()); hitMonster(b, dmg, 'sword', dx / l, dz / l, a.tower); if (a.tower) a.tower.recent += dmg * .5; }
  else {
    for (const fn of a.def._hooks.onAttack) fn(a, b, CTX);
    if (big) { fxDust(b.x, b.y + .1, b.z, 10, 1.4, { speed: 3 }); FX.shake = Math.min(1.2, FX.shake + .5); sfx('bossStep', b.x, b.z, 1, 1); fxTimed(4, b.x, b.y + .08, b.z, 4.5, 4.5, 1.2, .9, .6, .5, .35, { ground: true }); }
    const hitList = big ? G.men.filter(f => !f.dead && Math.hypot(f.x - b.x, f.z - b.z) < 1.5) : [b];
    const h = G.hero;
    if (big && h && !h.dead && dist2(h.x, h.z, b.x, b.z) < 1.5 ** 2 && heroContact(h, a, a.rad + h.rad + 1.7)) hitList.push(h);
    for (const f of hitList) {
      if (!f.torch && rnd() < .65) { fxSparks(f.x - dx / l * .2, my, f.z - dz / l * .2, 5, 3.2, 3, 2.3, 1.3, { size: .055, grav: 7 }); if (f === b) sfx('clash', mx, mz, .6, rnd()); } else if (f === b) sfx('slash', mx, mz, .55, rnd());
      hitAlly(f, dmg, dx / l, dz / l, a);
    }
  }
}
function drawFootman(f, showHbar) {
  const head = drawFocusableModel(f);
  if (f.eyeGlow && head) {
    const eye=f.def.eyePos;
    if(eye) for(let side=-1;side<=1;side+=2){
      _tv.set(side*eye[0],eye[1],eye[2]).applyMatrix4(head);
      FX.add.push(_tv.x,_tv.y,_tv.z,.115,.115,0,0,f.eyeGlow[0],f.eyeGlow[1],f.eyeGlow[2],1,0,0,0,0);
    }
  }
  if (f.torch && f.flame) { const p = RIGOUT.torch; f.flame.x = p.x; f.flame.y = p.y; f.flame.z = p.z; f.lx = p.x; f.ly = p.y + .2; f.lz = p.z; }
  if (showHbar && f.hp < f.maxHp) pushHbar(f.x, f.y + (f.partyRecord ? 1.84 : 1.55) * f.scale, f.z, sat(f.hp / f.maxHp), false, true, null, false, -1, !!f.partyRecord);
}
