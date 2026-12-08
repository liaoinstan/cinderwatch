// ============================================================================
// game/rules/battle.js — 波次生成（动态读取 ROSTER）、AI 指挥官与关卡流程控制
// ============================================================================

Object.assign(G, {
  press: 1, bountyMul: 1, dmgMul: 1, waveKills: 0, waveLeaks: 0, leaks: 0, leakTypes: {}, slowmo: 0, bossDown: false,
  queue: [], waveT: 0, nextIn: 0, spawning: false, bossWave: false, bossAlive: false, k: 0, phaseT: 0, banner: null, started: false, timeScale: 1, trickle: 0, clearT: 0, paused: false, speed: 1, best: 0, testRun: false, seen: {},
});

const WAVE_CYCLE = 5, DEFAULT_STAGE_LIVES = 20;
function stageBattle() { return G.stage?.battle; }
function stageWaveLimit() { return stageBattle()?.waves ?? WAVE_CYCLE; }
function stageMonsterCountMul() { return stageBattle()?.monsterCountMul ?? 1; }
function cycleWave(k) { return (k - 1) % WAVE_CYCLE + 1; }
function waveNumber() {
  const k = G.phase === 'fogIn' || G.phase === 'fogBuild' ? 1 : Math.max(1, G.k);
  return stageBattle()?.test ? k : G.level * WAVE_CYCLE + k;
}

function waveMenu(k, level) {
  const w = level * WAVE_CYCLE + k, bio = G.B.bio, menu = [];
  for (const ty in ROSTER) {
    if (!MON[ty]) continue;
    const r = ROSTER[ty], mul = bio.mobs[ty] === undefined ? 1 : bio.mobs[ty], un = Math.min(r[4], bio.early[ty] || 99), wt = r[5] ? r[5] * mul : (bio.mobs[ty] || 0);
    if (w >= un && wt > 0) menu.push([ty, wt * (w === un && w > 1 ? 2.2 : 1)]);
  }
  return menu;
}
function bossType() {
  const all = Object.keys(MON).filter(k => MON[k].boss);
  if (stageBattle()?.randomBoss && all.length) return all[Math.floor(rnd() * all.length)];
  const b = (G.B.bio.boss || []).filter(k => MON[k]?.boss);
  if (!b.length) return all[0];
  return b[Math.floor(G.level / Math.max(1, BIOMES.length)) % b.length];
}
function fallbackMob() { return MON.skel ? 'skel' : Object.keys(ROSTER)[0]; }

