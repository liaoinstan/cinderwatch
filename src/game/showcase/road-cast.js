// Private, bounded cast. Road distance and lane are sufficient for this shot;
// no wave director, general pathfinding, economy, input, or battle-state entities.
function createRoadCast(board, shot) {
  const route = board.routes[0], bridge = board.cross.s, point = {}, rng = makeRng(board.seed);
  const actors = [], arrows = [], debris = [], posts = shot.guardPosts;
  const roster = shot.monsters.roster, archer = board.showcaseArcher, tower = shot.tower;
  const range = makeRng(board.seed + 1).range;
  const deathOptions = { pool: debris, range, limit: 48, life: .32, spread: 1.3 };
  const ground = (x, z) => board.dRoadAt(x, z) < ROAD_HALF ? board.yRoadAt(x, z) : board.heightAt(x, z);
  const eyePosition = new THREE.Vector3();
  let enemyIndex = 0, towerTarget = null, towerCooldown = .45;
  if (archer) Object.assign(archer, { def:SOLDIER.bowman, ph: 0, mv: 0, atk: -1, draw: 0, pitch: 0, scale: SOLDIER.bowman.scale, tint: SOLDIER.bowman.tint });
  let enter = .4, leave = route.L - .4;
  let thinkIn = 0, enemyIn = 0;

  function place(a) {
    const p = pathAt(route, a.s, point);
    a.x = p.x - p.tz * a.lane; a.z = p.z + p.tx * a.lane; a.y = p.y + .02;
    return Math.atan2(p.tx, p.tz);
  }
  // Recompute only when the lens/viewport changes. Spawn/retire a little
  // beyond the visible road, rather than walking to an unseen gate or cave.
  function frameBounds() {
    let first = -1, last = -1;
    for (let i = 0; i < route.n; i++) {
      if (!inView(route.px[i], route.py[i] + .7, route.pz[i], 2)) continue;
      if (first < 0) first = i;
      last = i;
    }
    if (first >= 0) {
      enter = Math.max(.4, first * PATH_STEP - .9);
      leave = Math.min(route.L - .4, last * PATH_STEP + .9);
    }
  }
  function spawn(slot, initial = enter) {
    const post = posts[slot], role = post || roster[enemyIndex++ % roster.length];
    const def = post ? SOLDIER[role.unit] : MON[role.unit];
    const bow = def.attack === 'bow', lane = post ? post.lane : rng.range(-.9,.9);
    const home = post ? bridge + post.offset : 0;
    const a = { slot, def, bow, torch: !!role.torch, home, lane, file: lane, s: post ? home : initial,
      hp: def.stats.maxHp, flinch: 0, range: bow ? 5.6 : 1.03, speed: (role.moveSpeed ?? def.stats.moveSpeed) * rng.range(.85, 1),
      target: null, cool: rng(), swing: -1, visualContact: .53, aim: null, ph: rng() * TAU, mv: 0, atk: -1,
      scale: def.scale ?? def.scaleAtLevel?.(1) ?? 1, tint: def.tint };
    if (def.motion?.walks) a.walkClip=def.motion.walks[Math.floor(a.ph/TAU*def.motion.walks.length)];
    a.yaw = place(a) + (post ? PI : 0); actors.push(a);
  }
  // The garrison takes its posts once. Only the western column is replenished.
  for (let i = 0; i < posts.length; i++) spawn(i);
  for (let i = 0; i < Math.min(5, shot.monsters.limit); i++) spawn(-1, bridge + shot.monsters.leadOffset - 2.25*i);

  function detach(a) {
    if (towerTarget === a) towerTarget = null;
    for (const b of actors) {
      if (b.target === a) b.target = null;
      if (b.aim === a) b.aim = null;
    }
    for (let i = arrows.length - 1; i >= 0; i--) if (arrows[i].target === a) swapRemove(arrows, i);
  }
  function hit(a, damage, dx, dz) {
    // React through the existing model pose, independently of damage immunity or flash.
    a.flinch = Math.max(a.flinch, a.def.boss ? .25 : 1);
    if (a.slot >= 0) return; // Menu guards play the fight, but never take casualties.
    a.hp -= damage;
    if (a.hp > 0) return;
    if (inView(a.x, a.y + .7, a.z, 2)) {
      const length = Math.hypot(dx, dz) || 1;
      shatter(a.def.model, a, [dx / length, 1, dz / length], deathOptions);
    }
    a.target = a.aim = null;
    detach(a);
  }
  function fire(x, y, z, target, damage, flaming) {
    if (arrows.length >= 10) return;
    const distance = Math.hypot(target.x - x, target.z - z);
    arrows.push({ x, y, z, target, damage, flaming, t: 0, duration: clamp(distance / (flaming ? 12 : 9), .22, .75) });
  }
  function updateArcher(dt) {
    archer.release=Math.max(0,(archer.release||0)-dt/.22); towerCooldown -= dt;
    if (!towerTarget) {
      archer.draw = Math.max(0, archer.draw - dt * 5);
      towerCooldown = Math.max(.28, towerCooldown);
      return;
    }
    const dx = towerTarget.x - archer.x, dz = towerTarget.z - archer.z;
    const dy = towerTarget.y + towerTarget.def.hitH - archer.y - .9;
    archer.yaw = angDamp(archer.yaw, Math.atan2(dx, dz), 12, dt);
    archer.pitch = damp(archer.pitch, clamp(Math.atan2(dy, Math.hypot(dx, dz)) + .12, -.65, .45), 9, dt);
    archer.draw = 1 - clamp(towerCooldown / .32, 0, 1);
    if (towerCooldown <= 0) {
      fire(archer.x + Math.sin(archer.yaw) * .38, archer.y + .9, archer.z + Math.cos(archer.yaw) * .38,
        towerTarget, tower.damage, true);
      towerCooldown = tower.rate;
      archer.draw = 0; archer.release=1;
    }
  }
  function sendMonsters(dt) {
    if ((enemyIn -= dt) <= 0) {
      enemyIn = shot.monsters.interval * rng.range(.8, 1.25);
      let n = 0; for (const a of actors) if (a.slot < 0) n++;
      if (n < shot.monsters.limit) spawn(-1);
    }
  }
  function tick(dt) {
    sendMonsters(dt);
    if ((thinkIn -= dt) <= 0) {
      thinkIn = .2;
      if (archer) {
        let best = tower.range ** 2;
        towerTarget = null;
        for (const a of actors) if (a.slot < 0 && a.hp > 0) {
          const d = dist2(archer.x, archer.z, a.x, a.z);
          if (d < best) { best = d; towerTarget = a; }
        }
      }
      for (const a of actors) {
        let best = a.bow ? 6.3**2 : 3.4**2; a.target = null;
        if (a.hp <= 0) continue;
        for (const b of actors) if (b.hp > 0 && (a.slot < 0) !== (b.slot < 0)) {
          // Keep the guard line in the shot rather than chasing up the entire road.
          if (a.slot >= 0 && Math.abs(b.s - a.home) > a.range + 3) continue;
          const d = dist2(a.x, a.z, b.x, b.z);
          if (d < best) { best = d; a.target = b; }
        }
      }
    }
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i]; a.flinch = Math.max(0, a.flinch - dt * (a.slot >= 0 ? 4.5 : 4.2));
      if (a.hp <= 0) {
        swapRemove(actors, i);
        continue;
      }
      const b = a.target, guard = a.slot >= 0, inRange = b && dist2(a.x,a.z,b.x,b.z) <= a.range**2;
      let goal = guard ? a.home : leave, lane = a.file;
      if (b) { goal = inRange ? a.s : b.s; lane = inRange || a.bow ? a.lane : clamp(b.lane + .35*a.file, -.95, .95); }
      const delta = clamp(goal - a.s, -a.speed*dt, a.speed*dt);
      a.s += delta; a.lane += clamp(lane-a.lane, -dt, dt);
      const heading = place(a);
      a.yaw = angDamp(a.yaw, b ? Math.atan2(b.x-a.x,b.z-a.z) : heading + (delta < 0 || (!delta && guard) ? PI : 0), 9, dt);
      a.mv = damp(a.mv, Math.abs(delta) > dt*.1 ? 1 : 0, 8, dt); a.ph += dt*(1.1 + 5*a.mv);
      if (!guard && a.s >= leave - .001) { detach(a); swapRemove(actors,i); continue; }
      a.cool -= dt;
      if (inRange && a.cool <= 0) { a.cool = (a.bow ? 1.55 : a.def.atkT || 1.05) * rng.range(.92,1.12); a.swing = 0; a.aim = b; }
      if (a.swing >= 0) {
        a.swing += dt/.68;
        if (a.swing >= a.visualContact && a.aim) {
          const t = a.aim; a.aim = null;
          if (a.bow) fire(a.x, a.y + .97, a.z, t, a.def.stats.attackPower, false);
          else if (dist2(t.x, t.z, a.x, a.z) < (a.range + .28) ** 2) hit(t, a.def.stats.attackPower, t.x - a.x, t.z - a.z);
        }
        if (a.swing >= 1) a.swing = -1;
      }
      if(a.bow) a.release=a.swing>=a.visualContact?Math.max(0,1-(a.swing-a.visualContact)*.68/.22):0;
      a.atk = a.swing; a.draw = a.swing < 0 ? 0 : (a.swing < a.visualContact ? a.swing/a.visualContact : 0);
    }
    if (archer) updateArcher(dt);
    for (const p of arrows) p.t += dt;
    // Process one impact at a time since death can unlink other arrows.
    for (let i = 0; i < arrows.length;) {
      const p = arrows[i], target = p.target;
      if (p.t < p.duration) { i++; continue; }
      swapRemove(arrows, i);
      hit(target, p.damage, target.x - p.x, target.z - p.z);
      if (target.hp <= 0) i = 0;
    }
  }
  function drawActor(a) {
    const matrix = a.def.model(a), eye = a.def.eyePos, color = a.def.eye;
    if (a.torch) {
      // The humanoid rig just wrote the animated hand socket. Two batched sprites,
      // no per-actor light, emitter, shadow or lifetime to manage.
      const { x, y, z } = RIGOUT.torch;
      FX.add.push(x, y, z, .34, .55, 0, 1, 3.3, 3.3, 3.3, 1, 1, a.file, 0, 0);
      FX.add.push(x, y + .09, z, 1.1, 1.1, 0, 0, 1, .48, .15, .22, 2, 0, 0, 0);
    }
    if (!matrix || !eye || !color) return;
    const [x, y, z, radius] = eye, size = radius * a.scale * 1.8;
    for (let sign = -1; sign <= 1; sign += 2) {
      const p = eyePosition.set(x * sign, y, z).applyMatrix4(matrix);
      FX.add.push(p.x, p.y, p.z, size, size, 0, 0, color[0], color[1], color[2], .82, 0, 0, 0, 0);
    }
  }
  function draw(dt) {
    for (const a of actors) if (a.hp > 0 && inView(a.x, a.y + .7, a.z, 1.5)) drawActor(a);
    if (archer && inView(archer.x, archer.y + .7, archer.z)) SOLDIER.bowman.model(archer);
    for (const p of arrows) {
      const f = p.t / p.duration, target = p.target;
      const dx = target.x - p.x, dz = target.z - p.z, dy = target.y + target.def.hitH - p.y;
      const arc = p.flaming ? 3.2 : 1.4;
      const x = p.x + dx * f, y = p.y + dy * f + arc * f * (1 - f), z = p.z + dz * f;
      KIT.arrow.put(arrowMatrix(x, y, z, dx, dy + arc * (1 - 2 * f), dz));
      if (p.flaming) {
        const tail = Math.max(0, f - .18);
        FX.segs.push(x, y, z, .058, p.x + dx * tail, p.y + dy * tail + arc * tail * (1 - tail), p.z + dz * tail,
          0, 4.2, 1.6, .3, .95);
        FX.add.push(x, y, z, .42, .42, 0, 0, 4, 1.7, .35, .92, 0, 0, 0, 0);
      }
    }
    if (debris.length) updateDebris(dt, ground, null, inView, debris);
  }
  return { tick, draw, frameBounds };
}
