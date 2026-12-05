// Friendly casualties, hero respawn and out-of-combat regeneration.
function killFootman(f, dx, dz) {
  f.dead = true; f.alive = false; f.gone = true; if (f.flame) { fxEmbers(f.flame.x, f.flame.y, f.flame.z, 6, .1); removeFlame(f.flame); f.flame = null; }
  if (f.target && !f.target.dead) { if (f.tower) f.target.men = Math.max(0, f.target.men - 1); if (f.target.foe === f) f.target.foe = null; }
  if (f.isHero) f.target = f.order = null;
  shatter(f.def.model, f, [(dx || 0) * 1.6, .8, (dz || 0) * 1.6], { spread: .9, life: .8 });
  fxDust(f.x, f.y + .1, f.z, 3, .5, { a: .35 }); sfx('footmanDie', f.x, f.z, .8);
  if (f.isHero) respawnStageHero(f);
}
function hitAlly(f, dmg, dx, dz) {
  if (f.dead || (f.isHero && f.respawnUntil > G.t)) return;
  f.hp -= dmg; f.flash = f.flinch = 1; f.combatAt = G.t;
  if (f.hp <= 0) killFootman(f, dx, dz);
}
const ALLY_REGEN_DELAY = 4, GUARD_REGEN_RATE = .08, HERO_REGEN_RATE = .16;
function updateAllyRegen(f, dt) {
  if (f.dead || f.hp >= f.maxHp || G.phase !== 'play') return;
  const target = f.target;
  if (f.foes > 0 || f.atk >= 0 || (target && !target.dead && target.hp > 0)) { f.combatAt = G.t; return; }
  const elapsed = G.t - f.combatAt - ALLY_REGEN_DELAY;
  if (elapsed > 0) f.hp = Math.min(f.maxHp, f.hp + f.maxHp * (f.isHero ? HERO_REGEN_RATE : GUARD_REGEN_RATE) * Math.min(dt, elapsed));
}
