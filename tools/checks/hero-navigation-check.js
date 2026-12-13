// Exercise the same command planner, unit footprint, and timed walk as the game.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
// Avoid proxy global lookups during long path searches (Node 26 can crash in the VM accessor).
const ctx=Object.assign(vm.createContext(vm.constants?.DONT_CONTEXTIFY),{console,assert,THREE:{Color:class{}}});
for(const file of ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/combat/spatial-index','engine/world/navigation','game/behaviors/hero'])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../src',file+'.js'),'utf8'),ctx);
vm.runInContext(`const ROAD_HALF=1.2,B={wbh:60,gateWalk:[],roadSegs:[],pads:[],playSdfAt:()=>-2,dRoadAt:()=>10,heightAt:()=>0,yRoadAt:()=>0,waterSurfaceAt:()=>-2};
let denies=0;const UI={heroBlocked(){denies++;}},G={B,phase:'play',t:0,mons:[]},props=(list)=>{B.groundNav=null;B.propFootprints=list;};
const setup=()=>G.hero={x:0,y:0,z:0,yaw:0,rad:.3,ph:0,mv:0,def:{},stats:combatStats({moveSpeed:3.2}),atk:-1,scan:0,flash:0,flinch:0,cd:0};
function arrive(h,x,z,dt){for(let i=0;h.order && i<2000;i++){const a=h.x,b=h.z;G.t+=dt;updateHero(dt);
  assert(Number.isFinite(groundFloor(B,h.x,h.z,h.rad)));assert(Math.hypot(h.x-a,h.z-b)<=3.2*dt+.00001);}
  assert(Math.hypot(h.x-x,h.z-z)<.0001 && !h.order && !denies,'order stopped before destination');}
// A distant passage outside the normal corridor works in both directions.
const polySdf=(x,z)=>4-x;
B.custom={district:{access:{outside:[2,21],inside:[6,21]}}};B.district={};
// A mapped crossing must not displace a much shorter legal path around a prop.
props([[4,0,.9]]);
for(const x of [0,.07,-.07]){
 const h=setup();h.x=x;assert(heroMoveTo(12,0));
 assert(h.order.path.every(p=>Math.abs(p.z)<2.5));arrive(h,12,0,1/30);
}
props([[4,0,20,{scale:1,c:1,s:0,solids:[[0,0,.45,19]]}]]);
{const h=setup();assert(!heroMoveTo(12,0,6));assert(heroMoveTo(12,0));arrive(h,12,0,1/30);
 assert(heroMoveTo(0,0));arrive(h,0,0,1/30);}
B.custom=null;B.district=null;
// Only the finer lattice samples the narrow opening. A larger footprint on
// the same board cannot borrow the previous actor's cached clearance.
props([[5,0,60,{scale:1,c:1,s:0,solids:[[0,-30.05,.55,30],[0,30.8,.55,30]]}]]);
for(const x of [0,.07,-.07]){
 const h=setup();h.x=x;assert(heroMoveTo(14,0));arrive(h,14,0,1/30);
}
{const h=setup();h.rad=.46;assert.equal(heroMoveTo(14,0),null);}
// Single legal near escape, but no complete route on the old start-relative .65 grid.
props([[1.14,.63,.91],[.96,-1.05,.97],[-.4,-1.35,.88],[-1.21,.18,.55],[-1,-.07,.45]]);
for(const dt of [1/60,.1]){const h=setup();assert(Number.isFinite(groundFloor(B,0,0,h.rad)));assert(groundLineClear(B,0,0,-.325,.325,h.rad,0));
 const goal=heroMoveTo(8,2);assert(goal && !goal.adjusted && h.order.path.length>1);arrive(h,8,2,dt);}
// Long wall: pass an end outside the old fixed corridor. A truly sealed wall stays sealed.
props([[4,0,8,{scale:1,c:1,s:0,solids:[[0,0,.45,6.2]]}]]);let h=setup();assert(heroMoveTo(12,0));arrive(h,12,0,1/30);
props([[4,0,60,{scale:1,c:1,s:0,solids:[[0,0,.45,60]]}]]);h=setup();assert.equal(heroMoveTo(12,0),null);
// Original order passed the planner but is physically blocked when executed: automatic
// repair preserves order identity (and the marker), destination and collision, with no new click.
props([]);h=setup();assert(heroMoveTo(9,0));const order=h.order;props([[3,0,.8]]);arrive(h,9,0,1/60);assert.equal(order.repairs,1);
console.log('Hero navigation: passage fallback, short route, narrow gap, footprint cache, tight start, impassable wall, repair and arrival OK.');`,ctx);

