// Only bundled into the benchmark page, before boot. Time real building code.
// Scale geometry only; benchmark the same battle settings, without a campaign slot or story.
const { battle: benchBattle, startGold: benchGold } = DEFAULT_STAGE_BY_MAP.get('stonebound_forest');
registerStage({ mapId: 'bench20', battle: benchBattle, startGold: benchGold }, { campaign: false });
const baseline = window.baseline = {};
// Exercise the clear -> fogOut -> fogBuild boundary on an occupied battlefield.
baseline.fogOutCheck = () => {
  const { step, lock } = window.__cw, dt = 1 / 30;
  window.__cw.lock = [0, 0, .2]; // Keep the gate, enemies and archer tower inside the culling bounds.
  const restore = [];
  try {
    for (let i = 0; i < 120 && G.phase === 'clear'; i++) step(dt);
    const hero = G.hero, ally = G.men.find(f => !f.dead && f.def.id === 'footman');
    const tower = G.towers.find(t => t.alive && t.archers.length);
    const archer = tower?.archers[0], mon = G.mons.find(m => inView(m.x, m.y + 1, m.z, 2.8 + m.rad));
    if (G.phase !== 'fogOut' || !hero || !ally || !archer || !mon) throw new Error('Missing fogOut test units');
    const pose = () => [hero, ally, mon, archer.e].flatMap(e => [e.x, e.y, e.z, e.ph, e.hp]).concat(tower.cool, archer.cool);
    const frozen = JSON.stringify(pose());
    const drawn = new Set();
    const countParts = () => PartBatch.all.reduce((n, b) => n + b.n, 0);
    for (const [def, key, unit] of [[hero.def, 'model', hero], [ally.def, 'model', ally],
      [archer.soldier, 'model', archer.e], [RIGS, mon.type, mon]]) {
      const model = def[key];
      def[key] = function(e) {
        if (e !== unit) return model.call(this, e);
        const before = countParts(), result = model.call(this, e);
        if (countParts() > before) drawn.add(e);
        return result;
      };
      restore.push(() => { def[key] = model; });
    }
    for (let i = 0; i < 16; i++) { drawn.clear(); step(dt); }
    if (G.phase !== 'fogOut' || R.fogCover <= .1 || R.fogCover >= FULL_FOG || drawn.size !== 4 ||
        G.hbars.length || JSON.stringify(pose()) !== frozen) {
      throw new Error(`Units must stay drawn and frozen behind the closing fog (drawn: ${drawn.size})`);
    }
    for (let i = 0; i < 45 && G.phase === 'fogOut'; i++) { drawn.clear(); step(dt); }
    return G.phase === 'fogBuild' && R.fogCover >= FULL_FOG && !drawn.size && !G.hero && !G.men.length && !G.mons.length;
  } finally {
    for (const fn of restore.reverse()) fn();
    window.__cw.lock = lock;
  }
};
const originalBuild = buildBoard;
function timed(fn, report) {return function(...a){const t=performance.now();const val=fn(...a);report(performance.now()-t);return val;};}
baseline.stages = {};
// Count only active generator work; wall time includes pauses in batched mode.
function timedSteps(fn,key) { return function*(...args) {
  const it=fn(...args); let active=0;
  for(;;){const t=performance.now(), part=it.next(); active+=performance.now()-t;
    if(part.done){baseline.stages[key]=active;return part.value;} yield part.value;}
}; }
finalizeBoard=timedSteps(finalizeBoard,'finalize');
BOARD_BUILDERS.scenery=timedSteps(BOARD_BUILDERS.scenery,'scatter');
compileCustomMap=timed(compileCustomMap, ms=>baseline.stages.layout=ms);
let unitMs=0, footmanDeaths=0;
const originalKillFootman=killFootman;
killFootman=(...args)=>{footmanDeaths++;return originalKillFootman(...args);};
updateUnits=timed(updateUnits, ms=>unitMs+=ms);
buildBoard = (...args) => {
  const t = performance.now(), b = originalBuild(...args);
  baseline.buildMs = performance.now() - t;
  return b;
};
const area = p => Math.abs(p.reduce((n, [x,z], i) => {
  const [u,v] = p[(i+1)%p.length]; return n+x*v-z*u;
}, 0))/2;
baseline.info = () => {
  const gl = R.renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const b = G.B;
  const load=b.loadTiming || {mode:'sync', wallMs:baseline.buildMs, activeMs:baseline.buildMs, maxSliceMs:baseline.buildMs, slices:1};
  return {buildMs: load.wallMs, load, area: area(b.custom.playablePolygon), map:b.custom.id, stages:baseline.stages,
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'not disclosed',
    viewport:[R.dw,R.dh], internal:[R.iw,R.ih], chunks:b.chunks.length, chunkSize:b.terrainGrid.size, chunksPerSide:b.terrainGrid.side,
    roads:b.roadSegs.map(r=>r.n), pads:b.pads.length, webglLost:gl.isContextLost()};
};
function benchPopulation(mode, total=200) {
  if(!['combat','dense','spread'].includes(mode))return {total:0,enemies:0,allies:0};
  if(![200,500,1000].includes(total) || (mode==='spread' && total!==200))throw Error('不支持的场景人数');
  return {total,enemies:total*3/5,allies:total*2/5};
}
function fixture(mode, population) {
  const {total,enemies,allies}=population;
  // The normal transition disposes the board; a benchmark rerun reuses it.
  for (const t of G.towers) { R.scene.remove(t.group); t.pad.tower=null; }
  _clearBattleEntities(); clearFX(); clearDebris();
  UI.manual = true; G.spawning = G.bossWave = false; G.queue = []; G.nextIn = 1e8;
  G.phase = 'play'; G.slowmo=0; R.fade=1; R.frameDt=1/60;
  const B=G.B, rt=B.routes[0], mid=rt.L*.47, center=pathAt(rt,mid,{});
  const overview=mode==='overview';
  // Wide fixture fits the playable polygon, not limited to the game's interactive zoom stop.
  CAM.dist=overview ? B.bh*3+90 : 90;
  CAM.mx=CAM.x=overview?0:center.x; CAM.mz=CAM.z=overview?0:center.z;
  CAM.man=true; CAM.zoom=CAM.mzoom=overview? CAM.base/(B.bh*3.1) : .85 / Math.max(1,Math.sqrt(total/200));
  function camera(){applyCamera(); if(overview){R.cam.far=CAM.dist+B.bh*3+90;R.cam.updateProjectionMatrix();}}
  camera(); updateViewBounds();
  const combat=mode==='combat', anchors=[]; let reinforce=null;
  if(combat || mode==='dense' || mode==='spread') {
    const loc=(i,n)=>{
      const r=mode==='spread'?i%B.routes.length:0, route=B.routes[r];
      const s=mode==='spread'?route.L*(.2+.56*(Math.floor(i/B.routes.length)+.5)/Math.ceil(n/B.routes.length)):
        mid+((i+.5)/n-.5)*12;
      return {r,route,s,p:pathAt(route,s,{})};
    };
    function addEnemy(i, replacement=false){
      const {r,s}=loc(i%enemies,enemies);
      const m=spawnMonster(['skel','knight','ghoul'][i%3],{route:r,s:replacement?mid-5+(i%9)*.3:s,lat:(i%5-2)*.34,hpMul:combat?1:10000});m.vis=true;
    }
    function addAlly(t){
      const f=spawnFootman(t),q=slotPos(f,{});
      Object.assign(f,{x:q.x,y:q.y,z:q.z,onRoad:true,state:'ready'});
      if(!combat) f.hp=f.maxHp=1e7;
    }
    for(let i=0;i<enemies;i++) addEnemy(i);
    for(let i=0;i<allies;){const {route,s,p}=loc(i,allies);const t={alive:true,lvl:2,yaw:0,recent:0,dealt:0,kills:0,men:[],
      mounts:{door:{}},w:()=>p,def:TOWER.guard,pad:{route,s,rx:p.x,rz:p.z}};
      anchors.push(t);t.capacity=Math.min(3,allies-i);
      for(let j=0;j<t.capacity;j++,i++) addAlly(t);
    }
    if(combat){
      // Four fixture-only pads beside the contact zone. Use the production models, targeting and projectiles.
      for(const [kind,along,side] of [['archer',-3,3],['archer',3,3],['bombard',-3,-4],['bombard',3,-4]]){
        const p=pathAt(rt,mid+along,{}),x=p.x-p.tz*side,z=p.z+p.tx*side;
        const pad={x,z,y:B.heightAt(x,z),face:Math.atan2(p.x-x,p.z-z)};
        const t=new Tower(pad,kind,G.towers.length);G.towers.push(t);t.finish();
      }
      let serial=enemies;
      reinforce=events=>{
        let living=0;for(const m of G.mons) if(!m.dead)living++;
        for(let i=living;i<enemies;i++){addEnemy(serial++,true);events.enemyReplacements++;}
        for(const t of anchors){
          for(let j=t.men.length-1;j>=0;j--)if(t.men[j].dead)t.men.splice(j,1);
          while(t.men.length<t.capacity){addAlly(t);events.allyReplacements++;}
        }
      };
    }
  }
  return {camera,reinforce};
}
function summary(a){ const s=a.slice().sort((x,y)=>x-y), q=f=>+s[Math.ceil(s.length*f)-1].toFixed(2);
  return {n:s.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)}; }
