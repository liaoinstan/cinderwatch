// One deployed hero. Re-evaluate friendly membership four times per simulation second;
// never scan the monster grid, change shared definitions, or allocate a status per tick.
function setAllyBaseStats(f, hp, dmg, fraction) {
  f.baseAllyHp = hp; f.baseAllyDmg = dmg;
  f.maxHp = hp * (f.aura?.health ?? 1);
  f.hp = f.maxHp * fraction;
  f.dmg = dmg * (f.aura?.damage ?? 1);
}
function pulseAllyAura(owner, cfg, clear=false) {
  if (!clear && owner.auraNext > G.t) return;
  owner.auraNext = G.t + .25;
  const r2 = cfg.radius * cfg.radius;
  for (const f of G.men) {
    if (f.dead || f.gone || f === owner) continue;
    const next = !clear && !f.leave && !(f.riseLeft > 0) && dist2(owner.x,owner.z,f.x,f.z) <= r2 ? cfg : null;
    if ((f.aura ?? null) === next) continue;
    const hp = f.aura ? f.baseAllyHp : f.maxHp, dmg = f.aura ? f.baseAllyDmg : f.dmg;
    const fraction = f.hp / f.maxHp;
    f.aura = next;
    setAllyBaseStats(f,hp,dmg,fraction);
  }
  // Tower crew do not own HP or locomotion; only the archer's shot and draw speed change.
  for (const t of G.towers) if (t.alive && t.archers?.length) for (const {e} of t.archers)
    e.aura = !clear && dist2(owner.x,owner.z,e.x,e.z) <= r2 ? cfg : null;
}
function drawAllyAura(f) {
  // Called only after the normal visibility test. One soft additive sprite, no light or emitter.
  const glow=f.aura?.glow; if (!glow) return;
  const k = f.scale ?? 1;
  FX.add.push(f.x,f.y+.65*k,f.z,1.7*k,2.05*k,0,0,glow[0],glow[1],glow[2],glow[3],2,0,0,0);
}
