// Sample events and neutral props only. Products do the drawing; the studio never runs combat.
function createEffectSamples(stage, figure) {
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  const debris=[], lights=[], models={}, up=new THREE.Vector3(0,0,1), dir=new THREE.Vector3();
  const from={x:-2.4,y:1.3,z:0}, to={x:2,y:0,z:0}, child={x:1.6,y:0,z:0,slot:0};
  const shot={ammo:{emberRate:26},splash:1.7}, pieces=[];
  // Only a charged projectile needs a separate neutral caster. The clone shares its geometry.
  const caster={x:from.x-.48,y:0,z:from.z,scale:1}, chargeDuration=1;
  let prop, casterFigure, rubble, count, ended, entered, elapsedBeat, launched;
  function geometry(build) {
    // Sample prop construction must not advance procedural map geometry's random stream.
    const old=soupRng; soupRng=makeRng(47);
    try { const soup=new Soup(); build(soup); return soup.build(); } finally {soupRng=old;}
  }
  function meshFor(key) {
    if(!models[key]) {
      const builders={arrow:s=>buildArrowMesh(s,true),shell:buildShellMesh};
      if(!builders[key]) return null;
      const mesh=models[key]=new THREE.Mesh(geometry(builders[key]),material); stage.add(mesh);
    }
    return models[key];
  }
  function rubbleBatch() {
    if(!rubble) {
      const mesh=new THREE.InstancedMesh(geometry(buildRubbleMesh),material,5);
      mesh.frustumCulled=false; mesh.count=0; stage.add(mesh);
      rubble={mesh,rad:.1,put(mat){if(count<5) mesh.setMatrixAt(count++,mat);}};
    }
    return rubble;
  }
  // Use the same assembly player with a neutral segmented subject, not a live summoned monster.
  function assemblySubject() {
    if(pieces.length) return;
    for(const ref of figure.children) {
      const mesh=new THREE.Mesh(ref.geometry,ref.material); mesh.matrixAutoUpdate=false; mesh.visible=false; stage.add(mesh);
      const home=new THREE.Matrix4().makeTranslation(child.x+ref.position.x,ref.position.y,ref.position.z);
      const batch={put(mat){mesh.visible=true;mesh.matrix.copy(mat);mesh.matrixWorldNeedsUpdate=true;}};
      pieces.push({mesh,home,batch});
    }
    child.def={model(){for(const p of pieces) RIG_CAPTURE(p.batch,p.home,null);}};
  }
  function clear() {
    if(prop) prop.visible=false; prop=null; launched=false;
    if(casterFigure) casterFigure.visible=false;
    if(rubble) rubble.mesh.count=0; debris.length=0;
    for(const p of pieces) p.mesh.visible=false;
    lights.length=0; shot.alive=false;
    for(const slot of LT.torches) if(slot.owner===shot) {
      slot.owner=null; slot.cur=0; slot.l.intensity=0;
    }
    child.riseParts=null; ended=entered=false; elapsedBeat=0;
  }
  function launch(def) {
    launched=true;
    if(def.lightColor) {
      Object.assign(shot,{alive:true,lI:22,lCol:def.lightColor,lseed:.5,lx:from.x,ly:from.y,lz:from.z});
      lights.push(shot);
    }
    def.launch?.(from,1,0);
  }
  function start(def,actor) {
    if(def.kind==='projectile') {
      prop=def.model && meshFor(def.model); if(prop) prop.visible=false;
      Object.assign(shot,from,{sm:0,ember:0,life:3.2,dx:1,dy:0,dz:0});
      if(def.charge) {
        if(!casterFigure) {casterFigure=figure.clone();stage.add(casterFigure);}
        casterFigure.position.set(caster.x,caster.y,caster.z); casterFigure.visible=true;
      } else launch(def);
    } else if(def.kind==='area') def.play(actor,3); // Sample world-space radius.
    else if(def.kind==='burst') def.play(actor);
    else if(def.kind==='summon') {
      actor.x=-1.5; def.play(child);
      if(def.forming) assemblySubject();
    }
  }
  function draw(def,actor,dt,t,miss) {
    if(def.kind==='state') {
      const active=t>=.65;
      if(!entered && active) {def.enter?.(actor);entered=true;}
      const beat=Math.floor((t-.65)*4);
      if(active && t<2.2 && beat>elapsedBeat) {elapsedBeat=beat;def.block?.(actor);}
      def.play(actor,t,active);
    } else if(def.kind==='summon') {
      if(t<1) def.caster?.(actor,1-t);
      if(def.forming && !ended) { def.forming(child,Math.min(1,t/1.1)); ended=t>=1.1; }
    } else if(def.kind==='projectile') {
      const delay=def.charge ? chargeDuration : 0, flightTime=t-delay;
      if(flightTime<0) {def.charge(caster,dt,t/chargeDuration,from); return;}
      if(!launched) launch(def);
      const duration=.85, u=Math.min(1,flightTime/duration), yEnd=miss ? .12 : def.aimAt==='ground' ? .05 : 1;
      if(!ended) {
        shot.x=lerp(from.x,to.x,u);shot.y=lerp(from.y,yEnd,u)+(def.model?2.6:0)*u*(1-u);
        dir.set(to.x-from.x,yEnd-from.y+(def.model?2.6:0)*(1-2*u),0);
        const dist=dir.length();dir.multiplyScalar(1/dist);
        shot.dx=dir.x;shot.dy=dir.y;shot.dz=0;
        def.flight(shot,dt,dir.x*dist,dir.y*dist,0,dist);
        shot.lx=shot.x; shot.ly=shot.y; shot.lz=shot.z;
        if(u===1) {
          if(miss) def.miss(shot,0); else def.play(shot);
          if(def.aftermath) def.aftermath(shot,rubbleBatch(),debris);
          ended=true; shot.alive=false; lights.length=0;
        }
      } else if(miss) {shot.life=Math.max(0,shot.life-dt);def.rest?.(shot,dt);}
      if(prop) {
        prop.visible=!ended || (miss && shot.life>0); prop.position.set(shot.x,shot.y,shot.z);
        prop.quaternion.setFromUnitVectors(up,dir.set(shot.dx,shot.dy,shot.dz));
      }
      if(def.vent && flightTime>.6 && flightTime<1.4 && rnd()<dt*5) def.vent(from);
      if(rubble) {
        count=0; updateDebris(dt,FX.groundAt,null,inView,debris); rubble.mesh.count=count;
        if(count) rubble.mesh.instanceMatrix.needsUpdate=true;
      }
    }
  }
  return {start,draw,clear,lights,inspect:()=>({caster:!!casterFigure?.visible,launched,landed:ended,entered,body:!!prop?.visible,
    debris:debris.length,forming:pieces.filter(p=>p.mesh.visible).length,lights:lights.length})};
}
