// A unit has a single cast slot. No timer, promise or allocation per cast/tick.
// The caller validates its target and commits effects/cooldown only on completion.
function resetUnitCast(u) {
  u.casting=null; u.castTarget=null; u.castProgress=0; u.atk=-1; u.struck=false;
}
function advanceUnitCast(u, spell, target, dt) {
  if (u.casting!==spell) { u.casting=spell; u.castProgress=0; }
  // The caller may supply a new valid recipient for this same cast, or explicitly cancel it.
  u.castTarget=target;
  const duration=spell.castTime/u.stats.castSpeed;
  const left=(1-u.castProgress)*duration;
  if (dt+1e-9<left) {
    u.castProgress+=dt/duration; u.atk=u.castProgress;
    return -1;
  }
  resetUnitCast(u);
  return Math.max(0,dt-left);
}
