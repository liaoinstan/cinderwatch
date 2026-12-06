// No WebGL: exercise the shipping sampler, layer blends, support soles and blade path.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname,'../..');
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const three = html.match(/var THREE=\(function\(\)\{[\s\S]*?\}\)\(\);<\/script>/);
assert(three); const ctx = vm.createContext({assert, atob, console, registerKit(){}});
vm.runInContext(three[0].slice(0,-9),ctx);
for (const f of ['engine/core/math','engine/presentation/rigs','engine/presentation/rigid-motion','engine/presentation/humanoid-procedural','content/animations/procedural','content/animations/clips-shield','content/animations/clips-undead','content/animations/clips-battle','content/animations/clips-storm','content/animations/profiles']) {
  vm.runInContext(fs.readFileSync(path.join(root,'src',f+'.js'),'utf8'),ctx);
}
vm.runInContext(`
const KIT={item:{}}; const SH = {uTime:{value:0}}, blank={put(){}}, boots=[];
const kit={waistHeight:.145,boot:{put(m){boots.push(m.clone())}}};
for(const k of ['head','torso','pelvis','waist','uArm','lArm','uLeg','lLeg']) kit[k]=blank;
const e={def:{motion:HUMANOID.guard},x:0,y:0,z:0,yaw:0,scale:1,weapon:blank,shield:blank,ph:0,mv:0,atk:-1};
const v=new THREE.Vector3(), stats={};
for(const action of ['idle','walk','attack','hit','moving-hit','attack-hit']){
 let above=-Infinity,below=Infinity, gap=0;
 for(let i=0;i<=240;i++){
  const t=i/240; SH.uTime.value=t*2.5; e.ph=t*TAU; e.atk=action.startsWith('attack')?t:-1;
  e.mv=action==='walk'||action==='moving-hit'?1:0;
  e.flinch=action.includes('hit') ? 1-t : 0; boots.length=0;
  rigHumanoid(kit,SPEC.foot,e); assert.equal(boots.length,2);
  const ys=boots.map(m=>{let y=Infinity;for(const x of [-.055,.055])for(const z of [-.055,.145]) y=Math.min(y,v.set(x,-.035,z).applyMatrix4(m).y);return y});
  above=Math.max(above,Math.min(...ys));below=Math.min(below,...ys);gap=Math.max(gap,Math.max(...ys));
 }
 assert(Number.isFinite(below) && below>-.012 && above<.008,action+' support foot lost the ground: '+[below,above]);
 if(action==='idle'||action==='hit') assert(gap<.006,action+' lifted the standing foot');
 if(action==='walk') assert(gap>.05,'swing foot should clear the ground');
 stats[action]=[below,above,gap].map(x=>+x.toFixed(4));
}
// Measure in the facing direction, not a camera axis. Normal combat and the bridge
// showcase retime the same source swing to different contact beats.
for (const [yaw, beat] of [[0,.5],[Math.PI*.63,.53]]) {
 Object.assign(e,{yaw,visualContact:beat,mv:0,flinch:0,ph:0});
 const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)), contacts=[];
 for(let i=0;i<=500;i++){
  e.atk=i/500; SH.uTime.value=beat+e.atk*.6; boots.length=0; rigHumanoid(kit,SPEC.foot,e);
  const lead=v.subVectors(RIGOUT.tip,RIGOUT.handR).dot(forward);
  if(e.atk>=beat*.90 && e.atk<=beat+.015) assert(lead>.17,'hilt leads during the cut: '+[e.atk,lead]);
  const midBlade=(RIGOUT.handR.y+RIGOUT.tip.y)/2-e.y;
  if(i===Math.round(beat*500)) {
   assert(lead>.55,'blade not extended towards target at impact: '+lead);
   assert(midBlade>.93 && midBlade<1.18,'cut should cross a standing footman at torso height: '+midBlade);
  }
  if(e.atk>=beat-.025 && e.atk<=beat+.035) assert(midBlade>.82,'cut dropped towards the legs: '+midBlade);
  // A fixed ankle could still swivel the shoe. Track both its heel and toe,
  // including the idle blends before and after the strike.
  for(const [side,boot] of boots.entries()) for(const [end,z] of [-.055,.145].entries()) {
   v.set(0,-.035,z).applyMatrix4(boot); const id=side*2+end;
   if(!i) contacts[id]=v.clone();
   assert(Math.hypot(v.x-contacts[id].x,v.z-contacts[id].z)<.012,'sliding footprint: '+[e.atk,id]);
   assert(Math.abs(v.y-e.y)<.009,'toe or heel lost contact: '+[e.atk,id]);
  }
  assert(RIGOUT.tip.y>e.y,'sword tip went through the floor: '+e.atk);
 }
}
// The undead use different sole dimensions and weapon reach. Test their actual
// authored strike through the same sampler, including scaled armor and wraps.
const attached=new Set(), mount=name=>({put(m){ assert(m.elements.every(Number.isFinite), name); attached.add(name); }});
for (const name of ['torch','helm','plate','wraps','wrapHead']) KIT.item[name]=mount(name);
for(const [name,profile,scale] of [['skel',HUMANOID.bone,1],['knight',HUMANOID.knight,1.08],['mummy',HUMANOID.mummy,1.1]]) {
 const sword=name!=='mummy', knight=name==='knight', contacts=[];
 Object.assign(e,{def:{motion:profile},scale,yaw:0,visualContact:.5,mv:0,flinch:0,ph:0,
   weapon:sword?mount('sword'):null,wScale:knight?1.2:1,shield:knight?mount('shield'):null,
   torch:name==='skel',helm:knight,plate:knight,wraps:!sword});
 attached.clear();
 for (let i=0;i<=240;i++) {
   e.atk=i/240; SH.uTime.value=e.atk*.6; boots.length=0; rigHumanoid(kit,SPEC.skel,e);
   assert.equal(boots.length,2);
   for(const [side,boot] of boots.entries()) for(const [end,z] of [-.045,.145].entries()) {
     v.set(0,-.020,z).applyMatrix4(boot); const id=side*2+end;
     if(!i) contacts[id]=v.clone();
     assert(v.distanceTo(contacts[id])<.012*scale && Math.abs(v.y-e.y)<.010*scale,name+' strike foot: '+[i,id,v.y]);
   }
   if(i===120) {
     if(sword) {
       assert(RIGOUT.tip.z-RIGOUT.handR.z>.45*scale, name+' hilt-first strike');
       assert(Math.abs(RIGOUT.tip.distanceTo(RIGOUT.handR)-profile.tip*scale*e.wScale)<.001,name+' incorrect weapon reach');
     } else assert(RIGOUT.handR.z>.5*scale && RIGOUT.handR.y>.9*scale,name+' punch did not reach torso height');
   }
 }
 assert.deepEqual([...attached].sort(),(knight?['helm','plate','shield','sword']:sword?['sword','torch']:['wraps','wrapHead']).sort());
}
// Project-space edge is X, broad-face normal Z. Check actual posed tip travel at impact.
for(const [name,profile,sp] of [['guard',HUMANOID.guard,SPEC.foot],['hero',HUMANOID.hero,{...SPEC.foot,hip:.61,shX:.25}],['skeleton',HUMANOID.bone,SPEC.skel],['giant',HUMANOID.great,SPEC.skel]]){
  Object.assign(e,{def:{motion:profile},scale:1,mv:0,flinch:0,yaw:0,visualContact:.5,weapon:blank,wScale:1,torch:false,shield:null,helm:false,plate:false,wraps:false});
  const tips=[];let edge,flat;
  for(const t of [.495,.50,.505]){e.atk=t;rigHumanoid(kit,sp,e);tips.push(RIGOUT.tip.clone());if(t===.50){edge=new THREE.Vector3().setFromMatrixColumn(_M[8],0);flat=new THREE.Vector3().setFromMatrixColumn(_M[8],2);}}
  const vel=tips[2].sub(tips[0]).normalize();assert(Math.abs(vel.dot(edge))>2*Math.abs(vel.dot(flat)),name+' strikes with flat: '+[vel.dot(edge),vel.dot(flat)]);
}
Object.assign(e,{def:{motion:HUMANOID.great},atk:-1,mv:1});
for(let i=0;i<48;i++){e.ph=TAU*i/48;rigHumanoid(kit,SPEC.skel,e);assert(v.set(0,-.12,0).applyMatrix4(_M[8]).distanceTo(RIGOUT.handL)<.003,'second hand leaves the greatsword during march');}
// Exercise the same display inputs as combat, not the sword's half-swing proxy.
const mage=HUMANOID.staffHero, mageRig={...SPEC.foot,hip:.61,shX:.25},socket=v.clone().fromArray(mage.socket);
Object.assign(e,{def:{motion:mage},atk:-1,mv:0,flinch:0,yaw:0,ph:0,scale:1});
for(const [base,speed] of [[1.6,1],[.35,1],[.7,2],[3.2,1]]) {
 const duration=base/speed, spell={castTime:base};e.stats={castSpeed:speed};e.castReleasedAt=undefined;
 let last=null,sole=null;
 for(let i=0;i<=1000;i++) {
   const p=i/1000;SH.uTime.value=p*duration;e.casting=i<1000?spell:null;e.castProgress=i<1000?p:0;
   if(!e.casting) e.castReleasedAt=SH.uTime.value;
   boots.length=0;rigHumanoid(kit,mageRig,e);
   if(!i) sole=boots.map(b=>b.clone());
   for(let j=0;j<2;j++) assert(boots[j].elements.every((n,k)=>Math.abs(n-sole[j].elements[k])<.001),'feet slid during cast');
   if(p<=.8) assert(RIGOUT.tip.distanceTo(socket)>.40,'staff struck before charge finished: '+[base,p]);
   if(last) assert(RIGOUT.tip.distanceTo(last)<.09,'staff jumps between phases: '+[base,p]);
   last=RIGOUT.tip.clone();
 }
 assert(last.distanceTo(socket)<.0001,'discharge must start at the posed crystal');
 SH.uTime.value+=mage.castMotion.followTime*.55;rigHumanoid(kit,mageRig,e);
 assert(RIGOUT.tip.distanceTo(socket)>.10,'release did not follow through');
}
// Instant discharge (also hit on that tick), then a new channel overlapping recovery.
e.casting=null;e.flinch=.9;e.castReleasedAt=SH.uTime.value;rigHumanoid(kit,mageRig,e);
assert(RIGOUT.tip.distanceTo(socket)<.0001,'instant or hit-react displaced release');
e.flinch=0;e.casting={castTime:.35};e.castProgress=.7;SH.uTime.value+=.245;rigHumanoid(kit,mageRig,e);
assert(RIGOUT.tip.distanceTo(socket)>.40,'old follow-through overrode next cast');
e.casting=null;e.castReleasedAt=undefined;
console.log('Staff: grounded lift/loop/contact/follow-through, short, long, fast, instant and consecutive casts OK');
const held=[],strings=[];KIT.arrow={put(m){held.push(m.clone());}};KIT.item.bow={put(){},stave:blank,string:{put(m){strings.push(m.clone());}}};
Object.assign(e,{def:{motion:HUMANOID.bowman},bow:true,draw:1,release:0,atk:-1,pitch:.18,weapon:null});rigHumanoid(kit,SPEC.foot,e);
assert.equal(held.length,1);assert.equal(strings.length,2);
assert(RIGOUT.handL.z-RIGOUT.handR.z>.39 && RIGOUT.handR.y>1,'full draw is not anchored near the face');
for(const m of strings)assert(v.set(0,.5,0).applyMatrix4(m).distanceTo(RIGOUT.handR)<1e-5,'string not held by right hand');
e.draw=0;e.release=1;rigHumanoid(kit,SPEC.foot,e);assert.equal(held.length,1,'second arrow after release');
assert.equal(HUMANOID.hero.hit,BATTLE_CLIPS.head);assert.equal(HUMANOID.heavy.hit,HUMANOID.guard.hit);
console.log('Blade edges, drawn string/nock and release: OK');
console.log('Undead strikes, weapon reach, attachments and planted soles: OK');
console.log('Support sole min/max and highest swing sole (world units, scale 1):',stats);
`,ctx);
