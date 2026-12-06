// Friendly casualties, hero respawn and out-of-combat regeneration.
// Retired actors are not indexed/targetable. The short, capped list only submits visible poses.
function drawFallenAllies(dt) {
  const list=G.fallen;
  for(let i=list.length-1;i>=0;i--){const f=list[i]; f.fallPhase+=dt/f.fallClip.seconds;
    if(f.fallPhase>1.08){swapRemove(list,i);continue;}
    if(inView(f.x,f.y+.6,f.z,2.5)) f.def.model(f,rigFallenHumanoid);
  }
}
function killFootman(f, dx, dz, source) {
  f.dead = true; f.alive = false; f.gone = true; if (f.flame) { fxEmbers(f.flame.x, f.flame.y, f.flame.z, 6, .1); removeFlame(f.flame); f.flame = null; }
  if (f.target && !f.target.dead) { if (f.tower) f.target.men = Math.max(0, f.target.men - 1); if (f.target.foe === f) f.target.foe = null; }
  if (f.isSummon && f.squad.members[f.slot] === f) { f.squad.members[f.slot] = null; f.squad.count--; }
  if (f.isHero) f.target = f.order = null;
  const clips=f.def.motion?.deaths;
  if(clips && !source?.def?.boss){
    if(inView(f.x,f.y+.6,f.z,2.5)){
      if(G.fallen.length>=24) G.fallen.shift();
      f.fallClip=clips[Math.floor(Math.random()*clips.length)]; f.fallPhase=0;
      f.mv=f.flash=f.flinch=f.draw=f.release=0; f.atk=-1; G.fallen.push(f);
    }
  } else shatter(f.def.model, f, [(dx || 0) * 1.6, .8, (dz || 0) * 1.6], { spread: .9, life: .8 });
  fxDust(f.x, f.y + .1, f.z, 3, .5, { a: .35 }); sfx('footmanDie', f.x, f.z, .8);
  if (f.isHero) {
    f.def.passive?.onOwnerDeath?.(f);
    if (G.retinue?.owner===f) collapseRetinue(f); // Owned members retire regardless of what summoned them.
    respawnStageHero(f);
  }
}
function hitAlly(f, dmg, dx, dz, source=null) {
  if (f.dead || f.riseLeft>0 || (f.isHero && f.respawnUntil > G.t)) return;
  if (G.retinue && source && (f.isHero || f.isSummon)) signalRetinue(G.retinue,source,f);
  f.hp -= dmg; f.flash = f.flinch = 1; f.combatAt = G.t;
  if (f.hp <= 0) killFootman(f, dx, dz, source);
}
const ALLY_REGEN_DELAY = 4, GUARD_REGEN_RATE = .08, HERO_REGEN_RATE = .16;
function updateAllyRegen(f, dt) {
  if (f.dead || f.hp >= f.maxHp || G.phase !== 'play') return;
  const target = f.target;
  if (f.foes > 0 || f.atk >= 0 || (target && !target.dead && target.hp > 0)) { f.combatAt = G.t; return; }
  const elapsed = G.t - f.combatAt - ALLY_REGEN_DELAY;
  if (elapsed > 0) f.hp = Math.min(f.maxHp, f.hp + f.maxHp * (f.isHero ? HERO_REGEN_RATE : GUARD_REGEN_RATE) * Math.min(dt, elapsed));
}