function buildWave(k, level, boss) {
  const B = G.B, nR = B.routes ? B.routes.length : 1, rMul = nR > 1 ? 1.25 : 1;
  const q = [], lv = 1 + .25 * level, fb = fallbackMob(), countMul = stageMonsterCountMul();
  let budget = (34 + 25 * (k - 1)) * lv * G.press * (boss ? .7 : 1) * rMul, heavy = 0, air = budget * .42;
  const hpMul = (1 + .13 * (k - 1)) * (1 + .27 * level) * (.85 + .15 * G.press);
  const menu = waveMenu(stageBattle()?.test ? G.k : k, level), tot = menu.reduce((a, b) => a + b[1], 0);
  let t = .6, rTurn = Math.floor(rnd() * nR);
  if (boss) q.push({ t: 2.2, type: boss, hpMul: (1 + .4 * level) * Math.pow(G.press, .4), route: Math.floor(rnd() * nR) });
  while (budget > 0 && fb && ROSTER[fb]) {
    let r = rnd() * tot, type = fb; for (const [ty, w] of menu) { r -= w; if (r <= 0) { type = ty; break; } }
    let R = ROSTER[type];
    if (R[0] > budget + 5 || (R[0] >= 30 && heavy >= 1 + (level >> 1)) || (MON[type].fly && air <= 0)) { type = fb; R = ROSTER[fb]; }
    if (R[0] >= 30) heavy++;
    const n = Math.floor(rr(R[1], R[2] + .999)), gap = R[3], route = rTurn % nR; rTurn++;
    for (let i = 0; i < n && budget > 0; i++) {
      const span = gap * rr(.8, 1.25);
      // Repeat ordinary spawns within their existing intervals, not the boss or the budget.
      for (let j = 0; j < countMul; j++) q.push({ t: t + j * span / countMul, type, hpMul, route });
      t += span; budget -= R[0]; if (MON[type].fly) air -= R[0];
    }
    t += rr(1.1, 2.3) * (boss ? 1.5 : 1) / (nR > 1 ? 1.35 : 1);
  }
  q.sort((a, b) => a.t - b.t);
  return q;
}
// These are the inputs to boardSteps, not the already-incremented next-board counters.
let diagnosticBoard = null;
function noteBoardBuild(map) {
  diagnosticBoard = { map: map?.id || 'random', seed: G.boardSeed, index: G.boardIndex };
  CWDiag.checkpoint('board.begin', diagnosticBoard.map, G.boardSeed, G.boardIndex);
}
function startWave() {
  // Track actual progress separately from the repeating five-wave combat budget.
  const k = cycleWave(++G.k), boss = k === WAVE_CYCLE ? bossType() : null;
  CWDiag.mark('wave', G.level, G.k, waveNumber());
  G.queue = buildWave(k, G.level, boss);
  if (!G.testRun && !stageBattle()?.test && waveNumber() > G.best) { G.best = waveNumber(); try { localStorage.setItem('cinderwatch.best', '' + G.best); } catch (e) {} }
  G.waveT = 0; G.spawning = true; G.bossWave = !!boss; G.waveKills = 0; G.waveLeaks = 0; G.bossDown = false; G.trickle = 6; G.trickleN = 0;
  for (const cv of (G.B.caves || [G.B.cave])) sfx(G.bossWave ? 'hornBoss' : 'horn', cv.x, cv.z, 1.1);
  UI.banner(G.bossWave ? T('waveBoss', { n: waveNumber(), boss: I18N.mon(boss).name }) : T('wave', { n: waveNumber() }), G.bossWave ? 3.6 : 2.2, G.bossWave);
  DIRECTOR.emit('onWaveStart', waveNumber(), G.k);
}
function endWave() {
  const l = G.waveLeaks;
  if (l === 0) G.press *= 1.17; else if (l >= 6) G.press *= .8; else if (l >= 3) G.press *= .9;
  if (G.lives <= 6) G.press *= .9;
  G.press = clamp(G.press, .6, 2.2);
  G.gold += 24 + 9 * cycleWave(G.k) + 10 * G.level;
  DIRECTOR.emit('onWaveEnd', waveNumber(), G.k);
}
function updateWaves(dt) {
  if (G.phase !== 'play') return;
  if (G.lives <= 0) { setPhase('defeat'); return; }
  const B = G.B, last = G.k >= stageWaveLimit();
  if (G.spawning) {
    G.waveT += dt;
    while (G.queue.length && G.queue[0].t <= G.waveT) {
      if (G.mons.length > 180) break;
      const e = G.queue.shift();
      const m = spawnMonster(e.type, { hpMul: e.hpMul, route: e.route, level:e.level });
      if (m && m.def.boss) DIRECTOR.emit('onBossSpawn', m);
    }
    if (!G.queue.length) {
      G.bossAlive = G.mons.some(m => m.def.boss && !m.dead);
      if (G.bossWave && G.bossAlive) {
        G.trickle -= dt;
        if (G.trickle <= 0 && G.trickleN < 9) {
          const nR = B.routes ? B.routes.length : 1, rt = G.trickleN % nR;
          G.trickleN++; G.trickle = rr(3.2, 4.6);
          const tm = waveMenu(stageBattle()?.test ? G.k : WAVE_CYCLE, G.level).filter(e => ROSTER[e[0]][0] < 13);
          if (tm.length) {
            const ty = tm[Math.floor(rnd() * tm.length)][0], countMul = stageMonsterCountMul();
            const n = Math.max(1, Math.min(5, Math.round(8 / ROSTER[ty][0]))) * countMul, hpMul = (1 + .5) * (1 + .22 * G.level);
            for (let i = 0; i < n; i++) G.queue.push({ t: G.waveT + i * .4 / countMul, type: ty, hpMul, route: rt });
          }
        }
      } else { G.spawning = false; endWave(); G.nextIn = (last || G.bossWave) ? -1 : 6.5; G.clearT = 0; }
    }
  } else if (last) {
    G.clearT += dt;
    if (!G.mons.some(m => !m.dead) || (!stageBattle()?.test && G.clearT > 40)) setPhase('clear');
  } else if (G.bossWave) {
    G.clearT += dt;
    if (!G.mons.some(m => !m.dead) || G.clearT > 40) { G.bossWave = false; G.nextIn = 0; }
  } else {
    G.nextIn -= dt;
    if (G.nextIn <= 0) startWave();
  }
}
function canCallWaveEarly() { return G.phase === 'play' && !G.spawning && G.k < stageWaveLimit() && G.nextIn > .4; }
function callWaveEarly() { if (canCallWaveEarly()) { G.gold += Math.round(G.nextIn * 3); G.nextIn = .05; return true; } return false; }

