// Run the actual title cast for simulated minutes, without a renderer or a battle G.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ assert, HUMANOID: { guard:{}, classic:{}, bone:{} }, THREE: { Color: class {}, Vector3: class {} }, SKEL_EYE: null, BUG_EYE: null,
  TRAIT: { torchCarrier() {} }, ensureSpiderKit() {}, rigSpider() {} });
const files = ['engine/core/math','engine/combat/stats','engine/combat/casting','engine/core/registry','engine/world/layout','engine/world/terrain',
  'content/effects/prod_hand-torch','content/monsters/skel','content/monsters/spider','content/monsters/wolf','content/soldiers/footman','content/soldiers/bowman','game/showcase/road-cast','content/showcases/west-bridge'];
const source = files.map(name => fs.readFileSync(path.join(__dirname, '../../src', name+'.js'), 'utf8')).join('\n');
vm.runInContext(`(() => {
${source}

  const shot = WEST_BRIDGE_SHOWCASE, layout = compileCustomMap(shot.map), pts = layout.routes[0].pts;
  assert.equal(CUSTOM_MAPS.length, 0); assert.equal(layout.crosses.length, 1);
  const route = { L:layout.routes[0].L, n:pts.length, px:pts.map(p=>p[0]), pz:pts.map(p=>p[1]),
    py:pts.map(()=>0), tx:pts.map(()=>1), tz:pts.map(()=>0) };
  const board = { routes:[route], cross:layout.cross, seed:shot.map.foliageSeed, dRoadAt:()=>0, yRoadAt:()=>0, heightAt:()=>0 };
  const frame = new Set(), guards = new Set(), enemies = new Set(); let flights = 0, fireTrails = 0, deaths = 0, towerPoses = 0;
  const previousFlinch = new WeakMap(); let settledEnemies = 0, settledGuards = 0;
  const kinds = new Set(), fighters = new Set(), RIGOUT = { torch: {} };
  const bank = board.cross.s + 3.25; // East end of the stone parapet, not a combat trigger.
  let onBridgeHits = 0, enemySwings = 0, hitReactions = 0, guardReactions = 0, meleeFrames = 0, ashoreFrames = 0, defenderFlames = 0, enemyFlames = 0, lastActor;
  const archer = board.showcaseArcher = { x: shot.tower.x, z: shot.tower.z, y: 2.1, yaw: shot.tower.yaw };
  function inView(x,y,z,pad) { return pad !== 2 || Math.abs(x) < 8; }
  for (const def of [SOLDIER.footman,SOLDIER.bowman,...Object.values(MON)]) def.model = a => {
    lastActor = a;
    if (a.flinch > 0) { if (a.slot < 0) hitReactions++; else guardReactions++; }
    if (a.slot < 0) assert(!a.flash, 'menu enemies must not use white hit flashes');
    if (a.torch) Object.assign(RIGOUT.torch, { x:a.x, y:a.y+1, z:a.z });
    if (a === archer) towerPoses++;
    else frame.add(a);
  };
  function shatter(model, a, impulse, opts) {
    assert(a.slot < 0 && a.hp <= 0 && !a.flash && impulse.every(Number.isFinite));
    if (opts.pool.length < opts.limit) opts.pool.push(.45);
    deaths++;
  }
  function updateDebris(dt, ground, onCoin, visible, pool) {
    assert(pool.length <= 48 && !onCoin);
    for (let i = pool.length - 1; i >= 0; i--) if ((pool[i] -= dt) <= 0) swapRemove(pool,i);
  }
  const FX = { add: { push(...values) {
    assert(values.every(Number.isFinite)); assert.notEqual(values[11], 5, 'impact burst');
    if (values[11] === 1) {
      assert(lastActor.torch && values[0] === lastActor.x && values[2] === lastActor.z);
      if (lastActor.slot >= 0) defenderFlames++; else { assert.equal(lastActor.def.id, 'skel'); enemyFlames++; }
    }
  } },
    segs: { push(...values) { assert(values.every(Number.isFinite)); fireTrails++; } } };
  function arrowMatrix(...values) { assert(values.every(Number.isFinite)); }
  KIT.arrow = { put() { flights++; } };
  const cast = createRoadCast(board,shot); cast.frameBounds();
  for (let t = 0; t < 360*30; t++) {
    frame.clear(); cast.tick(1/30); cast.draw(1/30);
    assert(frame.size <= 3 + shot.monsters.limit);
    assert.equal(towerPoses, t + 1);
    assert.equal([...frame].filter(a=>a.slot >= 0).length, 3);
    for (const a of frame) {
      (a.slot < 0 ? enemies : guards).add(a);
      assert(!a.flash); assert(Number.isFinite(a.flinch) && a.flinch >= 0 && a.flinch <= 1);
      if (previousFlinch.get(a) > 0 && a.flinch === 0) {
        if (a.slot < 0) settledEnemies++; else settledGuards++;
      }
      previousFlinch.set(a, a.flinch);
      if (a.slot < 0) {
        kinds.add(a.def.id);
        if (a.s < bank && a.hp < a.def.stats.maxHp) onBridgeHits++;
        if (a.aim) enemySwings++;
      } else {
        assert.equal(a.hp, a.def.stats.maxHp);
        if (t === 0) assert(a.home >= bank && a.home <= bank + 3.5, 'all three rally near the bridgehead');
        if (!a.bow && a.aim) {
          // The front rank holds the bridgehead; the opponent can still be a sword's reach onto the deck.
          const contact = (a.s + a.aim.s) / 2;
          assert(contact >= bank - .95 && contact <= bank + 2.2, 'melee should stay near the east bridgeposts');
          if (contact >= bank) ashoreFrames++;
          meleeFrames++; fighters.add(a);
        }
      }
      assert([a.x,a.y,a.z,a.scale,a.yaw].every(Number.isFinite));
      if (a.target) assert(frame.has(a.target) && a.target.hp > 0);
      if (a.aim) assert(frame.has(a.aim) && a.aim.hp > 0);
    }
  }
  assert.equal(guards.size, 3);
  assert.deepEqual([...guards].map(a=>a.def.id).sort(), ['bowman','footman','footman']);
  assert(enemies.size > 50 && flights > 0 && fireTrails > 0 && deaths > 0 && enemySwings > 0 && hitReactions > 0 && guardReactions > 0);
  assert.equal(fighters.size, 2);
  assert(settledEnemies > 0 && settledGuards > 0, 'hit poses must recover, not remain frozen');
  assert(ashoreFrames > .75 * meleeFrames, 'most close combat stays on the bank');
  assert(meleeFrames > 0 && onBridgeHits > 0, 'arrows may hit before the melee line');
  assert(defenderFlames > 0 && enemyFlames > 0);
  assert.deepEqual([...kinds].sort(), ['skel','spider','wolf']);
  // An undefended shot must retire living marchers in the off-camera buffer,
  // not call a leak/reward hook or march all the way to the authored map edge.
  const march = createRoadCast({...board, showcaseArcher:null},{...shot, guardPosts:[]}); march.frameBounds();
  const seen = new Set();
  for (let i=0; i<3600; i++) { frame.clear(); march.tick(1/30); march.draw(1/30);
    for (const a of frame) { seen.add(a); assert(a.hp > 0 && a.x < 10); }
    assert(frame.size <= shot.monsters.limit);
  }
  assert(seen.size > 25);
})()`, ctx);
console.log('Showcase: four permanent defenders, east-bank melee, early arrows, handheld flames, enemy deaths without white flashes, visible hit reactions and off-camera retirement passed');
