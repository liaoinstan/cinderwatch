// Run-scoped progression. Kills/claims award once, never during animation or per HUD frame.
function partyLevelCost(level) {
  return level<20 ? 50*level*(level+3) : Math.round(32000*1.5**(level-20));
}
function grantPartyXp(amount) {
  const p=G.party;
  if (!p || !Number.isSafeInteger(amount) || amount<=0) return false;
  p.xp+=amount;
  if (p.xp<p.nextXp) return true;
  do {
    p.xp-=p.nextXp; p.level++; p.talentPoints++; p.nextXp=partyLevelCost(p.level);
  } while (p.xp>=p.nextXp);
  // One recompute / effect even when a single reward spans several levels.
  // Casualties still need the infirmary. No free cooldown resets or changes to garrisons.
  for (const entry of p.roster) {
    const f=entry.actor;
    if (entry.down || !f || f.dead || f.gone) continue;
    f.level=p.level;
    installAllyStats(f,equippedStats(entry));
    finishLevelRestore(f);
    const squad=ownedRetinue(f);
    if (squad?.owner===f) for (const follower of squad.members) if (follower && !follower.dead) {
      installRetinueLevel(follower,squad.cfg,p.level);
      finishLevelRestore(follower);
    }
  }
  return true;
}
function finishLevelRestore(f) {
  f.hitAt=-Infinity; f.slowF=f.slowT=0;
  if (f.riseLeft>0) return;
  // Existing, culled additive sprites; no dynamic light, emitter or per-unit update clock.
  fxTimed(4,f.x,f.y+.08,f.z,2.2,2.2,2.4,1.7,.35,.85,.8,{ground:true,grow:1.2});
  fxTimed(5,f.x,f.y+.85*f.scale,f.z,1.25,3.1,2.2,1.65,.55,.85,.85);
}
function partyAtBattle() {
  const h=G.hero;
  if (!G.party || !h || h.dead) return false;
  const district=G.B.district;
  return !(G.stage?.progression?.safeDistrict && district && polySdf(h.x,h.z,district.boundary)<=0);
}
function awardMonsterXp(m) {
  if (m.killXp && G.phase==='play' && partyAtBattle()) grantPartyXp(m.killXp);
  m.killXp=0;
}
// Content supplies a stable run-wide objective ID, independent of the current map/attempt.
function awardObjectiveXp(id,amount) {
  const p=G.party;
  if (!p || typeof id!=='string' || !id || p.claimed.has(id) || !grantPartyXp(amount)) return false;
  p.claimed.add(id); return true;
}
