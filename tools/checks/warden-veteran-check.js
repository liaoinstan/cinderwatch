// Check the authored heroes against the real passive clock, combat selection and friendly stats.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({assert,THREE:{Color:class{}}}), run=s=>vm.runInContext(s,ctx);
const load=s=>run(fs.readFileSync(path.resolve(__dirname,'../../src',s+'.js'),'utf8'));
for(const s of ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/combat/spatial-index','game/traits/hero-traits','game/behaviors/hero','game/behaviors/ally-aura','game/rules/allies'])load(s);
run(`const SOLDIER={},HUMANOID={},SPEC={foot:{}}, ROAD_HALF=1.2; function registerSoldier(d){d.stats=combatStats(d.stats);SOLDIER[d.id]=d;}
const G={phase:'play',t:0,men:[],mons:[],towers:[],B:{dRoadAt:()=>0}},UI={};
const hits=[],arrows=[],hitTimes=[],arrowTimes=[],glows=[],FX={add:{push(...p){glows.push(p)}}};let clearLine=true;
function strike(h,m,d){hits.push([m,d]);hitTimes.push(G.t);} function shootArrow(x,y,z,m,d){arrows.push([m,d]);arrowTimes.push(G.t);} const PLAIN_ARROW={};function sfx(){}
function groundLineClear(){return clearLine;}function planGroundOrder(b,h,x,z){return [{x,z}];}function groundFloor(){return 0;}
function collapseRetinue(){} function stageBattle(){return null} function inView(){return false}function fxDust(){}function shatter(){}
function hero(id){const d=SOLDIER[id];return G.hero={def:d,stats:d.stats,isHero:true,hp:d.stats.maxHp,dmg:d.stats.attackPower,maxHp:d.stats.maxHp,rad:d.rad,scale:d.scale,
 x:0,y:0,z:0,yaw:0,holdX:0,holdZ:0,cd:0,flash:0,atk:-1,scan:0,mv:0,ph:0,flinch:0};}
function tick(n=1){for(let i=0;i<n;i++){G.t+=.02;rebuildMonGrid();updateHero(.02);}}`);
run(`const EFFECTS={};function registerProductEffect(def){EFFECTS[def.id]=def;}`);
load('content/effects/prod_rally-glow');
for(const id of ['beacon-warden','grave-keeper','storm-caller','veteran','ranger'])load('content/soldiers/hero-'+id);
run(`const w=hero('hero-beacon-warden'),cfg=w.def.passive, ally={x:3,z:4,y:0,scale:1,hp:19,maxHp:50,dmg:8};
installAllyStats(ally,combatStats({maxHp:50,attackPower:8}),19/50);const outside={...ally,z:4.1}, dead={...ally,dead:true}, crew={x:1,z:1};G.men.push(ally,outside,dead);G.towers.push({alive:true,archers:[{e:crew}]});
tick();assert.equal(ally.aura,cfg);assert.equal(crew.aura,cfg);assert(!w.aura&&!outside.aura&&!dead.aura);assert.equal(w.dmg,24);
assert.equal(ally.maxHp,62.5);assert.equal(ally.hp,23.75);assert.equal(ally.dmg,10);tick(30);assert.equal(ally.hp,23.75);
drawAllyAura(ally);assert(glows[0][7]>glows[0][8]&&glows[0][10]<.5);
installAllyStats(ally,combatStats({maxHp:80,attackPower:14}),.6);assert.equal(ally.maxHp,100);ally.hp-=10;ally.z+=1;tick(15);
assert(!ally.aura);assert.equal(ally.hp,40);assert.equal(ally.maxHp,80);assert.equal(ally.dmg,14);
ally.z-=1;tick(15);hitAlly(w,999,0,0);assert(!crew.aura&&!ally.aura);assert.equal(ally.hp,40);
const v=hero('hero-veteran'),d=v.def;assert(!d.ability&&!d.passive);
for(const o of Object.values(SOLDIER))if(o!==d)assert(d.stats.maxHp>o.stats.maxHp && d.stats.attackPower>o.stats.attackPower);
assert(d.stats.moveSpeed<SOLDIER['hero-ranger'].stats.moveSpeed);assert.equal(d.stats.rangedSpeed,.5);assert.equal(d.stats.meleeSpeed,1);
const ground=(x,extra={})=>({x,z:0,y:0,hitH:.7,hp:500,rad:.25,vis:true,...extra});
const flyer=ground(.4,{fly:true,y:2}), g=ground(.85);
function until(test,limit=110) {while(!test() && limit-->0)tick();assert(test(),'timed out: '+test);}
function cadence(times,seconds){for(let i=1;i<times.length;i++)assert(Math.abs(times[i]-times[i-1]-seconds)<.041,'interval '+(times[i]-times[i-1]));}
function reset(){hits.length=arrows.length=hitTimes.length=arrowTimes.length=0;return hero('hero-veteran');}
G.mons=[flyer,g];until(()=>hits.length===3);assert.equal(v.weaponMode,'melee');assert(hits.every(([m,d])=>m===g&&d===46));
assert.equal(arrows.length,0);cadence(hitTimes,.80);
g.dead=true;until(()=>arrows.length===3,220);assert(arrows.every(([m,d])=>m===flyer&&d===46));cadence(arrowTimes,1.60);
flyer.dead=true;g.dead=false;g.x=4;until(()=>arrows.length===4);assert.deepEqual(arrows[3],[g,46]);
// Last instant of a draw: a closer airborne foe must not mask the nearest reachable ground foe.
const h=reset(), far=ground(5),near=ground(1.4),other=ground(1.9),air=ground(.2,{fly:true});G.mons=[far];
until(()=>h.atk>=0 && !h.struck && h.atk+.02*h.stats.rangedSpeed/d.atkT>=.5);G.mons.push(near,other,air);tick();assert.equal(h.target,near);assert.equal(h.weaponMode,'melee');
assert.equal(h.draw+h.release,0);until(()=>hits.length===1);assert.deepEqual(hits[0],[near,46]);assert(h.x>0);assert.equal(arrows.length,0);
near.dead=true;until(()=>hits.length===2);assert.deepEqual(hits[1],[other,46]);other.dead=true;
until(()=>arrows.length===1);assert.deepEqual(arrows[0],[air,46]);
// Interrupt just after release. A real shot survives switching, but its reload cannot be skipped.
const fresh=ground(h.x+.5);G.mons.push(fresh);until(()=>h.weaponMode==='melee',8);until(()=>hits.length===3,45);
assert.deepEqual(hits[2],[fresh,46]);assert.equal(arrows.length,1);fresh.dead=true;
assert(heroMoveTo(h.x+.1,0));until(()=>arrows.length===2);assert(arrowTimes[1]-arrowTimes[0]>=1.60-1e-8);
// Manual retreat outranks both a bow wind-up and close threats.
until(()=>h.atk>=0&&!h.struck);assert(heroMoveTo(-3,0));G.mons.push(ground(h.x));tick(15);
assert(h.order&&h.atk<0&&!h.target);assert.equal(h.draw+h.release,0);assert.equal(arrows.length,2);assert.equal(hits.length,3);
// A close target across a wall or too far above the ground remains a bow target.
const stationary=reset(), blocked=ground(.8);G.mons=[blocked];clearLine=false;until(()=>arrows.length===1);
clearLine=true;blocked.y=2;until(()=>arrows.length===2);assert.equal(stationary.weaponMode,'bow');assert.equal(hits.length,0);
// With the battle over, a short sword approach must not replace the player's last post.
const guard=reset();G.mons=[ground(1.8)];until(()=>hits.length===1);assert(guard.x>.5);G.mons.length=0;
until(()=>Math.abs(guard.x)<.05);assert.equal(guard.holdX,0);
`);
console.log('Beacon aura OK; Veteran: 0.8s sword / 1.6s bow, nearest reachable threat, pre/post-release switch, air, terrain, retreat and return OK.');
