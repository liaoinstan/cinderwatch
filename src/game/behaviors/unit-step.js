// Shared wind-up and impact. Pursuit targets become foes only in real melee contact.
function updateMonsterAttack(m,dt) {
  const def=m.def;
  dt *= m.stats.meleeSpeed;
  m.cd -= dt;
  if (m.atk >= 0) {
    m.atk += dt / def.atkT * 1.7;
    if (m.atk >= .5 && !m.struck) { m.struck = true; const f = m.foe; if (f && !f.dead && Math.hypot(f.x - m.x, f.z - m.z) < m.rad + f.rad + (def.boss ? 1.4 : .8)) strike(m, f, m.stats.attackPower * G.dmgMul, false); }
    if (m.atk >= 1) { m.atk = -1; m.cd = def.atkT * rr(.35, .5); }
  } else if (m.foe && m.cd <= 0) { m.atk = 0; m.struck = false; if (def.boss) sfx('roar', m.x, m.z, .5, .7); }
}

// Simulation order for road march, interception, hero and support contacts.
function updateUnits(dt) {
  R.stepDt = dt;
  const B = G.B, mons = G.mons, men = G.men, maxLatBase = ROAD_HALF + .04;
  const formation=G.party?.formation;
  if (formation?.count && G.phase==='play') {
    updateRetinueAnchor(formation,dt);
    for(const member of formation.members) if(member?.ownedRetinue?.count) updateRetinueAnchor(member.ownedRetinue,dt);
  }
  if (G.retinue && G.phase==='play') updateRetinueAnchor(G.retinue,dt);
  for (let i = men.length - 1; i >= 0; i--) { const f = men[i]; if (f.gone) { swapRemove(men, i); continue; } tickUnitSlow(f,dt); if (f.isSummon || f.partyRecord) summonThink(f, dt); else if (f.isSupport) supportThink(f, dt); else footmanThink(f, dt); if (f.gone) swapRemove(men, i); }
  if (G.phase==='play' && mons.length) {
    pursuitBudget = Math.min(PURSUIT_BURST, pursuitBudget + PURSUIT_PROBES_PER_SECOND * dt);
    if (G.hero) offerRoadPursuit(G.hero);
    for (const f of men) offerRoadPursuit(f);
  }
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
  for (const m of mons) { m.haste = 0; m.spdK = 1; m.hopMul = 1; if (!m.dead && !m.fly && !m.eth && !m.pursuit) addS(m); }
  for (const f of men) if (!f.dead && f.onRoad && !f.isSummon && !f.partyRecord) addS(f); // Free-ground followers must not be pushed off a validated path.
  const nu = U.length;
  const useGuardIndex = men.length >= 16 && mons.length >= 16;
  let maxGuardRadius = null; // Build lazily, after guards move and only if a monster needs it.
  for (const m of mons) {
    if (m.dead) continue;
    if ((m.stats.regenFlat || m.stats.regen) && G.phase==='play') regenerateUnit(m,dt,G.t);
    m.flash = Math.max(0, m.flash - dt * 7); m.flinch = Math.max(0, m.flinch - dt * 4.2);
    tickUnitSlow(m,dt);
    if (m.fly) { for (const fn of m.def._hooks.onTick) fn(m, dt, CTX); if (!m.dead) updateBat(m, dt); continue; }
    const rt = m.route || B, rL = rt.L, rOff = (m.rid || 0) << 9;
    const def = m.def, maxLat = Math.max(0, maxLatBase - m.rad * .7);
    if (m.dying > 0) {
      m.dying -= dt; m.flinch = .5 + .5 * Math.sin(m.dying * 22); m.mv = 0; m.atk = -1; m.y -= dt * .12;
      if (rnd() < dt * 14) fxDust(m.x + rr(-.8, .8), m.y + rr(.4, 2.6), m.z + rr(-.8, .8), 1, .7, { a: .4 });
      if (m.dying <= 0) finishBoss(m); continue;
    }
    const foe = m.foe;
    if (m.pursuit) m.foe=pursuitContact(m,m.pursuit) ? m.pursuit.target : null;
    else if (foe && (foe.dead || foe.gone ||
      (foe.isHero && !monsterCanEngageHero(m, foe, m.rad + foe.rad + (def.boss ? 1.07 : .52))) ||
      (foe.squad && foe.rejoining) ||
      ((foe.isSupport || foe.isSummon) && (m.eth || !alliedGroundContact(foe, m, m.rad + foe.rad + (def.boss ? 1.4 : .8)))))) m.foe = null;
    if (m.cast > 0) m.cast = Math.max(0, m.cast - dt * 1.1);
    for (const fn of def._hooks.onTick) { fn(m, dt, CTX); if (m.dead) break; }
    if (m.dead) continue;
    const want = m.stats.moveSpeed * m.spdMul * (1 - m.slowF) * (1 + m.haste) * m.spdK;
    if (m.pursuit) {
      updateRoadPursuit(m,m.pursuit,want,dt);
      updateMonsterAttack(m,dt);
      continue;
    }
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
          if ((f.isSummon || f.partyRecord) && (Math.abs(m.y-f.y)>.9 || !groundLineClear(B,m.x,m.z,f.x,f.z,0,m.y))) continue;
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
    updateMonsterAttack(m,dt);
    if (def.boss && v > .05) { const st = Math.floor(m.ph / PI); if (st !== m.step) { m.step = st; const p = pathAt(rt, m.s, _ap), sd = (st & 1) ? 1 : -1; const fxp = m.x - p.tz * sd * .5, fzp = m.z + p.tx * sd * .5; fxDust(fxp, m.y + .05, fzp, 7, 1.0, { speed: 2.2 }); FX.shake = Math.min(1.1, FX.shake + .4); sfx('bossStep', m.x, m.z, 1, .6); FX.decals.add(B.heightAt, fxp, fzp, .55, .02, .017, .015, .5, 9); } }
    if (m.s >= rL - .35) { leak(m); continue; }
  }
  // Positions may change in the separation pass below. Retain storage, not units.
  for (const bucket of usedGuardBuckets) bucket.length = 0;
  usedGuardBuckets.length = 0;
  for (const f of men) f.foes = 0;
  if (G.hero) G.hero.foes = 0;
  for (const m of mons) if (!m.dead && m.foe) {
    if(!m.foe.foes && (m.foe.isHero || m.foe.isSummon || m.foe.partyRecord)) alertAlliedSquad(m.foe,m);
    m.foe.foes++;
  }
  for (const m of mons) { if (m.dead || m.fly || m.pursuit) continue; const rt = m.route || B, p = pathAt(rt, m.s, _ap); m.x = p.x - p.tz * m.lat; m.z = p.z + p.tx * m.lat; m.y = p.y + .02 - (m.dying > 0 ? (1.9 - m.dying) * .15 : 0); m._tx = p.tx; m._tz = p.tz; m._x0 = m.x; m._z0 = m.z; }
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
    if (m.dead || m.fly || m.pursuit) continue;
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
  const def = m.def, v = m.stats.moveSpeed * m.spdMul * (1 - m.slowF);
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
