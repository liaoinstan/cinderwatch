// The two shipping heroes (and all monster content) deliberately do not load here.
// A fresh soldier + hero declaration must suffice; use production registry, AI and timings.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({assert,THREE:{Color:class{}},HUMANOID:{},console});
const run=s=>vm.runInContext(s,ctx);
for(const file of ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/core/registry','engine/world/navigation','engine/combat/spatial-index',
  'game/rules/state','game/rules/allies','game/traits/hero-traits','game/behaviors/hero','game/behaviors/ally-aura',
  'game/behaviors/retinue-spawn','game/behaviors/summon-retinue','game/behaviors/ally-combat',
  'content/effects/prod_rally-glow','content/soldiers/bowman','content/soldiers/footman'])run(fs.readFileSync(path.resolve(__dirname,'../../src',file+'.js'),'utf8'));
run(`
const UI={},ROAD_HALF=1.2,stageBattle=()=>null, sounds=[],hits=[],arrows=[],glows=[],FX={add:{push(...p){glows.push(p);}}};
function sfx(name){sounds.push(name);} function shootArrow(x,y,z,m,d){arrows.push([m,d]);} function strike(f,m,d){hits.push(m);}
function inView(){return false;} function fxDust(){} function shatter(){}
const B={wbh:60,gateWalk:[],roadSegs:[],pads:[],playSdfAt:()=>-2,dRoadAt:()=>10,heightAt:()=>0,yRoadAt:()=>0,waterSurfaceAt:()=>-2};
const enemy=(x,z,fly=false)=>({x,z,y:fly?2:0,fly,def:{},vis:true,rad:.25,hp:1000,hitH:.7});
for(const id of ['footman','bowman']) {
 const summon=HERO_TRAIT.retinue({source:'soldier',roster:[id],cap:2,batch:2,cooldown:30,leash:6});
 const aura=HERO_TRAIT.allyAura({radius:3,damage:1.5,glow:[.1,.3,.9,.2]});
 assert.throws(()=>HERO_TRAIT.compose(aura,aura),/Duplicate/);
 registerSoldier({id:'fixture',stats:{maxHp:100},hero:true,passive:HERO_TRAIT.compose(summon,aura),model(){}});
 const h={isHero:true,stats:SOLDIER.fixture.stats,hp:100,x:0,z:0,y:0,yaw:0,holdX:0,holdZ:0,flash:0,flinch:0,mv:0,cd:0,scan:0,def:SOLDIER.fixture,atk:-1};
 const guard={x:0,z:0,hp:40,maxHp:40,dmg:8};installAllyStats(guard,combatStats({maxHp:40,attackPower:8}));Object.assign(G,{B,phase:'play',hero:h,t:0,men:[guard],mons:[],towers:[],retinue:null});
 sounds.length=hits.length=arrows.length=glows.length=0;rebuildMonGrid();updateHero(.01);
 const s=G.retinue, [a,b]=s.members, squadTick=()=>{G.t+=.03;rebuildMonGrid();updateRetinueAnchor(s,.03);for(const f of s.members)if(f)summonThink(f,.03);};
 assert.equal(s.rising,0);assert.equal(s.count,2);assert(guard.aura===aura && guard.dmg===12);
 for(const f of s.members){assert(G.men.includes(f)&&f.alive&&!f.riseLeft);assert.equal(f.def,SOLDIER[id]);assert.equal(f.maxHp,f.def.stats.maxHp);
  assert.equal(f.dmg,f.def.stats.attackPower*1.5);assert.equal(f.tint,f.def.tint);assert(!f.shieldTint&&!f.eyeGlow&&!f.riseParts);assert(!s.cfg.drawForming);}
 assert.deepEqual(sounds,[]);drawAllyAura(a);assert.deepEqual(glows[0].slice(7,11),aura.glow);
 // Non-undead melee and bow followers use the same wait-for-the-leader rule.
 for(const f of s.members)Object.assign(f,{x:1,z:.2,gx:1,gz:.2});
 for(let i=0;i<8;i++){h.x+=.045;const x=a.x;squadTick();assert(a.x>=x-.001);}
 h.x=0;h.order=null;for(let i=0;i<50;i++)squadTick();
 a.scan=b.scan=0;const m=enemy(0,5.25);assert(Math.hypot(b.x-m.x,b.z-m.z)>4.2);G.mons=[m];rebuildMonGrid();
 summonThink(a,.03);summonThink(b,.08);assert.equal(s.alert,m);assert.equal(a.target,m);assert.equal(b.target,m);
 for(let i=0;i<120;i++)squadTick();assert(id==='bowman'?arrows.some(p=>p[0]===m):hits.includes(m));
 const next=enemy(-5.8,0,id==='bowman');m.dead=true;G.mons=[next];h.target=next;squadTick();
 assert.equal(s.alert,next);assert(s.members.every(f=>f.target===next),'respond to owner outside personal sight');
 if(id==='bowman'){const n=arrows.length;for(let i=0;i<130;i++)squadTick();assert(arrows.slice(n).some(p=>p[0]===next));assert.equal(hits.length,0);}
 h.target=null;h.order={};h.x=9;squadTick();assert(s.members.every(f=>!f.target && f.rejoining));
 hitAlly(h,101,0,0);assert(h.dead && !s.count && !s.owner && a.dead && b.dead);assert(!guard.aura && guard.dmg===8);
 drawAllyAura({aura:{damage:2}});assert.equal(glows.length,1,'no glow unless declared');
}
// Two independent casters. Removing the stronger source restores the other aura,
// preserves the captain's summons, and never gives either soldier a hero's visuals.
{
 const spell=HERO_TRAIT.retinue({source:'soldier',roster:['bowman'],cap:1,batch:1,cooldown:20,leash:6});
 const amber=HERO_TRAIT.allyAura({radius:5,damage:1.3}), blue=HERO_TRAIT.allyAura({radius:5,damage:1.7,priority:1});
 const actor=(aura)=>installAllyStats({x:0,y:0,z:0,yaw:0,isHero:true,alive:true,rad:.3,def:{
   model(){},passive:HERO_TRAIT.compose(spell,aura)}},combatStats({maxHp:100,attackPower:10}));
 const h=actor(amber),guest=actor(blue);Object.assign(G,{hero:h,retinue:null,men:[guest],towers:[],t:0});
 const team=createFormation(h,{cap:2,leash:8});G.party={formation:team};
 Object.assign(guest,{partyRecord:{},squad:team,slot:0});team.members[0]=guest;team.count=1;
 assert.equal(raiseRetinue(h,spell),1);assert.equal(raiseRetinue(guest,spell),1);
 const a=G.retinue.members[0],b=guest.ownedRetinue.members[0],m=enemy(1,1);
 assert(a.squad!==b.squad && b.squad.owner===guest && !a.shieldTint && !b.eyeGlow);
 signalRetinue(b.squad,m,b);assert.equal(team.alert,m);
 pulseAllyAura(h,amber);pulseAllyAura(guest,blue);assert.equal(a.aura,blue);assert.equal(h.aura,blue);
 hitAlly(guest,1000,0,0);
 assert(b.dead && !a.dead && G.retinue.count===1 && guest.partyRecord.down && h===G.hero);
 assert.equal(a.aura,amber);assert(!h.aura);assert.equal(a.dmg,a.def.stats.attackPower*1.3);
}
console.log('Definition-only heroes: independent summons, aura priority and cleanup, root alarm, bow/melee and withdrawal OK.');`);