function padCoverage(pad, range) {
  // Runtime pads and sampled roads are fixed after board finalization. A new board
  // creates new pads, so cached values cannot leak across maps (including mirrors).
  const byRange = pad.coverageByRange || (pad.coverageByRange = new Map());
  const cached = byRange.get(range);
  if (cached !== undefined) return cached; // Zero coverage is a valid hit.
  const B = G.B; let c = 0; const r2 = range * range;
  for (const seg of (B.roadSegs || [B])) {
    for (let i = 0; i < seg.n; i += 2) if (dist2(pad.x, pad.z, seg.px[i], seg.pz[i]) < r2) c += PATH_STEP * 2;
  }
  byRange.set(range, c);
  return c;
}
function buildTower(pad, kind, byPlayer) {
  const def = TOWER[kind]; if (!def || pad.tower || G.gold < def.cost[0] || G.phase !== 'play') return null;
  G.gold -= def.cost[0]; UI.goldShown = Math.min(UI.goldShown, G.gold);
  const t = new Tower(pad, kind, G.B.pads.indexOf(pad)); G.towers.push(t); if (byPlayer) CWDiag.mark('tower.build', kind, t.idx); UI.ping(pad.x, pad.y, pad.z, byPlayer); return t;
}
function upgradeTower(t, byPlayer) {
  if (!t || t.lvl >= 2 || t.state !== 'active' || G.phase !== 'play') return false; const c = t.def.cost[t.lvl + 1]; if (G.gold < c) return false;
  G.gold -= c; UI.goldShown = Math.min(UI.goldShown, G.gold); t.upgrade(); if (byPlayer) CWDiag.mark('tower.upgrade', t.kind, t.idx, t.lvl); UI.ping(t.x, t.y, t.z, byPlayer); return true;
}
function sellTower(t) {
  if (!t || !t.alive || G.phase !== 'play') return false; const refund = Math.round(t.spent * .6);
  CWDiag.mark('tower.sell', t.kind, t.idx); G.gold += refund; t.sell(); const i = G.towers.indexOf(t); if (i >= 0) G.towers.splice(i, 1); return true;
}

