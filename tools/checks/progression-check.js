// No renderer: use actual definitions, regeneration, gear, aura and spawn-source traits.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../../src');
const ctx=vm.createContext({assert,THREE:{Color:class{}},HUMANOID:{},ensureBatKit(){},ensureSpiderKit(){},ensureSlimeKit(){},rigSpider(){},rigSlime(){},SPEC:{foot:{}},SKEL_EYE:[],BUG_EYE:[],OGRE_EYE:[]});
const run=s=>vm.runInContext(s,ctx),load=f=>run(fs.readFileSync(path.join(root,f+'.js'),'utf8'));
for(const f of ['engine/core/math','engine/combat/stats','engine/core/registry','game/rules/state','game/rules/allies','game/behaviors/ally-aura',
  'game/traits/monster-traits','game/traits/hero-traits','game/behaviors/retinue-spawn','game/rules/party','game/rules/progression']) load(f);
for(const folder of ['effects','equipment','soldiers','monsters'])for(const f of fs.readdirSync(path.join(root,'content',folder)))if(f.endsWith('.js'))load('content/'+folder+'/'+f.slice(0,-3));
run(`
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b),flashes=[];
function attachFX(owner){flashes.push(owner);} function sfx(){}
for(const def of [...Object.values(MON),...Object.values(SOLDIER)]) {
  assert.deepEqual(def.growth,{maxHp:.10,attackPower:.07,regenFlat:.07}); assert.equal(def.stats.regen,0);
  if(MON[def.id])assert(Number.isInteger(def.baseKillXp) && def.baseKillXp>0);
}
const h=G.hero={def:SOLDIER['hero-grave-keeper'],scale:1,x:0,y:0,z:0}; G.B={}; setupPartyBoard();
const p=G.party,lead=p.roster[0]; assert.equal(p.nextXp,200);assert.equal(p.roster[0].actor,h);
registerSoldier({id:'fixture',model(){},stats:{maxHp:100,attackPower:5,regenFlat:4},growth:{maxHp:.25,regenFlat:.02}});
const r=newPartyRecord('member',SOLDIER.fixture),f=r.actor={scale:1,cd:12};installAllyStats(f,equippedStats(r));
const down=newPartyRecord('fallen',SOLDIER.footman);down.down=true;
const summoned={def:MON.knight,scale:1},cfg=h.def.passive;
G.retinue={owner:h,cfg,members:[summoned]};installRetinueLevel(summoned,cfg,1);close(summoned.stats.regenFlat,118*2*.08);
const charm=p.items.find(i=>i.kind==='seal');assert(changePartyGear(charm,r));const aura={health:2,damage:1.4};applyAuraSource(f,h,aura);
h.hp=f.hp=summoned.hp=1;f.slowF=.5;f.slowT=2;f.hitAt=5;
assert.equal(awardObjectiveXp('chapter:one',710),true); // 200 + 500 + 10
assert.equal(p.level,3);assert.equal(p.xp,10);assert.equal(p.nextXp,900);assert.equal(p.talentPoints,2);
assert.equal(awardObjectiveXp('chapter:one',710),false);assert.equal(p.xp,10);
assert.deepEqual(flashes,[h,summoned,f]);assert.equal(h.hp,h.maxHp);assert.equal(f.hp,f.maxHp);assert.equal(summoned.hp,summoned.maxHp);
assert(down.down&&!down.actor);assert.equal(f.cd,12);assert.equal(f.slowT,0);
close(h.maxHp,240*1.1**2); close(f.maxHp,(100*1.25**2+32)*2);close(f.stats.regenFlat,4*1.02**2);
close(summoned.stats.regenFlat,118*2*.08*1.07**2);assert.equal(summoned.level,3);
applyAuraSource(f,h,null);assert(changePartyGear(charm,null));close(f.maxHp,156.25);close(f.dmg,5);
const npc=newPartyRecord('late',SOLDIER.footman);close(equippedStats(npc).maxHp,44*1.1**2);
FIELD_EQUIPMENT.fountain={slot:'charm',stats:{regen:.02}};
const fountain={kind:'fountain',wearer:null};p.items.push(fountain);assert(changePartyGear(fountain,r));f.hp=1;f.hitAt=0;
regenerateUnit(f,1,4);close(f.hp,1);regenerateUnit(f,1,4.5);close(f.hp,1+.5*(4*1.02**2+.02*156.25));
const m={killXp:20};awardMonsterXp(m);awardMonsterXp(m);assert.equal(p.xp,30);
const childOpts=[],parent={level:7,hpMul:2,rid:0,s:2,lat:0,vis:true,def:{},_sumN:0,_sumT:0};
const context={monsters:[],sfx(){},spawn(type,o){childOpts.push(o);}};
TRAIT.splitOnDeath('skel',2).onDeath(parent,{},context); TRAIT.summon('skel',2).onTick(parent,.1,context);
assert.equal(childOpts.length,4);assert(childOpts.every(o=>o.level===7 && o.rewardXp===false));
let cumulative=0;for(let l=1;l<20;l++) cumulative+=partyLevelCost(l);assert.equal(cumulative,152000);
const guard=installAllyStats({},SOLDIER.footman.stats);guard.hp=1;G.men.push(guard);
grantPartyXp(152000-730);assert.equal(p.level,20);assert.equal(p.xp,0);assert.equal(p.nextXp,32000);
grantPartyXp(422003);assert.equal(p.level,25);assert.equal(p.xp,3);assert.equal(p.talentPoints,24);assert.equal(guard.hp,1);
G.run++;setupPartyBoard();assert(G.party!==p);assert.equal(G.party.level,1);assert.equal(G.party.claimed.size,0);
`);
console.log('Progression: authored rates/XP, two independent growth profiles, summons, equipment/aura, mixed regen, party restore, claims, soft cap and new run OK.');