// Standalone placement regression: use the real board generator through the post-bridge weld.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../..'), biomes = path.join(root, 'src/content/biomes');
const ctx = vm.createContext({ Math, THREE: { Color: class {} }, COL: {}, soupRng: null });
for (const file of ['src/engine/core/math.js', 'src/engine/core/registry.js', 'src/engine/world/biomes.js',
  'src/engine/world/layout.js', 'src/engine/world/terrain.js', ...fs.readdirSync(biomes).filter(f => f.endsWith('.js')).sort().map(f => path.join(biomes, f)),
  'src/content/maps/01-stonebound-forest.js', 'tools/benchmark/map.js']) {
  vm.runInContext(fs.readFileSync(path.resolve(root, file), 'utf8'), ctx, { filename: file });
}
const api = vm.runInContext(`(() => {
  applyBiomePalette = () => {}; // No renderer in the layout fixture.
  const pick = pickRoadPuddles;
  pickRoadPuddles = function*(roads, junctions, spacing, override, rng) {
    const placed = yield* pick(roads, junctions, spacing, override, rng);
    yield { roads, junctions, placed };
  };
  return { boardSteps, maps: CUSTOM_MAP_BY_ID, pick, makeRng, weldRoadHeights };
})()`, ctx);
function finish(it) { let p; do { p = it.next(); } while (!p.done); return p.value; }
function board(def, seed = 4) {
  for (const step of api.boardSteps(seed, 0, def)) if (step.placed) return step;
  assert.fail('Did not reach road decoration');
}
function verify({roads, junctions, placed}) {
  let minGap = Infinity;
  for (const [k, p] of placed.entries()) {
    assert.ok(p.i >= 18 && p.i <= p.rd.n - 14, 'entrance/gate');
    const d = q => Math.hypot(p.cx - q.x, p.cz - q.z);
    for (const road of roads) for (const br of road.bridges) assert.ok(d(br) >= 4.5, 'bridge');
    for (const contact of junctions) assert.ok(d(contact) >= 3.5, 'junction');
    for (const q of placed.slice(0, k)) minGap = Math.min(minGap, Math.hypot(p.cx - q.cx, p.cz - q.cz));
  }
  assert.ok(minGap >= 6, 'cross-road center spacing');
  return Number.isFinite(minGap) ? minGap.toFixed(2) : '-';
}
const forest = api.maps.stonebound_forest;
for (const [key, def] of [['stonebound_forest', forest], ['bench20', api.maps.bench20], ['random(seed=4)', null]]) {
  const s = board(def), centers = ps => Array.from(ps, p => [p.rd.id, p.i, p.cx, p.cz]);
  assert.deepEqual(centers(s.placed), centers(board(def).placed), key + ': repeatability');
  const n = s.placed.length;
  assert.ok(def ? (s.junctions.length > 0 && (key === 'bench20' ? n >= 20 && n <= 26 : n >= 2 && n <= 5)) : n >= 1 && n <= 2);
  console.log(`${key}: ${n} puddles across ${s.roads.length} road(s), minimum center distance ${verify(s)}`);
}
assert.equal(board({...forest, roadPuddles: 0}).placed.length, 0);
assert.equal(board({...forest, roadPuddles: 2}).placed.length, 2);
for (const biome of ['dunes', 'ember']) assert.equal(board({...forest, biome}).placed.length, 0);
assert.ok(board({...forest, biome:'fen'}).placed.length > board(forest).placed.length);

// Flat synthetic roads: even an already-level crossing is excluded. Check saturation on parallel roads.
function line(id, n, x, z, tx, tz) {
  const seq = (start, delta) => Array.from({length:n}, (_, i) => start + i * .3 * delta);
  return {id, n, px:seq(x,tx), pz:seq(z,tz), tx:Array(n).fill(tx), tz:Array(n).fill(tz), py:new Float32Array(n), bridges:[]};
}
const a = line('a', 401, -60, 0, 1, 0), b = line('b', 101, 0, -15, 0, 1), parallel = line('c', 201, -60, 2, 1, 0);
const roads = [a,b,parallel], junctions = finish(api.weldRoadHeights(roads));
assert.ok(junctions.some(p => Math.hypot(p.x,p.z) < .3), 'undeclared level crossing');
a.bridges.push({i:100, x:-30, z:0});
const pick = (rs, js, target, seed) => finish(api.pick(rs, js, 36, target, api.makeRng(seed)));
const crowded = pick(roads,junctions,1000,7);
assert.ok(crowded.length > 0 && crowded.length < 1000);
verify({roads,junctions,placed:crowded});
// With ~5x more eligible length on a, choosing one decoration should not be a coin toss per road.
let onA = 0;
for (let seed = 1; seed <= 160; seed++) if (pick([a,b],junctions,1,seed)[0].rd === a) onA++;
assert.ok(onA >= 115 && onA <= 153, `sample weighting: ${onA}/160 on long road`);