baseline.run=async (mode,speed,n,warm,total=200) => {
  const population=benchPopulation(mode,total);
  const {camera,reinforce}=fixture(mode,population), dt=1/60, sample={interval:[],step:[],units:[],submit:[],calls:[],triangles:[],onScreen:[],enemiesAlive:[],alliesAlive:[]};
  const gl=R.renderer.getContext(), v=new THREE.Vector3(), combat=!!reinforce;
  const events={enemyReplacements:0,allyReplacements:0,enemyDeaths:0,allyDeaths:0,peakArrows:0,peakShells:0,towerDamage:0};
  let last=0, enemyCount=0, allyCount=0;
  const towerDamage=()=>G.towers.reduce((sum,t)=>sum+t.dealt,0);
  for(let i=-warm;i<n;i++){
    const ts=await new Promise(requestAnimationFrame);
    if(i>0) sample.interval.push(ts-last); // charge this interval to the preceding sampled frame
    if(i===0){events.enemyReplacements=events.allyReplacements=0;events.enemyDeaths=-G.slain;events.allyDeaths=-footmanDeaths;events.leaks=-G.leaks;events.towerDamage=-towerDamage();}
    const t=performance.now();unitMs=0;
    for(let k=0;k<speed;k++){
      if(reinforce)reinforce(events);
      step(dt,dt,false,k===speed-1 && mode!=='overview');
      if(combat && i>=0){
        events.peakArrows=Math.max(events.peakArrows,G.arrows.length);events.peakShells=Math.max(events.peakShells,G.shells.length);
      }
    }
    const t1=performance.now(); if(mode==='overview') camera(); renderFrame(); UI.draw(); const t2=performance.now();
    if(i>=0){
      let visible=0;enemyCount=allyCount=0;
      function count(u){v.set(u.x,u.y+.6,u.z).project(R.cam);if(Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))<=1) visible++;}
      for(const m of G.mons)if(!m.dead){enemyCount++;count(m);}
      for(const f of G.men)if(!f.dead){allyCount++;count(f);}
      if(gl.isContextLost() || G.phase!=='play' || (combat ? enemyCount>population.enemies||allyCount>population.allies : enemyCount!==population.enemies||allyCount!==population.allies))throw Error('population/context/phase changed');
      sample.enemiesAlive.push(enemyCount);sample.alliesAlive.push(allyCount);sample.onScreen.push(visible);sample.units.push(unitMs);sample.step.push(t1-t);sample.submit.push(t2-t1);
      sample.calls.push(R.renderer.info.render.calls);sample.triangles.push(R.renderer.info.render.triangles);
    } last=ts;
  }
  sample.interval.push((await new Promise(requestAnimationFrame))-last);
  if(mode==='dense'&&Math.min(...sample.onScreen)!==total)throw Error(`同屏对照未通过：最少同屏 ${Math.min(...sample.onScreen)} / ${total} 人`);
  if(combat){
    events.enemyDeaths+=G.slain;events.allyDeaths+=footmanDeaths;events.leaks+=G.leaks;events.towerDamage+=towerDamage();
    if(!(events.peakArrows && events.peakShells && events.towerDamage>0 && events.enemyDeaths && events.enemyReplacements))throw Error('实战样本没有覆盖弓箭、炮弹、塔伤害、击杀与补兵，请延长采样');
  }
  const slow=[];let offscreenFrames=0;
  sample.interval.forEach((ms,i)=>{if(sample.onScreen[i]!==sample.enemiesAlive[i]+sample.alliesAlive[i])offscreenFrames++;
    if(ms>25)slow.push({frame:i+1,interval:+ms.toFixed(1),step:+sample.step[i].toFixed(2),submit:+sample.submit[i].toFixed(2),visible:sample.onScreen[i]});});
  // Separate completion-cost probe. Synchronous readback is deliberately NOT in the rAF loop.
  // Includes driver, draw submission and a one-pixel readback; not a GPU-only timer.
  const px=new Uint8Array(4), complete=[];
  for(let i=-2;i<12;i++){
    const t=performance.now();camera();renderFrame();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
    if(i>=0)complete.push(performance.now()-t);
  }
  return {mode,speed,population,syncRender:summary(complete),enemies:enemyCount,allies:allyCount,events:combat?events:undefined,
    offscreenFrames,minEnemies:Math.min(...sample.enemiesAlive),minAllies:Math.min(...sample.alliesAlive),slowOver25:slow.length,
    slowOver50:sample.interval.filter(t=>t>50).length,slowFrames:slow, minVisible:Math.min(...sample.onScreen),
    ...Object.fromEntries(Object.entries(sample).map(([k,a])=>[k,summary(a)]))};
};

