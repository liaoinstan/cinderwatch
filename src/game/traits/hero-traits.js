// Definition-time adapters. Model previews can register these without a running battle.
// Only a composite pays dispatch cost, and only for the hooks it actually implements.
const HERO_TRAIT = {
  retinue(cfg) {
    if (!['soldier','monster'].includes(cfg.source) || !cfg.roster?.length ||
        !(Number.isInteger(cfg.cap) && cfg.cap>0 && Number.isInteger(cfg.batch) && cfg.batch>0 && cfg.leash>0 && cfg.cooldown>=0 &&
          (cfg.castTime ?? 0)>=0 && (cfg.riseTime ?? 0)>=0 && (cfg.hpMul ?? 1)>0) || (cfg.attack && !['melee','bow'].includes(cfg.attack))) throw Error('Invalid retinue configuration');
    return {hpMul:1, riseTime:0, castTime:0, ...cfg, kind:'retinue',
      nextSpell(h){const s=ownedRetinue(h); return !s || (s.readyAt<=G.t && s.count<this.cap && s.retryAt<=G.t && (s.cfg!==this || s.pool.length)) ? this : null;},
      fire(h){return raiseRetinue(h,this);}, status(){return retinueStatus(this);}};
  },
  allyAura(cfg) {
    const effect = cfg.effect !== undefined ? cfg.effect : (cfg.glow && 'rally-glow');
    return {...cfg, visual:effect ? EFFECTS[effect] : null, kind:'allyAura', tick(h){pulseAllyAura(h,this);}, onOwnerDeath(h){pulseAllyAura(h,this,true);}};
  },
  periodicWindow(cfg) {
    if (!cfg.clock || !(cfg.period>0 && cfg.duration>0 && cfg.duration<=cfg.period)) throw Error('Invalid periodic window');
    return {...cfg,kind:'window:'+cfg.clock,beforeAttack(h,dt){
      const t=(h[this.clock]=(h[this.clock] ?? 0)+dt)+1e-9;
      this.apply(h,t>=this.period && t%this.period<this.duration);
    }};
  },
  compose(...traits) {
    const parts=traits.flatMap(p=>p.parts ?? [p]);
    // Current rules support one owned retinue and one friendly aura source, not stacking.
    const seen=new Set();
    for(const p of parts) if(p.kind){if(seen.has(p.kind)) throw Error('Duplicate hero trait: '+p.kind); seen.add(p.kind);}
    if(parts.length===1) return parts[0];
    const result={parts};
    for(const key of ['beforeAttack','tick','onOwnerDeath']) {
      const hooks=parts.filter(p=>p[key]).map(p=>p[key].bind(p));
      if(hooks.length===1) result[key]=hooks[0];
      else if(hooks.length) result[key]=(h,dt)=>{for(const hook of hooks) hook(h,dt);};
    }
    const spells=parts.filter(p=>p.nextSpell);
    if(spells.length) result.nextSpell=h=>{for (const p of spells) {const s=p.nextSpell(h); if(s) return s;}};
    return result;
  },
};
