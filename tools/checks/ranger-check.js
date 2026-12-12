// Exercise the real hero clock, monster index and projectile queue without a renderer.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({assert,THREE:{Color:class{}}}), run=s=>vm.runInContext(s,ctx);
const load=s=>run(fs.readFileSync(path.resolve(__dirname,'../../src',s+'.js'),'utf8'));
for(const f of ['engine/core/math','engine/combat/stats','engine/combat/casting','game/traits/hero-traits','engine/combat/spatial-index','engine/combat/projectiles','game/behaviors/hero'])load(f);
run(`const G={phase:'play',t:0,arrows:[],stuck:[],shells:[],spellBolts:[],mons:[],B:{dRoadAt:()=>0,heightAt:()=>0}},HUMANOID={},SOLDIER={},ROAD_HALF=1,_ap2={};
const registerSoldier=d=>{d.stats=combatStats(d.stats);SOLDIER[d.id]=d;},sfx=()=>{},inView=()=>false,groundFloor=()=>0,groundLineClear=()=>true,
 planGroundOrder=(b,h,x,z)=>[{x,z}],aimPoint=(m,t,p)=>Object.assign(p,{x:m.x,y:m.y+m.hitH,z:m.z}),fxSparks=()=>{},fxTimed=()=>{};
function hitMonster(m,d,kind){assert.equal(kind,'arrow');m.hp-=d;}
function strike(){throw Error('Ranger must not melee even at contact');}
`);
run('const EFFECTS={};');
load('content/soldiers/hero-ranger');
run(`const def=SOLDIER['hero-ranger'];assert(!def.ability && def.heroOrder===5);
function fresh(){return G.hero={def,stats:def.stats,dmg:def.stats.attackPower,scale:def.scale,rad:def.rad,x:0,y:0,z:0,yaw:0,holdX:0,holdZ:0,cd:0,atk:-1,scan:0,flash:0,flinch:0,mv:0,ph:0};}
const logs=[];function tick(dt,enable=true){const n=G.arrows.length,drawn=G.hero.fieldAmmo; G.t+=dt;rebuildMonGrid();updateHero(dt,enable);
 if(G.arrows.length>n){const shot=G.arrows.at(-1);if(!G.hero.volleyActive&&drawn)assert.equal(shot.ammo,drawn,'fire the nocked arrow');
 logs.push({t:G.hero.volleyClock,ammo:shot.ammo,shot});} updateProjectiles(dt);}
const air={x:4,y:2,z:0,hitH:.2,hp:1e6,fly:true,vis:true},ground={...air,x:.3,y:0,fly:false};
const normalAmmo=new Set();
for(const dt of [.01,1/30,.05]){
 const h=fresh();logs.length=0;G.arrows.length=0;G.mons=[ground];const life=ground.hp;
 for(let i=0;i<Math.round(13/dt);i++) tick(dt);
 const segment=(a,b)=>logs.filter(s=>s.t+1e-8>=a && s.t+1e-8<b);
 for(const [a,b,flame,expected] of [[0,5,false,8.125],[5,8,true,14.625],[8,10,false,3.25],[10,13,true,14.625]]){
   const group=segment(a,b); assert(Math.abs(group.length-expected)<=1,'cadence '+[a,b,dt,group.length]);
   for(const {ammo,shot} of group){if(flame)assert(ammo.flame);else normalAmmo.add(ammo.flame);assert.equal(shot.dmg,20);assert.equal(shot.lI,0);}
 }
 assert.equal(h.volleyActive,false);assert.equal(h.x,0);assert(ground.hp<life);assert.equal((life-ground.hp)%20,0);
}
assert.deepEqual(normalAmmo,new Set([false,true]));
const h=fresh();G.mons=[];G.arrows.length=logs.length=0;
for(let i=0;i<100;i++)tick(.05,false);assert.equal(h.volleyClock,undefined,'reveal must not precharge');
for(let i=0;i<99;i++)tick(.05);assert(!h.volleyActive);tick(.05);assert(h.volleyActive);assert.equal(logs.length,0);
G.mons=[air];for(let i=0;i<12;i++)tick(.05);assert.equal(logs.length,3);assert(air.hp<1e6);assert(h.draw || h.release);
assert(heroMoveTo(-8,0));assert.equal(h.draw+h.release,0);const n=logs.length;
for(let i=0;i<45;i++)tick(.05);assert(h.order);assert.equal(logs.length,n);assert(h.volleyActive);
for(let i=0;i<20;i++)tick(.05);assert(!h.volleyActive);assert.equal(logs.length,n);
G.mons=[];fresh();tick(.05);assert(!G.hero.volleyActive && G.hero.volleyClock<.1,'new life starts without an inherited buff');
// Ground and air share the same horizontal range, including during Ember Volley.
for(const [enemy,clock] of [[ground,0],[air,5]]){
 const ranger=fresh();ranger.volleyClock=clock;G.arrows.length=logs.length=0;
 const target={...enemy,x:9.25};G.mons=[target];
 for(let i=0;i<20;i++)tick(.05);
 assert.equal(ranger.target,target);assert(target.hp<enemy.hp,'hit at the range boundary');
 target.x=9.26;const count=logs.length;for(let i=0;i<20;i++)tick(.05);
 assert.equal(ranger.target,null);assert.equal(logs.length,count,'no new arrows beyond range');
}
`);
console.log('Ranger: 9.25-tile ground/air range, two 5s cycles, real arrow hits, normal/flame ammo, 20/30/100 Hz cadence, air/point-blank, no stockpiling, retreat and new life OK');
