// Actual recipes and FX update path; capture existing batch submissions, not screenshots.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../src'), ctx=vm.createContext({assert,THREE:{Vector3:class {},Color:class {}}});
const run=s=>vm.runInContext(s,ctx), load=file=>run(fs.readFileSync(path.join(root,file),'utf8'));
for(const f of ['engine/core/math','engine/core/registry','engine/presentation/effects']) load(f+'.js');
const files=fs.readdirSync(path.join(root,'content/effects'));
for(const file of files.sort((a,b)=>Number(a.startsWith('prod_'))-Number(b.startsWith('prod_')))) {
  load('content/effects/'+file);
  const id=file.replace(/^prod_/, '').slice(0,-3), def=run('EFFECTS['+JSON.stringify(id)+']');
  assert.ok(def,file); assert.equal(!!def.product,file.startsWith('prod_'),file);
}
run(`
const CAM={yaw:0,elev:0}, inView=x=>Math.abs(x)<20;
function batch(){return {entries:[],begin(){this.entries.length=0;},push(...args){this.entries.push(args);},end(){}};}
FX.add=batch(); FX.segs=batch(); FX.alpha=batch(); FX.decals={clear(){},update(){}};
const actor={x:0,y:0,z:0,scale:1.2}, buddy={x:6,y:1,z:2,scale:.8};
const start=dt=>updateFX(dt,0);
const flame=EFFECTS['beacon-fire'].play(actor);assert.equal(flame.layers,3);assert.equal(flame.smoke,5);
const vent=EFFECTS['ember-vent'].play(buddy); assert.equal(vent.layers,0);assert.equal(vent.smoke,1.3);removeFlame(flame);removeFlame(vent);
const hand=EFFECTS['hand-torch'].play(actor), bomb=EFFECTS['bomber-fire'].play(buddy);
assert.equal(hand.size,.36);assert.equal(bomb.size,.3);assert.equal(hand.embers,.45);removeFlame(hand);removeFlame(bomb);
EFFECTS['chain-lightning'].play([0,1,0],[2,2,3],2);
assert.equal(FX.bolts.length,1);assert.equal(FX.parts.length,5);assert.equal(FX.timed.length,1);clearFX();
registerEffect({id:'fixture-beam',kind:'attached',play(p){attachFX(p,2,3,(p,t,s)=>pushLightColumn(p.x,p.y,p.z,.2*s,1.1*s,0,0,2,.4,12,t));}});
EFFECTS['level-up'].play(actor); EFFECTS['fixture-beam'].play(buddy);
start(.1);Object.assign(actor,{x:2,y:1,z:3});endFX(.1); // movement happened AFTER updateFX
const rings=()=>FX.add.entries.filter(a=>a[11]===4 && a[14]===1), arrow=()=>FX.segs.entries.filter(a=>a[8]>0);
const veils=()=>FX.add.entries.filter(a=>a[11]===8 && a[7]>0), blue=()=>FX.add.entries.filter(a=>a[11]===8 && a[7]===0);
const assertVeil=(v,r)=>{assert.deepEqual(v.slice(0,3),r.slice(0,3));assert(Math.abs(v[3]*1.6-r[3])<1e-9);assert.equal(v[14],0);};
const assertRing=(r)=>{assert.deepEqual(r.slice(0,3),[actor.x,actor.y+.08,actor.z]);assert.equal(r[3],-r[4]);};
assert.equal(rings().length,1);assertRing(rings()[0]);const firstWidth=rings()[0][3];
assert.equal(veils().length,1);assertVeil(veils()[0],rings()[0]);
assert.equal(blue().length,1);assert.deepEqual(blue()[0].slice(0,5),[buddy.x,buddy.y,buddy.z,.4*buddy.scale,1.1*buddy.scale]);
assert.deepEqual(blue()[0].slice(7,12),[0,0,2,.4,8]);
// Overlap: the first front is taller, narrower and fainter; both layers and the ascending arrow move this frame.
CAM.yaw=Math.PI/2;CAM.elev=.55;start(.46);Object.assign(actor,{x:-2,y:2,z:4});endFX(.46);
assert.equal(FX.add.entries.length-blue().length,4);assert.equal(rings().length,2);rings().forEach(assertRing);
assert.equal(veils().length,2);veils().forEach((v,i)=>assertVeil(v,rings()[i]));
assert(veils()[0][4]>veils()[1][4] && veils()[0][13]>veils()[1][13]);
assert(rings()[0][3]>firstWidth && rings()[0][3]<rings()[1][3]);assert(rings()[0][10]<rings()[1][10]);
const [stem,left,right]=arrow();assert.equal(arrow().length,3);assert(stem[5]>stem[1] && left[5]>left[1] && right[5]>right[1]);
assert(Math.abs(stem[0]-(actor.x+.50*actor.scale))<1e-9);assert(Math.abs(stem[2]-actor.z)<1e-9);
assert(left[2]>stem[2] && right[2]<stem[2]);assert.deepEqual(left.slice(4,7),right.slice(4,7));
const arrowY=left[5],outerWidth=rings()[1][3];start(.46);endFX(.46);
assert.equal(rings().length,1);assert(rings()[0][3]>outerWidth && arrow()[1][5]>arrowY);
actor.x=80;start(.1);endFX(.1);assert.equal(FX.segs.entries.length,0);assert.equal(FX.add.entries.length,1);assert.equal(blue().length,1);
actor.x=-4;start(.03);endFX(.03);assertRing(rings()[0]);assert(rings()[0][10]<.5);
buddy.dead=true;start(.02);endFX(.02);assert.equal(FX.attached.length,1);assert.equal(blue().length,0);
actor.x=80;start(.19);endFX(.19);assert.equal(FX.attached.length,0);
assert.equal(FX.parts.length+FX.smokes.length+FX.timed.length+FX.bolts.length,0);
// Proportions stay uniform across actor scales: no distance-to-height distortion.
FX.add.begin();FX.segs.begin();EFFECTS['level-up'].draw(actor,.44,1);
const unitVeil=veils()[0],unitRing=FX.add.entries.find(a=>a[11]===4),unitStem=FX.segs.entries.find(a=>a[8]>0);
FX.add.begin();FX.segs.begin();EFFECTS['level-up'].draw(actor,.44,2);
const tallVeil=veils()[0],tallRing=FX.add.entries.find(a=>a[11]===4),tallStem=FX.segs.entries.find(a=>a[8]>0);
assert.equal(tallVeil[3],unitVeil[3]*2);assert.equal(tallVeil[4],unitVeil[4]*2);
assert.equal(tallRing[3],unitRing[3]*2);assert.equal(tallRing[4],unitRing[4]*2);
assert(Math.abs((tallStem[5]-tallStem[1])-2*(unitStem[5]-unitStem[1]))<1e-9);
EFFECTS['level-up'].play(actor); actor.gone=true;start(0);endFX(0);assert.equal(FX.attached.length,0);
actor.gone=false;EFFECTS['level-up'].play(actor);clearFX();assert.equal(FX.attached.length,0);
`);
console.log('Effects: standalone registrations, flame variants, lightning, overlapping gold pulses, rising camera-facing arrow, bounded batch cost and same-frame movement, offscreen return/expiry, removal, clear and independent beam OK.');

