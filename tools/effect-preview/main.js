// A stage, not a second implementation of any recipe. No game, AI or map needed.
const el = id => document.getElementById(id), catalog = el('catalog'), status = el('status');
const recipes = new Map(Object.entries(EFFECTS));
const actor = {x:0,y:0,z:0,scale:1,hitH:.95,rad:.4}, source = {x:-2,y:1,z:0};
const points = [[-3,1.1,0],[-.9,1.2,.4],[1.1,1,-.35],[3,1.15,0]];
const view = {bh:12}, kinds = new Set(['emitter','arc','attached','field','release']);
let selected, emitter, figure, targets, elapsed=0, time=0, previous, request=0, fileRevision=0;
function populate(id) {
  catalog.replaceChildren();
  for (const def of recipes.values()) catalog.add(new Option(`${def.name} · ${def.id}.js`,def.id));
  catalog.value=id;
}
function makeStage() {
  initRenderer(); resizeRenderer(); initLights(); initFX();
  R.fade=1; R.shiftY=0; LT.beaconOn=0; LT.beaconPos={unlit:true};
  CAM.y=1.7; CAM.yaw=.19; CAM.elev=.39; CAM.zoom=3.5;
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.MeshLambertMaterial({color:0x343c49}));
  floor.rotation.x=-Math.PI/2; R.scene.add(floor);
  const grid=new THREE.GridHelper(30,30,0x575c64,0x454953); grid.position.y=.01; R.scene.add(grid);
  const mat=new THREE.MeshLambertMaterial({color:0x8893a0});
  figure=new THREE.Group(); R.scene.add(figure);
  for (const [x,y,w,h] of [[0,1.55,.32,.34],[0,1.07,.48,.58],[-.15,.39,.2,.76],[.15,.39,.2,.76],[-.32,1,.14,.57],[.32,1,.14,.57]]) {
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,.3),mat); m.position.set(x,y,0); figure.add(m);
  }
  targets=new THREE.Group(); R.scene.add(targets);
  for(const [x,y,z] of points) {
    const m=new THREE.Mesh(new THREE.CylinderGeometry(.15,.22,y,8),mat); m.position.set(x,y/2,z); targets.add(m);
  }
  projectBoardCamera(view); updateViewBounds(); updateFocusMap(stamp=>stamp(0,0,9));
}
function restart() {
  if(emitter) { removeFlame(emitter); emitter=null; }
  clearFX(); elapsed=0;
  FX.shake=FX.shakeX=FX.shakeY=0;
  for(const f of LT.flashes){ f.t=1; f.l.intensity=0; }
  selected=recipes.get(catalog.value);
  const kind=selected.kind;
  figure.visible=['attached','field','release'].includes(kind);
  targets.visible=kind==='arc';
  el('move').disabled=kind!=='attached'; el('loop').disabled=kind==='emitter'||kind==='field';
  actor.x=kind==='release'?1.7:0;
  if(kind==='emitter') {emitter=selected.play(actor); selected.setStrength?.(emitter,1,0);}
  else if(kind==='arc') for(let i=1;i<points.length;i++) selected.play(points[i-1],points[i],i-1);
  else if(kind==='field') selected.start?.(actor);
  else if(kind==='attached') selected.play(actor);
  else if(kind==='release') selected.play(source,actor);
  status.textContent='';
}
function draw(now) {
  request=0; const dt=previous===undefined?0:Math.min(.05,(now-previous)/1000); previous=now;
  time+=dt; elapsed+=dt; SH.uTime.value=time;
  if(!['emitter','field'].includes(selected.kind) && el('loop').checked && elapsed>1.45) restart();
  if(selected.kind==='attached') actor.x=el('move').checked?Math.sin(elapsed*2.6)*1.8:0;
  figure.position.set(actor.x,actor.y,actor.z);
  projectBoardCamera(view); updateViewBounds(); updateFX(dt,time);
  if(selected.kind==='field') selected.play(actor,dt,1);
  endFX(dt); updateLights(dt,time,0,0); collectMistLights(); renderFrame(false);
  if(!document.hidden) request=requestAnimationFrame(draw);
}
// Like the local map reader, this executes trusted project JS; it is not a sandbox.
async function openFile(file) {
  if(!file) return;
  const revision=++fileRevision;
  try {
    const text=await file.text(); if(revision!==fileRevision) return;
    const defs=[];
    // Direct eval keeps the same engine helper scope as the packaged IIFE.
    (function(registerEffect){eval(text);})(def=>defs.push(def));
    const [def]=defs;
    if(defs.length!==1 || !def.id || !def.name || typeof def.play!=='function' || !kinds.has(def.kind))
      throw Error('文件必须调用一次 registerEffect，提供 id、name、kind 和 play。');
    recipes.set(def.id,def); populate(def.id); restart();
  } catch(e){ status.textContent='无法预览：'+e.message; }
}
function start() {
  makeStage(); populate(recipes.has(location.hash.slice(1))?location.hash.slice(1):'level-up'); restart();
  catalog.onchange=()=>{++fileRevision;restart();}; el('replay').onclick=restart;
  el('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};
  window.ondragover=e=>e.preventDefault(); window.ondrop=e=>{e.preventDefault();openFile(e.dataTransfer.files[0]);};
  el('gl').addEventListener('wheel',e=>{e.preventDefault();CAM.zoom=clamp(CAM.zoom*Math.exp(-e.deltaY*.001),1.6,6);},{passive:false});
  window.onresize=resizeRenderer;
  document.addEventListener('visibilitychange',()=>{cancelAnimationFrame(request);previous=undefined;if(!document.hidden) request=requestAnimationFrame(draw);});
  el('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(request);status.textContent='WebGL 已断开，请刷新页面。';});
  request=requestAnimationFrame(draw);
}
try {start();} catch(e){status.textContent='启动失败：'+e.message;throw e;}
