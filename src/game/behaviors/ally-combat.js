// Shared targeting/contact predicates and bow cycle; callers own formations and destinations.
const ALLY_BOW_RANGE = 7.5;
function alliedWeaponTarget(m) {
  return m && !m.dead && m.hp > 0 && !m.dying && !m.eth && m.vis;
}
function alliedGroundContact(f, m, reach) {
  return Math.abs(f.y - m.y) <= .9 && dist2(f.x, f.z, m.x, m.z) <= reach * reach;
}
function advanceAllyBow(f, m, fighting, distance, dt, attackDt) {
  f.release=Math.max(0,(f.release||0)-dt/.22);
  f.draw = fighting && f.cd < .34 ? Math.min(1, f.draw + attackDt * 3.8) : Math.max(0, f.draw - dt * 5);
  const pitch = fighting ? clamp(Math.atan2(m.y + m.hitH - (f.y + 1), distance) * .7 + .2, -.5, .6) : 0;
  f.pitch = damp(f.pitch, pitch, 10, dt);
  if (fighting && f.cd <= 0 && f.draw >= .95) {
    f.cd = rr(1, 1.3); f.draw = 0; f.release=1;
    shootArrow(f.x + Math.sin(f.yaw) * .3, f.y + 1, f.z + Math.cos(f.yaw) * .3, m, f.dmg, null);
    sfx('bow', f.x, f.z, .55, rnd());
  }
}
