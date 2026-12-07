// Fixed-clock integration of road marching, spatial queries, terrain and monster melee.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({assert,console,THREE:{Color:class{},Vector3:class{},Quaternion:class{},Matrix4:class{}}});
const run=s=>vm.runInContext(s,ctx),load=f=>run(fs.readFileSync(path.resolve(__dirname,'../../src',f+'.js'),'utf8'));
for(const f of ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/world/navigation','engine/combat/towers','engine/combat/spatial-index','game/rules/state','game/rules/allies','game/behaviors/hero','game/behaviors/ally-combat','game/behaviors/gate-support','game/behaviors/road-pursuit','game/behaviors/unit-step'])load(f);
run(`const R={},CTX={},ROAD_HALF=1.25,rt={L:60,cave:{s:0}},base={stats:combatStats({moveSpeed:1.5,attackPower:6}),atkT:.95,_hooks:{onTick:[]}};
function pathAt(r,s,p){Object.assign(p,{x:s,y:0,z:0,tx:1,tz:0});return p;}
function strike(m,f,d){f.hp-=d}function footmanThink(){} // Isolate a stationary attacker, without a barracks owner.
function reset(){Object.assign(G,{t:0,phase:'play',dmgMul:1,mons:[],men:[],hero:null,retinue:null});pursuitBudget=2;
 G.B={wbh:65,gateWalk:[],roadSegs:[],pads:[],cave:rt.cave,playSdfAt:()=>-5,heightAt:()=>0,dRoadAt:(x,z)=>Math.abs(z),yRoadAt:()=>0,waterSurfaceAt:()=>-2};}
function monster(s=12){const m={route:rt,rid:0,s,x:s,z:0,y:.02,def:base,stats:base.stats,hp:100,maxHp:100,vis:true,slowF:0,spdMul:1,rad:.27,mass:1,scale:1,hitH:.7,home:0,lane:0,lat:0,
 atk:-1,cd:0,ks:0,kl:0,yaw:0,ph:0,mv:0,spdNow:1.5,foe:null,flash:0,flinch:0,prog:s/rt.L};G.mons.push(m);return m;}
function ally(hero=false){const f={x:12,z:4,y:0,rad:.28,hp:100,foes:0};if(hero){G.hero=f;f.isHero=true;}else G.men.push(f);return f;}
function tick(n,check){for(let i=0;i<n;i++){G.t+=1/60;rebuildMonGrid();updateUnits(1/60);check?.();}}
for(const hero of [true,false]){reset();const f=ally(hero),m=monster(),s=m.s;f.target=m;
 tick(25);assert(m.pursuit?.target===f && !m.foe && m.z>.4 && m.s===s);const q=aimPoint(m,.2,{});assert(q.z>m.z && q.y===m.y+m.hitH);
 tick(200);assert(m.z>2 && m.foe===f && f.hp<100 && m.s===s);
 const health=f.hp; if(hero)f.z=20;else f.dead=f.gone=true;
 let prev=m.z;tick(230,()=>{assert(Math.abs(m.z-prev)<.06,'snapped back to route');prev=m.z;});
 assert(!m.pursuit && !m.foe && m.route===rt && m.s>s+.5 && Math.abs(m.z)<.01 && f.hp===health);}
reset();{const f=ally(true),ms=[monster(10),monster(12),monster(14),monster(16)];tick(105);
 assert.equal(ms.filter(m=>m.pursuit).length,2);assert(ms.some(m=>!m.pursuit && m.s>15));}
reset();{const f=ally(true),m=monster();G.B.waterSurfaceAt=(x,z)=>z>1.2 && z<2.1?1:-2;
 tick(180);assert(!m.pursuit && !m.foe && f.hp===100 && m.s>15 && !m.z,'river cannot be crossed or attacked through');}
reset();{const f=ally(true),m=monster();G.B.propFootprints=[[12,1.8,.6]];
 tick(320,()=>assert(Number.isFinite(groundFloor(G.B,m.x,m.z,m.rad))));assert(m.foe===f && f.hp<100,'short obstacle detour');
 f.z=18;tick(250,()=>assert(Number.isFinite(groundFloor(G.B,m.x,m.z,m.rad))));assert(!m.pursuit && m.s>12 && !m.z);}
reset();{const f=ally(true),m=monster();tick(55);f.x+=2;f.z+=1;
 tick(250);assert(m.foe===f && f.hp<100 && m.pursuit.path.length>=2,'moving target should cause a new checked leg');
 f.z=20;let prev=[m.x,m.z];tick(360,()=>{assert(Math.hypot(m.x-prev[0],m.z-prev[1])<.06);prev=[m.x,m.z];});
 assert(!m.pursuit && m.s>12 && !m.z);}
reset();{const f=ally(),m=monster();m.def={...base,slip:true};const phase=monster(13);phase.eth=true;
 tick(80);assert(!m.pursuit && !phase.pursuit && f.hp===100);}
reset();{const f=ally(),m=monster();m.def={...base,_hooks:{onTick:[m=>{if(m.foe)m.dead=true}]}};
 tick(25);assert(m.pursuit && !m.dead);tick(180);assert(m.dead && m.z>2,'contact trait only fires in melee');}
`);
console.log('Road pursuit: hero/guard melee, world-space aim, finite slots, leash/death return, blocked river, prop detour, slip/phase and contact hooks OK.');
