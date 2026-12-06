// Fixed-clock integration; use the same stats, hit paths, hero controller and cast slot as the game.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({assert,console,THREE:{Color:class{}}});
const run=s=>vm.runInContext(s,ctx);
for(const name of ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/core/registry',
  'engine/combat/spatial-index','engine/combat/units','game/rules/allies','game/behaviors/hero','game/traits/monster-traits'])
  run(fs.readFileSync(path.resolve(__dirname,'../../src',name+'.js'),'utf8'));
run(`
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
const G={phase:'play',t:0,mons:[],B:{dRoadAt:()=>0}},ROAD_HALF=1;
const groundFloor=()=>0,groundLineClear=()=>true,planGroundOrder=(b,h,x,z)=>[{x,z}],fxTimed=()=>{};
const model=()=>{}, clock=dt=>{G.t+=dt;updateHero(dt);};
assert.throws(()=>combatStats({arrowResist:.5}));assert.throws(()=>combatStats({castSpeed:0}));
assert.throws(()=>registerSoldier({id:'bad',model,basicAttack:{kind:'spell',fire(){},castTime:0,cooldown:0}}));
const s=combatStats({maxHp:100,attackPower:10,moveSpeed:2,regen:.08,physicalResist:.4,magicResist:.2,slowResist:.5});
registerMonster({id:'armored',stats:s,model});
const ally={def:{},stats:s,hp:100,maxHp:100,target:{hp:20},atk:.5,foes:3}, m={...ally,def:MON.armored,mass:1};
const tower={dealt:0,recent:0};
for(const [kind,school,net] of [['arrow','physical',6],['arrow','magic',8],['sword','physical',6],['bolt','magic',8],['blast','physical',6]]) {
  const old=ally.hp;hitAlly(ally,10,0,0,null,school);hitMonster(m,10,kind,0,0,tower,school);
  close(old-ally.hp,net);close(m.hp,ally.hp);close(tower.dealt,100-m.hp);
}
for(const u of [ally,m]) {
  const old=u.hp;regenerateUnit(u,.5,4);close(u.hp,old);
  regenerateUnit(u,.5,4.25);close(u.hp,old+2); // Only a quarter-second beyond the delay.
  u.stats=combatStats({physicalResist:1},s);assert.equal(takeUnitDamage(u,20,'physical',5),0);assert.equal(u.hitAt,0);
  applyUnitSlow(u,.4,2);close(unitMoveSpeed(u),1.6);tickUnitSlow(u,1.9);close(unitMoveSpeed(u),1.6);tickUnitSlow(u,.11);close(unitMoveSpeed(u),2);
  u.hp=0;regenerateUnit(u,10,20);close(u.hp,0);
}
const enemy={x:2,z:0,y:0,vis:true,hp:1000,hitH:1},events=[];
function setup(castTime,cooldown,castSpeed=1,passive=null){
  const spell={kind:'spell',range:8,air:true,castTime,cooldown,fire(h,m){events.push(['bolt',G.t,m]);}};
  G.t=0;events.length=0;G.mons=[enemy];Object.assign(enemy,{vis:true,dead:false,dying:false,hp:1000,x:2});rebuildMonGrid();
  const h=G.hero={def:{basicAttack:spell,passive},stats:combatStats({castSpeed},s),x:0,z:0,y:0,yaw:0,ph:0,mv:0,cd:0,scan:0,atk:-1,flash:0,flinch:0,rad:.3};return h;
}
for(const hz of [20,30,60,100]) {
  setup(1.6,0);for(let i=0;i<hz*8;i++)clock(1/hz);
  assert.equal(events.length,5);events.forEach((e,i)=>close(e[1],(i+1)*1.6));
  setup(.35,.85,2);for(let i=0;i<hz*5;i++)clock(1/hz);
  assert.equal(events.length,5);events.forEach((e,i)=>assert(Math.abs(e[1]-(.175+1.025*i))<=1/hz+1e-8));
}
let h=setup(.35,.85);clock(.2);close(h.castProgress,.2/.35);assert(h.casting);heroMoveTo(.1,0);assert(!h.casting && h.cd<=0);
clock(.1);assert(!h.order);clock(.34);assert(!events.length);clock(.01);assert.equal(events.length,1);close(h.cd,.85);
heroMoveTo(.2,0);clock(.1);close(h.cd,.75);clock(.74);assert(!h.casting);clock(.02);assert(h.casting);close(h.castProgress,.01/.35);
enemy.vis=false;clock(.01);assert(!h.casting && events.length===1);
h=setup(0,1);clock(.01);assert(!h.casting && !h.castProgress && events.length===1);close(h.castReleasedAt,G.t);
heroMoveTo(.1,0);assert.equal(h.castReleasedAt,undefined,'a release pose must not lock movement');
// Both a continuous caster and a short-cast/cooldown caster can hand off, even on
// the release tick. Do not scan every frame, switch off a valid lock or fire twice.
const query=forNearMons;let scans=0;
forNearMons=(...args)=>{scans++;query(...args);};
for(const [duration,cooldown,tail] of [[1.6,0,.01],[.35,.85,.18]]) {
  h=setup(duration,cooldown);h.def.basicAttack.air=false;scans=0;clock(duration-tail);assert.equal(scans,1);
  const fresh=(x,z,flags)=>({...enemy,x,z,...flags});
  const near=fresh(-2,0),far=fresh(3,1),invalid=[fresh(.1,0,{vis:false}),fresh(.2,0,{fly:true}),fresh(.3,0,{dying:true}),fresh(.4,0,{hp:0}),fresh(8.1,0)];
  G.mons.push(near,far,...invalid);rebuildMonGrid();
  clock(.003);assert.equal(h.target,enemy);assert.equal(scans,1); // lock still valid
  enemy.dead=true;h.scan=10;clock(.004);assert.equal(scans,2);assert.equal(h.castTarget,near);assert.equal(h.target,near);
  close(h.castProgress,(duration-tail+.007)/duration);assert.equal(events.length,0);
  near.hp=0;clock(tail-.007);assert.equal(scans,3);assert.equal(events.length,1);assert.equal(events[0][2],far);
  close(events[0][1],duration);close(h.cd,cooldown);close(h.castReleasedAt,G.t);close(h.yaw,Math.atan2(far.x,far.z));
}
h=setup(.4,.8);clock(.3);enemy.x=9;h.scan=10;scans=0;clock(.03);assert.equal(scans,1);
assert(!h.casting && !h.target && !h.castTarget && !h.castProgress && h.cd<=0 && h.castReleasedAt==null);
clock(.02);assert.equal(scans,1);enemy.x=1;rebuildMonGrid();clock(.17);assert.equal(scans,2);
close(h.castProgress,.17/.4);assert.equal(events.length,0);
// A ready utility waits for this bolt, then takes the single slot. Moving cancels it with no cooldown.
let due=false;const utility={castTime:.7,fire(){due=false;events.push(['raise',G.t]);}};
h=setup(.35,.85,1,{nextSpell:()=>due?utility:null});clock(.2);due=true;clock(.15);assert.equal(events[0][0],'bolt');
clock(.2);assert.equal(h.casting,utility);heroMoveTo(.1,0);clock(.1);assert(due&&!h.casting);
clock(.6);assert.equal(events.length,1);clock(.1);assert.equal(events[1][0],'raise');close(h.castReleasedAt,G.t);
console.log('Stats: damage schools, both factions, immunity, regeneration in combat, slow strength/duration; spell cadence, speed, cancellation, recovery, instant, in-range handoff, release aim, sparse scans and shared-slot priority OK.');`);
