// No WebGL: exercise authored content through the real campaign and reinforcement APIs.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../src');
const ctx = vm.createContext({ Math, assert, HUMANOID: { guard:{}, classic:{}, bone:{} }, THREE: { Color: class {} }, SPEC: { foot: {} } });
function load(file) { vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file }); }
for (const file of ['engine/core/math.js','engine/combat/stats.js','game/rules/allies.js', 'engine/core/registry.js', 'engine/world/layout.js', 'engine/world/terrain.js',
  'game/traits/hero-traits.js', 'game/behaviors/ally-combat.js', 'game/rules/state.js', 'game/rules/campaign.js', 'game/behaviors/gate-support.js']) load(file);
for (const dir of ['soldiers', 'maps', 'stages']) for (const name of fs.readdirSync(path.join(root, 'content', dir)).sort()) {
  if (name.endsWith('.js')) load('content/' + dir + '/' + name);
}
vm.runInContext(`
  const heroes=Object.values(SOLDIER).filter(d=>d.hero), orders=heroes.map(d=>d.heroOrder);
  for(const h of heroes) for(const lang of ['zh','zh-TW','en']) for(const key of ['role','story','traits']) {
    assert.ok(h.profile?.[lang]?.[key]?.trim(), h.id+' missing '+lang+' '+key);
  }
  assert.ok(orders.every(n=>Number.isInteger(n) && n>0) && new Set(orders).size===orders.length,'unique creation order for each hero');
  const first = battlefieldForLevel(0), map = first.map, stage = first.stage;
  assert.equal(map.id, 'stonebound_forest');
  for (const m of CUSTOM_MAPS) for (const k of ['battle','story','startGold']) assert.ok(!(k in m));
  assert.equal(stage.battle.waves, 9999); assert.equal(stage.startGold, 460);
  assert.throws(() => registerStage({mapId:'nonexistent'}), /unknown map/);
  const second = {mapId: map.id, startGold: 1}; registerStage(second);
  assert.equal(battlefieldForLevel(CAMPAIGN_STAGES.length - 1).stage, second);
  HASH.map = '0'; assert.equal(battlefieldForLevel(99).stage, stage);
  HASH.map = map.id; assert.equal(battlefieldForLevel(99).map, map);
  HASH.map = 'random'; assert.equal(battlefieldForLevel(0).stage, null);
  delete HASH.map; HASH.seed = '4'; assert.equal(battlefieldForLevel(0).map, null);
  const gate = {}, route = {gate, L:3, n:11, cave:{s:0}, px:[], py:[], pz:[], tx:[], tz:[]};
  for (let i=0; i<route.n; i++) { route.px.push(i*.3); route.py.push(0); route.pz.push(0); route.tx.push(1); route.tz.push(0); }
  G.B = { gates:[gate], routes:[route] };
  const config = stage.battle.gateSupport;
  assert.throws(() => resetGateSupport({...config, roster:['footman', BATTLE_DEFAULTS.heroId]}), /Invalid gate support/);
  assert.throws(() => resetGateSupport({...config, roster:['footman','footman']}), /two distinct/);
  // A third definition using an existing attack mode needs only its definition + roster entry.
  registerSoldier({...SOLDIER.bowman, id:'check-only', stats:{...SOLDIER.bowman.stats,maxHp:57,attackPower:9}});
  resetGateSupport({...config, roster:[...config.roster,'check-only']});
  const seen = new Set();
  for (let i=0;i<60;i++) {
    addSupportSquad(G.gateSupport,3+i%4);
    const members = G.gateSupport.squads.at(-1).members;
    assert.ok(new Set(members.map(f=>f.def.id)).size >= 2);
    assert.ok(members.every(f=>!f.def.hero && f.hp===f.def.stats.maxHp && f.dmg===f.def.stats.attackPower && f.ranged===(f.def.attack==='bow')));
    for (const f of members) seen.add(f.def.id);
  }
  assert.equal(seen.size,3);
  resetGateSupport(null); assert.equal(G.gateSupport,null);
`, ctx);
console.log('Content: campaign selection, independent maps, configurable mixed squads and hero exclusion OK');
