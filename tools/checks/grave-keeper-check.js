// Fixed-clock mechanics on the real ground navigator and monster index, no renderer required.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({assert,console,THREE:{Color:class{}}});
const run=s=>vm.runInContext(s,ctx), load=s=>run(fs.readFileSync(path.resolve(__dirname,'../../src',s+'.js'),'utf8'));
for(const file of ['engine/core/math','engine/world/navigation','engine/combat/spatial-index','engine/combat/projectiles','game/rules/state','game/rules/allies','game/behaviors/hero','game/behaviors/gate-support','game/traits/hero-traits','game/behaviors/ally-combat','game/behaviors/retinue-spawn','game/behaviors/summon-retinue'])load(file);
run(`const SPEC={foot:{}}, HUMANOID={}, SKEL_EYE=[], MON={}, SOLDIER={}; const TRAIT=new Proxy({},{get(){return ()=>({})}});
function registerMonster(d){MON[d.id]=d} function registerSoldier(d){SOLDIER[d.id]=d}
const UI={heroSelected:null}, stageBattle=()=>null;
const ROAD_HALF=1.2, inView=()=>false,sfx=()=>{},fxTimed=()=>{},fxDust=()=>{},shatter=()=>{};
const hits=[]; function hitMonster(m,damage,kind){m.hp-=damage;hits.push(kind)}function strike(f,m,d){hitMonster(m,d,'sword')}
G.B={wbh:60,gateWalk:[],roadSegs:[],pads:[],playSdfAt:()=>-2,dRoadAt:()=>10,heightAt:()=>0,yRoadAt:()=>0,waterSurfaceAt:()=>-2};`);
for(const f of ['skel','knight','drummer'])load('content/monsters/'+f);
load('content/soldiers/hero-grave-keeper');
run(`const def=SOLDIER['hero-grave-keeper'],cfg=def.passive; const h=G.hero={isHero:true,x:0,y:0,z:0,yaw:0,def,rad:def.rad,scale:1,atk:-1,scan:0,cd:0,mv:0,ph:0};
MON.testBoss={...MON.knight,boss:true};cfg.roster.push('testBoss');
assert(!def.ability);G.paused=true;updateHero(.01);G.paused=false;updateHero(0);updateHero(.01,false);assert(!G.retinue);
updateHero(.01);const s=G.retinue,first=s.members.filter(Boolean);
const tick=dt=>{G.t+=dt;rebuildMonGrid();updateRetinueAnchor(s,dt);for(const f of G.men)if(!f.dead)summonThink(f,dt);};
const frames=(n)=>{for(let i=0;i<n;i++)tick(1/60);};
assert.equal(G.mons.length,0);assert.equal(s.count,4);assert.equal(s.rising,4);assert.equal(G.men.length,0);
const birth=first.map(f=>[f.x,f.z]);frames(40);hitAlly(first[0],999,0,0);assert.equal(first[0].hp,first[0].maxHp);
assert.deepEqual(first.map(f=>[f.x,f.z]),birth);assert.equal(G.men.length,0);frames(28);assert.equal(s.rising,0);assert.equal(G.men.length,4);
G.t=29.999;assert.equal(cfg.tick(h),0);G.t=30;assert.equal(cfg.tick(h),4);assert.equal(cfg.status().cd,30);frames(68);
const all=G.men.slice();assert.equal(new Set(all.map(f=>f.slot)).size,8);assert(all.every(f=>!f.def.boss && f.hp===2*f.def.hp));
assert(new Set(all.map(f=>f.def.id)).size>=2);G.t=630;assert.equal(cfg.tick(h),0);assert.equal(s.readyAt,60);
const gold=G.gold,kills=G.slain;hitAlly(first[0],999,0,0);assert.equal(s.count,7);assert.equal(cfg.tick(h),1);frames(68);
assert.equal(s.count,8);assert.equal(G.gold,gold);assert.equal(G.slain,kills);assert.equal(s.members[1],first[1]);
// One member spots an enemy. More distant members neither see it locally nor need to target the same opponent.
const enemy=(x,z)=>({def:{},vis:true,hp:9999,rad:.28,x,y:0,z,hitH:.8});
const m=enemy(4.9,0),alt=enemy(-1.2,3.9);G.mons=[m];
assert(s.members.some(f=>Math.hypot(f.x-m.x,f.z-m.z)>4.2));frames(30);
assert(s.members.every(f=>f.target===m),'isolated sentry calls all eight');
frames(210);assert(hits.includes('sword')&&m.foe);
// A real retreat cancels team combat, not merely the destination of an order.
h.order={};tick(.01);assert(s.members.some(f=>f.target===m));const was=hits.length;h.x=-8.8;tick(.01);
assert(s.members.every(f=>!f.target && f.atk<0 && f.rejoining));assert(!m.foe);
for(let i=0;i<225;i++)tick(1/60);assert.equal(hits.length,was);
h.order=null;frames(60);assert(s.members.every(f=>!f.rejoining && Math.hypot(f.x-h.x,f.z-h.z)<1.6));
// Hero-only alert and a local alternative in range of only some guards.
m.x=h.x+5.75;alt.x=h.x-1.2;G.mons=[m,alt];h.target=m;frames(3);
assert(s.members.every(f=>f.target===m||f.target===alt));assert(s.members.some(f=>f.target===alt)&&s.members.some(f=>f.target===m));
m.dead=alt.dead=true;h.target=null;G.mons=[];frames(90);
// Being attacked is also an alarm, even when nobody has independently chosen the attacker.
const ambush=enemy(h.x+5.9,0); G.mons=[ambush]; hitAlly(s.members[1],1,0,1,ambush);assert.equal(s.alert,ambush);
frames(2);assert(s.members.every(f=>f.target===ambush));ambush.dead=true;frames(70);
const flyer={...enemy(h.x+4,0),fly:true};G.mons=[flyer];h.target=flyer;const beforeFly=hits.length;frames(75);
assert.equal(hits.length,beforeFly);assert(s.members.every(f=>!f.target && Math.hypot(f.x-flyer.x,f.z-flyer.z)<3));
// A ground threat near the caster but outside the flyer/guards' scan radii.
const flank=enemy(h.x-5.5,0);G.mons=[flyer,flank];frames(35);
assert(s.members.every(f=>f.target===flank),'air alert must not hide a fight on the owner side');flank.dead=true;
// Hero switches from a still-live flyer to a ground target outside some guards' view.
const switched=enemy(h.x+5.7,0);G.mons=[flyer,switched];h.target=switched;frames(2);
assert.equal(s.alert,switched);assert(s.members.every(f=>f.target===switched));
hitAlly(h,1,0,0,flyer);assert.equal(s.alert,switched,'incoming attacks should not replace the current hero target');
h.target=null;flyer.dead=switched.dead=true;G.mons=[];frames(100);
// Long straight: actual per-frame displacement, not just a nonzero gait or the final position.
// After forming up, every guard stays behind the hero and advances every single 60Hz tick.
h.order={};for(let i=0;i<240;i++){h.x+=.05;const old=s.members.map(f=>f.x);tick(1/60);
 if(i>110) s.members.forEach((f,j)=>{assert(f.x<h.x-.9);assert(Math.abs((f.x-old[j])-.05)<.002,'stop-start following');});}
h.order=null;frames(120);for(const f of s.members){assert(Math.hypot(f.x-h.x-f.ox,f.z-h.z-f.oz)<.03,'guard the ring');}
// Actual solid obstacle, including turns: no jump, wall crossing or missing floor.
G.B.propFootprints=[[12,0,4,{scale:1,c:1,s:0,solids:[[0,0,.75,3]]}]];G.B.groundNav=null;
const march=(x,z)=>{h.order={};while(Math.hypot(x-h.x,z-h.z)>.001){const d=Math.hypot(x-h.x,z-h.z),q=Math.min(d,.09)/d;
 h.x+=(x-h.x)*q;h.z+=(z-h.z)*q;checkedTick();}h.order=null;};
function checkedTick(){const old=s.members.map(f=>[f.x,f.z]);tick(1/30);s.members.forEach((f,i)=>{assert(Number.isFinite(groundFloor(G.B,f.x,f.z,f.rad)));assert(Math.hypot(f.x-old[i][0],f.z-old[i][1])<.21,'jumped instead of following');});}
march(9,4.5);march(15,4.5);march(18,0);for(let i=0;i<150;i++)checkedTick();assert(s.members.every(f=>Math.hypot(f.x-h.x,f.z-h.z)<1.6));
// Lose the owner during a reinforcement cast, with both live and reserved members.
for (const f of s.members.slice(4)) hitAlly(f,999,0,0);
G.t=s.readyAt;assert.equal(cfg.tick(h),4);assert.equal(s.rising,4);
const lastSquad=s.members.slice(), readyAt=s.readyAt;
h.hp=1;hitAlly(h,2,0,0);assert(h.dead);assert.equal(s.count,0);assert.equal(s.rising,0);
assert(lastSquad.every(f=>f.hp===0 && f.dead && f.gone && !f.alive && !f.riseLeft));
assert.equal(s.readyAt,readyAt);
const newOwner=G.hero={...h,hp:240,dead:false,gone:false,alive:true,x:-15};
assert.equal(cfg.tick(newOwner),0);G.t=readyAt;assert.equal(cfg.tick(newOwner),4);
assert.equal(G.retinue.owner,newOwner);assert(G.retinue.members.filter(Boolean).every(f=>!lastSquad.includes(f)));
// Single target needs flight time, follows a moving target, never hits a bystander or redirects on death.
const target={x:5,y:0,z:0,hitH:1,hp:50},other={...target};G.mons=[target,other];
shootSpiritBolt(0,1,0,target,16,9);updateSpiritBolts(.1);assert.equal(target.hp,50);assert(G.spellBolts[0].x>0);
target.z=1;for(let i=0;i<24;i++)updateSpiritBolts(.05);assert.equal(target.hp,34);assert.equal(other.hp,50);assert.equal(G.spellBolts.length,0);
shootSpiritBolt(0,1,0,target,16,9);target.dead=true;updateSpiritBolts(1);assert.equal(G.spellBolts.length,0);assert.equal(other.hp,50);
console.log('Gravekeeper: auto-raise, untargetable assembly, double HP/cap/CD, marching cadence, idle ring, squad assist/retreat, corners, respawn and projectile OK');`);
