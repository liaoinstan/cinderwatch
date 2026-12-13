// Player orders, autonomous contact and lifecycle of the stage hero.
const HERO_CHASE = 3.25, HERO_SCAN = 3.0;
function activeHeroTraits(h) { return (h===G.hero ? h.def.captainTraits ?? h.def.captainPassive : null) ?? h.def.passive; }

// Simulation-space release point: no dependence on the last rendered pose or camera.
const _heroEmitter = {};
function heroSpellOrigin(h) {
  const [dx,dy,dz]=h.def.motion.socket, sn=Math.sin(h.yaw), cs=Math.cos(h.yaw), k=h.scale;
  _heroEmitter.x=h.x+k*(dx*cs+dz*sn); _heroEmitter.y=h.y+k*dy; _heroEmitter.z=h.z+k*(dz*cs-dx*sn);
  return _heroEmitter;
}

// Optional visual only: neither cancellation nor offscreen casts leave an emitter running.
function drawProjectileCharge(caster, dt) {
  const visual=EFFECTS[caster.casting.projectileEffect];
  visual?.charge?.(caster,dt,caster.castProgress,heroSpellOrigin(caster));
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
    return installAllyStats({ def, isHero: true, alive: true, gone: false, dead: false, x, z, y, yaw, holdX: x, holdZ: z,
      scale: def.scale, rad: def.rad, mass: def.mass,
      ph: 0, mv: 0, atk: -1, cd: 0, flash: 0, flinch: 0, foes: 0, hitAt: -Infinity, scan: 0, target: null, order: null, attackOrder: null },def.stats);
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
  if (G.party) bindPartyCaptain(hero,fallen);
  if (selected) UI.heroSelected = hero;
}
function cancelHeroAttack(h) {
  h.castCarry=0;
  if (h.casting || h.def.basicAttack?.kind==='spell') { resetUnitCast(h); return; }
  if (h.atk >= 0) {
    const ranged = h.def.basicAttack;
    const remaining = ranged?.continuousBow ? (1-h.atk)*h.def.atkT/((h.shotRate ?? 1)*h.stats.rangedSpeed) : ((1-h.atk)*h.def.atkT+.28)/h.stats.rangedSpeed;
    h.cd = Math.max(h.cd, ranged?.kind==='bow' && h.struck && h.weaponMode!=='melee' ? remaining : .18);
  }
  h.atk = -1; h.struck = false;
}
function disengageHero(h) {
  cancelHeroAttack(h); h.castReleasedAt=undefined;
  const ranged = h.def.basicAttack;
  if (ranged?.sidearm) { h.weaponMode = 'melee'; h.meleeGoal = null; h.threatScanAt = 0; }
  if (ranged?.sidearm || ranged?.continuousBow) h.draw = h.release = 0;
  h.target = null; h.scan = 0;
}
function setHeroMoveOrder(h, order) {
  const goal = order.path[order.path.length - 1];
  disengageHero(h); h.attackOrder = null;
  h.holdX = goal.x; h.holdZ = goal.z; h.order = order;
  return goal;
}
function heroMoveTo(x, z, maxWalk=Infinity) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return null;
  const diag=globalThis.CWDiag, start=diag ? performance.now() : 0;
  const path = planGroundOrder(G.B, h, x, z);
  if (!path) { diag?.mark('hero.move-denied',Math.round(x),Math.round(z),Math.round(performance.now()-start)); return null; }
  if(Number.isFinite(maxWalk)) {
    let a=h;
    for(const b of path){maxWalk-=Math.hypot(b.x-a.x,b.z-a.z);if(maxWalk<0)return null;a=b;}
  }
  const goal = setHeroMoveOrder(h, { path, at: 0 });
  diag?.mark('hero.move',Math.round(goal.x),Math.round(goal.z),path.length,Math.round(performance.now()-start),goal.x!==x || goal.z!==z);
  return { ...goal, y: groundFloor(G.B, goal.x, goal.z, h.rad), adjusted: goal.x !== x || goal.z !== z };
}
function heroWalk(h, x, z, dt) {
  const dx = x - h.x, dz = z - h.z, len = Math.hypot(dx, dz), step = Math.min(unitMoveSpeed(h) * dt, len);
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
    h.atk += dt * h.stats.meleeSpeed / h.def.atkT;
    if (h.atk >= .5 && !h.struck) { h.struck = true; if (heroContact(h, m, p.reach + .16)) strike(h, m, h.dmg, true); }
    if (h.atk >= 1) { h.atk = -1; h.cd = .28/h.stats.meleeSpeed; }
  } else if (h.cd <= 0 && dist2(h.x,h.z,m.x,m.z)<=p.reach*p.reach) { h.atk = 0; h.struck = false; }
  // Follow a receding target through the swing, not only between attacks.
  return heroWalk(h,p.x,p.z,dt);
}
function returnHeroToPost(h, dt) {
  if (dist2(h.x, h.z, h.holdX, h.holdZ) <= .05 ** 2) return 0;
  const moved = heroWalk(h, h.holdX, h.holdZ, dt);
  if (!moved && dt > 0) { h.holdX = h.x; h.holdZ = h.z; }
  return moved;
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
  const start=Math.max(0,h.atk), end=start+dt*(h.shotRate ?? 1)*h.stats.rangedSpeed/h.def.atkT;
  if (Math.floor(end+.5)>Math.floor(start+.5)) weapon.fire(h,m,weapon);
  h.atk=end%1; h.struck=h.atk>=.5;
  updateHeroBowPose(h,m,true);
}
// The same target rules apply to acquisition, validation and replacement. Use the
// existing spatial grid on loss once; an uninterrupted cast never scans for a better foe.
function rangedTargetAllowed(m,weapon) {
  return m && !m.dead && m.vis && m.hp>0 && !m.dying && (m.fly ? weapon.air : weapon.ground!==false);
}
function rangedTargetDistance(h,m,weapon) {
  return rangedTargetAllowed(m,weapon) ? dist2(h.x,h.z,m.x,m.z) : Infinity;
}
// Picking also returns friendly actors. Share weapon eligibility with combat, but
// never search for a path (or another target) just to show the attack cursor.
function canOrderHeroAttack(h, m) {
  if (!h || h.dead || !m || m.isMan || m.isHero || m.gone) return false;
  const weapon = h.def.basicAttack;
  return weapon && weapon.kind !== 'melee' ? rangedTargetAllowed(m,weapon) : heroSees(m);
}
function heroAttackEnemy(m) {
  const h = G.hero;
  if (G.phase !== 'play' || !canOrderHeroAttack(h,m)) return false;
  if (h.attackOrder?.target === m) return true;
  if (h.target !== m) disengageHero(h);
  h.order = null;
  h.attackOrder = { target: m };
  if (G.party) G.party.pending = null;
  return true;
}
function heroAttackPath(h, m, distance2, range) {
  if (range) {
    // Aim slightly inside firing range, not at a flyer's potentially unwalkable tile.
    const t = 1 - Math.max(0, range - .5) / Math.sqrt(distance2);
    const goal = { x: lerp(h.x,m.x,t), z: lerp(h.z,m.z,t) };
    if (groundRouteClear(G.B,h,goal,h.rad)) return [goal];
  }
  return planGroundOrder(G.B,h,m.x,m.z);
}
// The attack order survives individual walks. Only publish a combat target to
// the squad once the hero can engage; the ordinary weapon cycles own all damage.
function trackHeroAttack(h) {
  const a = h.attackOrder, m = a.target;
  const weapon = h.def.basicAttack, range = weapon?.kind === 'melee' ? 0 : weapon?.range;
  h.holdX = h.x; h.holdZ = h.z;
  if (!canOrderHeroAttack(h,m)) {
    const walk = h.order;
    h.attackOrder = h.order = null;
    // A kill en route leaves a move, not a new click. The final melee approach
    // walks without an order, so check reach as well as the navigation path.
    const reach = h.meleeGoal?.reach ?? (range || h.rad + m.rad + h.def.reach);
    if ((m.dead || m.dying || m.hp <= 0) && (walk || dist2(h.x,h.z,m.x,m.z) > reach * reach)) {
      // Keep a valid detour and its progress. A moving target or a ranged
      // firing position may leave the old endpoint short of the death site.
      const end = walk?.path[walk.path.length - 1];
      const path = end && dist2(end.x,end.z,m.x,m.z) <= .05 ** 2 ? null : planGroundOrder(G.B,h,m.x,m.z);
      if (path || walk) setHeroMoveOrder(h, path ? { path, at: 0 } : walk);
    }
    return; // Normal target loss also handles redirecting a spell in progress.
  }
  const d2 = dist2(h.x,h.z,m.x,m.z);
  const approach = !range && heroApproach(h,m);
  const stopRange = h.order ? a.stopRange ?? range : range;
  if (approach || (range && d2 <= stopRange * stopRange)) {
    h.order = null; h.target = m; a.stopRange = a.lastX = undefined;
    return approach;
  }
  if (h.target) {
    // On losing range, leave room for the enemy to move during the next wind-up.
    if (range) {
      const windup = weapon.kind === 'spell' ? weapon.castTime / h.stats.castSpeed : h.def.atkT * .5 / h.stats.rangedSpeed;
      a.stopRange = Math.max(range * .2, range - (m.spdNow ?? 0) * windup - .5);
    }
    disengageHero(h);
  }
  // Reuse the current detour until the target has moved appreciably. Distant
  // targets need much coarser updates than the final approach.
  const drift2 = a.lastX === undefined ? Infinity : dist2(a.lastX,a.lastZ,m.x,m.z);
  if (h.order && (G.t < a.repathAt || drift2 < Math.max(1, d2 * .04))) return;
  // If an adjusted destination still gives no contact, don't search it again.
  const path = drift2 >= .25**2 && heroAttackPath(h,m,d2,a.stopRange ?? range);
  if (!path) {
    h.attackOrder = h.order = null; UI.heroBlocked(); return;
  }
  a.lastX = m.x; a.lastZ = m.z; a.repathAt = G.t + .5;
  h.order = { path, at: 0 };
}
function nearestRangedTarget(h,weapon) {
  let target=null, best=weapon.range*weapon.range;
  forNearMons(h.x,h.z,weapon.range,q=>{
    const d=rangedTargetDistance(h,q,weapon);
    if(d<=best){best=d; target=q;}
  });
  return target;
}
function updateRangedHero(h, spell, dt) {
  let m=h.target;
  if (m && rangedTargetDistance(h,m,spell)>spell.range*spell.range) h.target=m=null;
  const redirect=!m && h.casting===spell;
  if (!m && spell.kind!=='spell' && h.atk>=0 && !h.struck) { h.atk=-1; h.cd=.18; }
  h.scan-=dt;
  const ready=h.cd<=0 && (!h.nextDrawAt || G.t>=h.nextDrawAt);
  if (redirect || ((!m || (spell.sidearm && ready && !h.attackOrder)) && h.atk<0 && h.scan<=0)) {
    h.scan=.18; h.target=m=nearestRangedTarget(h,spell);
  }
  if (!m && spell.kind==='spell') { if (redirect) resetUnitCast(h); h.castCarry=0; }
  if (m) h.yaw = angDamp(h.yaw, Math.atan2(m.x-h.x, m.z-h.z), 14, dt);
  if (spell.kind==='spell') {
    if (m && ready && dt>0) {
      const budget=Math.min(dt,-h.cd)+(h.castCarry || 0); h.castCarry=0;
      const over=advanceUnitCast(h,spell,m,budget);
      if (over>=0) {
        h.yaw=Math.atan2(m.x-h.x,m.z-h.z); // Even a last-tick replacement receives a correctly aimed discharge.
        spell.fire(h,m,spell);
        h.castReleasedAt=G.t;
        h.cd=Math.max(0,spell.cooldown-over);
        h.castCarry=Math.max(0,over-spell.cooldown);
      }
    }
    return;
  }
  if (spell.continuousBow) { advanceContinuousBow(h,spell,m,dt); return; }
  if (h.atk >= 0) {
    h.atk += dt * h.stats.rangedSpeed / h.def.atkT;
    if (!h.struck && m && h.atk >= .5) {
      h.struck = true;
      spell.fire(h, m, spell);
      // Measured release-to-release. Switching weapons or issuing orders cannot reload a fired arrow.
      if (spell.interval) h.nextDrawAt = G.t + (spell.interval - h.def.atkT*.5)/h.stats.rangedSpeed;
    }
    if (h.atk >= 1) { h.atk = -1; h.cd = .28/h.stats.rangedSpeed; }
  } else if (m && ready) {
    h.atk = 0; h.struck = false;
  }
}
function updateSidearmHero(h, weapon, dt) {
  const radius = weapon.sidearm.range, old = h.meleeGoal;
  const lost = old && (!heroSees(h.target) || Math.abs(h.y-h.target.y) > .72 || dist2(h.x,h.z,h.target.x,h.target.z) > radius*radius);
  // Keep a committed sword swing. Otherwise check the local grid periodically, and once
  // before releasing an arrow so a threat arriving between scans can interrupt the draw.
  const releasing = !old && h.atk >= 0 && !h.struck && h.atk + dt*h.stats.rangedSpeed/h.def.atkT >= .5;
  if (lost || ((!old || h.atk < 0) && (G.t >= (h.threatScanAt ?? 0) || releasing))) {
    h.threatScanAt = G.t + .12;
    let nearest = null, goal = null, best = radius*radius;
    const consider = q => {
      if (!heroSees(q) || Math.abs(h.y-q.y) > .72) return;
      const d = dist2(h.x,h.z,q.x,q.z);
      if (d > best) return;
      // No pursuit beyond the post's leash, but always defend a foe already within sword reach.
      const reach = h.rad + q.rad + h.def.reach;
      const p = d > reach*reach ? heroApproach(h,q) : heroContact(h,q,reach) ? {x:h.x,z:h.z,reach} : null;
      if (p) { nearest = q; best = d; goal = p; }
    };
    if (h.attackOrder) consider(h.attackOrder.target);
    else forNearMons(h.x, h.z, radius, consider);
    if (goal || old) {
      if (!old || nearest !== h.target) {
        cancelHeroAttack(h);
        // The bow keeps its release deadline while holstered. Only the weapon-switch
        // delay, not the slow bow recovery, should delay the first sword strike.
        if (!old && goal && weapon.interval) h.cd=Math.min(h.cd,.18);
      }
      h.target = h.attackOrder?.target ?? nearest; h.meleeGoal = goal; h.scan = 0;
    }
  }
  if (h.meleeGoal) {
    h.weaponMode = 'melee'; h.draw = h.release = 0;
    const p=h.meleeGoal;
    // Keep defending at contact even when a target crosses the post's leash.
    if(dist2(h.x,h.z,h.target.x,h.target.z)<=p.reach*p.reach){
      p.x=h.x;p.z=h.z;
    } else {
      const approach=heroApproach(h,h.target);
      if(!approach){cancelHeroAttack(h);h.meleeGoal=null;h.target=null;return 0;}
      p.x=approach.x;p.z=approach.z;
    }
    return advanceHeroMelee(h,h.target,p,dt);
  }
  updateRangedHero(h,weapon,dt);
  const bow = !!h.target || h.atk >= 0;
  h.weaponMode = bow ? 'bow' : 'melee';
  updateHeroBowPose(h,h.target,bow && h.atk >= 0);
  return bow ? 0 : returnHeroToPost(h,dt);
}
function updateHero(dt, allowPassive=true, h=G.hero, following=false) {
  if (!h || h.dead || G.paused || dt<=0 || G.phase !== 'play') return;
  if (!h.squad) tickUnitSlow(h,dt);
  h.flash = Math.max(0, h.flash - dt * 7); h.flinch = Math.max(0, h.flinch - dt * 4.5); h.cd -= dt;
  const passive = allowPassive ? activeHeroTraits(h) : null;
  passive?.beforeAttack?.(h,dt);
  if (following) {
    cancelHeroAttack(h); h.meleeGoal=null; h.draw=h.release=0;
    passive?.tick?.(h,dt);
    return;
  }
  const orderedApproach = h.attackOrder && trackHeroAttack(h);
  const alert=h===G.hero && G.party?.formation?.alert;
  if (alert && !h.target && !h.order && !G.party.formation.retreat && retinueEnemy(alert)) {
    if (h.def.basicAttack?.range ? rangedTargetDistance(h,alert,h.def.basicAttack)<=h.def.basicAttack.range**2 : heroApproach(h,alert)) h.target=alert;
  }
  // The current cast owns the slot. A ready passive may take the next slot before an auto attack.
  const utility=!h.order && passive && (h.casting && h.casting!==h.def.basicAttack ? h.casting :
    !h.casting && h.atk<0 ? passive.nextSpell?.(h) : null);
  let moved = 0;
  if (h.order) {
    const o = h.order, p = o.path[o.at];
    moved = heroWalk(h, p.x, p.z, dt);
    if (dist2(h.x, h.z, p.x, p.z) <= 1e-10) { if (++o.at >= o.path.length) h.order = null; }
    else if (!moved) {
      // The simulation caught a grazing edge between route samples. Preserve the actual
      // destination; try a different first step, at most twice for this player order.
      const d=Math.hypot(p.x-h.x,p.z-h.z), goal=o.path[o.path.length-1];
      const path=(o.repairs || 0)<2 && planGroundPath(G.B,h,goal.x,goal.z,{x:(p.x-h.x)/d,z:(p.z-h.z)/d});
      globalThis.CWDiag?.mark('hero.route-repair',(o.repairs || 0)+1,path?.length || 0);
      if(path){o.path=path;o.at=0;o.repairs=(o.repairs || 0)+1;}
      else {h.attackOrder=h.order=null;h.holdX=h.x;h.holdZ=h.z;UI.heroBlocked();}
    }
  } else if (utility) {
    h.castCarry=0;
    if (advanceUnitCast(h,utility,null,dt)>=0) {
      const result=utility.fire(h);
      if (result!==0 && result!==false) h.castReleasedAt=G.t;
    }
  } else if (h.def.basicAttack?.sidearm) {
    moved = updateSidearmHero(h, h.def.basicAttack, dt);
  } else if (h.def.basicAttack && h.def.basicAttack.kind !== 'melee') {
    updateRangedHero(h, h.def.basicAttack, dt);
  } else {
    let m = h.target, p = orderedApproach || (m && heroApproach(h, m));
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
