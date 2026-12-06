// Only sampled by the shell recorder, never from a combat/render loop. Read existing
// counters and references; do not traverse actors, query a driver, or serialize a path.
function battleDiagnosticState(){
  const h=G.hero, o=h?.order, squad=G.retinue, info=R.renderer?.info;
  return { entry:directBattle?'direct':'menu', manual:!!HASH.manual, scene:menuShowcase?'showcase':G.B?'battle':'startup',
    level:G.level, phase:G.phase, map:G.B?.custom?.id || (G.B?'random':null), biome:G.B?.bio?.key,
    board:diagnosticBoard, wave:G.k, hero:h?.def?.id || G.heroId, speed:G.speed, paused:!!G.paused,
    simSecond:Math.floor(G.t), monsters:G.mons.length, allies:G.men.length, towers:G.towers.length,
    resolution:[R.iw,R.ih], quality:R.quality, compatibilityLights:!!LT.compatibility, maxFrameMs, framesOver100ms:slowFrames,
    actor:h ? {x:Math.round(h.x*10)/10,z:Math.round(h.z*10)/10,goal:o?[Math.round(h.holdX),Math.round(h.holdZ)]:null,
      waypointsLeft:o?o.path.length-o.at:0,repairs:o?.repairs || 0,cast:h.casting ? h.casting===h.def.basicAttack?'basic':'utility' : null} : null,
    retinue:squad ? {count:squad.count,forming:squad.rising,moving:squad.moving,retreat:squad.retreat} : null,
    projectiles:G.arrows.length+G.shells.length+G.spellBolts.length, particles:FX.parts.length+FX.smokes.length,
    drawn:R.drawnMons ?? 0, frameMs:R.frameMs ?? null, calls:info?.render.calls ?? null,
    geometries:info?.memory.geometries ?? null,textures:info?.memory.textures ?? null, programs:info?.programs?.length ?? null };
}
const BATTLE_DIAG_SERIES={
  columns:['atMs','simSecond','level','phase','wave','monsters','allies','retinue','forming','waypointsLeft','projectiles','particles','drawn','calls','geometries','textures','programs','frameMs','framesOver100ms'],
  row:(t,s)=>[t,s.simSecond,s.level,s.phase,s.wave,s.monsters,s.allies,s.retinue?.count ?? 0,s.retinue?.forming ?? 0,s.actor?.waypointsLeft ?? 0,
    s.projectiles,s.particles,s.drawn,s.calls,s.geometries,s.textures,s.programs,s.frameMs,s.framesOver100ms]
};