// Execute the actual cast socket, single-target homing simulation and new product together.
load('game/behaviors/hero.js'); load('engine/combat/casting.js'); load('engine/combat/projectiles.js');
run(`
const G={spellBolts:[]}, hitMonster=(m,dmg)=>{m.hp-=dmg;};
const spell={projectileEffect:'fire-missile',castTime:1}, caster={x:1,y:2,z:3,yaw:0,scale:.8,def:{motion:{socket:[.5,1,.2]}},stats:{castSpeed:1}};
const m={x:4,y:1,z:4,hitH:1,hp:50}, missile=EFFECTS[spell.projectileEffect];
FX.groundAt=(x,z)=>.2*x+.1*z;
const gather=t=>{assert.equal(advanceUnitCast(caster,spell,m,t),-1);FX.add.begin();drawProjectileCharge(caster,t);return FX.add.entries;};
const glow=gather(.2)[2];caster.x+=.25;const charged=gather(.5);assert.equal(charged.length,4);
assert(charged[2][3]>glow[3]);assert.deepEqual(charged[3].slice(0,3),[caster.x+.4,caster.y+.8,caster.z+.16]);
resetUnitCast(caster);assert.equal(FX.flames.length+FX.timed.length+FX.attached.length+G.spellBolts.length,0);
// A second caster opts into the existing uncharged product; no fire glow or ground pool leaks.
const otherCaster={casting:{projectileEffect:'soul-bolt'}};FX.add.begin();drawProjectileCharge(otherCaster,.1);assert.equal(FX.add.entries.length,0);
assert.equal(advanceUnitCast(caster,spell,m,1),0);const o=heroSpellOrigin(caster);
shootSpiritBolt(o.x,o.y,o.z,m,12,4,missile);shootSpiritBolt(-4,2,1,m,1,2,EFFECTS['soul-bolt']);
for(let i=0;i<3;i++) {
  FX.add.begin();FX.segs.begin();updateSpiritBolts(.1);const b=G.spellBolts[0], pools=FX.add.entries.filter(s=>s[14]);
  assert.equal(FX.add.entries.length,6);assert.equal(FX.segs.entries.length,2);assert.equal(pools.length,1);
  const p=pools[0];assert.deepEqual(p.slice(0,3),[b.x,FX.groundAt(b.x,b.z)+.065,b.z]);assert.equal(p[3],-p[4]);
  assert.equal(FX.timed.length,0);m.z+=.1;
}
updateSpiritBolts(1);assert.equal(m.hp,38);assert.equal(G.spellBolts.length,1);assert.deepEqual(FX.timed.map(s=>s.type),[3,5,4]);
assert.deepEqual(FX.timed.slice(0,2).map(s=>[s.x,s.y,s.z]),[[m.x,m.y+m.hitH,m.z],[m.x,m.y+m.hitH,m.z]]);
assert.equal(FX.timed[2].y,FX.groundAt(m.x,m.z)+.065);assert(FX.timed[2].h<0);assert.equal(FX.parts.length,8);
m.dead=true;updateSpiritBolts(1);assert.equal(G.spellBolts.length,0);assert.equal(FX.timed.length,3); // no second impact
start(2);endFX(2);assert.equal(FX.timed.length+FX.parts.length+FX.smokes.length,0);FX.groundAt=()=>0;clearFX();
`);
console.log('Fire missile: cancellable socket charge, shared flight with an uncharged spell, moving ground pool, single contact burst and expiry OK.');

