function installAllyStats(f, base, fraction=1) {
  f.baseStats=base;
  const a=f.aura;
  f.stats=a ? combatStats({maxHp:base.maxHp*(a.health ?? 1), attackPower:base.attackPower*(a.damage ?? 1),
    moveSpeed:base.moveSpeed*(a.move ?? 1), meleeSpeed:base.meleeSpeed*(a.attackRate ?? 1), rangedSpeed:base.rangedSpeed*(a.attackRate ?? 1)},base) : base;
  f.maxHp=f.stats.maxHp; f.dmg=f.stats.attackPower; f.hp=f.maxHp*fraction;
  return f;
}
// Friendly casualties, hero respawn and damage handling.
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
  if ((f.isSummon || f.partyRecord) && f.squad?.members[f.slot] === f) { f.squad.members[f.slot] = null; f.squad.count--; }
  if (f.partyRecord) { f.partyRecord.down=true; f.partyRecord.summonReadyAt=f.ownedRetinue?.readyAt ?? 0; }
  if (f.isHero) { resetUnitCast(f); f.target = f.order = f.attackOrder = null; }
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
    activeHeroTraits(f)?.onOwnerDeath?.(f);
    if (f.ownedRetinue || G.retinue?.owner===f) collapseRetinue(f);
    if (f===G.hero) respawnStageHero(f);
  }
}
function alertAlliedSquad(f,m) {
  const s=f.isSummon || f.partyRecord && f.squad ? f.squad : f===G.hero ? G.party?.formation || G.retinue : null;
  if(s) signalRetinue(s,m,f);
}
function hitAlly(f, dmg, dx, dz, source=null,school="physical") {
  if (f.dead || f.riseLeft>0 || (f.isHero && f.respawnUntil > G.t)) return;
  if (source && (f.isHero || f.isSummon || f.partyRecord)) alertAlliedSquad(f,source);
  if (!takeUnitDamage(f,dmg,school,G.t)) return;
  f.flash = f.flinch = 1;
  if (f.hp <= 0) killFootman(f, dx, dz, source);
}
