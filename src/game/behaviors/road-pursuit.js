// Roads own march progress; a short sortie owns world coordinates until its return.
// Only nearby allies offer targets, using the existing monster grid (no monster × ally scan).
const PURSUIT_NOTICE = 6, PURSUIT_LEASH = 8.5, PURSUIT_TIMEOUT = 8;
const PURSUIT_BURST = 2, PURSUIT_PROBES_PER_SECOND = 12, PURSUIT_MAX_LEGS = 16;
let pursuitBudget = PURSUIT_BURST; // Shared path probes; time-based at all simulation speeds.

function chaseAllyLive(f) {
  return f && !f.dead && !f.gone && !f.leave && !f.rejoining && !(f.riseLeft > 0);
}
function canLeaveRoad(m, f) {
  return m && m.vis && !m.dead && m.hp > 0 && !m.fly && !m.eth && !m.dying && !m.def.slip && !m.def.boss &&
    m.spdMul>0 && !m.pursuit && (!m.foe || m.foe === f) && !(m.roadUntil > G.t);
}
// First try the direct approach. Two short doglegs handle isolated props; a wall or
// river is not a reason to launch a general path search for every monster in the wave.
function pursuitLeg(B,x,z,y,gx,gz,rad) {
  const heights=[y];
  if (!groundLineClear(B,x,z,gx,gz,rad,y,heights)) return null;
  const dx=gx-x, dz=gz-z, len=Math.hypot(dx,dz);
  return {x,z,ux:len?dx/len:0,uz:len?dz/len:0,len,end:len,heights};
}
function pursuitPath(m, f, side) {
  const B = G.B, dx = f.x-m.x, dz = f.z-m.z, d = Math.hypot(dx,dz), stop = m.rad+f.rad+.16;
  // Offset the two approach points so a pair does not occupy one melee slot.
  const skew=d>stop ? side*.42*stop/d : 0, k=d>stop ? 1-.908*stop/d : 0;
  const goal = {x:m.x+dx*k-dz*skew, z:m.z+dz*k+dx*skew};
  const y = groundFloor(B,goal.x,goal.z,m.rad);
  if (!Number.isFinite(y) || Math.abs(y-f.y)>.72 || !groundLineClear(B,goal.x,goal.z,f.x,f.z,0,y)) return null;
  const direct=pursuitLeg(B,m.x,m.z,m.y,goal.x,goal.z,m.rad);
  if (direct) return [direct];
  if (d<1) return null;
  for (const sign of [side,-side]) {
    const offset = sign*Math.min(2.4,d*.55)/d;
    const x = (m.x+goal.x)*.5-dz*offset, z = (m.z+goal.z)*.5+dx*offset;
    const a=pursuitLeg(B,m.x,m.z,m.y,x,z,m.rad);
    if (!a) continue;
    const b=pursuitLeg(B,x,z,a.heights[a.heights.length-1],goal.x,goal.z,m.rad);
    if (b) return [a,b];
  }
  return null;
}
function pursuitSlotAvailable(m, target) { return !m || m.dead || m.pursuit?.target !== target; }