// Outside build timing. Compare final static GPU attribute streams and the gameplay occlusion grid.
baseline.geometryCheck = () => {
  const board=G.B, hashes={}; let vertices=0;
  function fold(h, words) {
    for(let i=0;i<words.length;i++) h=Math.imul(h ^ words[i],16777619);
    return h>>>0;
  }
  board.group.traverse(o=>{
    if(!o.geometry) return;
    for(const [name,attribute] of Object.entries(o.geometry.attributes)) {
      const a=attribute.array;
      const words=a.BYTES_PER_ELEMENT===4 ? new Uint32Array(a.buffer,a.byteOffset,a.length) : new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
      hashes[name]=fold(hashes[name]??2166136261,words);
      if(name==='position') vertices+=attribute.count;
    }
  });
  const half=board.wbh, side=Math.round(2*half), heights=new Float32Array(side*side);
  for(let z=0;z<side;z++) for(let x=0;x<side;x++) heights[z*side+x]=board.topAt(x+.5-half,z+.5-half);
  return {vertices,positionHash:hashes.position.toString(16),attributeHashes:Object.fromEntries(Object.entries(hashes).map(([k,h])=>[k,h.toString(16)])),
    occlusionHash:fold(2166136261,new Uint32Array(heights.buffer)).toString(16),routes:board.routes.map(r=>r.n),pads:board.pads.length};
};

