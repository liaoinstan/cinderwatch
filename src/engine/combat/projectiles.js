// Common arrow, shell, and area-hit simulation.
// The legacy arrow is a lit fire arrow. A shooter may instead supply a shared ammo
// definition; snapshot it at release so a buff ending mid-flight cannot change the shot.
const PLAIN_ARROW = {school:"physical",flame:false,light:0,emberRate:0};
const DEFAULT_ARROW = {school:"magic",flame:true, light:22, emberRate:26, effect:'fire-arrow'};
function shootArrow(x, y, z, m, dmg, tower, ammo=DEFAULT_ARROW) {
  const dist = Math.hypot(m.x - x, m.z - z), T = clamp(dist / 14, .22, .62), q = aimPoint(m, T, _ap2);
  const effect = ammo.effect !== undefined ? ammo.effect : (ammo.flame && 'fire-arrow');
  const visual = effect ? EFFECTS[effect] : null;
  G.arrows.push({ x0: x, y0: y, z0: z, tx: q.x, ty: q.y, tz: q.z, t: 0, T, m, dmg, tower, ammo, visual, x, y, z, dx: 0, dy: 0, dz: 1, arc: .25 + dist * .07, alive: true, lI: ammo.light, lCol: visual?.lightColor, lx: x, ly: y, lz: z, lseed: rnd() * 9, ember: 0 });
}
function arrowMatrix(x, y, z, dx, dy, dz) { _tq.setFromUnitVectors(_tz, _tv.set(dx, dy, dz).normalize()); return _tm.compose(_tv.set(x, y, z), _tq, _ts.set(1, 1, 1)); }
// Homing single-target spell; no collision sweep, retarget, AoE, tower credit or light slot.
function shootSpiritBolt(x,y,z,target,damage,speed,visual = EFFECTS['soul-bolt']) {
  G.spellBolts.push({x,y,z,target,damage,speed,visual});
}
function updateSpiritBolts(dt) {
  const bolts=G.spellBolts;
  for(let i=bolts.length-1;i>=0;i--){
    const b=bolts[i],m=b.target;
    if(m.dead || m.hp<=0 || m.dying){swapRemove(bolts,i); continue;}
    const dx=m.x-b.x,dy=m.y+m.hitH-b.y,dz=m.z-b.z,dist=Math.hypot(dx,dy,dz),step=b.speed*dt;
    const k=dist ? Math.min(1,step/dist) : 1;
    b.x+=dx*k; b.y+=dy*k; b.z+=dz*k;
    if(inView(b.x,b.y,b.z,2)){
      b.visual?.flight(b,dt,dx,dy,dz,dist);
    }
    if(k===1){swapRemove(bolts,i); b.visual?.play(b); hitMonster(m,b.damage,'magic',0,0,null,'magic');}
  }
}
function updateProjectiles(dt) {
  if(G.spellBolts.length) updateSpiritBolts(dt);
  const A = G.arrows, B = G.B;
  for (let i = A.length - 1; i >= 0; i--) {
    const a = A[i]; a.t += dt; const u = Math.min(1, a.t / a.T), m = a.m;
    if (m && !m.dead && m.hp > 0) { const q = aimPoint(m, Math.max(0, a.T - a.t), _ap2), k = Math.min(1, dt * 9); a.tx = lerp(a.tx, q.x, k); a.ty = lerp(a.ty, q.y, k); a.tz = lerp(a.tz, q.z, k); }
    const px = a.x, py = a.y, pz = a.z;
    a.x = lerp(a.x0, a.tx, u); a.z = lerp(a.z0, a.tz, u); a.y = lerp(a.y0, a.ty, u) + a.arc * 4 * u * (1 - u);
    const dx = a.x - px, dy = a.y - py, dz = a.z - pz, l = Math.hypot(dx, dy, dz) || 1; a.dx = dx / l; a.dy = dy / l; a.dz = dz / l;
    a.lx = a.x; a.ly = a.y; a.lz = a.z;
    if (inView(a.x, a.y, a.z, 5.0)) {
      (a.ammo.flame ? KIT.arrow : KIT.fieldArrow).put(arrowMatrix(a.x, a.y, a.z, a.dx, a.dy, a.dz), 0, null);
      a.visual?.flight(a,dt);
    }
    if (u >= 1) {
      a.alive = false; swapRemove(A, i);
      if (m && !m.dead && m.hp > 0 && dist2(a.tx, a.tz, m.x, m.z) < 1.0) {
        a.visual?.play(a);
        sfx('arrowHit', a.x, a.z, .55, rnd()); hitMonster(m, a.dmg, 'arrow', a.dx, a.dz, a.tower, a.ammo.school);
      } else if (!m || !m.fly) {
        const gy = B.heightAt(a.x, a.z);
        G.stuck.push({ x: a.x, y: gy + .12, z: a.z, dx: a.dx, dy: Math.min(-.5, a.dy), dz: a.dz, flame:a.ammo.flame, visual:a.visual, life: 3.2 });
        a.visual?.miss?.(a,gy);
      }
    }
  }
  const St = G.stuck;
  for (let i = St.length - 1; i >= 0; i--) {
    const s = St[i]; s.life -= dt; if (s.life <= 0) { swapRemove(St, i); continue; }
    if (!inView(s.x, s.y, s.z, 4.0)) continue;
    (s.flame ? KIT.arrow : KIT.fieldArrow).put(arrowMatrix(s.x, s.y - Math.max(0, .5 - s.life) * .5, s.z, s.dx, s.dy, s.dz), 0, null);
    s.visual?.rest?.(s,dt);
  }
  const Sh = G.shells;
  for (let i = Sh.length - 1; i >= 0; i--) {
    const s = Sh[i]; s.t += dt; const u = Math.min(1, s.t / s.T);
    s.x = lerp(s.x0, s.tx, u); s.z = lerp(s.z0, s.tz, u); s.y = lerp(s.y0, s.ty, u) + s.arc * 4 * u * (1 - u);
    if (inView(s.x, s.y, s.z, 5.0)) {
      _tm.compose(_tv.set(s.x, s.y, s.z), _tq.setFromAxisAngle(_tz, s.t * 9), _ts.set(1, 1, 1)); KIT.shell.put(_tm, 0, null);
      s.visual?.flight(s,dt);
    }
    if (u >= 1) { swapRemove(Sh, i); explodeAt(s); }
  }
}
function explodeAt(shell) {
  const {tx:x, ty:y, tz:z, dmg, splash, tower, visual} = shell;
  const sc = splash / 1.7;
  visual?.play(shell);
  sfx('explode', x, z, 1, clamp(sc - .6, 0, 1));
  const hitBuf = [];
  forNearMons(x, z, splash + 1.2, m => {
    if (m.dead || m.hp <= 0 || m.fly || !m.vis) return;
    const d = Math.hypot(m.x - x, m.z - z); if (d <= splash + m.rad) hitBuf.push([m, d]);
  });
  for (const [m, d] of hitBuf) {
    const k = lerp(1, .45, sat(d / splash)), l = d || 1;
    hitMonster(m, dmg * k, 'blast', (m.x - x) / l, (m.z - z) / l, tower);
  }
  visual?.aftermath?.(shell);
}
