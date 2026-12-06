// Spawn/lifecycle policy; team combat is independent of the unit registry and visuals.
function retinueStatus(cfg) {
  const s=G.retinue;
  return {count:s?.count || 0, cap:cfg.cap, cd:Math.max(0,Math.ceil((s?.readyAt || 0)-G.t))};
}
function raiseRetinue(h,cfg) {
  if(!h || h!==G.hero || h.dead || G.paused || G.phase!=='play') return 0;
  let s=G.retinue;
  // Respawn unlocks the same stage cooldown; no old members or trail follow it.
  if (s && (s.readyAt > G.t || s.count >= cfg.cap || s.retryAt > G.t || (s.cfg===cfg && !s.pool.length))) return 0;
  if (!s || s.owner !== h) {
    const defs = cfg.source==='monster' ? MON : SOLDIER;
    const pool = s?.cfg === cfg ? s.pool : cfg.roster.map(id => defs[id]).filter(d => d && !d.hero && !d.boss && d.stats.maxHp>0 && d.stats.attackPower>0);
    s=G.retinue={cfg,pool,owner:h,readyAt:0,retryAt:0,members:new Array(cfg.cap),count:0,rising:0,trail:[],seq:-1,
      hx:h.x,hz:h.z,dirX:Math.sin(h.yaw),dirZ:Math.cos(h.yaw),rows:Array.from({length:Math.ceil(cfg.cap/2)},()=>({})),
      moving:false,alert:null,epoch:0,retreat:false};
    if (!pool.length) return 0; // Empty/removed content: do not resolve the roster every frame.
    recordRetinueTrail(s,h);
  }
  let raised=0;
  for(let slot=0;slot<cfg.cap && raised<cfg.batch;slot++) {
    if(s.members[slot]) continue;
    const def=s.pool[Math.floor(rnd()*s.pool.length)], a=cfg.cap>8 ? slot*TAU/cfg.cap : (slot%4)*HPI+(slot>=4?PI/4:0);
    const ox=Math.sin(a)*1.45,oz=Math.cos(a)*1.45;
    const row=s.rows[slot>>1],side=(slot%2?1:-1)*.43;
    const rad=def.rad ?? .24;
    const p=s.moving && s.owner===h && dist2(h.x,h.z,row.x,row.z)<6**2 ? retinueSpot(h,rad,row.x+row.tz*side-h.x,row.z-row.tx*side-h.z) : retinueSpot(h,rad,ox,oz); if(!p) continue;
    const ph=rnd()*TAU, walks=def.motion?.walks;
    const f={...p,isMan:true,isSummon:true,riseLeft:cfg.riseTime,alive:!cfg.riseTime,dead:false,gone:false,def,slot,ox,oz,squad:s,
      rad,scale:def.scale ?? def.scaleAtLevel?.(0) ?? 1,mass:def.mass ?? 5,hitH:def.hitH ?? .85,
      tint:cfg.tint ?? def.tint,shieldTint:cfg.tint,eyeGlow:cfg.eyeGlow, ranged:(cfg.attack ?? def.attack)==='bow',draw:0,pitch:0,
      ph,mv:0,yaw:h.yaw,atk:-1,cd:.22,foes:0,flash:0,flinch:0,hitAt:-Infinity,target:null,onRoad:false,
      walkClip:walks?.[Math.floor(ph/TAU*walks.length)],scan:slot*.035,rejoining:false,gx:p.x,gz:p.z,trailAt:-1,blockedAt:null,formation:{}};
    installAllyStats(f,combatStats({...cfg.memberStats,maxHp:def.stats.maxHp*cfg.hpMul},def.stats));
    s.members[slot]=f; s.count++; raised++;
    if(f.riseLeft>0) s.rising++; else G.men.push(f);
    cfg.onAppear?.(f);
  }
  if(raised){s.readyAt=G.t+cfg.cooldown; globalThis.CWDiag?.mark('retinue.raised',raised,s.count,s.rising); cfg.onSummon?.(h);}
  else s.retryAt=G.t+.5; // No valid floor: do not probe four spawn points every simulation tick.
  return raised;
}
function collapseRetinue(owner) {
  const squad = G.retinue;
  if (squad?.owner !== owner) return;
  for (const member of squad.members) {
    if (!member) continue;
    dropRetinueTarget(member);
    member.hp = 0;
    if (member.alive) {
      killFootman(member, 0, 0);
    } else {
      // Reserved slots have no combat actor or completed model to shatter.
      member.dead = member.gone = true;
      member.riseLeft = 0;
      member.riseParts = null;
    }
  }
  squad.members.fill(null);
  squad.count = squad.rising = 0;
  squad.alert = squad.assist = squad.routeEnemy = squad.route = squad.owner = null;
  squad.retryAt = 0;
}
