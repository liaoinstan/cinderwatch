// Spawn/lifecycle policy; team combat is independent of the unit registry and visuals.
function ownedRetinue(h) { return h===G.hero ? G.retinue : h?.ownedRetinue; }
function retinueStatus(cfg,h=G.hero) {
  const s=ownedRetinue(h);
  return {count:s?.count || 0, cap:cfg.cap, cd:Math.max(0,Math.ceil((s?.readyAt || 0)-G.t))};
}
function createFormation(h,cfg) {
  const s={cfg,owner:h,members:new Array(cfg.cap),count:0,rising:0,trail:[],seq:-1,
    hx:h.x,hz:h.z,dirX:Math.sin(h.yaw),dirZ:Math.cos(h.yaw),rows:Array.from({length:Math.ceil(cfg.cap/2)},()=>({})),
    moving:false,alert:null,epoch:0,retreat:false};
  recordRetinueTrail(s,h);
  return s;
}
function makeFollower(s,slot,def,p) {
  const a=(slot%4)*HPI+(slot>=4?PI/4:0), ph=rnd()*TAU, walks=def.motion?.walks;
  return {...p,isMan:true,alive:true,dead:false,gone:false,def,slot,ox:Math.sin(a)*1.45,oz:Math.cos(a)*1.45,squad:s,
    rad:def.rad ?? .24,scale:def.scale ?? def.scaleAtLevel?.(0) ?? 1,mass:def.mass ?? 5,hitH:def.hitH ?? .85,
    tint:def.tint, ranged:def.attack==='bow' || !!def.basicAttack?.range,draw:0,pitch:0,
    ph,mv:0,yaw:s.owner.yaw,atk:-1,cd:.22,foes:0,flash:0,flinch:0,hitAt:-Infinity,target:null,onRoad:false,
    walkClip:walks?.[Math.floor(ph/TAU*walks.length)],scan:slot*.035,rejoining:false,gx:p.x,gz:p.z,trailAt:-1,formation:{}};
}
function installRetinueLevel(f,cfg,level) {
  const def=f.def, maxHp=def.stats.maxHp*cfg.hpMul;
  const modifiers=typeof cfg.memberStats==='function' ? cfg.memberStats(def,maxHp) : cfg.memberStats;
  f.level=level;
  installAllyStats(f,statsAtLevel(def,level,combatStats({...modifiers,maxHp},def.stats)));
}
function raiseRetinue(h,cfg) {
  if(!h || (h!==G.hero && !h.partyRecord) || h.dead || G.paused || G.phase!=='play') return 0;
  let s=ownedRetinue(h);
  // Respawn unlocks the same stage cooldown; no old members or trail follow it.
  if (s && (s.readyAt > G.t || s.count >= cfg.cap || s.retryAt > G.t || (s.cfg===cfg && !s.pool.length))) return 0;
  if (!s || s.owner !== h) {
    const defs = cfg.source==='monster' ? MON : SOLDIER;
    const pool = s?.cfg === cfg ? s.pool : cfg.roster.map(id => defs[id]).filter(d => d && !d.hero && !d.boss && d.stats.maxHp>0 && d.stats.attackPower>0);
    s=Object.assign(createFormation(h,cfg),{pool,readyAt:0,retryAt:0,root:G.party?.formation});
    if(h===G.hero) G.retinue=s; else h.ownedRetinue=s;
    if (!pool.length) return 0; // Empty/removed content: do not resolve the roster every frame.
  }
  let raised=0;
  for(let slot=0;slot<cfg.cap && raised<cfg.batch;slot++) {
    if(s.members[slot]) continue;
    const def=s.pool[Math.floor(rnd()*s.pool.length)], a=cfg.cap>8 ? slot*TAU/cfg.cap : (slot%4)*HPI+(slot>=4?PI/4:0);
    const ox=Math.sin(a)*1.45,oz=Math.cos(a)*1.45;
    const row=s.rows[slot>>1],side=(slot%2?1:-1)*.43;
    const rad=def.rad ?? .24;
    const p=s.moving && s.owner===h && dist2(h.x,h.z,row.x,row.z)<6**2 ? retinueSpot(h,rad,row.x+row.tz*side-h.x,row.z-row.tx*side-h.z) : retinueSpot(h,rad,ox,oz); if(!p) continue;
    const f=Object.assign(makeFollower(s,slot,def,p),{ox,oz,isSummon:true,riseLeft:cfg.riseTime,alive:!cfg.riseTime,
      tint:cfg.tint ?? def.tint,shieldTint:cfg.tint,eyeGlow:cfg.eyeGlow,ranged:(cfg.attack ?? def.attack)==='bow'});
    installRetinueLevel(f,cfg,h.level ?? 1);
    s.members[slot]=f; s.count++; raised++;
    if(f.riseLeft>0) s.rising++; else G.men.push(f);
    cfg.onAppear?.(f);
  }
  if(raised){s.readyAt=G.t+cfg.cooldown; globalThis.CWDiag?.mark('retinue.raised',raised,s.count,s.rising); cfg.onSummon?.(h);}
  else s.retryAt=G.t+.5; // No valid floor: do not probe four spawn points every simulation tick.
  return raised;
}
function collapseRetinue(owner) {
  const squad = ownedRetinue(owner);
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