// Verify actual world lookups after finalization, including the mirrored procedural board.
baseline.chunkCheck = () => {
  const b=G.B, {size,side,first,last}=b.terrainGrid;
  function check(ok,what){if(!ok)throw Error('terrain grid: '+what);}
  check(first===Math.floor(-b.wbh/size) && last===Math.ceil(b.wbh/size)-1 && side**2===b.chunks.length,'extent');
  const probes=[-b.wbh-1,-b.wbh,-.001,0,.001,b.wbh,b.wbh+1];
  for(let i=first+1;i<=last;i++) probes.push(i*size-.001,i*size,i*size+.001);
  for(const x of probes) for(const z of probes){
    const c=b.chunkAt(x,z);
    check(c.i===clamp(Math.floor(x/size),first,last) && c.j===clamp(Math.floor(z/size),first,last),'boundary');
    check(c.cx===(c.i+.5)*size && c.cz===(c.j+.5)*size,'center');
  }
  const seen=new Set();
  for(const p of b.pieces)if(p.kind==='chunk'){
    const c=b.chunkAt(p.mesh.position.x,p.mesh.position.z);
    check(c.cx===p.cx && c.cz===p.cz && !seen.has(c),'mesh ownership');seen.add(c);
  }
  check(seen.size===b.chunks.length,'terrain coverage');
  step(1/60);applyCamera();renderFrame();
  check(!R.renderer.getContext().isContextLost(),'WebGL');
  return {map:b.custom?.id || 'random',mirrored:b.mirrored,halfExtent:b.wbh,size,side,chunks:seen.size,
    geometry:baseline.geometryCheck()};
};
