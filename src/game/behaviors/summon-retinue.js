// Shared formation, threat signals, assist paths and withdrawal for any hero retinue.
const RETINUE_TRAIL = 48;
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
function dropRetinueTarget(f) {
  if(f.target?.foe===f) f.target.foe=null;
  f.target=null; f.atk=-1;
}
function recordRetinueTrail(s,h,x=h.x,z=h.z,gap=.55) {
  const last=s.trail[s.seq%RETINUE_TRAIL];
  if(last && dist2(last.x,last.z,x,z)<gap*gap) return;
  const i=++s.seq%RETINUE_TRAIL, p=s.trail[i] || (s.trail[i]={}); p.x=x;p.z=z;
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
    const r=s.rows[row];const offset=i>=Math.max(0,s.seq-RETINUE_TRAIL+1) ? back-consumed : 0;
    r.x=ax-tx*offset;r.z=az-tz*offset;r.tx=tx;r.tz=tz;
  }
}
function retinueEnemy(m){return m && m.vis && !m.dead && m.hp>0 && !m.dying;}
function signalRetinue(s,m,source){
  if (s.root && s.root!==s && m!==s.root.alert) signalRetinue(s.root,m,source);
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
  if(marching){
    const tx=dx/moved,tz=dz/moved;
    if(s.moving && tx*s.dirX+tz*s.dirZ<.88) recordRetinueTrail(s,h,s.hx,s.hz,.10);
    s.dirX=tx;s.dirZ=tz;updateMarchRows(s,h);
  }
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
  if(s.root?.retreat || h.rejoining) {
    s.retreat=true; s.alert=s.assist=null;
    for(const f of s.members) if(f && !f.rejoining){dropRetinueTarget(f);f.rejoining=true;f.scan=0;}
  } else if(s.root?.alert && !s.retreat && s.root.alert!==s.alert) {
    signalRetinue(s,s.root.alert,h);
  }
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
    // The owner may engage a flyer. The infantry can screen below it or answer
    // a nearby *ground* fight; never hit a flyer/ethereal target with a sword.
    s.assistAt=G.t+.3; s.assist=null; let best=3.5**2;
    forNearMons(s.alert.x,s.alert.z,3.5,q=>{if(!heroSees(q))return;
      const d=dist2(s.alert.x,s.alert.z,q.x,q.z);if(d<best){best=d;s.assist=q;}});
    if (!s.assist) {
      // The owner and the flyer can be on opposite sides of the line. A ground
      // enemy threatening the owner is also a useful rally for distant melee followers.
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
  // A real step is a stronger signal than a coarsely sampled segment. Try a
  // different direction on the next scheduled scan instead of replaying the bad step.
  const blocked=f.blockedStep;
  if(blocked && (x-f.x)*blocked.x+(z-f.z)*blocked.z>.985*Math.hypot(x-f.x,z-f.z))return false;
  if(dist2(f.x,f.z,x,z)>.025**2 && !groundLineClear(G.B,f.x,f.z,x,z,f.rad,f.y,null,.045)) return false;
  f.gx=x; f.gz=z; return true;
}
function planRetinueFollow(f,h) {
  const s=f.squad, d=dist2(f.x,f.z,h.x,h.z);
  f.liveSlot=false;
  if(d<7**2){
    if(s.moving){
      const r=s.rows[f.slot>>1],side=(f.slot%2?1:-1)*.43;
      const x=r.x+side*r.tz,z=r.z-side*r.tx;
      if(G.t>=(f.foldUntil ?? 0) && retinueGoal(f,x,z)){f.liveSlot=1;return true;}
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
  let probes=0, nearest=null, near2=Infinity, nearIndex=-1;
  for(let i=s.seq;i>=Math.max(0,s.seq-RETINUE_TRAIL+1,f.trailAt);i--){
    const p=s.trail[i%RETINUE_TRAIL],ds=dist2(f.x,f.z,p.x,p.z);
    // Never turn around to re-use a breadcrumb consumed on the previous tick.
    if(ds<.08**2){f.trailAt=i+1;break;}
    if(ds<near2){near2=ds;nearest=p;nearIndex=i;}
    // The newest points can all be on the far side of the same corner. Reserve
    // the last visibility probe for the closest breadcrumb on our side of it.
    if(ds<=25 && probes++<3 && retinueGoal(f,p.x,p.z)){f.trailAt=i;return true;}
  }
  if(nearest && near2<=25 && retinueGoal(f,nearest.x,nearest.z)){f.trailAt=nearIndex;return true;}
  // If separated from the trail (e.g. after a fight), reconnect by walking a
  // short shared corridor. Do not search all the way across the board per member.
  const aim=d>100 && nearest && near2<d ? nearest : h;
  if(retinueDetour(f,h,aim,'followRoute'))return true;
  f.gx=f.x; f.gz=f.z; return false;
}
function retinueSees(f,m) { return f.ranged ? alliedWeaponTarget(m) && (!m.fly || !f.def.basicAttack || f.def.basicAttack.air) : heroSees(m); }
function retinueCanFight(f,m,h) {
  return retinueSees(f,m) && (dist2(h.x,h.z,m.x,m.z)<=f.squad.cfg.leash**2 ||
    (f.squad.alert && dist2(f.squad.alert.x,f.squad.alert.z,m.x,m.z)<3.5**2));
}
function bowRetinueGoal(f,m) {
  const dx=f.x-m.x,dz=f.z-m.z,d=Math.hypot(dx,dz);
  const range=f.def.basicAttack?.range ?? ALLY_BOW_RANGE;
  if(d<=range){f.gx=f.x; f.gz=f.z; return true;}
  const k=(range-.25)/d;
  return retinueGoal(f,m.x+dx*k,m.z+dz*k);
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
// Assist and regroup have independent cached corridors but share one squad search budget.
// Each member approaches the furthest visible waypoint and never walks back to a used one.
function retinueRouteGoal(f,route){
  if(!route)return false;
  if(f.detour!==route){f.detour=route;f.detourAt=0;}
  for(let i=route.length-1;i>=f.detourAt;i--){
    const p=route[i];
    if(dist2(f.x,f.z,p.x,p.z)<.10**2){f.detourAt=i+1;break;}
    if(retinueGoal(f,p.x,p.z)){f.detourAt=i;return true;}
  }
  return false;
}
function retinueDetour(f,target,aim,key){
  const s=f.squad, old=s[key];
  if(old?.target===target && dist2(old.x,old.z,aim.x,aim.z)<2**2){
    if(retinueRouteGoal(f,old.path))return true;
    if(!old.path && G.t<old.retry && dist2(old.fromX,old.fromZ,f.x,f.z)<1.5**2)return false;
  }
  if(G.t<(s.detourAfter ?? 0))return false;
  s.detourAfter=G.t+1.5;
  const goal={x:aim.x,z:aim.z},path=searchGroundPath(G.B,f,goal.x,goal.z,[goal],0,64,f.blockedStep);
  globalThis.CWDiag?.mark('retinue.detour',key,path?.length || 0);
  s[key]={target,x:goal.x,z:goal.z,fromX:f.x,fromZ:f.z,retry:G.t+3,path};
  return retinueRouteGoal(f,path);
}
function retinueAssistPath(f,m){
  return f.squad.alert && dist2(f.x,f.z,m.x,m.z)<=100 && retinueDetour(f,m,m,'fightRoute');
}
function summonThink(f,dt) {
  if(f.dead || f.riseLeft>0 || G.phase!=='play') return;
  const s=f.squad,h=s.owner, hd=dist2(f.x,f.z,h.x,h.z);
  if (f.epoch !== s.epoch) {
    f.epoch = s.epoch;
    f.scan = 0;
    if (retinueSees(f,s.alert) && f.target && f.target !== s.alert &&
        !(f.ranged ? dist2(f.x,f.z,f.target.x,f.target.z)<=ALLY_BOW_RANGE**2 : heroContact(f, f.target, f.rad + f.target.rad + .28))) dropRetinueTarget(f);
  }
  if(s.alert && !s.retreat) f.rejoining=false;
  else if(s.retreat || hd>s.cfg.leash**2){
    if(!f.rejoining){dropRetinueTarget(f); f.rejoining=true; f.scan=0;}
  } else if(f.rejoining && hd<2.35**2 && !h.order){f.rejoining=false; f.scan=0;}
  if(f.target && !retinueCanFight(f,f.target,h)){dropRetinueTarget(f);f.scan=0;}
  f.scan-=dt;
  const scan=f.scan<=0;
  if(scan){
    f.scan=.30+f.slot*.007;
    if(f.def.retinueHaste){
      const aura=f.def.retinueHaste;
      for(const ally of s.members) if(ally?.alive && ally!==f && dist2(f.x,f.z,ally.x,ally.z)<aura.radius**2){ally.haste=aura.bonus; ally.hasteUntil=G.t+.4;}
    }
    if(!f.target && !f.rejoining){
      const sight=f.def.basicAttack?.range ?? 4.2;
      let best=sight**2, target=null;
      forNearMons(f.x,f.z,sight,m=>{ if(!retinueCanFight(f,m,h)) return;
        const d=dist2(f.x,f.z,m.x,m.z); if(d<best){best=d;target=m;}});
      if(target) signalRetinue(s,target,f);
      // Local opponents first, otherwise answer the shared call even when the
      // caller/target is outside this member's own detection radius.
      f.target=target || (retinueSees(f,s.alert)?s.alert:retinueSees(f,s.assist)?s.assist:null);
    }
  }
  // Local steering may need the next breadcrumb before another enemy scan is due.
  if(scan || f.nextLeg){
    f.nextLeg=false;
    f.chasing=null;
    if(f.target){
      f.liveSlot=false;
      const direct=f.ranged ? bowRetinueGoal(f,f.target) : meleeRetinueGoal(f,f.target);
      if(direct && !f.ranged){
        f.chasing=f.target;
        f.chaseX=f.target.x; f.chaseZ=f.target.z;
      } else if(!direct && !retinueAssistPath(f,f.target)){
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
        if(G.t-f.blockedAt>(hd>(s.cfg.leash+2)**2 ? 6 : 12)){const p=retinueSpot(h,f.rad,f.ox,f.oz); if(p){Object.assign(f,p); f.gx=p.x;f.gz=p.z;f.trailAt=s.seq;f.blockedStep=null;globalThis.CWDiag?.mark('retinue.regroup',f.slot);s.cfg.onAppear?.(f);} f.blockedAt=null;}
      } else f.blockedAt=null;
    } else f.blockedAt=null;
  }
  const m=f.target,reach=m ? f.rad+m.rad+.28 : 0;
  const bowDistance=m && f.ranged ? Math.hypot(m.x-f.x,m.z-f.z) : Infinity;
  const contact=m && (f.ranged ? bowDistance<=(f.def.basicAttack?.range ?? ALLY_BOW_RANGE) : alliedGroundContact(f,m,reach) && (f.atk>=0 || heroContact(f,m,reach)));
  // Translate only a confirmed direct approach. Detour vertices stay fixed.
  // Once in reach, match outward motion rather than stopping until the next scan.
  if(m && f.chasing===m){
    f.gx+=m.x-f.chaseX; f.gz+=m.z-f.chaseZ;
    f.chaseX=m.x; f.chaseZ=m.z;
    const tx=m.x-f.x,tz=m.z-f.z,dist=Math.hypot(tx,tz);
    if(contact || dist<reach+.5){
      const k=Math.max(0,1-(reach-.12)/Math.max(dist,.001));
      f.gx=f.x+tx*k; f.gz=f.z+tz*k;
    }
  }
  if(f.liveSlot && s.moving && !m){
    const row=s.rows[f.slot>>1],side=f.liveSlot===1?(f.slot%2?1:-1)*.43:0;
    f.gx=f.liveSlot===3?h.x:row.x+side*row.tz;f.gz=f.liveSlot===3?h.z:row.z-side*row.tx;
  }
  const dx=f.gx-f.x,dz=f.gz-f.z,d=Math.hypot(dx,dz);
  // Rows are a destination, not a command to reverse through the leader. When the
  // hero walks toward a nearby member, let the row catch up before falling in.
  // Apply only to unobstructed live formation slots, never to combat or detour legs.
  const yieldRow=f.liveSlot && s.moving && !m && hd<7**2 &&
    Math.abs((f.x-h.x)*s.dirZ-(f.z-h.z)*s.dirX)<2.1 && dx*s.dirX+dz*s.dirZ<-.015;
  const canWalk=!yieldRow && (!contact || f.chasing===m);
  let step=canWalk && d>.0001 ? Math.min(d,(f.rejoining?1.77:m?1:1.44)*(f.hasteUntil>G.t?1+f.haste:1)*unitMoveSpeed(f)*dt) : 0;
  if(step){
    const x=f.x+dx/d*step,z=f.z+dz/d*step,y=groundFloor(G.B,x,z,f.rad);
    if(Number.isFinite(y) && Math.abs(y-f.y)<=.24+step*.4 && (step<=.23 || groundLineClear(G.B,f.x,f.z,x,z,f.rad,f.y))){f.x=x;f.z=z;f.y=y;f.ph+=step*5.6;f.blockedStep=null;}
    else {
      if(f.liveSlot===1) f.foldUntil=G.t+.6;
      f.blockedStep={x:dx/d,z:dz/d}; f.gx=f.x; f.gz=f.z; f.liveSlot=false; f.chasing=null;
      f.nextLeg=!scan; step=0;
    }
    if(step && d-step<.001 && !f.liveSlot && !f.chasing && !contact && (m || hd>2.35**2)) f.nextLeg=true;
  }
  f.mv=damp(f.mv,step?1:0,12,dt);
  if(contact || step) f.yaw=angDamp(f.yaw,contact?Math.atan2(m.x-f.x,m.z-f.z):Math.atan2(dx,dz),13,dt);
  if(contact && !f.ranged && !m.foe && !m.def.slip) m.foe=f;
  if(f.def.hero) {
    // Formation owns travel and its scan clock. At the post use the hero's actual weapon,
    // utility spell and passive clocks, just as for the captain.
    const formationScan=f.scan, gait=f.mv;
    f.holdX=f.x; f.holdZ=f.z; f.scan=f.weaponScan ?? 0;
    updateHero(dt,true,f,!!(f.rejoining || (!contact && (m || step || s.moving))));
    f.weaponScan=f.scan; f.scan=formationScan;
    f.mv=Math.max(gait,f.mv); f.onRoad=!f.rejoining && G.B.dRoadAt(f.x,f.z)<ROAD_HALF+.25;
    if(f.target) signalRetinue(s,f.target,f);
    return;
  }
  const attackDt=dt*(f.ranged ? f.stats.rangedSpeed : f.stats.meleeSpeed);
  f.cd-=attackDt;
  if(f.ranged) advanceAllyBow(f,m,contact,bowDistance,dt,attackDt);
  else if(f.atk>=0){
    f.atk+=attackDt/(f.def.atkT ?? .62);
    if(f.atk>=.5 && !f.struck){f.struck=true; if(contact && heroContact(f,m,reach)) strike(f,m,f.dmg,true);}
    if(f.atk>=1){f.atk=-1; f.cd=.28;}
  } else if(contact && f.cd<=0){f.atk=0; f.struck=false;}
  f.flash=Math.max(0,f.flash-dt*7); f.flinch=Math.max(0,f.flinch-dt*4.5);
  if(f.roadX!==f.x || f.roadZ!==f.z){f.roadX=f.x; f.roadZ=f.z; f.roadHere=G.B.dRoadAt(f.x,f.z)<ROAD_HALF+.25;}
  f.onRoad=!f.rejoining && f.roadHere;
}
