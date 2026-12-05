// One stage-owned retinue. Its members are allies: the hostile spawn, reward,
// wave and trait pipelines never see them. Only the cooldown outlives the owner.
const RETINUE_TINT = [.57,1.16,.91], RETINUE_TRAIL = 48;
function retinueStatus(cfg) {
  const s=G.retinue;
  return {count:s?.count || 0, cap:cfg.cap, cd:Math.max(0,Math.ceil((s?.readyAt || 0)-G.t))};
}
function retinueSpot(h,rad,ox,oz,out={}) {
  // A formation slot may be across a parapet or over water. Fold it toward the owner.
  for(let i=0;i<3;i++){
    const k=i===0?1:i===1?.55:0;
    const x=h.x+ox*k,z=h.z+oz*k;
    if(groundLineClear(G.B,h.x,h.z,x,z,rad,h.y)){
      out.x=x; out.z=z; out.y=groundFloor(G.B,x,z,rad); return out;
    }
  }
  return null;
}
function raiseRetinue(h,cfg) {
  if(!h || h!==G.hero || h.dead || G.paused || G.phase!=='play' || h.def.passive!==cfg) return 0;
  let s=G.retinue;
  // Respawn unlocks the same stage cooldown; no old members or trail follow it.
  if (s && (s.readyAt > G.t || s.count >= cfg.cap || s.retryAt > G.t)) return 0;
  if (!s || s.owner !== h) {
    const pool = s?.cfg === cfg ? s.pool : cfg.roster.map(id => MON[id]).filter(d => d && !d.boss && d.hp > 0 && d.dmg > 0);
    if (!pool.length) return 0;
    s=G.retinue={cfg,pool,owner:h,readyAt:0,retryAt:0,members:new Array(cfg.cap),count:0,rising:0,trail:[],seq:-1,
      hx:h.x,hz:h.z,dirX:Math.sin(h.yaw),dirZ:Math.cos(h.yaw),rows:Array.from({length:Math.ceil(cfg.cap/2)},()=>({})),
      moving:false,alert:null,epoch:0,retreat:false};
    recordRetinueTrail(s,h);
  }
  let raised=0;
  for(let slot=0;slot<cfg.cap && raised<cfg.batch;slot++) {
    if(s.members[slot]) continue;
    const def=s.pool[Math.floor(rnd()*s.pool.length)], a=(slot%4)*HPI+(slot>=4?PI/4:0);
    const ox=Math.sin(a)*1.45,oz=Math.cos(a)*1.45;
    const row=s.rows[slot>>1],side=(slot%2?1:-1)*.43;
    const p=s.moving && s.owner===h && dist2(h.x,h.z,row.x,row.z)<6**2 ? retinueSpot(h,def.rad,row.x+row.tz*side-h.x,row.z-row.tx*side-h.z) : retinueSpot(h,def.rad,ox,oz); if(!p) continue;
    const hp=def.hp*cfg.hpMul, ph=rnd()*TAU, walks=def.motion?.walks;
    const f={...p,isMan:true,isSummon:true,riseLeft:cfg.riseTime,alive:false,dead:false,gone:false,def,slot,ox,oz,squad:s,
      hp,maxHp:hp,dmg:def.dmg,rad:def.rad,scale:def.scale,mass:def.mass,hitH:def.hitH,tint:RETINUE_TINT,shieldTint:RETINUE_TINT,
      ph,mv:0,yaw:h.yaw,atk:-1,cd:.22,foes:0,flash:0,flinch:0,combatAt:G.t,target:null,onRoad:false,
      walkClip:walks?.[Math.floor(ph/TAU*walks.length)],scan:slot*.035,rejoining:false,gx:p.x,gz:p.z,trailAt:-1,blockedAt:null,formation:{}};
    s.members[slot]=f; s.count++; s.rising++; raised++;
    retinueRise(f);
  }
  if(raised){s.readyAt=G.t+cfg.cooldown; sfx('boneRattle',h.x,h.z,.8);}
  else s.retryAt=G.t+.5; // No valid floor: do not probe four spawn points every simulation tick.
  return raised;
}
function retinueRise(f) {
  if(!inView(f.x,f.y,f.z,3)) return;
  fxTimed(4,f.x,f.y+.055,f.z,1.3,1.3,.4,1.7,1.15,.65,.46,{ground:true});
  fxSparks(f.x,f.y+.12,f.z,5,1.2,.55,1.9,1.25,{grav:1.4,size:.06});
}
function dropRetinueTarget(f) {
  if(f.target?.foe===f) f.target.foe=null;
  f.target=null; f.atk=-1;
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
function recordRetinueTrail(s,h) {
  const last=s.trail[s.seq%RETINUE_TRAIL];
  if(last && dist2(last.x,last.z,h.x,h.z)<.55**2) return;
  const i=++s.seq%RETINUE_TRAIL, p=s.trail[i] || (s.trail[i]={}); p.x=h.x;p.z=h.z;
}
// Sample short rows along the *walked* polyline, not along a straight projection through
// turns. Compute four row centers once per moving tick for the entire squad.
function updateMarchRows(s,h){
  let ax=h.x,az=h.z,tx=s.dirX,tz=s.dirZ,consumed=0,i=s.seq;
  for(let row=0;row<s.rows.length;row++){
    const back=1.05+row*.78;
    while(i>=Math.max(0,s.seq-RETINUE_TRAIL+1)){
      const p=s.trail[i%RETINUE_TRAIL],dx=ax-p.x,dz=az-p.z,len=Math.hypot(dx,dz);
      if(len>.0001){tx=dx/len;tz=dz/len;if(consumed+len>=back) break;consumed+=len;}
      ax=p.x;az=p.z;i--;
    }
    const r=s.rows[row];r.x=ax-tx*(back-consumed);r.z=az-tz*(back-consumed);r.tx=tx;r.tz=tz;
  }
}
function retinueEnemy(m){return m && m.vis && !m.dead && m.hp>0 && !m.dying;}
function signalRetinue(s,m,source){
  if (!s.count || s.retreat || source.dead || source.rejoining || source.riseLeft > 0 ||
      !retinueEnemy(m) || m === s.alert) return;
  // A new target from the owner takes priority over a stale shared engagement.
  // Followers can still choose nearby opponents instead of focusing the alert.
  if (retinueEnemy(s.alert) && (source !== s.owner || source.target !== m)) return;
  s.alert=m; s.alertX=s.owner.x; s.alertZ=s.owner.z; s.enemyX=m.x;s.enemyZ=m.z;s.assist=null;s.assistAt=0; s.epoch++;
}
function updateRetinueAnchor(s,dt) {
  if(!s.count) return;
  const h = s.owner;
  const dx=h.x-s.hx,dz=h.z-s.hz,moved=Math.hypot(dx,dz);
  const marching=!h.dead && moved>.00001;
  if(marching){s.dirX=dx/moved;s.dirZ=dz/moved;updateMarchRows(s,h);}
  if(marching!==s.moving){s.moving=marching;s.epoch++;}
  s.hx=h.x;s.hz=h.z;recordRetinueTrail(s,h);
  // Reserve the slot immediately, but enter G.men only when fully assembled. This
  // excludes forming units from targeting, interception, crowd, area hits and vision.
  if(s.rising && dt>0) for(const f of s.members) if(f?.riseLeft>0){
    f.riseLeft=Math.max(0,f.riseLeft-dt);
    if(!f.riseLeft){f.riseParts=null;f.alive=true;f.scan=0;s.rising--;G.men.push(f);}
  }
  const m=s.alert, leash2=s.cfg.leash**2;
  if(s.retreat && !h.order && !marching) s.retreat=false;
  if(m){
    const far=dist2(h.x,h.z,m.x,m.z)>leash2;
    // Release a remote fight when the owner actually moves away from it; a stray
    // opponent running out of the defense area cannot drag stationary guards away.
    if(far && marching && retinueEnemy(m) && dist2(h.x,h.z,m.x,m.z)>dist2(s.alertX,s.alertZ,m.x,m.z)+.01){
      s.retreat=true;
      for(const f of s.members) if(f && !f.riseLeft){dropRetinueTarget(f);f.rejoining=true;}
    }
    if(s.retreat || !retinueEnemy(m) || (far && dist2(s.enemyX,s.enemyZ,m.x,m.z)>2**2)){
      s.alert=s.assist=null;s.epoch++;
    }
  }
  if(!h.dead && h.target) signalRetinue(s,h.target,h);
  if(s.alert && !heroSees(s.alert) && G.t>=s.assistAt){
    const previous = s.assist;
    // The mage may engage a flyer. The infantry can screen below it or answer
    // a nearby *ground* fight; never hit a flyer/ethereal target with a sword.
    s.assistAt=G.t+.3; s.assist=null; let best=3.5**2;
    forNearMons(s.alert.x,s.alert.z,3.5,q=>{if(!heroSees(q))return;
      const d=dist2(s.alert.x,s.alert.z,q.x,q.z);if(d<best){best=d;s.assist=q;}});
    if (!s.assist) {
      // The caster and the flyer can be on opposite sides of the line. A ground
      // enemy threatening the caster is also a useful rally for distant skeletons.
      best = leash2;
      forNearMons(h.x, h.z, s.cfg.leash, q => {
        if (!heroSees(q)) return;
        const d = dist2(h.x, h.z, q.x, q.z);
        if (d < best) {best = d; s.assist = q;}
      });
    }
    if (previous !== s.assist) s.epoch++;
  }
}
function retinueGoal(f,x,z) {
  if(dist2(f.x,f.z,x,z)>.025**2 && !groundLineClear(G.B,f.x,f.z,x,z,f.rad,f.y)) return false;
  f.gx=x; f.gz=z; return true;
}
function planRetinueFollow(f,h) {
  const s=f.squad, d=dist2(f.x,f.z,h.x,h.z);
  f.liveSlot=false;
  if(d<7**2){
    if(s.moving){
      const r=s.rows[f.slot>>1],side=(f.slot%2?1:-1)*.43;
      const x=r.x+side*r.tz,z=r.z-side*r.tx;
      if(retinueGoal(f,x,z)){f.liveSlot=1;return true;}
      if(retinueGoal(f,r.x,r.z)){f.liveSlot=2;return true;} // Fold to single file at a parapet.
    } else {
      if(f.anchorX!==h.x || f.anchorZ!==h.z){
        f.anchorX=h.x;f.anchorZ=h.z;f.slotValid=!!retinueSpot(h,f.rad,f.ox,f.oz,f.formation);
      }
      if(f.slotValid && retinueGoal(f,f.formation.x,f.formation.z)) return true;
    }
    if(retinueGoal(f,h.x,h.z)){f.liveSlot=s.moving?3:0;return true;}
  }
  // Reuse the owner's actual route around bends and across bridges. Only try a
  // handful of *local* swept segments, never eight independent A* searches.
  let probes=0;
  for(let i=s.seq;i>=Math.max(0,s.seq-RETINUE_TRAIL+1,f.trailAt);i--){
    const p=s.trail[i%RETINUE_TRAIL],ds=dist2(f.x,f.z,p.x,p.z);
    if(ds>5**2 || ds<.08**2) continue;
    if(retinueGoal(f,p.x,p.z)){ f.trailAt=i; return true; }
    if(++probes===4) break;
  }
  f.gx=f.x; f.gz=f.z; return false;
}
function retinueCanFight(f,m,h) {
  return heroSees(m) && (dist2(h.x,h.z,m.x,m.z)<=f.squad.cfg.leash**2 ||
    (f.squad.alert && dist2(f.squad.alert.x,f.squad.alert.z,m.x,m.z)<3.5**2));
}
function meleeRetinueGoal(f,m) {
  const r=f.rad+m.rad+.08, d=Math.hypot(f.x-m.x,f.z-m.z);
  if(d<r+.14 && heroContact(f,m,r+.14)){f.gx=f.x; f.gz=f.z; return true;}
  // Different attack angles leave space for shield-bearers at the same target.
  const angle = Math.atan2(f.x - m.x, f.z - m.z), spread = (f.slot % 3 - 1) * .38;
  return retinueMeleeApproach(f, m, angle + spread, r) ||
    (spread !== 0 && retinueMeleeApproach(f, m, angle, r));
}
function retinueMeleeApproach(f, m, angle, reach) {
  const x = m.x + Math.sin(angle) * reach, z = m.z + Math.cos(angle) * reach;
  return groundLineClear(G.B, m.x, m.z, x, z, 0, m.y) && retinueGoal(f, x, z);
}
// Only a blocked assist uses a detour. Cache one short corridor across the squad;
// never start a per-follower A* or repeat a failed search at scan frequency.
function retinueAssistPath(f,m){
  const s=f.squad;
  if(!s.alert || dist2(f.x,f.z,m.x,m.z)>10**2) return false;
  const retry=!s.route && dist2(s.routeFromX,s.routeFromZ,f.x,f.z)>1.5**2;
  if(G.t>=(s.routeAfter ?? 0) && (s.routeEnemy!==m || dist2(s.routeX,s.routeZ,m.x,m.z)>.8**2 || retry)){
    s.routeEnemy=m;s.routeX=m.x;s.routeZ=m.z;s.routeFromX=f.x;s.routeFromZ=f.z;s.routeAfter=G.t+1.5;
    s.route=searchGroundPath(G.B,f,m.x,m.z,[{x:m.x,z:m.z}],0,64);
  }
  if(s.routeEnemy===m && s.route) for(let i=s.route.length-1;i>=0;i--){
    const p=s.route[i];if(dist2(f.x,f.z,p.x,p.z)>.12**2 && retinueGoal(f,p.x,p.z))return true;
  }
  return false;
}
function summonThink(f,dt) {
  if(f.dead || f.riseLeft>0 || G.phase!=='play') return;
  const s=f.squad,h=s.owner, hd=dist2(f.x,f.z,h.x,h.z);
  if (f.epoch !== s.epoch) {
    f.epoch = s.epoch;
    f.scan = 0;
    if (heroSees(s.alert) && f.target && f.target !== s.alert &&
        !heroContact(f, f.target, f.rad + f.target.rad + .28)) dropRetinueTarget(f);
  }
  if(s.alert && !s.retreat) f.rejoining=false;
  else if(s.retreat || hd>s.cfg.leash**2){
    if(!f.rejoining){dropRetinueTarget(f); f.rejoining=true; f.scan=0;}
  } else if(f.rejoining && hd<2.35**2 && !h.order){f.rejoining=false; f.scan=0;}
  if(f.target && !retinueCanFight(f,f.target,h)){dropRetinueTarget(f);f.scan=0;}
  f.scan-=dt;
  if(f.scan<=0){
    f.scan=.30+f.slot*.007;
    if(f.def.retinueHaste){
      const aura=f.def.retinueHaste;
      for(const ally of s.members) if(ally?.alive && ally!==f && dist2(f.x,f.z,ally.x,ally.z)<aura.radius**2){ally.haste=aura.bonus; ally.hasteUntil=G.t+.4;}
    }
    if(!f.target && !f.rejoining){
      let best=4.2**2, target=null;
      forNearMons(f.x,f.z,4.2,m=>{ if(!retinueCanFight(f,m,h)) return;
        const d=dist2(f.x,f.z,m.x,m.z); if(d<best){best=d;target=m;}});
      if(target) signalRetinue(s,target,f);
      // Local opponents first, otherwise answer the shared call even when the
      // caller/target is outside this member's own detection radius.
      f.target=target || (heroSees(s.alert)?s.alert:heroSees(s.assist)?s.assist:null);
    }
    if(f.target){
      f.liveSlot=false;
      if(!meleeRetinueGoal(f,f.target) && !retinueAssistPath(f,f.target)){
        planRetinueFollow(f,h); // close on the owner/trail, retry the approach next scan
      }
    }
    if(!f.target){
      f.liveSlot=false;
      const rally=s.alert;
      const ok=(rally && !f.rejoining && !heroSees(rally) &&
        retinueGoal(f,rally.x+f.ox*.6,rally.z+f.oz*.6)) || planRetinueFollow(f,h);
      if(!ok && hd>2.35**2){
        f.blockedAt ??= G.t;
        // If even the trail was lost (e.g. cut off behind a newly blocked corner),
        // reform at a legal owner-side slot rather than teleporting on every obstruction.
        if(G.t-f.blockedAt>3){const p=retinueSpot(h,f.rad,f.ox,f.oz); if(p){Object.assign(f,p); f.gx=p.x;f.gz=p.z;f.trailAt=s.seq;retinueRise(f);} f.blockedAt=null;}
      } else f.blockedAt=null;
    } else f.blockedAt=null;
  }
  const m=f.target,reach=m ? f.rad+m.rad+.28 : 0;
  const contact=m && supportContact(f,m,reach) && (f.atk>=0 || heroContact(f,m,reach));
  if(f.liveSlot && s.moving && !m){
    const row=s.rows[f.slot>>1],side=f.liveSlot===1?(f.slot%2?1:-1)*.43:0;
    f.gx=f.liveSlot===3?h.x:row.x+side*row.tz;f.gz=f.liveSlot===3?h.z:row.z-side*row.tx;
  }
  const dx=f.gx-f.x,dz=f.gz-f.z,d=Math.hypot(dx,dz);
  const step=!contact && d>.0001 ? Math.min(d,(f.rejoining?4.6:m?2.6:3.75)*(f.hasteUntil>G.t?1+f.haste:1)*(f.aura?.move ?? 1)*dt) : 0;
  if(step){
    const x=f.x+dx/d*step,z=f.z+dz/d*step,y=groundFloor(G.B,x,z,f.rad);
    if(Number.isFinite(y) && Math.abs(y-f.y)<=.24+step*.4){f.x=x;f.z=z;f.y=y;f.ph+=step*5.6;}
    else {f.gx=f.x;f.gz=f.z;f.liveSlot=false;}
  }
  f.mv=damp(f.mv,step?1:0,12,dt);
  if(contact || step) f.yaw=angDamp(f.yaw,contact?Math.atan2(m.x-f.x,m.z-f.z):Math.atan2(dx,dz),13,dt);
  if(contact && !m.foe && !m.def.slip) m.foe=f;
  const attackDt=dt*(f.aura?.attackRate ?? 1);
  f.cd-=attackDt;
  if(f.atk>=0){
    f.atk+=attackDt/f.def.atkT;
    if(f.atk>=.5 && !f.struck){f.struck=true; if(contact && heroContact(f,m,reach)) strike(f,m,f.dmg,true);}
    if(f.atk>=1){f.atk=-1; f.cd=.28;}
  } else if(contact && f.cd<=0){f.atk=0; f.struck=false;}
  f.flash=Math.max(0,f.flash-dt*7); f.flinch=Math.max(0,f.flinch-dt*4.5);
  if(f.roadX!==f.x || f.roadZ!==f.z){f.roadX=f.x; f.roadZ=f.z; f.roadHere=G.B.dRoadAt(f.x,f.z)<ROAD_HALF+.25;}
  f.onRoad=!f.rejoining && f.roadHere;
}
