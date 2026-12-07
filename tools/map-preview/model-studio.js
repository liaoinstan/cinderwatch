// One renderer, independent scene/camera/instance pools. Never spawn a live unit or tick a tower.
function createModelStudio(redraw) {
  const $ = id => document.getElementById(id), category = $('model-category'), select = $('model-id'), tier = $('model-tier'), actions = $('model-actions'), info = $('model-info');
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(), root = new THREE.Group();
  scene.background = new THREE.Color(0x29333c); scene.add(root, new THREE.HemisphereLight(0xfff4df,0xa6bcce,1.9));
  const key = new THREE.DirectionalLight(0xffecd1,2.65); key.position.set(3,5,4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xc7dfff,1.5); rim.position.set(-3,2,-3); scene.add(rim);
  // Only the comparison subject gets a ground reference. Keep it out of fit bounds and model parts.
  const gaitFloor = new THREE.GridHelper(2.4, 12, 0x637078, 0x424e55);
  gaitFloor.visible = false; scene.add(gaitFloor);
  const gaitSelect = $('model-gait');
  const audit = createMotionAudition(redraw,setPaused), auditMode=$('audit-mode');
  let gaitSource = 'refined', drawnSource = null;
  const center = new THREE.Vector3(), identity = new THREE.Matrix4(), sky = new THREE.Color(.012,.022,.045);
  const header = document.querySelector('header'), sidebar = matchMedia('(min-width:720px)');
  let radius = 1, yaw, pitch, zoom, entry, tower, actor, eyes, action, age, clock = 0, paused = false, failure = false, windMotion = false;
  // Constructors attach batches to R.scene. Move only the kit pools to this scene; the pad
  // marker stays in the board pool. No model-only batches are visited by the map render loop.
  function construct(fn) {
    const mapScene = R.scene, palette = {...COL}, rng = soupRng;
    try { R.scene = scene; Object.assign(COL,COL0); soupRng = makeRng(703); return fn(); }
    finally { R.scene = mapScene; Object.assign(COL,palette); soupRng = rng; }
  }
  const start = PartBatch.all.length;
  let batches;
  try { construct(() => initKits(true)); } finally { batches = PartBatch.all.splice(start); }
  const entries = makeModelCatalog(), sharedMaterials = new Set(Object.values(MAT));
  function mesh(soup, material = MAT.world) { const m = new THREE.Mesh(soup.build(), material); root.add(m); return m; }
  function clear() {
    // Only root meshes are selection-owned. The kit geometries/materials are shared.
    const geo = new Set(), mat = new Set();
    root.traverse(o => { if (o.geometry) geo.add(o.geometry); if (o.material && !sharedMaterials.has(o.material)) mat.add(o.material); });
    root.clear(); geo.forEach(g => g.dispose()); mat.forEach(m => m.dispose());
    clearDebris(); tower = actor = eyes = null;
    for (const b of batches) { b.n = 0; b.end(); }
  }
  function build() {
    const d = entry.data, id = entry.id, rng = makeRng(37);
    if (entry.kind === 'actor') {
      actor = {x:0,y:0,z:0,yaw:0,scale:d.scaleAtLevel?.(0) ?? d.scale ?? 1,tint:d.tint,lseed:.4,ph:0,mv:0,atk:-1,def:Object.create(d),type:id,...entry.pose};
      if(d.motion?.walks) actor.walkClip=d.motion.walks[Math.floor(Math.random()*d.motion.walks.length)];
      if (d.eyePos && d.eye) {
        const geo = new THREE.SphereGeometry(d.eyePos[3]*actor.scale*.5,8,6), mat = new THREE.MeshBasicMaterial({color:new THREE.Color(...d.eye)});
        eyes = [-1,1].map(() => {const m = new THREE.Mesh(geo,mat); root.add(m); return m;});
      }
    } else if (entry.kind === 'tower') {
      const lvl = +tier.value, bp = buildTowerBlueprint(d,lvl);
      for (const p of bp.pieces) mesh(p.soup).position.y = p.y;
      tower = {group:root,archers:[],yaw:0,mounts:bp.mounts}; d.onFinish?.(tower,bp.mounts,lvl);
    } else if (entry.kind === 'prop') mesh(sampleProp(entry,rng));
    else if (entry.kind === 'structure') sampleStructure(id,rng,mesh);
  }
  function hasLunge() { return ['fur','bug','goo'].includes(entry.data.death) || entry.id === 'toad'; }
  function attackPoseTime(d,shoot) {
    if (d.basicAttack?.kind==='spell') return d.basicAttack.castTime/d.stats.castSpeed;
    const speed=shoot || d.basicAttack?.continuousBow ? d.stats?.rangedSpeed : d.stats?.meleeSpeed;
    return (d.atkT ?? .85)/(speed ?? 1);
  }
  function poseActor() {
    const e = actor, d = entry.data, walk = action === 'walk', shoot = action === 'shoot', volley = action === 'volley', strike = action === 'attack' || shoot || volley;
    if(d.basicAttack?.continuousBow) e.volleyActive=volley;
    if (d.basicAttack?.sidearm) e.weaponMode = shoot ? 'bow' : 'melee';
    const period=attackPoseTime(d,shoot), p = volley ? (age*(d.captainPassive ?? d.passive).rate/period)%1 : period ? sat(age/period) : 1, push = strike ? Math.sin(PI*p)**4 : 0;
    e.mv = walk ? 1 : strike && hasLunge() ? push : 0; e.ph = age * (walk ? (d.flap || 6.5) : d.fly ? 3 : .9);
    e.y = d.fly ? (walk ? .12 : .03) * (d.top || 1) * Math.sin(e.ph*.6) : 0;
    e.z = push * (d.rad || .2) * .6; e.hop = walk ? (age*1.55)%1 : strike ? p : 0;
    e.atk = strike ? p : -1; e.draw = strike && p<.68 ? p/.68 : 0; e.release=strike && p>=.68 ? (1-p)/.32 : 0; e.pitch = .12*e.draw;
    if(shoot || (strike && d.basicAttack?.continuousBow)){e.draw=p<.5?2*p:0;e.release=p>=.5?2*(1-p):0;}
    if (d.basicAttack?.kind==='spell') {
      const active=action==='attack', channel=active && age<period;
      e.stats=d.stats; e.casting=channel ? d.basicAttack : null;
      e.castProgress=channel ? p : 0; e.atk=channel ? p : -1;
      e.castReleasedAt=active && !channel ? clock-(age-period) : undefined;
    }
    e.cast = action === 'cast' ? Math.sin(PI*sat(age)) : 0; e.beat = age * (action === 'beat' ? 12 : 1);
    e.flinch = action === 'hit' ? Math.max(0,1-age*3) : 0; e.flash = action === 'hit' ? Math.max(0,1-age*5) : 0;
    const matrix = studioActorModel(e);
    const ey = d.eyePos;
    if (eyes) eyes.forEach((m,i) => { m.visible = true; m.position.set((i?1:-1)*ey[0],ey[1],ey[2]).applyMatrix4(matrix); });
  }
  function studioActorModel(e) {
    drawnSource = !gaitFloor.visible ? 'default' : gaitSource === 'ual' && action !== 'walk' && action !== 'idle' ? 'refined' : gaitSource;
    if (audit.enabled) { drawnSource='audition'; return entry.data.model(e,audit.rig); }
    return entry.data.model(e);
  }
  function poseTower() {
    const t = tower, p = sat(age), strike = action === 'attack', k = strike ? Math.max(0,1-Math.abs(p-.45)*4) : 0;
    for (const a of t.archers) {
      const e=a.e; [e.x,e.y,e.z] = a.l; e.yaw = strike ? 0 : Math.sin(clock*.5+a.l[0]*3)*.5; e.draw = strike && p<.68 ? p/.68 : 0; e.release=strike && p>=.68 ? (1-p)/.32 : 0; a.soldier.model(e);
    }
    if (t.barrel) {t.barrel.position.z = -.3*k*k; t.barrel.rotation.x = -.42-.1*k*k;}
    if (t.crystal) {
      t.core.rotation.y = clock; t.core.position.y = Math.sin(clock*1.6)*.05;
      t.shards.forEach((s,i) => {const a=clock*.7+i*TAU/t.shards.length; s.position.set(Math.cos(a)*.58,Math.sin(a*1.3)*.14-.05,Math.sin(a)*.58); s.rotation.y=-a*2;});
      if (t.ringG) t.ringG.rotation.y = -clock*.25; t.cmat.color.setRGB(.28*(1+4*k),.62*(1+4*k),1.15*(1+4*k));
    }
  }
  function death() {
    if (eyes) eyes.forEach(m => m.visible = false);
    const clips=actor.def.motion?.deaths;
    if(clips){actor.fallClip=clips[Math.floor(Math.random()*clips.length)]; actor.fallPhase=0;actor.atk=-1;actor.mv=actor.flash=actor.flinch=actor.release=actor.draw=0;return;}
    if (entry.data.death === 'wisp') return; // A single light core, not a ragdoll.
    if (entry.data.death === 'goo') {
      for (let i=0;i<10;i++) { const a=i*TAU/10, s=actor.scale; const m=new THREE.Matrix4().makeScale(s,s,s).setPosition(0,.25*s,0);
        addDebris(KIT.goo,m,null,Math.cos(a)*s,2+i%3,Math.sin(a)*s,0,1.8,{goo:1}); }
    } else shatter(studioActorModel,actor,[0,.8,0],{spread:Math.min(1.5,radius),life:.65});
  }
  const alwaysVisible = () => true, ground = () => 0;
  function pose(dt) {
    for (const b of batches) b.n = 0;
    if (actor) {
      if (action !== 'death') poseActor();
      else if(actor.def.motion?.deaths){actor.fallPhase=sat(age/actor.fallClip.seconds);entry.data.model(actor,rigFallenHumanoid);}
      else if (entry.data.death === 'wisp') entry.data.model({...actor, scale:actor.scale*Math.max(.001,1-sat(age/.65)), flash:1-sat(age/.3)});
      else updateDebris(dt,ground,null,alwaysVisible);
    }
    else if (tower) poseTower(); else if (entry.kind === 'part') entry.data.put(identity);
    for (const b of batches) b.end();
  }
  function measure() {
    const box = new THREE.Box3().setFromObject(root), temp = new THREE.Box3(), m = new THREE.Matrix4();
    for (const b of batches) for (const {mesh} of b.chunks) if (mesh.count) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      for (let i=0;i<mesh.count;i++) { mesh.getMatrixAt(i,m); box.union(temp.copy(mesh.geometry.boundingBox).applyMatrix4(m)); }
    }
    box.getCenter(center); radius = box.getSize(new THREE.Vector3()).length()*.5;
    if (!(radius > 0 && Number.isFinite(radius))) throw new Error('模型为空或含有无效坐标');
  }
  function home() { yaw=.62; pitch=.32; zoom=1; redraw(); }
  function actionLabels() {
    const out={idle:'待机'};
    if (actor) {
      out.walk=entry.data.fly?'飞行':entry.data.death==='goo'||entry.id==='toad'?'跳跃':'行走';
      if (entry.data.stats?.attackPower > 0 || entry.data.attackPose) out.attack = entry.data.attackPose==='bow'?'拉弓攻击':entry.data.attackPose==='spell'?'施法攻击':hasLunge()?'扑击示意':'攻击';
      if (entry.data.basicAttack?.continuousBow && (entry.data.captainPassive ?? entry.data.passive)?.rate) out.volley='火焰连射';
      if (entry.data.basicAttack?.sidearm) { out.attack='挥剑攻击'; out.shoot='拉弓射击'; }
      if (entry.id==='drummer') out.beat='击鼓'; if (entry.id==='necro') out.cast='施法';
      out.hit='受击'; out.death='死亡';
    } else if (tower?.archers.length || tower?.barrel || tower?.crystal) out.attack = tower.crystal?'蓄能':'攻击';
    return out;
  }
  function setAction(id) {
    clearDebris(); action=id; age=0;
    for (const button of actions.children) button.setAttribute('aria-pressed',String(button.value===id));
    if (actor && id==='attack' && entry.data.basicAttack?.pickFieldAmmo) actor.fieldAmmo=entry.data.basicAttack.pickFieldAmmo();
    if (id==='death') death();
  }
  function setPaused(value) { paused=value; $('model-motion').textContent=paused?'继续动画':'暂停动画'; $('model-motion').setAttribute('aria-pressed',String(paused)); }
  function choose() {
    const keepCamera=audit.enabled && Number.isFinite(yaw);
    entry=entries.find(e => e.category===category.value && e.id===select.value); clear(); failure=false; clock=0;
    gaitSource = gaitSelect.value = 'refined'; drawnSource = null;
    const motion=entry.data?.motion;
    const free=!!motion && auditMode.value==='free', compare=!!((entry.pose?.torch && motion?.torch || motion)?.idle);
    audit.enabled=false; // Fit the neutral figure once, not the current audition frame or death pose.
    $('audit-mode-label').hidden=!motion; $('audit-panel').hidden=!free; actions.hidden=free;
    gaitFloor.visible=free || compare;
    $('gait-label').hidden = $('gait-note').hidden = free || !compare;
    gaitSelect.querySelector('[value=ual]').hidden = entry.id !== 'foot';
    $('tier-label').hidden=entry.kind!=='tower'; actions.replaceChildren();
    info.dataset.state='ready'; info.textContent=`${entry.name} · ${entry.source} · ${entry.id}`;
    try {
      construct(build);
      const labels = actionLabels();
      if (actor || labels.attack) for (const [id,label] of Object.entries(labels)) {
        const b=document.createElement('button'); b.value=id; b.textContent=label; actions.append(b);
        b.onclick=() => { setPaused(false); setAction(id); redraw(); };
      }
      // Only aSurf.z > 0 is displaced by the world material's wind shader.
      windMotion = false;
      root.traverse(o => {
        const surf = o.geometry?.getAttribute('aSurf');
        if (!windMotion && o.material === MAT.world && surf) for (let i=0;i<surf.count;i++) if (surf.getZ(i)>0) {windMotion=true; break;}
      });
      $('model-motion').hidden = !(actor || labels.attack || windMotion);
      setAction('idle'); pose(0); measure(); audit.enabled=free;
      if(free){action='audition';pose(0);}
      if(free && keepCamera) redraw(); else home();
    } catch (e) { clear(); failure=true; info.dataset.state='error'; info.textContent=`${entry.source} (${entry.id})：${e.message}`; redraw(); }
  }
  for (const group of new Set(entries.map(e=>e.category))) category.add(new Option(group,group));
  const lastChoice = new Map([['怪物','skel'],['友方人物','foot']]);
  category.onchange=() => {
    if (entry) lastChoice.set(entry.category,entry.id);
    select.replaceChildren();
    for (const e of entries.filter(e=>e.category===category.value)) select.add(new Option(e.name===e.id?e.id:`${e.name} · ${e.id}`,e.id));
    const remembered = lastChoice.get(category.value);
    if (Array.from(select.options).some(o=>o.value===remembered)) select.value=remembered;
    choose();
  };
  auditMode.onchange=choose;
  gaitSelect.onchange=()=>{ if (!actor || !gaitFloor.visible) return;
    gaitSource=gaitSelect.value;
    const profile=entry.data.motion;
    actor.def.motion=gaitSource==='ual' ? {...profile,...PREVIEW_UAL_FOOT} : gaitSource==='legacy' ?
      {...profile,idle:null,walk:null,attack:null,hit:null,shot:null,spell:null,castMotion:null,torch:null} : profile;
    if (action==='death') setAction('death'); redraw(); };
  select.onchange=tier.onchange=choose; $('model-fit').onclick=home;
  $('model-motion').onclick=()=>{if(paused && audit.enabled && audit.ended)audit.rewind();setPaused(!paused); redraw();}; category.onchange();
  function draw(dt) {
    const mapTime=SH.uTime.value, cover=SH.uCover.value.x, wind=SH.uWind.value, mapSky=SH.uSky.value;
    const r=R.renderer, panel=header.getBoundingClientRect();
    const x=sidebar.matches ? Math.ceil((panel.right+6)*R.dpr) : 0, w=Math.max(1,R.dw-x);
    const h=sidebar.matches ? R.dh : Math.max(1,R.dh-Math.ceil((panel.bottom+6)*R.dpr)), aspect=w/h;
    try {
      if (paused) dt=0; if(audit.enabled)audit.tick(dt); clock+=dt; age+=dt;
      SH.uTime.value=clock; SH.uCover.value.x=0; SH.uWind.value=1; SH.uSky.value=sky;
      if (!failure) {
        if ((action==='death' && age>(actor?.fallClip?.seconds ?? (entry.data.death==='wisp' ? .8 : 2.4))) || ((action==='attack' || action==='shoot') && age>attackPoseTime(entry.data,action==='shoot')+(entry.data.motion?.castMotion?.followTime ?? 0)) || (action==='hit' && age>.6) || (action==='volley' && age>=(entry.data.captainPassive ?? entry.data.passive).duration) || (action==='cast' && age>1.1)) setAction('idle');
        pose(dt);
        const span=radius*(audit.enabled?1.50:1.22)/Math.min(1,aspect)/zoom, dist=radius*6;
        camera.top=span; camera.bottom=-span; camera.right=span*aspect; camera.left=-camera.right; camera.near=radius*.005; camera.far=radius*22;
        camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(dist).add(center);
        camera.lookAt(center); camera.updateProjectionMatrix();
      }
      r.setRenderTarget(null); r.setViewport(x,0,w,h); r.render(scene,camera);
    } finally { r.setViewport(0,0,R.dw,R.dh); SH.uTime.value=mapTime; SH.uWind.value=wind; SH.uCover.value.x=cover; SH.uSky.value=mapSky; }
  }
  return {draw, orbit(dx,dy){yaw-=dx*.009; pitch=clamp(pitch+dy*.007,-HPI+.01,HPI-.01);}, scale(delta){zoom=clamp(zoom*Math.exp(-delta*.0015),.3,6);},
    get animate(){return !paused && !failure && (actor || tower?.archers.length || tower?.crystal || action==='attack' || windMotion);},
    inspect:()=>({id:entry.id,action,age,drawnSource,audition:audit.enabled?audit.inspect():null,shin:gaitFloor.visible && action!=='death' ? _M[11].elements.join(',') : null,radius,yaw,pitch,zoom,parts:batches.reduce((n,b)=>n+b.n,0),camera:camera.position.toArray()})};
}