const AI = { think: .15, wait: 0, last: '' };
function aiThink(dt) {
  if (G.phase !== 'play' || UI.playerActive() || !TOWER_KINDS.length) return;
  AI.think -= dt; if (AI.think > 0) return; AI.think = .5;
  const B = G.B, towers = G.towers.filter(t => t.alive), empty = B.pads.filter(p => !p.tower), N = towers.length;
  const cnt = {}; for (const k of TOWER_KINDS) cnt[k] = 0; for (const t of towers) cnt[t.kind] = (cnt[t.kind] || 0) + 1;
  const lt = G.leakTypes; let air = 0, armor = 0, swarm = 0; for (const ty in lt) if (MON[ty]) { const c = MON[ty].cat; if (c === 'air') air += lt[ty]; else if (c === 'armor') armor += lt[ty]; else if (c === 'swarm') swarm += lt[ty]; }
  const gatePress = sat(G.leaks / 8);
  const opts = [];
  for (const kind of TOWER_KINDS) {
    const def = TOWER[kind], share = def.aiWeight || (1 / TOWER_KINDS.length);
    let need = share * (N + 1.6) - (cnt[kind] || 0) + .35;
    if (def.air) need += air * .16 + (N === 0 && def.ground ? .8 : 0);
    if (def.splash) need += armor * .08 + swarm * .06 + (N >= 2 && !cnt[kind] ? .5 : 0);
    if (def.isGuard) need += swarm * .04 + (N >= 1 && !cnt[kind] ? .9 : 0);
    if (need <= 0) continue;
    for (const pad of empty) {
      const cov = padCoverage(pad, def.range[0]) / (def.range[0] * 2);
      let sc = need * (.55 + cov * .5);
      const prt = pad.route || B, rel = pad.s / prt.L;
      if (N < 2) sc *= 1 - Math.abs(rel - .45) * .8;
      sc *= 1 + gatePress * (rel - .5) * .8;
      let syn = 0;
      for (const t of towers) { const d = Math.hypot(t.x - pad.x, t.z - pad.z); if (def.isGuard && !t.def.isGuard && d < t.range + 1.5) syn += .16; if (!def.isGuard && t.def.isGuard && d < def.range[0] + 1) syn += .2; if (t.kind === kind && d < 6) syn -= .12; }
      if (def.isGuard) { sc *= .8 + .5 * rel; for (const t of towers) if (t.def.isGuard && dist2(t.x, t.z, pad.x, pad.z) < 81) syn -= .5; }
      sc *= 1 + syn;
      opts.push({ sc, cost: def.cost[0], act: 'build', kind, pad });
    }
  }
  for (const t of towers) {
    if (t.state !== 'active' || t.lvl >= 2) continue;
    const c = t.def.cost[t.lvl + 1], use = sat(t.recent / 60);
    let sc = (.5 + use * .9 + (t.lvl === 0 ? .12 : 0)) * (N >= 4 ? 1.25 : .7) * (empty.length === 0 ? 1.6 : 1) * (110 / c);
    if (t.def.air) sc *= 1 + air * .06;
    opts.push({ sc, cost: c, act: 'up', t });
  }
  if (!opts.length) return;
  opts.sort((a, b) => b.sc - a.sc);
  let pick = opts[0];
  if (pick.cost > G.gold) {
    AI.wait += .5;
    const aff = opts.find(o => o.cost <= G.gold && o.sc > pick.sc * (AI.wait > 9 ? .45 : .8));
    if (!aff) return; pick = aff;
  }
  AI.wait = 0;
  if (pick.act === 'build') buildTower(pick.pad, pick.kind, false); else upgradeTower(pick.t, false);
  AI.think = N < 3 ? .12 : .8;
}

function setPhase(p) {
  if (p === 'crumble') p = 'fogOut';
  if (p === 'rise') p = 'fogBuild';
  G.phase = p; G.phaseT = 0;
  if (p === 'fogBuild') CWDiag.checkpoint('transition.dispose'); else CWDiag.mark('phase', p);
  if (p === 'clear') {
    const reward=G.stage?.progression?.firstClear;
    if (reward && partyAtBattle()) awardObjectiveXp(reward.id,reward.xp);
    G.advance = true; UI.banner(T('passHolds'), 3.2, false); UI.closeMenu(); DIRECTOR.emit('onVictory');
  }
  if (p === 'defeat') { UI.banner(T('beaconOut'), 4.2, true); UI.closeMenu(); sfx('beaconOut', G.B.beacon.x, G.B.beacon.z, 1.2); fxEmbers(G.B.beacon.x, G.B.beacon.y, G.B.beacon.z, 60, .8); for (let i = 0; i < 14; i++) fxSmoke(G.B.beacon.x + rr(-.4, .4), G.B.beacon.y + rr(0, 1), G.B.beacon.z + rr(-.4, .4), rr(-.3, .3), rr(.8, 2), rr(-.3, .3), rr(2, 4), 1, 2, .2, .2, .22, .6, { drag: .5, rise: .2 }); DIRECTOR.emit('onDefeat'); }
  if (p === 'fogOut') startFogOut();
  if (p === 'fogBuild') startFogBuild();
  if (p === 'fogIn') startFogIn();
}

function winStageForTest() {
  if (G.phase !== 'play') return;
  G.testRun = true; // Skipped waves must not raise the personal best for this run.
  G.paused = false;
  setPhase('clear');
}

function _clearBattleEntities() {
  for (const m of G.mons) if (!m.dead) removeMonster(m);
  for (const f of G.men) if (!f.dead) { f.dead = f.gone = true; f.alive = false; if (f.flame) removeFlame(f.flame); }
  G.hero = null; G.gateSupport = null; G.retinue = null; G.spellBolts.length = 0; UI.heroSelected = null;
  releasePartyBoard();
  PARTY_PANEL.sync();
  G.fallen.length = 0; G.mons.length = 0; G.men.length = 0; G.arrows.length = 0; G.shells.length = 0; G.stuck.length = 0;
  for (const t of G.towers) {
    t.em.alive = false; LT.emitters[t.idx] = null; removeFlame(t.flame); removeFlame(t.flame2); t.flame = t.flame2 = null; t.archers.length = 0; t.alive = false; t.state = 'gone';
    t.clearModel(false);
  }
  G.towers.length = 0;
}

