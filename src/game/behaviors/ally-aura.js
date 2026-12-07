// Each source re-evaluates nearby friendly membership four times per simulation second;
// never scan the monster grid, change shared definitions, or allocate a status per tick.
// Highest priority wins; equal priority keeps the first source in range.
function applyAuraSource(f,owner,cfg,crew=false) {
  let sources=f.auraSources;
  if(cfg) {
    if(sources?.get(owner)===cfg) return;
    (sources ??= f.auraSources=new Map()).set(owner,cfg);
  } else if(!sources?.delete(owner)) return;
  let active=null;
  for(const aura of sources.values()) if(!active || (aura.priority ?? 0)>(active.priority ?? 0)) active=aura;
  if(!sources.size) f.auraSources=null;
  if(f.aura===active) return;
  f.aura=active;
  if(!crew) installAllyStats(f,f.baseStats,f.hp/f.maxHp);
}
function pulseAllyAura(owner, cfg, clear=false) {
  if (!clear && owner.auraNext > G.t) return;
  owner.auraNext = G.t + .25;
  const r2 = cfg.radius * cfg.radius;
  const affect=f=>{
    if (!f || f.dead || f.gone || f === owner) return;
    const next = !clear && !f.leave && !(f.riseLeft > 0) && dist2(owner.x,owner.z,f.x,f.z) <= r2 ? cfg : null;
    applyAuraSource(f,owner,next);
  };
  for(const f of G.men) affect(f);
  affect(G.hero);
  // Tower crew do not own HP or locomotion; only the archer's shot and draw speed change.
  for (const t of G.towers) if (t.alive && t.archers?.length) for (const {e} of t.archers)
    applyAuraSource(e,owner,!clear && dist2(owner.x,owner.z,e.x,e.z) <= r2 ? cfg : null,true);
}
function drawAllyAura(f) {
  // Called only after the normal visibility test. One soft additive sprite, no light or emitter.
  const glow=f.aura?.glow; if (!glow) return;
  const k = f.scale ?? 1;
  FX.add.push(f.x,f.y+.65*k,f.z,1.7*k,2.05*k,0,0,glow[0],glow[1],glow[2],glow[3],2,0,0,0);
}
