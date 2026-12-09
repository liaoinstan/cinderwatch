// Shared by both offline tools. The host owns the renderer, canvas events and animation loop.
function createEffectStudio(el, initialId) {
  const catalog=el('catalog'), status=el('status');
  const recipes = Object.assign(Object.create(null), EFFECTS);
  const actor = {x:0,y:0,z:0,scale:1,hitH:.95,rad:.4}, source = {x:-2,y:1,z:0};
  const points = [[-3,1.1,0],[-.9,1.2,.4],[1.1,1,-.35],[3,1.15,0]];
  // Neutral sample inputs, not combat stats: the first post emits, the rest are hit simultaneously.
  const origin={x:points[0][0],y:points[0][1],z:points[0][2]}, first={x:points[1][0],y:0,z:points[1][2]};
  const sampleChargeTime=1, view = {bh:12}, kinds = new Set(['emitter','arc','chain','attached','field','release','projectile','area','burst','state','summon']);
  const stage = new THREE.Group();
  let samples, selected, emitter, figure, targets, elapsed=0, time=0, active=false, discharged=false, fileRevision=0;
  function populate(id) {
    catalog.replaceChildren();
    for (const def of Object.values(recipes)) {
      if (def.product || el('parts').checked) catalog.add(new Option(`${def.name} · ${def.product?'prod_':''}${def.id}.js`,def.id));
    }
    catalog.value=id;
    if(catalog.selectedIndex<0) catalog.selectedIndex=0;
  }
  function makeStage() {
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.MeshLambertMaterial({color:0x343c49}));
    floor.rotation.x=-Math.PI/2; stage.add(floor);
    const grid=new THREE.GridHelper(30,30,0x575c64,0x454953); grid.position.y=.01; stage.add(grid);
    const mat=new THREE.MeshLambertMaterial({color:0x8893a0});
    figure=new THREE.Group(); stage.add(figure);
    for (const [x,y,w,h] of [[0,1.55,.32,.34],[0,1.07,.48,.58],[-.15,.39,.2,.76],[.15,.39,.2,.76],[-.32,1,.14,.57],[.32,1,.14,.57]]) {
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,.3),mat); m.position.set(x,y,0); figure.add(m);
    }
    targets=new THREE.Group(); stage.add(targets);
    for(const [x,y,z] of points) {
      const m=new THREE.Mesh(new THREE.CylinderGeometry(.15,.22,y,8),mat); m.position.set(x,y/2,z); targets.add(m);
    }
  }
  // The stage owns a neutral look, never the last map's weather, edge fog or lighting.
  // Keep map edge fog outside the studio even if a cancelled terrain slice updates the play mask.
  const stageArea = new THREE.Vector3(0,0,1024), stageFog = new THREE.Vector4(1000,1001,0,0);
  function enter() {
    active=true; SH.uTime.value=time=0; status.textContent=''; R.scene.add(stage);
    Object.assign(CAM,{x:0,y:1.7,z:0,dist:90,yaw:.19,elev:.39,zoom:3.5});
    R.fade=1; R.shiftY=0; R.exposure=1;
    LT.beaconOn=0; LT.beaconPos=null; LT.envSrc=[]; LT.shadowsAt=-1;
    R.renderer.setClearColor(0x111520,1);
    LT.hemi.color.setHex(0x6d83bd); LT.hemi.groundColor.setHex(0x1c1f2a); LT.hemi.intensity=1.15;
    LT.moon.color.setHex(0xa9c0f6); LT.moon.intensity=1.55; LT.moon.position.set(-3,8,4);
    LT.fill.color.setHex(0x4a5f96); LT.fill.intensity=.3;
    const a=R.mats.atmo.uniforms, c=R.mats.comp.uniforms;
    a.uPlayArea.value=stageArea; a.uFogP.value=stageFog;
    a.uMistAmb.value.set(.05,.08,.14); a.uMist.value.set(-.3,.42,.75,.1);
    a.uFogCol.value.set(.028,.07,.072); a.uFogDeep.value.set(.016,.042,.045);
    c.uGrade.value.y=.92; c.uLift.value.set(.01,.016,.03);
    FX.alpha.mesh.material.uniforms.uAmb.value.set(.05,.065,.1); FX.groundAt=()=>0;
    projectBoardCamera(view); updateViewBounds(); updateFocusMap(stamp=>stamp(0,0,9));
    restart();
  }
  function clearPlayback() {
    samples.clear();
    if(emitter) { removeFlame(emitter); emitter=null; }
    clearFX(); elapsed=0;
    FX.shake=FX.shakeX=FX.shakeY=0;
    for(const f of LT.flashes){ f.t=1; f.l.intensity=0; }
  }
  function leave() {
    active=false; ++fileRevision; clearPlayback(); stage.removeFromParent();
    const a=R.mats.atmo.uniforms; a.uPlayArea.value=R.playOrigin; a.uFogP.value=R.fogParams;
  }
  function discharge() {
    for(let i=1;i<points.length;i++) selected.segment(points[i-1],points[i],i-1);
    selected.play(origin,first); discharged=true;
  }
  function restart() {
    if(!active) return;
    clearPlayback(); discharged=false; selected=recipes[catalog.value];
    const kind=selected.kind;
    figure.visible=['attached','field','release','state','summon','area','burst','projectile'].includes(kind);
    const miss=el('miss'); miss.disabled=!selected.miss; miss.parentElement.hidden=miss.disabled;
    if(kind==='projectile' && (selected.aimAt==='ground' || (!miss.disabled && miss.checked))) figure.visible=false;
    targets.visible=kind==='arc'||kind==='chain';
    el('move').disabled=kind!=='attached'; el('loop').disabled=kind==='emitter'||kind==='field';
    actor.x=kind==='projectile'?2:kind==='release'?1.7:0;
    samples.start(selected,actor);
    if(kind==='emitter') {emitter=selected.play(actor); selected.setStrength?.(emitter,1,0);}
    else if(kind==='arc') for(let i=1;i<points.length;i++) selected.play(points[i-1],points[i],i-1);
    else if(kind==='chain' && !selected.charge) discharge();
    else if(kind==='field') selected.start?.(actor);
    else if(kind==='attached') selected.play(actor);
    else if(kind==='release') selected.play(source,actor);
  }
  function draw(dt) {
    time+=dt; elapsed+=dt; SH.uTime.value=time;
    const charging=selected.kind==='chain' && selected.charge;
    const cycle=selected.kind==='projectile'?4.2:selected.kind==='state'?2.6:1.45+(charging?sampleChargeTime:0);
    if(!el('loop').disabled && el('loop').checked && elapsed>cycle) restart();
    if(selected.kind==='attached') actor.x=el('move').checked?Math.sin(elapsed*2.6)*1.8:0;
    figure.position.set(actor.x,actor.y,actor.z);
    projectBoardCamera(view); updateViewBounds(); updateFX(dt,time);
    if(selected.kind==='field') selected.play(actor,dt,1);
    if(charging && !discharged) {
      const charge=Math.min(1,elapsed/sampleChargeTime);
      selected.charge(origin,dt,charge);
      if(charge===1) discharge();
    }
    samples.draw(selected,actor,dt,elapsed,!el('miss').disabled && el('miss').checked);
    endFX(dt); updateLights(dt,time,0,0); updateTorchLights(dt,samples.lights,0,0); collectMistLights(); renderFrame(false);
  }
  // Like the local map reader, this executes trusted project JS; it is not a sandbox.
  async function openFile(file) {
    if(!file || !active) return;
    const revision=++fileRevision;
    try {
      const text=await file.text(); if(revision!==fileRevision) return;
      const defs=[];
      // Direct eval keeps the same engine helper scope as the packaged IIFE.
      const wrongKind=()=>{throw Error('这是地图或关卡文件，请切到地图预览。');};
      const localPart=(id,kind)=>effectPartPlayer(id,kind,recipes);
      (function(registerEffect,registerProductEffect,registerMap,registerStage,effectPartPlayer,EFFECTS){eval(text);})(
        def=>defs.push({...def,product:false}),def=>defs.push({...def,product:true}),wrongKind,wrongKind,localPart,recipes);
      const [def]=defs;
      if(defs.length!==1 || !def.id || !def.name || typeof def.play!=='function' || !kinds.has(def.kind))
        throw Error('文件必须注册一份成品或零件，提供 id、name、kind 和 play。');
      if(def.kind==='chain' && (typeof def.segment!=='function' || (def.charge!=null && typeof def.charge!=='function')))
        throw Error('连锁成品需要 segment；可选的 charge 必须能播放蓄力。');
      if(def.kind==='projectile' && (typeof def.flight!=='function' || (def.charge!=null && typeof def.charge!=='function')))
        throw Error('弹道成品需要 flight；可选的 charge 必须能播放吟唱。');
      if(!def.product) el('parts').checked=true;
      recipes[def.id]=def; populate(def.id); replay();
    } catch(e){ if(revision===fileRevision) status.textContent='无法预览：'+e.message; }
  }
  makeStage(); samples=createEffectSamples(stage,figure);
  if(recipes[initialId] && !recipes[initialId].product) el('parts').checked=true;
  populate(recipes[initialId]?initialId:'level-up');
  function replay(){status.textContent=''; restart();}
  el('miss').onchange=replay;
  el('parts').onchange=()=>{++fileRevision;populate(catalog.value);replay();};
  catalog.onchange=()=>{++fileRevision;replay();}; el('replay').onclick=replay;
  el('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};
  return {enter,leave,draw,openFile,scale(delta){ CAM.zoom=clamp(CAM.zoom*Math.exp(-delta*.001),1.6,6); },
    inspect:()=>({id:selected?.id,active,elapsed,discharged,attached:FX.attached.length,flames:FX.flames.length,bolts:FX.bolts.length,sample:samples.inspect()})};
}
