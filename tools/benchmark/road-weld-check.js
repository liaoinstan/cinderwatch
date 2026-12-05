// Standalone, no browser/dependencies. Exercise actual post-bridge heights, before terrain meshing.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const biomes = new Map();
const ctx = vm.createContext({ Math, THREE: { Color: class {} }, soupRng: null,
  registerBiome: b => biomes.set(b.key, b), biomeByKey: k => biomes.get(k), applyBiomePalette() {} });
for (const file of ['src/engine/core/math.js', 'src/engine/world/layout.js', 'src/engine/world/terrain.js',
  'src/content/biomes/01-forest.js', 'src/content/maps/01-stonebound-forest.js', 'tools/benchmark/map.js']) {
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'), ctx, { filename: file });
}
const api = vm.runInContext(`({ indexRoadWeldSamples, weldRoadHeights, boardSteps, maps: CUSTOM_MAP_BY_ID, smooth, step: PATH_STEP,
  countDistances(fn) {
    const original = dist2; let count = 0;
    dist2 = (x,z,u,v) => { count++; return original(x,z,u,v); };
    try { fn(); return count; } finally { dist2 = original; }
  }
})`, ctx);
// Stop the production board generator at its weld call; the original function is saved in api.
vm.runInContext('weldRoadHeights = function*(roads) { yield { roads }; };', ctx);
function finish(it) { let p; do { p = it.next(); } while (!p.done); return p.value; }
function distance(a, i, x, z) { const dx = x - a.px[i], dz = z - a.pz[i]; return dx * dx + dz * dz; }
function scan(a, x, z) {
  let best = Infinity, ia = -1;
  for (let j = 0; j < a.n; j++) { const d = distance(a, j, x, z); if (d < best) { best = d; ia = j; } }
  return best <= .36 ? ia : -1;
}
// Independent reference for the previous pair/pass order, min test and in-place Float32 height writes.
function reference(roads) {
  for (let pass = 0; pass < 2; pass++) for (let b = 1; b < roads.length; b++) for (let a = 0; a < b; a++) {
    const A = roads[a], B = roads[b];
    for (let i = 0; i < B.n; i++) {
      const at = j => distance(A, ia, B.px[j], B.pz[j]);
      const ia = scan(A, B.px[i], B.pz[i]);
      if (ia < 0 || (i && at(i) > at(i - 1)) || (i + 1 < B.n && at(i) > at(i + 1))) continue;
      const diff = A.py[ia] - B.py[i];
      if (Math.abs(diff) > 1e-4) for (let j = 0; j < B.n; j++) B.py[j] += diff * api.smooth(7, 0, Math.abs(j - i) * api.step);
    }
  }
}
function checkMap(key) {
  for (const part of api.boardSteps(4, 0, api.maps[key])) {
    if (!part.roads) continue;
    const roads = part.roads, original = roads.map(r => ({ ...r, py: r.py.slice() }));
    let queries = 0, full = 0;
    const indexed = api.countDistances(() => {
      for (let a = 0; a < roads.length - 1; a++) {
        const A = roads[a], nearest = finish(api.indexRoadWeldSamples(A));
        for (const B of roads.slice(a + 1)) for (let i = 0; i < B.n; i++) {
          assert.equal(nearest(B.px[i], B.pz[i]), scan(A, B.px[i], B.pz[i]), `${key}: ${A.id}/${B.id} sample ${i}`);
          queries++; full += A.n;
        }
      }
    });
    assert.ok(queries > 0 && indexed < full);
    reference(original); finish(api.weldRoadHeights(roads));
    for (let i = 0; i < roads.length; i++) {
      assert.deepEqual(Buffer.from(roads[i].py.buffer), Buffer.from(original[i].py.buffer), `${key}: ${roads[i].id} heights`);
    }
    console.log(`${key}: ${queries} queries, ${full} -> ${indexed} candidate distances/pass; welded heights bit-identical`);
    return;
  }
  assert.fail(`Did not reach the weld stage on ${key}`);
}
const line = xs => ({ n: xs.length, px: xs, pz: xs.map(() => 0) });
const tie = finish(api.indexRoadWeldSamples(line([.25, -.25, .25])));
assert.equal(tie(0, 0), 0); // equal distances in reverse cell traversal order
const edge = finish(api.indexRoadWeldSamples(line([0])));
for (const [x,z,want] of [[-.6,0,0],[.6,0,0],[.600001,0,-1],[.5,.5,-1],[100,-100,-1]]) assert.equal(edge(x,z),want);
assert.ok(api.weldRoadHeights([line([0])]).next().done); // single-road maps bypass all index work
for (const key of ['stonebound_forest', 'bench20']) checkMap(key);
