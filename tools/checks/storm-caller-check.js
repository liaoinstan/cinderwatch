// Interrupt and reuse contracts complement the packaged-page damage/respawn test.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.resolve(__dirname,'../../src'), ctx=vm.createContext({assert,console,SPEC:{foot:{}},HUMANOID:{staffHero:{socket:[0,1,0]}},THREE:{Color:class {}}});
for(const f of ['engine/core/math','engine/core/registry','content/effects/chain-lightning','content/effects/charge-static','content/effects/impact-flash','content/effects/cast-flash',
                'content/effects/prod_spire-chain','content/effects/prod_storm-chain','engine/combat/stats','engine/combat/casting','engine/combat/spatial-index','game/behaviors/chain-lightning','game/behaviors/hero','content/soldiers/hero-storm-caller','content/towers/03-spire'])
  vm.runInContext(fs.readFileSync(path.join(root,f+'.js'),'utf8'),ctx,{filename:f});
vm.runInContext(`
const G={t:0,phase:'play',mons:[],B:{dRoadAt(){return 0;}}}, ROAD_HALF=1.2;
const hits=[],slows=[],arcs=[],flashes=[],chargeGlows=[];
const FX={shake:0,add:{push(...args){chargeGlows.push(args);}}}, _ap={};
function lightFlash(x,y,z,color,intensity){flashes.push([x,y,z,intensity]);} function sfx(){}
function inView(){return true;} function findTarget(){return G.mons[0];}
function fxBolt(from,to){arcs.push([from,to])} function fxTimed(){} function fxSparks(){}
function hitMonster(m,d,k,dx,dz,tower){hits.push([m,d,k,tower]);m.hp-=d;}
function applyUnitSlow(m,f,t){slows.push([m,f,t])}
function planGroundOrder(b,h,x,z){return [{x,z}]};function groundFloor(){return 0};function groundLineClear(){return true};
let casts=0;const def={stats:combatStats({moveSpeed:3}),basicAttack:{kind:'spell',castTime:1.6,cooldown:0,range:6.4,air:true,fire(){casts++;}},atkT:1.12,spd:3};
const h=G.hero={x:0,y:0,z:0,yaw:0,atk:-1,cd:0,scan:0,mv:0,ph:0,rad:.3,def,stats:def.stats,flash:0,flinch:0};
const make=x=>({x,y:0,z:0,hitH:1,hp:100,vis:true});
const m=make(4);G.mons.push(m);rebuildMonGrid();updateHero(.01);updateHero(.4);
assert.equal(h.target,m);assert(h.atk>0&&h.atk<.5);assert(heroMoveTo(-3,0));
for(let i=0;i<20;i++)updateHero(.03);
assert.equal(casts,0);assert.equal(h.atk,-1);assert(h.x<0&&h.order);
for(let i=0;i<28;i++)updateHero(.03);
assert.equal(h.x,-3);assert.equal(h.order,null);assert.equal(h.target,null);assert.equal(casts,0);
m.x=0;rebuildMonGrid();for(let i=0;i<8;i++)updateHero(.03);assert.equal(h.target,m);
m.vis=false;updateHero(.45);assert.equal(casts,0);assert.equal(h.atk,-1);
m.vis=true;updateHero(.2);updateHero(1.39);assert.equal(casts,0);updateHero(.01);assert.equal(casts,1);assert(heroMoveTo(-4,0));assert.equal(h.cd,0);
// A lethal first hit must not interrupt the chain. Reuse preserves the spire's exact
// attenuation, jump length, max hits, per-hit slow and attribution to the attacking tower.
const spire=TOWER.spire, origin={x:-2,y:2,z:0};
const tower={...origin,charge:.99,spin:0,idx:0,appear:1,stats:spire.levelStats[0],em:{},mounts:{},w(){return origin;},
  core:{rotation:{},position:{}},shards:[],cmat:{color:{setRGB(){}}}};
const a=make(0),b=make(2.8),c=make(5.5),d=make(9),hidden=make(1.5);a.hp=1;hidden.vis=false;
G.mons=[a,b,c,d,hidden];rebuildMonGrid();spire.onUpdate(tower,.03,spire,0);
assert.equal(chargeGlows.length,1); assert.equal(tower.charge,0); assert.equal(FX.shake,.08);
assert.deepEqual(flashes,[[a.x,1.2,a.z,520],[origin.x,origin.y,origin.z,300]]);
// The charge field may make a short ambient arc. Only discharge segments connect the targets.
const segments=arcs.filter(([,to])=>to[1]===1); assert.equal(segments.length,3);
assert.deepEqual(hits.map(h=>h[0]),[a,b,c]);assert.deepEqual(hits.map(h=>h[1]),[17,17*.86,17*.86*.86]);
assert(hits.every(h=>h[2]==='bolt'&&h[3]===tower));assert.deepEqual(slows,[[a,.36,1.3],[b,.36,1.3],[c,.36,1.3]]);
assert.deepEqual(segments[1][0],segments[0][1]);assert.deepEqual(segments[2][0],segments[1][1]);
const hero=SOLDIER['hero-storm-caller'], spell=hero.basicAttack;
arcs.length=flashes.length=hits.length=0; a.hp=100;
spell.fire({...origin,scale:1,yaw:0,def:hero,dmg:36},a,spell);
assert.equal(arcs.length,3); assert.deepEqual(flashes,[[-2,3,0,230]]); assert.equal(chargeGlows.length,1);
assert.equal(FX.shake,.08); assert.deepEqual(hits.map(h=>h[1]),[36,27,20.25]);
// Omitting the effect or substituting another never disables damage or inherits the blue arc.
const other=[]; registerProductEffect({id:'fixture',kind:'chain',play(){other.push('release');},segment(from,to,i){other.push(i);}});
for(const effect of [undefined,'fixture']) castChainLightning(origin,d,3,1,{effect,jumpRange:1,falloff:1});
assert.equal(d.hp,94);assert.equal(arcs.length,3);assert.deepEqual(other,[0,'release']); assert.equal(flashes.length,1);
console.log('Ranged orders, interrupted wind-up, cooldown, lost target and spire chain/slow/credit OK.');
`,ctx);