// Real monster definitions and a second, deliberately different user of the same abilities.
load('engine/combat/stats.js'); load('game/traits/monster-traits.js');
run(`const HUMANOID={},OGRE_EYE=[],SKEL_EYE=[];`);
for(const file of ['boss-jotun','boss-colossus','wraith','drummer','necro','boss-king']) load('content/monsters/'+file+'.js');
run(`
LT.flashes.push({t:1,l:{position:{set(){}},color:{set(){}}}});
const sounds=[],stuns=[],world={sfx:(...a)=>sounds.push(a),stunTowers:(...a)=>stuns.push(a)};
const unit=d=>({def:d,x:0,y:0,z:0,hitH:1,scale:1,vis:true,gT:0,spdK:1,hp:29,maxHp:100,beat:0});
const hook=(m,k,...args)=>{for(const f of m.def._hooks[k]) f(m,...args);};
const frost=unit(MON.jotun); hook(frost,'onSpawn'); hook(frost,'onTick',6,world);
assert.deepEqual(stuns,[[0,0,5.2,1.8]]); assert.equal(FX.timed[0].w,10.4); assert.equal(frost.stT,10); clearFX();
const magma=unit(MON.colossus); hook(magma,'onTick',.1,world); assert.equal(magma.spdK,1.25);
assert.equal(FX.parts.length,40); magma.spdK=1; hook(magma,'onTick',.1,world); assert.equal(FX.parts.length,40); clearFX();
const ghost=unit(MON.wraith); hook(ghost,'onTick',.1,world);
const damage=(m,school)=>{const hit={dmg:12,school}; hook(m,'onHurt',hit); return hit;};
assert(damage(ghost,'physical').dodged); assert.equal(damage(ghost,'magic').dmg,6); hook(ghost,'onTick',2,world); assert(!damage(ghost,'physical').dodged);
clearFX();
const repaints=[];registerProductEffect({id:'fixture-state',kind:'state',play(m,t,on){repaints.push(on);}});
registerMonster({id:'fixture-combined',traits:[TRAIT.enrage(.4,1.5,'fixture-state'),TRAIT.ghostPhase(.3,1,false)]});
const both=unit(MON['fixture-combined']); hook(both,'onTick',.1,world);hook(both,'onDraw',.1,world);
assert.deepEqual(repaints,[true]);assert.equal(both.spdK,1.5);assert(damage(both,'physical').dodged);assert(!FX.parts.length && !FX.timed.length);
const drummer=unit(MON.drummer),near={...drummer,x:3,haste:0},far={...near,x:4},boss={...near,def:MON.king};
world.aoeMonsters=(x,z,r,fn)=>{assert.equal(r,3.4);[near,far,boss].forEach(fn);};
hook(drummer,'onTick',1,world);assert.deepEqual([near.haste,far.haste,boss.haste],[.3,0,0]);assert.equal(FX.timed[0].w,3.4*1.5);clearFX();
MON.skel={};world.monsters=[];const necro=unit(MON.necro);hook(necro,'onSpawn');
world.spawn=()=>null;hook(necro,'onTick',8,world);assert.equal(FX.timed.length,0);
world.spawn=()=>buddy;hook(necro,'onTick',8,world);assert.equal(FX.timed.length,2);assert(FX.timed.every(e=>e.x===buddy.x));
const king=unit(MON.king);king.cast=necro.cast=1; FX.add.begin();hook(necro,'onDraw');hook(king,'onDraw');
assert.deepEqual(FX.add.entries.map(e=>e.slice(7,10)),[[.4,1.6,.6],[.4,1.5,1.3]]);
clearFX();EFFECTS['explosion'].play(frost,.5,1);assert.deepEqual(FX.timed.map(e=>e.type),[3,5,4]);assert.equal(FX.timed[2].w,2.7);
`);
console.log('Combat effects: stomp radius, rage onset, immunity, independent/composed states, drum area, two caster colors and shared burst OK.');