function offerRoadPursuit(f) {
  if (!chaseAllyLive(f) || (f.state==='march' && !f.target) || (f.onRoad && !f.target) || f.noticeAt>G.t) return;
  f.noticeAt=G.t+.32+(.04*(f.slot || 0))% .18;
  // Keep most of the wave marching. Stale slots are reclaimable even on death/respawn.
  const slots=f.pursuers;
  const slot = pursuitSlotAvailable(slots?.[0], f) ? 0 : pursuitSlotAvailable(slots?.[1], f) ? 1 : -1;
  if (slot<0 || pursuitBudget<1) return;
  let m=f.target;
  if (!canLeaveRoad(m,f) || dist2(f.x,f.z,m.x,m.z)>PURSUIT_LEASH**2) m=null;
  if (f.onRoad) {
    // A fighter on the shoulder may still count as onRoad. Leave the ordinary
    // frontal interception alone unless the attacker is outside its lateral reach.
    if (!m || m._tx===undefined || Math.abs(-(f.x-m.x)*m._tz+(f.z-m.z)*m._tx) <= m.rad+f.rad+.35) return;
  } else if (!m) {
    let best=PURSUIT_NOTICE**2;
    forNearMons(f.x,f.z,PURSUIT_NOTICE,q=>{
      if (!canLeaveRoad(q,f)) return;
      const d=dist2(f.x,f.z,q.x,q.z); if(d<best){best=d;m=q;}
    });
  }
  if (!m) return;
  pursuitBudget--;
  const side=slot ? -1 : 1, path=pursuitPath(m,f,side);
  if (!path) {m.roadUntil=G.t+.9;return;}
  const travelTime = Math.hypot(f.x - m.x, f.z - m.z) / (m.stats.moveSpeed * m.spdMul);
  m.pursuit = {target: f, path, at: 0, pos: 0, side, fx: f.x, fz: f.z,
    review: G.t + .35, until: G.t + Math.max(PURSUIT_TIMEOUT, 3 + travelTime)};
  (f.pursuers || (f.pursuers=[]))[slot]=m;
  if (m._tx===undefined) {const p=pathAt(m.route || G.B,m.s,_ap);m._tx=p.tx;m._tz=p.tz;}
  m.foe=null; m.atk=-1; m.ks=m.kl=0;
}
function pursuitContact(m,c) {
  const f=c.target;
  if (!chaseAllyLive(f) || m.eth || G.phase!=='play' || dist2(f.x,f.z,c.path[0].x,c.path[0].z)>PURSUIT_LEASH**2) return false;
  const reach=m.rad+f.rad+.38;
  if (!alliedGroundContact(f,m,reach)) return false;
  // Stationary combat should not resample terrain every simulation step.
  if (m.x!==c.cx || m.z!==c.cz || m.y!==c.cy || f.x!==c.tx || f.z!==c.tz || f.y!==c.ty) {
    c.cx=m.x;c.cz=m.z;c.cy=m.y;c.tx=f.x;c.tz=f.z;c.ty=f.y;
    c.clear=heroContact(f,m,reach);
  }
  return c.clear;
}
function updateRoadPursuit(m,c,want,dt) {
  const f=c.target, home=c.path[0];
  if (m.eth) m.foe=null;
  if (f && !m.foe) {
    let back = !chaseAllyLive(f) || m.eth || G.phase!=='play' || G.t>c.until ||
      dist2(home.x,home.z,f.x,f.z)>PURSUIT_LEASH**2;
    const arrived = c.at === c.path.length - 1 && c.pos === c.path[c.at].end;
    const movedTarget = dist2(c.fx, c.fz, f.x, f.z) > .35 ** 2;
    if (!back && G.t >= c.review && (movedTarget || arrived) && pursuitBudget >= 1) {
      pursuitBudget--;
      c.review = G.t + .4;
      const path = c.at < PURSUIT_MAX_LEGS - 1 && pursuitPath(m, f, c.side);
      if (path) {
        // Seal only the part actually walked. Return uses these very same legs and
        // height samples, including any bend or partial leg from a moving target.
        c.path[c.at].end = c.pos;
        c.path.length = c.at + (c.pos > 0 ? 1 : 0);
        c.at = c.path.length;
        c.pos = 0;
        c.path.push(...path);
        c.fx = f.x;
        c.fz = f.z;
      } else back=true;
    }
    if (back) {c.target=null; m.atk=-1;}
  } else if (m.foe) c.until=G.t+PURSUIT_TIMEOUT; // Ongoing melee is not a failed chase.
  const leg=c.path[c.at], oldPos=c.pos;
  // Project hit impulses onto the checked corridor, never onto frozen road progress.
  let push=0;
  if (m.ks || m.kl) {
    push=((m.ks*m._tx-m.kl*m._tz)*leg.ux+(m.ks*m._tz+m.kl*m._tx)*leg.uz);
    const decay=Math.exp(-7*dt);m.ks*=decay;m.kl*=decay;
  }
  const speed=want*m.hopMul*(c.target ? (m.foe?0:1) : -1);
  c.pos=clamp(oldPos+(speed+push)*dt,0,leg.end);
  const ds=c.pos-oldPos, v=dt>0?ds/dt:0;
  m.vx=v*leg.ux;m.vz=v*leg.uz;
  if (ds) {
    m.x=leg.x+leg.ux*c.pos;m.z=leg.z+leg.uz*c.pos;
    const ys=leg.heights, t=c.pos/leg.len*(ys.length-1), i=Math.min(ys.length-2,Math.floor(t));
    m.y=lerp(ys[i],ys[i+1],t-i);
  }
  if (m.foe) m.yaw=angDamp(m.yaw,Math.atan2(f.x-m.x,f.z-m.z),9,dt);
  else if (v) m.yaw=angDamp(m.yaw,Math.atan2(m.vx,m.vz),9,dt);
  if (!c.target && c.pos===0) {
    if (c.at>0) c.pos=c.path[--c.at].end;
    else {m.pursuit=null;m.ks=m.kl=0;m.roadUntil=G.t+2;}
  } else if (c.target && c.pos===leg.end && c.at+1<c.path.length) {c.at++;c.pos=0;}
  m.ph+=Math.abs(ds)*(m.def.death==='bug'?9:m.def.death==='fur'?7.5:5.6)/m.scale;
  m.vf=m.spdNow=Math.abs(v);m.mv=damp(m.mv,sat(m.vf/(want*.5+.01)),10,dt);
  m.pop=Math.max(0,m.pop-dt*3);
}
