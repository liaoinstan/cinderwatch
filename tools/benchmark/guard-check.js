// Diagnostic only: observe intended motion before the separation pass and actual motion after it.
// Install probes for this run only; instrumented frame times are not performance measurements.
baseline.guardCheck = async (speed, frames=600, warm=24) => {
  const think=footmanThink, update=updateUnits, kill=killMonster;
  const moves=new Map(), windows=new WeakMap(), stalled=new Set(), snapshots=[];
  let tick=0, blastKills=0, firstBlast=null, episodes=0, strongest=null;
  killMonster=function(m,kind,...rest){
    const result=kill(m,kind,...rest);
    if(kind==='blast' && m.dead){blastKills++;firstBlast??=tick;}
    return result;
  };
  footmanThink=function(f,dt){
    const x=f.x,z=f.z;think(f,dt);
    const m=f.target, dx=f.x-x,dz=f.z-z, d=Math.hypot(dx,dz);
    // Ignore normal melee stops, rotations, changing targets and dead targets.
    if(m && !m.dead && d>.001 && Math.hypot(m.x-x,m.z-z)>m.rad+f.rad+.44 && f.atk<0)
      moves.set(f,{m,x,z,dx,dz,d});
  };
  updateUnits=function(dt){
    moves.clear();tick++;update(dt);
    if(!firstBlast)return;
    for(const [f,a] of moves){
      if(f.dead || a.m.dead)continue;
      let w=windows.get(f);
      if(!w || w.tick!==tick-1 || w.m!==a.m || w.n===60){w={tick,n:0,m:a.m,want:0,advance:0};windows.set(f,w);}
      w.tick=tick;w.n++;w.want+=a.d;
      w.advance+=((f.x-a.x)*a.dx+(f.z-a.z)*a.dz)/a.d;
      if(w.n===60 && w.advance<w.want*.25){
        episodes++;stalled.add(f);
        if(!strongest || w.advance/w.want<strongest.ratio)strongest={endSeconds:tick/60,ratio:w.advance/w.want,intended:w.want,actualProjected:w.advance};
      }
    }
    if(tick%60===0){
      const mid=G.B.routes[0].L*.47, s={sec:tick/60,blastKills,alive:0,waiting:0,farEndWaiting:0,nearSlotWaiting:0,noLocalEnemy:0};
      for(const f of G.men){if(f.dead)continue;s.alive++;
        if(f.target && !f.target.dead)continue;
        const pad=f.tower.pad,q=slotPos(f,{});s.waiting++;
        if(pad.s>mid+2)s.farEndWaiting++;
        if(Math.hypot(q.x-f.x,q.z-f.z)<.6)s.nearSlotWaiting++;
        if(!G.mons.some(m=>!m.dead && !m.fly && m.vis && !m.eth && !m.dying && m.hp>0 && Math.hypot(m.x-pad.rx,m.z-pad.rz)<=3.5))s.noLocalEnemy++;
      }
      snapshots.push(s);
    }
  };
  try {
    const r=await baseline.run('combat',speed,frames,warm);
    if(firstBlast===null || !snapshots.length)throw Error('未采到炮击击杀后的完整快照');
    return {mode:'guard-check',speed,firstBlastSeconds:firstBlast/60,blastKills,stalledUnits:stalled.size,episodes,strongest,snapshots,events:r.events,minVisible:r.minVisible};
  } finally {footmanThink=think;updateUnits=update;killMonster=kill;}
};