// 浓雾合拢转场（fogOut 漫卷合拢 -> fogBuild 云海驻留分帧建图与渐进上传 -> fogIn 拨云见日）
function startFogOut() {
  UI.closeMenu();
  R.fogCover = Math.max(R.fogCover || 0, 0.01);
}
function startFogBuild() {
  UI.closeMenu();
  R.fogCover = 1.0;
  _clearBattleEntities();
  if (G.B) {
    if (G.B.flames) { for (const f of G.B.flames) removeFlame(f); G.B.flames.length = 0; }
    G.B.beaconFlame = null;
    clearDebris(); clearFX(); disposeBoard(G.B);
  }
  for (let i = 0; i < LT.emitters.length; i++) LT.emitters[i] = null;
  const { map: custom, stage } = battlefieldForLevel(G.level);
  G._nextStage = stage;
  noteBoardBuild(custom);
  G._buildTask = boardSteps(G.boardSeed++, G.boardIndex++, custom);
  G._warmQueue = null;
  G._warmIdx = 0;
  G._boardPrepared = false;
}
function startFogIn() {
  if (!G._boardPrepared) {
    _clearBattleEntities();
    if (G.B) { if (G.B.flames) { for (const f of G.B.flames) removeFlame(f); G.B.flames.length = 0; } clearDebris(); clearFX(); disposeBoard(G.B); }
    for (let i = 0; i < LT.emitters.length; i++) LT.emitters[i] = null;
    const { map: custom, stage } = battlefieldForLevel(G.level);
    noteBoardBuild(custom);
    const B = G.B = buildBoard(G.boardSeed++, G.boardIndex++, custom);
    bindBattleStage(stage);
    R.scene.add(B.group); activateBoard(B, false);
  }
  G._boardPrepared = false;
  const B = G.B, custom = B.custom;
  R.fogCover = 1.0;
  B.lit = false;
  const stageTitle = (custom && custom.name) ? (custom.name[I18N.lang] || custom.name.zh || custom.name.en || I18N.biome(B.bio)) : I18N.biome(B.bio);
  UI.banner(stageTitle, 3.6, false);
}
function activateBoard(B, lit) {
  lightBoard(B, lit);
  G.padCov = null;
}
function beginBattle(first) {
  const B = G.B, nR = B.routes ? B.routes.length : 1, fb = fallbackMob();
  G.maxLives = stageBattle()?.lives ?? DEFAULT_STAGE_LIVES;
  G.lives = G.maxLives; G.gold = G.stage?.startGold ?? (300 + 80 * G.level); G.bountyMul = 1 + .18 * G.level; G.dmgMul = 1.55 + .2 * G.level; G.press = lerp(G.press, 1, .5); UI.goldShown = G.gold; G.k = 0; G.leaks = 0; G.leakTypes = {}; G.spawning = false; G.bossWave = false; G.nextIn = first ? .9 : 1.6; G.queue = []; AI.think = .15; AI.wait = 0;
  const countMul = stageMonsterCountMul();
  const n = ((nR > 1 ? 6 : 4) + Math.min(3, G.level)) * countMul;
  if (fb) {
    for (let i = 0; i < n; i++) {
      const rIdx = i % nR, cv = B.routes ? B.routes[rIdx].cave : B.cave;
      const ty = (i === n - 1 && G.level > 0 && MON.knight) ? 'knight' : fb;
      spawnMonster(ty, { route: rIdx, s: cv.s + 2.2 + Math.floor(i / nR) * 1.25 / countMul, lat: rr(-.7, .7), hpMul: 1 + .22 * G.level });
    }
  }
  G.hero = spawnStageHero(B); UI.heroSelected = G.hero;
  setupPartyBoard();
  PARTY_PANEL.sync();
  resetGateSupport(stageBattle()?.gateSupport);
  G.phase = 'play'; G.phaseT = 0; CWDiag.mark('phase', 'play');
  DIRECTOR.emit('onStart', first);
}
function updatePhase(dt) {
  G.phaseT += dt; const B = G.B, t = G.phaseT;
  updateBiomeLook(dt);
  const inFogHide = G.phase === 'fogOut' || G.phase === 'fogBuild' || (G.phase === 'fogIn' && t < .75);
  LT.envK = damp(LT.envK, inFogHide ? 0 : 1, 2.2, dt); LT.beaconMul = damp(LT.beaconMul, B.bio.beacon || 1, 2, dt);
  const want = G.phase === 'defeat' || G.phase === 'fogBuild' ? 0 : (G.phase === 'fogIn' ? (t > .85 ? 1 : 0) : 1);
  LT.beaconOn = damp(LT.beaconOn, want, want ? 3.5 : 2.2, dt);
  LT.beaconLevel = damp(LT.beaconLevel, G.lives / G.maxLives, 3, dt);
  if (B.beaconFlame) { const f = B.beaconFlame, lv = LT.beaconLevel; f.on = LT.beaconOn; f.size = 2.35 * (.42 + .58 * lv) * (1 - .32 * LT.beaconGutter); f.embers = 1 + 2 * lv + 6 * LT.beaconGutter; }
  for (const f of B.flames) f.on = LT.beaconOn;
  if (G.phase === 'clear') { if (t > 2.4) setPhase('fogOut'); }
  else if (G.phase === 'defeat') {
    for (const tw of G.towers) { tw.em.on = damp(tw.em.on, 0, 1.5 + tw.idx * .15, dt); if (tw.flame) tw.flame.on = tw.em.on; if (tw.flame2) tw.flame2.on = tw.em.on; }
    if (t > 4.2) { G.level = 0; G.press = Math.max(.8, G.press * .85); G.run++; G.testRun = false; setPhase('fogOut'); }
  } else if (G.phase === 'fogOut') {
    const u = sat(t / 1.15);
    R.fogCover = easeInOut(u);
    if (t >= 1.18) { if (G.advance) { G.level++; G.advance = false; } setPhase('fogBuild'); }
  } else if (G.phase === 'fogBuild') {
    R.fogCover = 1.0;
    if (G._buildTask) {
      const t0 = performance.now();
      do {
        const r = G._buildTask.next();
        if (r.done) {
          const nb = G.B = r.value;
          G._buildTask = null; CWDiag.checkpoint('board.prewarm');
          bindBattleStage(G._nextStage);
          const meshes = [];
          for (const ch of nb.group.children) { if (ch.visible) { ch.visible = false; meshes.push(ch); } }
          R.scene.add(nb.group);
          activateBoard(nb, false);
          nb.lit = false;
          G._warmQueue = meshes;
          G._warmIdx = 0;
          G._warmBatch = Math.max(6, Math.ceil(meshes.length / 6));
          break;
        }
      } while ((performance.now() - t0) < 5.0);
    } else if (G._warmQueue) {
      const q = G._warmQueue;
      if (G._warmIdx < q.length) {
        const end = Math.min(q.length, G._warmIdx + G._warmBatch);
        for (let i = G._warmIdx; i < end; i++) q[i].visible = true;
        G._warmIdx = end;
        R.forceSceneRender = 1;
      } else {
        setBoardCasting(G.B, false);
        LT.shadowsAt = -1;
        R.forceSceneRender = 1;
        G._warmQueue = null;
        G._boardPrepared = true; CWDiag.mark('board.warm-ready');
        setPhase('fogIn');
      }
    } else setPhase('fogIn');
  } else if (G.phase === 'fogIn') {
    const u = sat((t - .12) / 1.45);
    R.fogCover = 1 - easeInOut(u);
    if (t >= .85 && !B.lit) {
      B.lit = true; sfx('ignite', B.beacon.x, B.beacon.z, 1.3, 1);
      lightFlash(B.beacon.x, B.beacon.y + 1, B.beacon.z, 0xffa050, 2600, .7, 60);
      fxEmbers(B.beacon.x, B.beacon.y, B.beacon.z, 50, .6); FX.shake = .35;
    }
    if (t >= 1.6) { R.fogCover = 0; beginBattle(false); }
  } else if (R.fogCover > 0) {
    R.fogCover = Math.max(0, R.fogCover - dt * 1.8);
  }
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