// Player focus orders with the same terrain fixture, weapon cycles and automatic targeting.
vm.runInContext(`
const hits=[];
function strike(h,m){hits.push(m);}
function hero(basicAttack,obstacles=[]) {
  hits.length=G.mons.length=0;props(obstacles);
  const def={basicAttack,reach:.4,atkT:.5,passive:{tick(h){h.ticks++;}}};
  return Object.assign(setup(),{def,isHero:true,holdX:0,holdZ:0,ticks:0});
}
function enemy(x,extra={}) {
  const m={x,z:0,y:0,rad:.25,hitH:.7,hp:500,vis:true,...extra};G.mons.push(m);return m;
}
function tick(n=1){
  for(let i=0;i<n;i++) {G.t+=.05;rebuildMonGrid();updateHero(.05);
    const h=G.hero;assert(Number.isFinite(groundFloor(B,h.x,h.z,h.rad)));}
}
const melee={kind:'melee'}, bow={kind:'bow',range:6,air:true,fire:strike,sidearm:{range:2}};
// No free hits on the nearer enemy; pursue beyond the old guard post and around a solid prop.
h=hero(melee,[[4,0,1]]);let near=enemy(.5), m=enemy(10);
for(const bad of [{fly:true},{eth:true},{isMan:true},{isHero:true},{dead:true},{dying:1},{vis:false},{hp:0}])
  assert(!canOrderHeroAttack(h,{...m,...bad}));
tick();assert.equal(h.target,near);assert(heroAttackEnemy(m));tick();
assert(h.order.path.length>1);const walk=h.order;
m.z=4;tick(5);assert.equal(h.order,walk);tick(120);
assert(h.ticks===127 && hits.length>=2 && hits.every(v=>v===m));
assert(heroContact(h,m,h.rad+m.rad+h.def.reach));
m.dead=true;const stop=h.x;tick(20);assert(!h.attackOrder && !h.order && h.x===stop);
// A death before contact keeps the current detour, including its waypoint index.
h=hero(melee,[[4,0,1]]);m=enemy(14);assert(heroAttackEnemy(m));tick();
const detour=h.order;assert(detour.path.length>1);
for(let i=0;i<80 && detour.at===0;i++)tick();
assert(detour.at>0 && h.order===detour);m.hp=0;m.dying=1.9;tick();
assert(!h.attackOrder && h.order===detour && !h.target);arrive(h,14,0,.05);
tick(5);assert(h.holdX===14 && h.x===14 && !hits.length);
// During the straight melee approach there is no navigation order to retain.
h=hero(melee);m=enemy(3);assert(heroAttackEnemy(m));tick(3);
assert(!h.order && h.target===m && h.x>0);m.dead=true;tick();
assert(h.order && !h.target && !h.attackOrder);arrive(h,3,0,.05);
// A death before the first tick works too, and another player order still wins.
h=hero(melee);m=enemy(8);assert(heroAttackEnemy(m));m.dead=true;tick();
assert(h.order && h.holdX===8);assert(heroMoveTo(-2,0));arrive(h,-2,0,.05);
// A dual-weapon hero must not let a different ground contact steal the order.
h=hero(bow);near=enemy(.3);m=enemy(12,{fly:true,y:2});
assert(heroAttackEnemy(m));tick(60);assert(h.x>=6 && h.x<6.2 && h.weaponMode==='bow');
assert(hits.length && hits.every(v=>v===m));hits.length=0;
const ground=enemy(h.x+.65);assert(heroAttackEnemy(ground));tick(30);
assert(h.weaponMode==='melee' && hits.length && hits.every(v=>v===ground));
ground.x+=4;tick(30);assert(h.weaponMode==='bow' && h.target===ground && hits.every(v=>v===ground));
// Keep the selected spell recipient and the cast clock on repeat clicks. Loss allows the usual handoff.
const spell={kind:'spell',range:5,castTime:1,cooldown:.5,fire:strike};
h=hero(spell);near=enemy(1);m=enemy(4);assert(heroAttackEnemy(m));tick(10);
assert(h.castTarget===m && h.x===0);assert(heroAttackEnemy(m));tick(10);assert.deepEqual(hits,[m]);
tick(20);m.vis=false;tick(10);assert(!h.attackOrder && hits[1]===near);
// Movement replaces a chase. A death in transit continues past the spell's
// firing position to the last location, not the initial click or a nearby foe.
m.vis=true;m.x=15;assert(heroAttackEnemy(m));tick(5);assert(h.order);
assert(heroMoveTo(-3,0));tick(5);assert(!h.attackOrder && h.order && h.x<.1);
assert(heroAttackEnemy(m));tick(4);m.z=2;m.dead=true;tick();
assert(!h.attackOrder && h.order && !h.target && h.holdX===15 && h.holdZ===2);
m.z=8;arrive(h,15,2,.05);assert(hits.length===2);
h=hero(bow);m=enemy(12);assert(heroAttackEnemy(m));tick(3);m.vis=false;tick();
assert(!h.order && !h.attackOrder);
// A receding target shouldn't keep a slow cast permanently at the edge of range.
for(const speed of [.8,1.35,2.1]) {
  h=hero({...spell,castTime:1.6,range:6.4});m=enemy(9,{spdNow:speed});assert(heroAttackEnemy(m));
  for(let i=0;i<260 && !hits.length;i++){m.x+=speed*.05;tick();}
  assert.equal(hits[0],m);
}
assert.equal(denies,0);
h=hero(melee,[[4,0,60,{scale:1,c:1,s:0,solids:[[0,0,.45,60]]}]]);
assert(heroAttackEnemy(enemy(12)));tick(40);assert(!h.attackOrder && !h.order && denies===1 && !hits.length);
console.log('Hero orders: eligibility, detours, pursuit, target priority, sidearms, casting, cancellation and unreachable targets OK.');`,ctx);
