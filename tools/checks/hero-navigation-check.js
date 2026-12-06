// Exercise the same command planner, unit footprint, and timed walk as the game.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({console,assert,THREE:{Color:class{}}});
for(const file of ['engine/core/math','engine/combat/stats','engine/world/navigation','game/behaviors/hero'])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../src',file+'.js'),'utf8'),ctx);
vm.runInContext(`const ROAD_HALF=1.2,B={wbh:60,gateWalk:[],roadSegs:[],pads:[],playSdfAt:()=>-2,dRoadAt:()=>10,heightAt:()=>0,yRoadAt:()=>0,waterSurfaceAt:()=>-2};
let denies=0;const UI={heroBlocked(){denies++;}},G={B,phase:'play',t:0},props=(list)=>{B.groundNav=null;B.propFootprints=list;};
const setup=()=>G.hero={x:0,y:0,z:0,yaw:0,rad:.3,ph:0,mv:0,def:{},stats:combatStats({moveSpeed:3.2}),atk:-1,scan:0,flash:0,flinch:0,cd:0};
function arrive(h,x,z,dt){for(let i=0;h.order && i<2000;i++){const a=h.x,b=h.z;G.t+=dt;updateHero(dt);
  assert(Number.isFinite(groundFloor(B,h.x,h.z,h.rad)));assert(Math.hypot(h.x-a,h.z-b)<=3.2*dt+.00001);}
  assert(Math.hypot(h.x-x,h.z-z)<.0001 && !h.order && !denies,'order stopped before destination');}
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
console.log('Hero navigation: tight start, extended detour, impassable wall, traversed repair and exact destinations OK.');`,ctx);
