// Data shared by every combat actor. Compile once per definition/level, not per tick.
// Instantaneous HP, cast progress, cooldowns and targeting do not belong here.
const STAT_DEFAULTS = Object.freeze({maxHp:0, attackPower:0, moveSpeed:0, meleeSpeed:1, rangedSpeed:1,
  castSpeed:1, physicalResist:0, magicResist:0, slowResist:0, regen:0, regenDelay:4});
function combatStats(values, base=STAT_DEFAULTS) {
  const s={...base,...values};
  for (const k in s) {
    const n=s[k];
    if (!Object.hasOwn(STAT_DEFAULTS,k) || !Number.isFinite(n) || n<0 ||
      ((k==='meleeSpeed' || k==='rangedSpeed' || k==='castSpeed') && n===0) || (k.endsWith('Resist') && n>1))
      throw Error('Invalid combat stat '+k+': '+n);
  }
  return Object.freeze(s);
}
function takeUnitDamage(u, amount, school, now) {
  const stats=u.stats, net=amount*(1-(school==='magic' ? stats.magicResist : stats.physicalResist));
  if (!(net>0)) return 0;
  u.hp-=net; u.hitAt=now;
  return net;
}
function regenerateUnit(u, dt, now) {
  if (u.hp<=0 || u.hp>=u.maxHp || !u.stats.regen) return;
  const elapsed=now-u.hitAt-u.stats.regenDelay;
  if (elapsed>0) u.hp=Math.min(u.maxHp,u.hp+u.maxHp*u.stats.regen*Math.min(dt,elapsed));
}

// Duration is independent of resistance. Only active slows need a timer update.
function applyUnitSlow(u, amount, duration) {
  const strength=Math.min(1,amount)*(1-u.stats.slowResist);
  if (strength<=0 || duration<=0) return;
  u.slowF=Math.max(u.slowF || 0,strength); u.slowT=Math.max(u.slowT || 0,duration);
}
function tickUnitSlow(u,dt) {
  if (u.slowT>0 && (u.slowT-=dt)<=0) u.slowF=0;
}
function unitMoveSpeed(u) { return u.stats.moveSpeed*(1-(u.slowF || 0)); }
