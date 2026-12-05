// Shared spatial candidate grid for towers and friendly-unit AI.
const G_CELL = 3, G_MASK = 63, G_BUCKETS = 4096;
const _gHead = new Int32Array(G_BUCKETS), _gStamp = new Int32Array(G_BUCKETS);
let _gTick = 1;

function rebuildMonGrid() {
  _gTick = (_gTick + 1) | 0;
  if (_gTick <= 0) { _gStamp.fill(0); _gTick = 1; }
  const mons = G.mons;
  for (let i = 0, n = mons.length; i < n; i++) {
    const m = mons[i];
    if (m.dead || m.hp <= 0) continue;
    const cx = Math.floor(m.x / G_CELL) & G_MASK, cz = Math.floor(m.z / G_CELL) & G_MASK, b = cx | (cz << 6);
    m._gNext = _gStamp[b] === _gTick ? _gHead[b] : -1;
    _gHead[b] = i;
    _gStamp[b] = _gTick;
  }
}

function forNearMons(x, z, r, fn) {
  const mons = G.mons; if (!mons.length) return;
  const x0 = Math.floor((x - r) / G_CELL), x1 = Math.floor((x + r) / G_CELL);
  const z0 = Math.floor((z - r) / G_CELL), z1 = Math.floor((z + r) / G_CELL);
  for (let cz = z0; cz <= z1; cz++) {
    const row = (cz & G_MASK) << 6;
    for (let cx = x0; cx <= x1; cx++) {
      const b = (cx & G_MASK) | row;
      if (_gStamp[b] !== _gTick) continue;
      for (let i = _gHead[b]; i >= 0; i = mons[i]._gNext) fn(mons[i]);
    }
  }
}

const _units = [];
const S_CELL = 2.5, S_MASK = 2047, _sHead = new Int32Array(2048), _sStamp = new Int32Array(2048);
let _sTick = 1;
const U_CELL = 2.5, U_MASK = 63, _uHead = new Int32Array(4096), _uStamp = new Int32Array(4096);
let _uTick = 1;

// Broad phase for monster/guard interception only. Store each guard in the cells
// of possible attackers within GUARD_REACH, so each query reads just one list.
// Append in G.men order: first-contact and equal-gap choices must not change.
const GUARD_CELL = 8, GUARD_REACH = 4, GUARD_MASK = 63;
const guardBuckets = new Array(4096), usedGuardBuckets = [], noGuards = [];
function guardCellKey(cx, cz) { return (cx & GUARD_MASK) | ((cz & GUARD_MASK) << 6); }
function indexRoadGuards(men) {
  let maxRadius = 0;
  for (const f of men) {
    if (f.dead || !f.onRoad) continue;
    maxRadius = Math.max(maxRadius, f.rad);
    const x0 = Math.floor((f.x - GUARD_REACH) / GUARD_CELL), x1 = Math.floor((f.x + GUARD_REACH) / GUARD_CELL);
    const z0 = Math.floor((f.z - GUARD_REACH) / GUARD_CELL), z1 = Math.floor((f.z + GUARD_REACH) / GUARD_CELL);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const key = guardCellKey(x, z), bucket = guardBuckets[key] || (guardBuckets[key] = []);
      if (!bucket.length) usedGuardBuckets.push(bucket);
      bucket.push(f);
    }
  }
  return maxRadius;
}
function nearbyRoadGuards(m, tangent, maxRadius, men) {
  // pathAt interpolates tangents; they need not have unit length. Only narrow the
  // search if the complete original interception rectangle fits our world radius.
  const along = 1.85 + m.rad, side = m.rad + maxRadius + (m.def.boss ? .95 : .35);
  const norm2 = tangent.tx * tangent.tx + tangent.tz * tangent.tz;
  if (!(along*along + side*side <= GUARD_REACH*GUARD_REACH * norm2)) return men;
  return guardBuckets[guardCellKey(Math.floor(m.x/GUARD_CELL), Math.floor(m.z/GUARD_CELL))] || noGuards;
}
