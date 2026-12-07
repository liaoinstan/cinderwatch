// ============================================================================
// engine/world/terrain.js — 分帧地形构建器 (boardSteps)、自适应粗细网格与海域生成
//
// boardSteps 同时供同步和分批建图路径消费。换图时 fogBuild 只在 next() 返回后检查预算，
// 不能中断尚未 yield 的操作。调切片时分别看最长阻塞和总建图时间，两者未必同时改善。
// isFine 决定局部采样精度，粗细网格在边缘缝合；渲染分块则按世界坐标归属，两者不是同一个网格。
// 静态几何与阴影代理分别生成；修改地块归属时还要验证边界物件及遮挡高度。
// ============================================================================

// World construction calls registered builders only during map generation.
const BOARD_BUILDERS = Object.create(null);
function registerBoardBuilders(builders) { Object.assign(BOARD_BUILDERS, builders); }

const MAT = {};
function initMaterials() {
  const tex = makeDetailTextures(); SH.uTexA.value = tex.albedo; SH.uTexH.value = tex.height;
  MAT.world = litMaterial('world');
  MAT.inst = litMaterial('inst');
  MAT.water = litMaterial('water', { color: new THREE.Color(0.012, 0.02, 0.03), roughness: 0.1 });
  MAT.dark = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
  MAT.caster = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
}

// Both drivers consume the same iterator in the same order. No partial board is playable.
function buildBoard(...args) {
  const task = boardSteps(...args);
  let part; do { part = task.next(); } while (!part.done);
  return part.value;
}
async function buildBoardBatched(seed, index, def, onSlice) {
  const tuned = !def || def.buildVariant !== 'legacy';
  const task = boardSteps(seed, index, def), start = performance.now();
  // Strings introduce a schedulable operation. {op} markers refine attribution only:
  // they do not introduce a scheduling boundary in the reference implementation.
  let slices = 0, maxSlice = 0, active = 0, over50 = 0, operation = '编译地图布局';
  const slowest = [];
  for (;;) {
    const t = performance.now(), costs = new Map(); let part, now = t;
    do {
      const from = now; part = task.next(); now = performance.now();
      costs.set(operation, (costs.get(operation) || 0) + (now - from));
      if (part.done) break;
      operation = part.value.op || part.value;
      if ((typeof part.value === 'string' || (tuned && part.value.fine)) && now-t >= 8) break;
    } while (true);
    const ms = now-t;
    slices++; active += ms; maxSlice = Math.max(maxSlice, ms); if (ms>50) over50++;
    if (slowest.length<5 || ms>slowest[4].ms) {
      const [op,opMs] = [...costs].sort((a,b)=>b[1]-a[1])[0];
      slowest.push({batch:slices,ms,op,opMs}); slowest.sort((a,b)=>b.ms-a.ms);slowest.length=Math.min(5,slowest.length);
    }
    if (part.done) {
      part.value.loadTiming = { mode:def?.buildVariant || 'batched', wallMs:performance.now()-start, activeMs:active, maxSliceMs:maxSlice, slices,over50,slowest };
      return part.value;
    }
    onSlice(operation, slices);
    // A new task (not a microtask) leaves room for input, painting and GC.
    if (globalThis.scheduler && scheduler.yield) await scheduler.yield();
    else await new Promise(resolve => setTimeout(resolve, 0));
  }
}
// Keep accumulated static vertices out of ever-growing JS number arrays. Positions and
// surface values stay doubles through height/shadow tests; other attributes are final.
const CHUNK_FIELDS = ['P','N','K','U','S'];
function sealChunkPage(ch) {
  if (ch.soup.verts < 8192) return;
  const page=ch.soup;
  for (const k of CHUNK_FIELDS) page[k]=new (k==='P'||k==='S'?Float64Array:Float32Array)(page[k]);
  (ch.pages ||= []).push(page); ch.soup=new Soup();
}
function* joinChunkPages(ch) {
  const tail=ch.soup, pages=ch.pages || [];
  ch.solidPosLength=pages.reduce((n,p)=>n+p.P.length,tail.P.length);
  // Outskirts render with the terrain but historically aren't in the height or caster grid.
  if(ch.outSoup.verts) tail.merge(ch.outSoup,{ao:null});
  ch.outSoup=null;
  if(!pages.length)return;
  pages.push(tail);const joined=new Soup();
  for(const k of CHUNK_FIELDS){
    yield '汇集地块属性 '+k;
    const Type=k==='P'||k==='S'?Float64Array:Float32Array;
    const a=new Type(pages.reduce((n,p)=>n+p[k].length,0));let at=0;
    for(const p of pages){a.set(p[k],at);at+=p[k].length;p[k]=null;}
    joined[k]=a;
  }
  ch.pages=null;ch.soup=joined;
}
// Render chunks, not layout sizing (map.chunk), terrain resolution or unit queries.
// World origin is a grid intersection. Partial edge cells do not enlarge the board.
const TERRAIN_CHUNK_SIZE = 16;
function createTerrainGrid(halfExtent) {
  const size = TERRAIN_CHUNK_SIZE, first = Math.floor(-halfExtent / size), last = Math.ceil(halfExtent / size) - 1;
  const side = last - first + 1, chunks = [];
  for (let j = first; j <= last; j++) for (let i = first; i <= last; i++) {
    chunks.push({ i, j, cx: (i + .5) * size, cz: (j + .5) * size, soup: new Soup(),
      outSoup: new Soup(), water: new Soup(), extras: [], kind: 'chunk' });
  }
  // Keep the former edge policy for geometry anchored exactly at/beyond a border.
  const cell = v => clamp(Math.floor(v / size), first, last) - first;
  const chunkAt = (x, z) => chunks[cell(z) * side + cell(x)];
  return { size, first, last, side, chunks, chunkAt };
}
// One-world-unit cells, local to the weld stage. X/Z never change between height passes.
const ROAD_WELD_RADIUS = .6;
function* indexRoadWeldSamples(seg) {
  const rows = new Map();
  for (let j = 0; j < seg.n; j++) {
    if (j && j % 512 === 0) yield '路网';
    const cx = Math.floor(seg.px[j]), cz = Math.floor(seg.pz[j]);
    let row = rows.get(cz); if (!row) rows.set(cz, row = new Map());
    let cell = row.get(cx); if (!cell) row.set(cx, cell = []);
    cell.push(j);
  }
  return (x, z) => {
    const r = ROAD_WELD_RADIUS, x0 = Math.floor(x - r), x1 = Math.floor(x + r);
    const z0 = Math.floor(z - r), z1 = Math.floor(z + r);
    let best = Infinity, ia = -1;
    for (let cz = z0; cz <= z1; cz++) {
      const row = rows.get(cz); if (!row) continue;
      for (let cx = x0; cx <= x1; cx++) {
        const cell = row.get(cx); if (!cell) continue;
        for (const j of cell) {
          const d = dist2(x, z, seg.px[j], seg.pz[j]);
          // Cell traversal is not sample order: the old scan picked the first equal distance.
          if (d < best || (d === best && j < ia)) { best = d; ia = j; }
        }
      }
    }
    return best <= r * r ? ia : -1;
  };
}

function* weldRoadHeights(roadSegs) {
  const junctions = [];
  if (roadSegs.length < 2) return junctions;
  const indices = [];
  for (let a = 0; a < roadSegs.length - 1; a++) indices.push(yield* indexRoadWeldSamples(roadSegs[a]));
  for (let pass = 0; pass < 2; pass++) {
    for (let bIdx = 1; bIdx < roadSegs.length; bIdx++) {
      const Bseg = roadSegs[bIdx];
      for (let aIdx = 0; aIdx < bIdx; aIdx++) {
        const Aseg = roadSegs[aIdx], nearest = indices[aIdx];
        for (let ib = 0; ib < Bseg.n; ib++) {
          if (!(ib % 64)) yield '路网';
          const x = Bseg.px[ib], z = Bseg.pz[ib], ia = nearest(x, z);
          if (ia < 0) continue;
          const best = dist2(x, z, Aseg.px[ia], Aseg.pz[ia]);
          const prevD = ib > 0 ? dist2(Bseg.px[ib - 1], Bseg.pz[ib - 1], Aseg.px[ia], Aseg.pz[ia]) : 1e9;
          const nextD = ib < Bseg.n - 1 ? dist2(Bseg.px[ib + 1], Bseg.pz[ib + 1], Aseg.px[ia], Aseg.pz[ia]) : 1e9;
          if (best <= prevD && best <= nextD) {
            // X/Z contacts are the same on both passes, including already-level crossings.
            if (pass === 0) junctions.push({ x: (x + Aseg.px[ia]) * .5, z: (z + Aseg.pz[ia]) * .5 });
            const diff = Aseg.py[ia] - Bseg.py[ib];
            if (Math.abs(diff) > 1e-4) {
              for (let k = 0; k < Bseg.n; k++) Bseg.py[k] += diff * smooth(7.0, 0.0, Math.abs(k - ib) * PATH_STEP);
            }
          }
        }
      }
    }
  }
  return junctions;
}

// Sample physical roads (not routes, which can share stretches). All distances are in world units.
function* pickRoadPuddles(roads, junctions, spacing, override, rng) {
  const requested = Number.isFinite(override) ? Math.max(0, Math.floor(override)) : null;
  if (requested === 0 || (requested === null && !(spacing > 0))) return [];
  const gap = 6, cells = new Map();
  // Store each exclusion disc in the few cells it overlaps. Test the offset center, even across roads.
  function exclude(x, z, radius) {
    const disc = { x, z, r2: radius * radius };
    for (let j = Math.floor((z - radius) / gap); j <= Math.floor((z + radius) / gap); j++) {
      for (let i = Math.floor((x - radius) / gap); i <= Math.floor((x + radius) / gap); i++) {
        const key = i + ',' + j;
        let cell = cells.get(key); if (!cell) cells.set(key, cell = []);
        cell.push(disc);
      }
    }
  }
  function clearAt(x, z) {
    const cell = cells.get(Math.floor(x / gap) + ',' + Math.floor(z / gap));
    return !cell || !cell.some(p => dist2(x, z, p.x, p.z) < p.r2);
  }
  for (const p of junctions) exclude(p.x, p.z, 3.5);
  for (const rd of roads) for (const br of rd.bridges) exclude(br.x, br.z, 4.5);
  const candidates = [], placed = [];
  for (const rd of roads) {
    // Omit the approaches to entrances and gates; each remaining sample represents PATH_STEP of road.
    for (let i = 18; i <= rd.n - 14; i++) {
      if (!(i % 512)) yield '路面水洼';
      const off = rng.sign() * rng.range(.25, .78);
      const cx = rd.px[i] - rd.tz[i] * off, cz = rd.pz[i] + rd.tx[i] * off;
      if (clearAt(cx, cz)) candidates.push({ rd, i, cx, cz });
    }
  }
  const target = requested ?? Math.round(candidates.length * PATH_STEP / spacing);
  // Draw without replacement; a crowded map may legitimately run out before reaching the target.
  while (placed.length < target && candidates.length) {
    if (!(candidates.length % 512)) yield '路面水洼';
    const j = rng.int(0, candidates.length - 1), p = candidates[j];
    candidates[j] = candidates[candidates.length - 1]; candidates.pop();
    if (!clearAt(p.cx, p.cz)) continue;
    placed.push(p); exclude(p.cx, p.cz, gap);
  }
  return placed;
}

// Pedestrian lanes follow the floor; they neither grade it nor participate in siege routes.
function* bakeFootLanes(B, lanes) {
  for (const lane of lanes) {
    yield '铺设步行街';
    const pts = catmull(lane.pts,.38);
    let prev;
    for (let i=0; i<pts.length; i++) {
      const [x,z]=pts[i], a=pts[Math.max(0,i-1)], b=pts[Math.min(pts.length-1,i+1)];
      const dx=b[0]-a[0], dz=b[1]-a[1], k=lane.width/(2*(Math.hypot(dx,dz)||1));
      const row=[-1,0,1].map(t=>{
        const px=x-t*dz*k, pz=z+t*dx*k;
        return [px,B.heightAt(px,pz)+.045,pz];
      });
      if (prev) for (let j=0;j<2;j++) B.chunkAt(x,z).soup.quad(prev[j],prev[j+1],row[j+1],row[j],COL.road,L_COBBLE,.9);
      prev=row;
    }
  }
}

function* decorateBattleBoard(B) {
  yield {op:'建造桥梁'}; BOARD_BUILDERS.bridge(B); yield* BOARD_BUILDERS.pads(B); yield '城堡'; BOARD_BUILDERS.keep(B); yield '洞穴'; BOARD_BUILDERS.cave(B);
  yield* BOARD_BUILDERS.scenery(B);
}

function* boardSteps(seed, index, customDef, decorate = decorateBattleBoard) {
  const district = placedDistrict(customDef);
  const paged = !customDef || customDef.buildVariant !== 'legacy';
  let lay = null, ls = seed;
  if (customDef) {
    lay = compileCustomMap(customDef);
    yield '边界与海岸距离场';
    seed = customDef.foliageSeed || seed;
  } else {
    setBoardScale(18, 6);
    while (!lay) { lay = yield* genLayoutSteps(ls); ls += 101; }
  }
  const bio = customDef && customDef.biome ? biomeByKey(customDef.biome) : biomeFor(index), RL = bio.relief; applyBiomePalette(bio);
  const rng = makeRng(seed * 9176 + 11); soupRng = makeRng(seed * 131 + 5);
  const sd = (seed * 53) % 997;

  const outCfg = (customDef && customDef.outskirts) || {};
  const OUT_W = Math.max(8, Math.round((outCfg.width !== undefined ? outCfg.width : (customDef ? 22 : 16)) / 2) * 2);
  const WBH = Math.round((BH + OUT_W) / 2) * 2;
  const fogStart = outCfg.fogStart !== undefined ? outCfg.fogStart : -1.2;
  const fogEnd = outCfg.fogEnd !== undefined ? outCfg.fogEnd : (customDef ? 16.5 : 13.5);

  // 1) 可游玩区域有符号距离场（内部 < 0，边界 = 0，外围不可游玩区 > 0，支持任意不规则多边形）
  const playPoly = (customDef && customDef.playablePolygon && customDef.playablePolygon.length >= 3) ? customDef.playablePolygon : null;
  const playSdfRaw = (x, z) => {
    if (playPoly) return polySdf(x, z, playPoly);
    const r = 2.6, dx = Math.abs(x) - (BH - r), dz = Math.abs(z) - (BH - r);
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r;
  };
  const PN = 128, PS = (2 * WBH) / (PN - 1), playGrid = new Float32Array(PN * PN);
  for (let j = 0; j < PN; j++) {
    if (!(j & 7)) yield '边界距离场';
    const z = -WBH + j * PS, row = j * PN;
    for (let i = 0; i < PN; i++) playGrid[row + i] = playSdfRaw(-WBH + i * PS, z);
  }
  const playSdfAt = (x, z) => {
    const fx = clamp((x + WBH) / PS, 0, PN - 1.001), fz = clamp((z + WBH) / PS, 0, PN - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * PN + i;
    return (playGrid[o] * (1 - u) + playGrid[o + 1] * u) * (1 - v) + (playGrid[o + PN] * (1 - u) + playGrid[o + PN + 1] * u) * v;
  };

  // 2) 大型边缘海域 / 湖泊距离场（水域内部 < 0，海岸线 = 0，陆地 > 0，叠加自然分形岸线噪声）
  const seas = (customDef && customDef.seas) || [];
  const hasSea = seas.length > 0;
  const seaLevel = hasSea && seas[0].level !== undefined ? seas[0].level : -0.58;
  const seaDepth = hasSea && seas[0].depth !== undefined ? seas[0].depth : 1.7;
  const seaShore = hasSea && seas[0].shoreWidth !== undefined ? seas[0].shoreWidth : 4.2;
  let seaSdfAt = () => 999;
  if (hasSea) {
    const SN = 160, SS = (2 * WBH) / (SN - 1), seaGrid = new Float32Array(SN * SN);
    for (let j = 0; j < SN; j++) {
      if (!(j & 3)) yield '海岸距离场';
      const z = -WBH + j * SS, row = j * SN;
      for (let i = 0; i < SN; i++) {
        const x = -WBH + i * SS;
        let best = 1e9;
        for (const s of seas) {
          const cn = s.coastNoise !== undefined ? s.coastNoise : 2.8;
          const wob = (fbm(x * .13 + 7.3, z * .13 + 2.1, sd + 81, 3) - .5) * cn + (fbm(x * .34 - 3.1, z * .34 + 5.7, sd + 87, 2) - .5) * (cn * .35);
          const d = polySdf(x, z, s.polygon) + wob;
          if (d < best) best = d;
        }
        seaGrid[row + i] = best;
      }
    }
    seaSdfAt = (x, z) => {
      const fx = clamp((x + WBH) / SS, 0, SN - 1.001), fz = clamp((z + WBH) / SS, 0, SN - 1.001);
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * SN + i;
      return (seaGrid[o] * (1 - u) + seaGrid[o + 1] * u) * (1 - v) + (seaGrid[o + SN] * (1 - u) + seaGrid[o + SN + 1] * u) * v;
    };
  }

  const P = lay.pts, n = P.length, L = lay.L, kx = lay.kx, zc = lay.cave.z;
  const keepOZ = lay.gate ? lay.gate.z - .95 : -BH + 5.65;
  const caveOX = lay.cave ? lay.cave.x + .1 : -BH + 3.5;
  const rawGates = lay.gates || [{ id: 'main', x: kx, z: keepOZ + .95, keep: true, ry: 0 }];
  const rawCaves = lay.caves || [{ id: 'main', kind: 'cave', x: caveOX - .1, z: zc, ry: 0 }];

  const SP = lay.stream.map(p => p.slice());
  if (!hasSea && SP.length >= 2) {
    const a = SP[SP.length - 2], b = SP[SP.length - 1], dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1;
    const tx = dx / dl, tz = dz / dl;
    for (let s = 1; s <= 32; s++) {
      const u = s * .5, bend = Math.sin(u * .25 + sd) * .6;
      SP.push([b[0] + tx * u - tz * bend, b[1] + tz * u + tx * bend]);
    }
  }
  const sn = SP.length, swl = new Float32Array(sn);
  // Optional open estuary: only the final approach to the lake, not another stretch skirting its shore.
  let mouthStart = sn;
  if (customDef?.openStreamMouth && hasSea && seaSdfAt(...SP[sn - 1]) < 0) {
    while (mouthStart > 0 && seaSdfAt(...SP[mouthStart - 1]) < seaShore + 1) mouthStart--;
  }

  const ridgeCfg = outCfg.ridge || null;
  const hBase = (x, z) => {
    let h = (fbm(x * .055 + sd, z * .055 + 3.1, sd, 3) - .5) * RL[0] + (fbm(x * .17 + 3, z * .17 + 7, sd + 5, 2) - .5) * RL[1] + .9 * smooth(7, -BH + 5, z);
    if (RL[3]) { const w = x * .42 + z * .2 + (fbm(x * .09, z * .09, sd + 70, 2) - .5) * 5, r = 1 - Math.abs(Math.sin(w)); h += RL[3] * r * r * (.4 + .9 * fbm(x * .07 + 9, z * .07, sd + 71, 2)); }
    return h;
  };

  { const wlS = hBase(SP[0][0], SP[0][1]) - .5;
    let wlE = Math.min(hBase(SP[sn - 1][0], SP[sn - 1][1]) - .5, wlS - .3);
    if (hasSea && seaSdfAt(SP[sn - 1][0], SP[sn - 1][1]) < 2.0) wlE = seaLevel + .02;
    let k = 0;
    for (let u = 0; u < sn; u++) {
      swl[u] = lerp(wlS, wlE, u / (sn - 1));
      if (!hasSea || seaSdfAt(SP[u][0], SP[u][1]) > 2.5) k = Math.min(k, hBase(SP[u][0], SP[u][1]) - .38 - swl[u]);
    }
    for (let u = 0; u < sn; u++) {
      const seaMix = hasSea ? smooth(3.5, -.8, seaSdfAt(SP[u][0], SP[u][1])) : 0;
      swl[u] = lerp(swl[u] + k, seaLevel, seaMix);
    }
  }

  const roadSegs = (lay.roads || [{ id: 'main', idx: 0, poly: P, L }]).map((rd, idx) => {
    const pts = rd.poly, rn = pts.length;
    const rpx = new Float32Array(rn), rpz = new Float32Array(rn), rpy = new Float32Array(rn), rtx = new Float32Array(rn), rtz = new Float32Array(rn);
    for (let i = 0; i < rn; i++) { rpx[i] = pts[i][0]; rpz[i] = pts[i][1]; }
    for (let i = 0; i < rn; i++) { const a = Math.max(0, i - 1), b = Math.min(rn - 1, i + 1), dx = rpx[b] - rpx[a], dz = rpz[b] - rpz[a], l = Math.hypot(dx, dz) || 1; rtx[i] = dx / l; rtz[i] = dz / l; }
    const raw = new Float32Array(rn);
    for (let i = 0; i < rn; i++) {
      let hy = hBase(rpx[i], rpz[i]) * .6;
      if (hasSea) hy = Math.max(hy, seaLevel + .42);
      raw[i] = hy;
    }
    let a = raw, b = new Float32Array(rn);
    for (let pass = 0; pass < 2; pass++) { for (let i = 0; i < rn; i++) { let s = 0, c = 0; for (let k = -16; k <= 16; k++) { const j = clamp(i + k, 0, rn - 1); s += a[j]; c++; } b[i] = s / c; } const t = a; a = b; b = t; }
    rpy.set(a);
    return { id: rd.id || ('r' + idx), idx, pts, n: rn, L: rd.L || (rn - 1) * PATH_STEP, px: rpx, pz: rpz, py: rpy, tx: rtx, tz: rtz, toGate: rd.toGate || null, bridges: [] };
  });

  const allCrosses = lay.crosses || [Object.assign({ roadIdx: 0 }, lay.cross)];
  for (const cr of allCrosses) {
    const rd = roadSegs[cr.roadIdx || 0], ci = clamp(Math.round(cr.s / PATH_STEP), 0, rd.n - 1), wc = swl[clamp(cr.i, 0, sn - 1)];
    const need = Math.max(.4, wc + 1.0 - rd.py[ci]);
    for (let i = 0; i < rd.n; i++) rd.py[i] += need * smooth(3.6, .7, Math.abs(i - ci) * PATH_STEP);
    rd.bridges.push({ i: ci, wlc: wc, s: cr.s, x: rd.px[ci], z: rd.pz[ci] });
  }

  // 多路交叉口与分叉口高度无缝焊接（消除台阶断层）
  const junctions = yield* weldRoadHeights(roadSegs);
  const puddleRng = makeRng(seed * 9176 + 0x5044554c);
  const puddles = yield* pickRoadPuddles(roadSegs, junctions, bio.puddleSpacing, customDef?.roadPuddles, puddleRng);

  const px = roadSegs[0].px, pz = roadSegs[0].pz, py = roadSegs[0].py, tx = roadSegs[0].tx, tz = roadSegs[0].tz;
  const ci0 = roadSegs[0].bridges[0] ? roadSegs[0].bridges[0].i : Math.round(lay.cross.s / PATH_STEP);
  const wlc = roadSegs[0].bridges[0] ? roadSegs[0].bridges[0].wlc : swl[lay.cross.i];
  for (const g of rawGates) {
    let gy = hBase(g.x, g.z) * .6;
    for (const rd of roadSegs) if (dist2(rd.px[rd.n - 1], rd.pz[rd.n - 1], g.x, g.z) < 4.0) { gy = rd.py[rd.n - 1]; break; }
    g.y = gy;
  }
  const keepY = rawGates[0].y;

  const DS = .4, DN = Math.round(2 * WBH / DS) + 1;
  const dRoad = new Float32Array(DN * DN), yRoad = new Float32Array(DN * DN), dStr = new Float32Array(DN * DN), iStr = new Uint16Array(DN * DN);
  dRoad.fill(144); dStr.fill(144);
  { const R = Math.ceil(12 / DS);
    for (const rd of roadSegs) {
      for (let k = 0; k < rd.n; k++) {
        if (!(k % 32)) yield '路网';
        const cx = rd.px[k], cz = rd.pz[k], cy = rd.py[k], gi = Math.round((cx + WBH) / DS), gj = Math.round((cz + WBH) / DS);
        const i0 = Math.max(0, gi - R), i1 = Math.min(DN - 1, gi + R), j0 = Math.max(0, gj - R), j1 = Math.min(DN - 1, gj + R);
        for (let j = j0; j <= j1; j++) {
          const dz = -WBH + j * DS - cz, dz2 = dz * dz, row = j * DN;
          for (let i = i0; i <= i1; i++) {
            const dx = -WBH + i * DS - cx, d = dx * dx + dz2, o = row + i;
            if (d < dRoad[o]) { dRoad[o] = d; yRoad[o] = cy; }
          }
        }
      }
    }
    yield {op:'道路距离场开方',fine:true};
    for (let o = 0; o < dRoad.length; o++) dRoad[o] = Math.sqrt(dRoad[o]);
    for (let k = 0; k < sn; k++) {
      if (!(k%32)) yield {op:'溪流距离场',fine:true};
      const cx = SP[k][0], cz = SP[k][1], gi = Math.round((cx + WBH) / DS), gj = Math.round((cz + WBH) / DS);
      const i0 = Math.max(0, gi - R), i1 = Math.min(DN - 1, gi + R), j0 = Math.max(0, gj - R), j1 = Math.min(DN - 1, gj + R);
      for (let j = j0; j <= j1; j++) {
        const dz = -WBH + j * DS - cz, dz2 = dz * dz, row = j * DN;
        for (let i = i0; i <= i1; i++) {
          const dx = -WBH + i * DS - cx, d = dx * dx + dz2, o = row + i;
          if (d < dStr[o]) { dStr[o] = d; iStr[o] = k; }
        }
      }
    }
    yield {op:'溪流距离场开方',fine:true};
    for (let o = 0; o < dStr.length; o++) dStr[o] = Math.sqrt(dStr[o]);
  }
  const dfAt = (arr, x, z) => {
    const fx = clamp((x + WBH) / DS, 0, DN - 1.001), fz = clamp((z + WBH) / DS, 0, DN - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * DN + i;
    return (arr[o] * (1 - u) + arr[o + 1] * u) * (1 - v) + (arr[o + DN] * (1 - u) + arr[o + DN + 1] * u) * v;
  };
  const idxAt = (arr, x, z) => arr[clamp(Math.round((z + WBH) / DS), 0, DN - 1) * DN + clamp(Math.round((x + WBH) / DS), 0, DN - 1)];

  const pads = lay.pads.map(p => {
    const rd = roadSegs[p.roadIdx || 0];
    return { x: p.x, z: p.z, s: p.s, roadIdx: p.roadIdx || 0, cov: p.cov, y: 0, y0: rd.py[clamp(Math.round(p.s / PATH_STEP), 0, rd.n - 1)] + .05 };
  });

  const ponds = [];
  const pondY = (x, z, r) => { let y = 1e9; for (let k = 0; k < 24; k++) { const a = k / 12 * TAU, d = r + (k < 12 ? 1.3 : 2.1); y = Math.min(y, hBase(x + Math.cos(a) * d, z + Math.sin(a) * d)); } return Math.min(y, hBase(x, z)) - .22; };
  if (customDef && customDef.ponds) {
    for (const q of customDef.ponds) ponds.push({ x: q.x, z: q.z, r: q.r, y: q.y !== undefined ? q.y : pondY(q.x, q.z, q.r) });
  } else {
    for (let t = 0; t < 700 && ponds.length < bio.ponds; t++) {
      const r = rng.range(1.2, 2.3), x = rng.range(-BH + 3.4 + r, BH - 3.4 - r), z = rng.range(-BH + 3.4 + r, BH - 3.4 - r);
      if (playSdfAt(x, z) > -2.5 - r || seaSdfAt(x, z) < 3.5 + r) continue;
      if (dfAt(dRoad, x, z) < ROAD_HALF + 2.6 + r || dfAt(dStr, x, z) < 3.9 + r) continue;
      if (x < -BH + 6 + r || z < -BH + 6 + r || (Math.abs(x - kx) < 6.5 + r && z < keepOZ + 3.85 + r)) continue;
      if (pads.some(p => Math.hypot(x - p.x, z - p.z) < 3.1 + r) || ponds.some(q => Math.hypot(x - q.x, z - q.z) < r + q.r + 3.2)) continue;
      ponds.push({ x, z, r, y: pondY(x, z, r) });
    }
  }
  const pondD = (q, x, z) => Math.hypot(x - q.x, z - q.z) * (.82 + .36 * vnoise(x * .55 + q.x, z * .55 + q.z, sd + 60));

  let _cl = 0;
  const hAt = (x, z) => {
    let h = hBase(x, z);
    const ps = playSdfAt(x, z), sdSea = seaSdfAt(x, z), dr = dfAt(dRoad, x, z), ds = dfAt(dStr, x, z);
    if (ps > -.5 && sdSea > 2.5) {
      const outK = smooth(-.5, 11.0, ps) * smooth(ROAD_HALF + 1.2, ROAD_HALF + 5.5, dr) * smooth(2.0, 5.0, ds);
      let rAmp = 1.65 * RL[2];
      if (ridgeCfg) {
        const wn = smooth(0, -BH * .7, z), ws = smooth(0, BH * .7, z), ww = smooth(0, -BH * .7, x), we = smooth(0, BH * .7, x);
        const wSum = wn + ws + ww + we + .001;
        rAmp = ((ridgeCfg.north ?? 1.2) * wn + (ridgeCfg.south ?? 1.8) * ws + (ridgeCfg.west ?? 2.2) * ww + (ridgeCfg.east ?? 1.2) * we) / wSum;
      }
      h += outK * rAmp * (.65 + 1.15 * fbm(x * .09 + 13, z * .09 + 5, sd + 31, 2));
    }
    if (ds < 3.6 && sdSea > -1.2) {
      const wl = swl[idxAt(iStr, x, z)];
      h = Math.max(h, lerp(h, wl + .3, smooth(3.6, 2.3, ds) * smooth(.8, 1.5, ds)));
      if (ds < 2.3) h = lerp(h, wl - .34, smooth(2.2, .6, ds));
    }
    const dsrc = Math.hypot(x - SP[0][0], z - SP[0][1]); if (dsrc < 2.7) h = lerp(h, swl[0] - .34, smooth(2.7, 1.2, dsrc));
    if (dr < ROAD_HALF + 3.4) {
      const w = smooth(ROAD_HALF + 3.4, ROAD_HALF + .4, dr) * smooth(.9, 2.3, ds);
      h = lerp(h, dfAt(yRoad, x, z), w); if (dr < ROAD_HALF - .15 && ds > 2.3) h -= .07;
    }
    for (const p of pads) { const d = Math.hypot(x - p.x, z - p.z); if (d < 2.7) h = lerp(h, p.y0, smooth(2.7, 1.5, d)); }
    for (const q of ponds) { const d = pondD(q, x, z); if (d < q.r + 1.5) h = lerp(h, q.y - .45, smooth(q.r + 1.5, q.r * .4, d)); }
    for (const g of rawGates) {
      if (g.keep) {
        const dkx = Math.max(0, Math.abs(x - g.x) - 5.2), dkz = Math.max(0, Math.abs(z - (keepOZ - 1.8)) - 3.6), dk = Math.hypot(dkx, dkz);
        if (dk < 2.2) h = lerp(h, g.y, smooth(2.2, .3, dk));
      } else {
        const dkx = Math.max(0, Math.abs(x - g.x) - 3.4), dkz = Math.max(0, Math.abs(z - (g.z - 1.6)) - 2.4), dk = Math.hypot(dkx, dkz);
        if (dk < 2.0) h = lerp(h, g.y, smooth(2.0, .3, dk));
      }
    }

    let c = 0;
    if (sdSea > 3.0) {
      const seaFade = smooth(3.0, 6.5, sdSea), farTaper = smooth(18, 4, ps);
      let cWest = (x < -BH + 5.5 ? smooth(5.0, 1.2, x < -BH ? (-BH - x) * .35 + 1.2 : x + BH + (fbm(z * .23 + 1.7, x * .11, sd + 9, 2) - .5) * 2.4) : 0) * (3.2 + 2.4 * fbm(x * .21, z * .21, sd + 11, 2)) * RL[2];
      let gateMask = 1;
      for (const g of rawGates) gateMask *= g.keep ? smooth(5.6, 8.2, Math.abs(x - g.x)) : smooth(3.8, 6.2, Math.abs(x - g.x));
      let cNorth = (z < -BH + 4.8 ? smooth(4.4, 1.0, z < -BH ? (-BH - z) * .4 + 1.0 : z + BH + (fbm(x * .23 + 5.1, z * .11, sd + 13, 2) - .5) * 2.2) : 0) * (1.7 + 2.0 * fbm(x * .2 + 9, z * .2, sd + 15, 2)) * gateMask * RL[2];
      c = Math.max(cWest, cNorth) * seaFade * farTaper;
      for (const cv of rawCaves) {
        if (cv.kind === 'fog') continue;
        if (cv.crag) {
          const bx = cv.x - Math.cos(cv.ry) * 2.6, bz = cv.z + Math.sin(cv.ry) * 2.6;
          const dc = Math.hypot(x - bx, z - bz) + (fbm(x * .22 + 3, z * .22, sd + 17, 2) - .5) * 1.8;
          const mouth = Math.hypot(x - (cv.x + Math.cos(cv.ry) * 1.6), z - (cv.z - Math.sin(cv.ry) * 1.6));
          c = Math.max(c, smooth(6.8, 2.2, dc) * 3.8 * RL[2] * smooth(1.8, 3.6, mouth));
        }
      }
      if (dr < ROAD_HALF + 3.2) c *= smooth(ROAD_HALF + .6, ROAD_HALF + 3.2, dr);
      if (c > .02) { const v = c / 1.2, f = Math.floor(v); c = (f + smooth(.45, .9, v - f)) * 1.2; }
      for (const cv of rawCaves) {
        if (cv.kind === 'fog') continue;
        if (Math.abs(cv.ry || 0) < .4 && x < cv.x + 2.4) {
          c *= 1 - smooth(2.6, 1.6, Math.abs(z - cv.z)) * smooth(cv.x + 2.4, cv.x + 1.4, x);
        } else if (dr < ROAD_HALF + 1.6 && Math.hypot(x - cv.x, z - cv.z) < 4.5) {
          c *= smooth(ROAD_HALF + .4, ROAD_HALF + 1.6, dr);
        }
      }
    }

    let yOut = h + c;
    if (hasSea && sdSea < seaShore) {
      const roadKeep = smooth(ROAD_HALF + .5, ROAD_HALF + 3.0, dr);
      let seaY;
      if (sdSea >= 0) {
        const t = smooth(0, seaShore, sdSea);
        seaY = lerp(seaLevel + .03, yOut, t * t * (3 - 2 * t));
      } else {
        const deepT = smooth(0, -5.8, sdSea);
        const bedRip = (fbm(x * .18 + 4, z * .18 - 3, sd + 91, 2) - .5) * .22;
        seaY = seaLevel + .03 - seaDepth * deepT + bedRip * deepT;
      }
      // The raised beach lip would otherwise cover the last strip of river water. Keep dry banks and roads intact.
      if (mouthStart < sn && ds < 2.2 && sdSea > -3) {
        const u = idxAt(iStr, x, z);
        if (u >= mouthStart) seaY = lerp(seaY, Math.min(seaY, swl[u] - .34), smooth(2.2, .65, ds));
      }
      yOut = lerp(dfAt(yRoad, x, z), seaY, roadKeep);
      c *= smooth(1.0, seaShore, sdSea);
    }
    _cl = c; return yOut;
  };

  const terrainGrid = createTerrainGrid(WBH), { chunks, chunkAt } = terrainGrid;
  const structs = [];
  const fires = [], glows = [];

  const MSTEP = 4, MSIZE = CELL * MSTEP;
  const NV = Math.round(2 * WBH / CELL) + 1, NM = Math.round(2 * WBH / MSIZE);
  const isFine = new Uint8Array(NM * NM);
  for (let mz = 0; mz < NM; mz++) {
    yield '地形精度分区';
    const cz = -WBH + (mz + .5) * MSIZE;
    for (let mx = 0; mx < NM; mx++) {
      const cx = -WBH + (mx + .5) * MSIZE;
      const ps = playSdfAt(cx, cz), dr = dfAt(dRoad, cx, cz), ds = dfAt(dStr, cx, cz), sds = seaSdfAt(cx, cz);
      if (ps < 3.0 || dr < ROAD_HALF + 4.4 || ds < 4.4 || Math.abs(sds) < 3.4) {
        isFine[mz * NM + mx] = 1;
      }
    }
  }

  const VX = new Float32Array(NV * NV), VZ = new Float32Array(NV * NV), VY = new Float32Array(NV * NV), VC = new Float32Array(NV * NV), HG = new Float32Array(NV * NV);
  const computed = new Uint8Array(NV * NV);
  const evalVert = (i, j) => {
    const o = j * NV + i;
    if (computed[o]) return;
    computed[o] = 1;
    let x = -WBH + i * CELL, z = -WBH + j * CELL;
    HG[o] = hAt(x, z);
    if (i > 0 && i < NV - 1 && j > 0 && j < NV - 1) {
      x += (h2(i, j, sd) - .5) * .24;
      z += (h2(i, j, sd + 1) - .5) * .24;
    }
    VX[o] = x; VZ[o] = z; VY[o] = hAt(x, z); VC[o] = _cl;
  };

  for (let j = 0; j < NV; j += MSTEP) {
    yield {op:'地形粗网格高度采样',fine:true};
    for (let i = 0; i < NV; i += MSTEP) evalVert(i, j);
  }
  for (let mz = 0; mz < NM; mz++) {
    const j0 = mz * MSTEP;
    for (let mx = 0; mx < NM; mx++) {
      if (!(mx & 15)) yield '地形顶点采样';
      const i0 = mx * MSTEP, fine = isFine[mz * NM + mx];
      if (fine) {
        for (let dj = 0; dj <= MSTEP; dj++) for (let di = 0; di <= MSTEP; di++) evalVert(i0 + di, j0 + dj);
      } else {
        const nFine = mz > 0 && isFine[(mz - 1) * NM + mx];
        const sFine = mz < NM - 1 && isFine[(mz + 1) * NM + mx];
        const wFine = mx > 0 && isFine[mz * NM + mx - 1];
        const eFine = mx < NM - 1 && isFine[mz * NM + mx + 1];
        if (nFine || sFine || wFine || eFine) {
          evalVert(i0 + 2, j0 + 2);
          if (nFine) for (let di = 1; di < MSTEP; di++) evalVert(i0 + di, j0);
          if (sFine) for (let di = 1; di < MSTEP; di++) evalVert(i0 + di, j0 + MSTEP);
          if (wFine) for (let dj = 1; dj < MSTEP; dj++) evalVert(i0, j0 + dj);
          if (eFine) for (let dj = 1; dj < MSTEP; dj++) evalVert(i0 + MSTEP, j0 + dj);
        }
        const h00 = HG[j0 * NV + i0], h10 = HG[j0 * NV + i0 + MSTEP], h01 = HG[(j0 + MSTEP) * NV + i0], h11 = HG[(j0 + MSTEP) * NV + i0 + MSTEP];
        for (let dj = 0; dj <= MSTEP; dj++) {
          const v = dj / MSTEP;
          for (let di = 0; di <= MSTEP; di++) {
            const o = (j0 + dj) * NV + i0 + di;
            if (!computed[o]) {
              const u = di / MSTEP;
              HG[o] = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
            }
          }
        }
      }
    }
  }

  const heightAt = (x, z) => {
    const fx = clamp((x + WBH) / CELL, 0, NV - 1.001), fz = clamp((z + WBH) / CELL, 0, NV - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * NV + i;
    return (HG[o] * (1 - u) + HG[o + 1] * u) * (1 - v) + (HG[o + NV] * (1 - u) + HG[o + NV + 1] * u) * v;
  };

  const sandCol = C(0x766c54), wetSandCol = C(0x464136), seaBedCol = C(0x1b2b29);
  const tcol = (x, z, ny, cl) => {
    const n1 = fbm(x * .3 + sd, z * .3, 3, 2), n2 = h2(Math.floor(x * 2 + 99), Math.floor(z * 2 + 99), sd + 2);
    const sdSea = seaSdfAt(x, z);
    if (cl > .5 || (ny < .8 && sdSea > 1.2)) {
      let c = mixC(COL.stoneD, COL.stone, n1 * .9 + .1); if (ny > .93 && n1 > .5) c = mixC(c, COL.grassD, .4);
      return [mulC(c, .82 + .32 * n2), L_ROCK, .96];
    }
    if (hasSea && sdSea < 2.3) {
      if (sdSea < -.2) {
        const dp = smooth(-.2, -4.5, sdSea);
        return [mulC(mixC(wetSandCol, seaBedCol, dp), .85 + .3 * n2), L_DIRT, .45];
      }
      const shoreK = smooth(2.3, .25, sdSea), wetK = smooth(.55, -.15, sdSea);
      let base = mixC(COL.earth, COL.grass, smooth(.4, .62, n1));
      let beach = mixC(sandCol, wetSandCol, wetK);
      return [mulC(mixC(base, beach, shoreK), .86 + .28 * n2), L_DIRT, lerp(.95, .38, wetK)];
    }
    let ds = dfAt(dStr, x, z); for (const q of ponds) ds = Math.min(ds, Math.max(0, pondD(q, x, z) - q.r) + .55);
    const glow = bio.bankGlow ? smooth(3.0, 1.1, ds) : 0;
    if (ds < 1.25) return [mixC(mulC(mixC(COL.mud, COL.earthD, n1), .6 + .25 * n2), [.42, .09, .02], glow * .16), L_DIRT, glow ? .9 : .5, glow * .012];
    let c = mixC(COL.earth, COL.grass, smooth(.4, .62, n1));
    c = mixC(c, COL.earthD, smooth(2.4, .5, dfAt(dRoad, x, z) - ROAD_HALF) * .55);
    return [mixC(mulC(c, .84 + .3 * n2), [.42, .09, .02], glow * .1), L_DIRT, .97, glow * .007];
  };

  const vtx = o => [VX[o], VY[o], VZ[o]];
  const emitTri = (S, oa, ob, oc) => {
    let a = vtx(oa), b = vtx(ob), c = vtx(oc);
    _sa.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _sb.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _sn.crossVectors(_sa, _sb);
    if (_sn.lengthSq() < 1e-10) return;
    if (_sn.y < 0) { const tmp = b; b = c; c = tmp; _sn.negate(); }
    _sn.normalize();
    const cl = Math.max(VC[oa], VC[ob], VC[oc]);
    const m = tcol((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3, _sn.y, cl);
    S.tri(a, b, c, m[0], m[1], m[2], m[3] ? { emis: m[3] } : undefined);
  };

  for (let mz = 0; mz < NM; mz++) {
    if(paged && !(mz%4)) for(const ch of chunks) sealChunkPage(ch);
    const j0 = mz * MSTEP, cz = -WBH + (mz + .5) * MSIZE;
    for (let mx = 0; mx < NM; mx++) {
      if (!(mx & 15)) yield '地表三角面';
      const i0 = mx * MSTEP, cx = -WBH + (mx + .5) * MSIZE;
      const S = chunkAt(cx, cz).soup;
      if (isFine[mz * NM + mx]) {
        for (let dj = 0; dj < MSTEP; dj++) {
          for (let di = 0; di < MSTEP; di++) {
            const i = i0 + di, j = j0 + dj, oa = j * NV + i, ob = oa + 1, oc = oa + NV + 1, od = oa + NV;
            if ((i + j) & 1) { emitTri(S, oa, od, oc); emitTri(S, oa, oc, ob); }
            else { emitTri(S, oa, od, ob); emitTri(S, ob, od, oc); }
          }
        }
      } else {
        const nFine = mz > 0 && isFine[(mz - 1) * NM + mx];
        const sFine = mz < NM - 1 && isFine[(mz + 1) * NM + mx];
        const wFine = mx > 0 && isFine[mz * NM + mx - 1];
        const eFine = mx < NM - 1 && isFine[mz * NM + mx + 1];
        const c00 = j0 * NV + i0, c10 = c00 + MSTEP, c01 = (j0 + MSTEP) * NV + i0, c11 = c01 + MSTEP;
        if (!nFine && !sFine && !wFine && !eFine) {
          if ((mx + mz) & 1) { emitTri(S, c00, c01, c11); emitTri(S, c00, c11, c10); }
          else { emitTri(S, c00, c01, c10); emitTri(S, c10, c01, c11); }
        } else {
          const om = (j0 + 2) * NV + i0 + 2;
          if (nFine) { for (let k = 0; k < MSTEP; k++) emitTri(S, om, c00 + k + 1, c00 + k); } else emitTri(S, om, c10, c00);
          if (sFine) { for (let k = 0; k < MSTEP; k++) emitTri(S, om, c01 + k, c01 + k + 1); } else emitTri(S, om, c01, c11);
          if (wFine) { for (let k = 0; k < MSTEP; k++) emitTri(S, om, c00 + k * NV, c00 + (k + 1) * NV); } else emitTri(S, om, c00, c01);
          if (eFine) { for (let k = 0; k < MSTEP; k++) emitTri(S, om, c10 + (k + 1) * NV, c10 + k * NV); } else emitTri(S, om, c11, c10);
        }
      }
    }
  }

  yield {op:'道路贴面'};
  const OFF = [-1.62, -1.25, -.85, -.45, 0, .45, .85, 1.25, 1.62];
  const minDistToSeg = (seg, x, z) => {
    let best = 1e9;
    for (let i = 0; i < seg.n; i += 2) { const d = dist2(x, z, seg.px[i], seg.pz[i]); if (d < best) best = d; }
    return Math.sqrt(best);
  };
  for (let sIdx = 0; sIdx < roadSegs.length; sIdx++) {
    const rd = roadSegs[sIdx], rn = rd.n, rpx = rd.px, rpz = rd.pz, rpy = rd.py, rtx = rd.tx, rtz = rd.tz;
    const nearBridge = i => rd.bridges.some(br => Math.abs(i - br.i) * PATH_STEP < 3.0);
    const roadVert = (i, k, ext) => {
      const off = OFF[k], s = i * PATH_STEP, wj = Math.abs(off) > 1.3 ? 1 + (fbm(s * .5, k, sd + 20, 2) - .5) * .28 : 1;
      const ii = clamp(i, 0, rn - 1), x = rpx[ii] + rtx[ii] * ext - rtz[ii] * off * wj, z = rpz[ii] + rtz[ii] * ext + rtx[ii] * off * wj;
      const onBridge = nearBridge(ii);
      let y = rpy[ii] + .035 * (1 - (off / 1.25) * (off / 1.25));
      const nz = fbm(x * .45, z * .45, sd + 21, 2);
      let c = mulC(COL.road, .78 + .42 * nz), rough = .6;
      const rut = Math.abs(Math.abs(off) - .62) < .3 ? smooth(.38, .62, fbm(s * .22, off > 0 ? 3 : 9, sd + 23, 2)) : 0;
      c = mixC(c, COL.roadD, rut * .75); y -= rut * .025;
      const mud = onBridge ? 0 : smooth(.57, .7, fbm(x * .3 + 7, z * .3, sd + 25, 2));
      c = mixC(c, COL.mud, mud * .85); rough = lerp(rough, .3, mud) - rut * .12;
      if (roadSegs.length > 1) {
        let dOther = 1e9, dPrev = 1e9;
        for (let m = 0; m < roadSegs.length; m++) {
          if (m === sIdx) continue;
          const dm = minDistToSeg(roadSegs[m], x, z);
          if (dm < dOther) dOther = dm;
          if (m < sIdx && dm < dPrev) dPrev = dm;
        }
        if (Math.abs(off) > 1.3) {
          if (dOther < ROAD_HALF + .08) { c = mixC(COL.road, COL.roadD, .5); rough = .65; y = dfAt(yRoad, x, z) - .016; }
          else { c = mixC(c, COL.earth, .8); rough = .95; y = onBridge ? rpy[ii] - .04 : heightAt(x, z) + .012; }
        } else if (dPrev < ROAD_HALF + .06) {
          y -= .0035 * sIdx;
        }
      } else if (Math.abs(off) > 1.3) {
        c = mixC(c, COL.earth, .8); rough = .95; y = onBridge ? rpy[ii] - .04 : heightAt(x, z) + .012;
      }
      return [x, y, z, c, rough];
    };
    const rows = []; for (let i = 0; i < rn; i += 2) rows.push(i); if (rows[rows.length - 1] !== rn - 1) rows.push(rn - 1);
    const rv = [];
    for (const i of rows) { if (!(i % 32)) yield '铺路'; rv.push(OFF.map((_, k) => roadVert(i, k, 0))); }
    if (rd.toGate || roadSegs.length === 1) rv.push(OFF.map((_, k) => roadVert(rn - 1, k, 1.3)));
    for (let r = 0; r < rv.length - 1; r++) for (let k = 0; k < OFF.length - 1; k++) {
      const a = rv[r][k], b = rv[r][k + 1], c = rv[r + 1][k + 1], d = rv[r + 1][k];
      const S = chunkAt((a[0] + c[0]) / 2, (a[2] + c[2]) / 2).soup;
      for (const v of [a, b, c, a, c, d]) S.v(v[0], v[1], v[2], 0, 1, 0, v[3][0], v[3][1], v[3][2], v[0] * .25, v[2] * .25, L_COBBLE, v[4]);
    }
    const nCracks = Math.max(6, Math.round(16 * (rn / 240)));
    for (let q = 0; q < nCracks; q++) {
      if (rn < 44) break;
      const i = rng.int(20, rn - 20); if (nearBridge(i)) continue;
      let x = rpx[i] - rtz[i] * rng.range(-.9, .9), z = rpz[i] + rtx[i] * rng.range(-.9, .9), a = rng.range(0, TAU); const y = rpy[i] + .045, S = chunkAt(x, z).soup;
      for (let sgm = 0; sgm < rng.int(3, 6); sgm++) {
        a += rng.range(-.9, .9); const l = rng.range(.18, .4), x2 = x + Math.cos(a) * l, z2 = z + Math.sin(a) * l, wx = -Math.sin(a) * .028, wz = Math.cos(a) * .028;
        const col = mulC(COL.black, 2.2);
        S.quad([x - wx, y, z - wz], [x + wx, y, z + wz], [x2 + wx, y, z2 + wz], [x2 - wx, y, z2 - wz], col, L_PLAIN, 1);
        S.quad([x - wx, y, z - wz], [x2 - wx, y, z2 - wz], [x2 + wx, y, z2 + wz], [x + wx, y, z + wz], col, L_PLAIN, 1);
        x = x2; z = z2;
      }
    }
  }

  yield {op:'水面与河流'};
  const waterV = (S, x, y, z, u, w, flow, rough, shore = 0) => S.v(x, y, z, 0, 1, 0, 1, 1, 1, u, w, 0, rough, flow, shore);
  for (const { rd, i, cx, cz } of puddles) {
    const r = puddleRng.range(.36, .78), y = rd.py[i] + .042, ph = puddleRng() * 9, el = puddleRng.range(.6, 1), ang = Math.atan2(rd.tz[i], rd.tx[i]);
    const ring = []; for (let k = 0; k < 11; k++) { const a = k / 11 * TAU, rr2 = r * (.72 + .5 * vnoise(Math.cos(a) * 1.4 + ph, Math.sin(a) * 1.4, sd)); const lx = Math.cos(a) * rr2, lz = Math.sin(a) * rr2 * el; ring.push([cx + lx * Math.cos(ang) - lz * Math.sin(ang), cz + lx * Math.sin(ang) + lz * Math.cos(ang)]); }
    const ch = chunkAt(cx, cz), mudc = mulC(COL.mud, .55);
    for (let k = 0; k < 11; k++) {
      const p = ring[k], q2 = ring[(k + 1) % 11];
      waterV(ch.water, cx, y, cz, cx, cz, 0, .16); waterV(ch.water, q2[0], y, q2[1], q2[0], q2[1], 0, .16); waterV(ch.water, p[0], y, p[1], p[0], p[1], 0, .16);
      const e = 1.28, m1 = [cx + (p[0] - cx) * e, y - .006, cz + (p[1] - cz) * e], m2 = [cx + (q2[0] - cx) * e, y - .006, cz + (q2[1] - cz) * e];
      for (const v of [[cx, y - .006, cz], m2, m1]) ch.soup.v(v[0], v[1], v[2], 0, 1, 0, mudc[0], mudc[1], mudc[2], v[0] * .25, v[2] * .25, L_COBBLE, .28);
    }
  }
  for (const q of ponds) {
    const R2 = q.r + .5, x0 = Math.floor(q.x - R2), x1 = Math.ceil(q.x + R2), z0 = Math.floor(q.z - R2), z1 = Math.ceil(q.z + R2);
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      if (Math.hypot(x + .5 - q.x, z + .5 - q.z) > R2 + .8) continue;
      const S = chunkAt(x + .5, z + .5).water;
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) waterV(S, x + dx, q.y, z + dz, (x + dx) * .8, (z + dz) * .8, .02, .14);
    }
  }
  if (bio.key === 'ember') {
    for (let q = 0; q < 46; q++) {
      let x = rng.range(-BH + 1.5, BH - 1.5), z = rng.range(-BH + 1.5, BH - 1.5), a = rng.range(0, TAU);
      if (playSdfAt(x, z) > -1.0 || seaSdfAt(x, z) < 2.0) continue;
      if (dfAt(dRoad, x, z) < ROAD_HALF + .6 || dfAt(dStr, x, z) < 1.4 || dfAt(dStr, x, z) > 9 || Math.abs(hAt(x + .6, z) - hAt(x - .6, z)) > .3) continue;
      for (let sgm = 0, m = rng.int(4, 8); sgm < m; sgm++) {
        a += rng.range(-.8, .8); const l = rng.range(.25, .6), x2 = x + Math.cos(a) * l, z2 = z + Math.sin(a) * l, wd = rng.range(.02, .05), wx = -Math.sin(a) * wd, wz = Math.cos(a) * wd;
        if (playSdfAt(x2, z2) > -.6) break;
        const y1 = heightAt(x, z) + .03, y2 = heightAt(x2, z2) + .03, S = chunkAt(x, z).soup, o = { emis: rng.range(.12, .3) }, col = [.75, .2, .03];
        S.quad([x - wx, y1, z - wz], [x + wx, y1, z + wz], [x2 + wx, y2, z2 + wz], [x2 - wx, y2, z2 - wz], col, L_PLAIN, 1, o);
        S.quad([x - wx, y1, z - wz], [x2 - wx, y2, z2 - wz], [x2 + wx, y2, z2 + wz], [x + wx, y1, z + wz], col, L_PLAIN, 1, o);
        x = x2; z = z2;
      }
    }
  }

  const streamWidth = new Float32Array(sn);
  { const sv = [];
    for (let u = 0; u < sn; u++) {
      const x = SP[u][0], z = SP[u][1];
      if (Math.abs(x) > WBH - .5 || Math.abs(z) > WBH - .5) break;
      if (hasSea && u > 4 && seaSdfAt(x, z) < -1.2) break;
      const a = SP[Math.max(0, u - 1)], b = SP[Math.min(sn - 1, u + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const seaWiden = hasSea ? smooth(2.5, -1.0, seaSdfAt(x, z)) * 1.1 : 0;
      const w = .72 + .12 * Math.sin(u * .7) + .9 * smooth(3, 0, u * .5) + seaWiden;
      streamWidth[u] = w;
      sv.push([x, swl[u], z, -dz / l * w, dx / l * w, u * .5, w]);
    }
    for (let u = 0; u < sv.length - 1; u++) {
      const a = sv[u], b = sv[u + 1], S = chunkAt((a[0] + b[0]) / 2, (a[2] + b[2]) / 2).water;
      const q = [[a[0] - a[3], a[1], a[2] - a[4], -a[6], a[5]], [a[0] + a[3], a[1], a[2] + a[4], a[6], a[5]], [b[0] + b[3], b[1], b[2] + b[4], b[6], b[5]], [b[0] - b[3], b[1], b[2] - b[4], -b[6], b[5]]];
      for (const k of [0, 1, 2, 0, 2, 3]) waterV(S, q[k][0], q[k][1], q[k][2], q[k][3], q[k][4], 1.25, .24);
    }
  }

  if (hasSea) {
    yield {op:'海面网格'};
    const seaDone = new Uint8Array(NM * NM);
    const shoreVal = (x, z) => {
      const sd2 = seaSdfAt(x, z);
      let foam = clamp(1 + sd2 / 2.2, 0, 1) * smooth(.65, -.05, sd2);
      if (foam && mouthStart < sn && idxAt(iStr, x, z) >= mouthStart) foam *= smooth(.65, 2.2, dfAt(dStr, x, z));
      return foam;
    };
    const emitWaterQuad = (x0, z0, step) => {
      const S = chunkAt(x0 + step * .5, z0 + step * .5).water;
      const pts = [[x0, z0], [x0, z0 + step], [x0 + step, z0 + step], [x0 + step, z0]];
      const sh = step <= 1.1 ? pts.map(p => shoreVal(p[0], p[1])) : [0, 0, 0, 0];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const p = pts[k];
        waterV(S, p[0], seaLevel, p[1], p[0] * .42, p[1] * .42, .22, .11, sh[k]);
      }
    };
    for (let mz = 0; mz < NM - 1; mz += 2) {
      for (let mx = 0; mx < NM - 1; mx += 2) {
        const x0 = -WBH + mx * MSIZE, z0 = -WBH + mz * MSIZE;
        const mMax = Math.max(seaSdfAt(x0, z0), seaSdfAt(x0 + 4, z0), seaSdfAt(x0, z0 + 4), seaSdfAt(x0 + 4, z0 + 4), seaSdfAt(x0 + 2, z0 + 2));
        if (mMax <= -2.6) {
          emitWaterQuad(x0, z0, 4.0);
          seaDone[mz * NM + mx] = seaDone[mz * NM + mx + 1] = seaDone[(mz + 1) * NM + mx] = seaDone[(mz + 1) * NM + mx + 1] = 1;
        }
      }
    }
    for (let mz = 0; mz < NM; mz++) {
      for (let mx = 0; mx < NM; mx++) {
        if (seaDone[mz * NM + mx]) continue;
        const x0 = -WBH + mx * MSIZE, z0 = -WBH + mz * MSIZE;
        const mMin = Math.min(seaSdfAt(x0, z0), seaSdfAt(x0 + 2, z0), seaSdfAt(x0, z0 + 2), seaSdfAt(x0 + 2, z0 + 2), seaSdfAt(x0 + 1, z0 + 1));
        if (mMin > .85) continue;
        for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
          const qx = x0 + dx, qz = z0 + dz;
          if (Math.min(seaSdfAt(qx, qz), seaSdfAt(qx + 1, qz), seaSdfAt(qx, qz + 1), seaSdfAt(qx + 1, qz + 1)) < .55) {
            emitWaterQuad(qx, qz, 1.0);
          }
        }
      }
    }
  }

  yield {op:'拼接单位路线',fine:true};
  const routes = (lay.routes || [{ id: 0, pts: P, L, caveId: rawCaves[0].id, gateId: rawGates[0].id }]).map((rt, rIdx) => {
    if (!lay.routes && rIdx === 0) {
      return { id: 0, n: roadSegs[0].n, L: roadSegs[0].L, px: roadSegs[0].px, pz: roadSegs[0].pz, py: roadSegs[0].py, tx: roadSegs[0].tx, tz: roadSegs[0].tz, caveId: rt.caveId, gateId: rt.gateId };
    }
    const rpts = rt.pts, rn = rpts.length;
    const rpx = new Float32Array(rn), rpz = new Float32Array(rn), rpy = new Float32Array(rn), rtx = new Float32Array(rn), rtz = new Float32Array(rn);
    for (let i = 0; i < rn; i++) {
      const x = rpts[i][0], z = rpts[i][1]; rpx[i] = x; rpz[i] = z;
      let best = 1e9, by = dfAt(yRoad, x, z);
      for (const seg of roadSegs) for (let j = 0; j < seg.n; j++) { const d = dist2(x, z, seg.px[j], seg.pz[j]); if (d < best) { best = d; by = seg.py[j]; } }
      rpy[i] = by;
    }
    for (let i = 0; i < rn; i++) { const a = Math.max(0, i - 1), b = Math.min(rn - 1, i + 1), dx = rpx[b] - rpx[a], dz = rpz[b] - rpz[a], l = Math.hypot(dx, dz) || 1; rtx[i] = dx / l; rtz[i] = dz / l; }
    return { id: rIdx, n: rn, L: (rn - 1) * PATH_STEP, px: rpx, pz: rpz, py: rpy, tx: rtx, tz: rtz, caveId: rt.caveId, gateId: rt.gateId };
  });

  // Water elevation for ground actors and picking. Road puddles are intentionally cosmetic.
  const waterSurfaceAt = (x, z, margin = 0) => {
    let y = seaSdfAt(x, z) <= margin ? seaLevel : -Infinity;
    const ds = dfAt(dStr, x, z);
    if (ds < 2.95 + margin) {
      const i = idxAt(iStr, x, z);
      if (streamWidth[i] && ds < streamWidth[i] + margin) y = Math.max(y, swl[i]);
    }
    for (const q of ponds) if (dist2(x, z, q.x, q.z) < (q.r + 1.8 + margin) ** 2) y = Math.max(y, q.y);
    return y;
  };
  const B = {
    seed, index, bh: BH, wbh: WBH, outW: OUT_W, fogStart, fogEnd, hasSea, seaLevel,
    district, custom: customDef || null, isCustom: !!customDef, keepOZ, caveOX, lay,
    roadSegs, routes, rawGates, rawCaves, caves: [], gates: [], bridges: [],
    L: routes[0].L, n: routes[0].n, px: routes[0].px, pz: routes[0].pz, py: routes[0].py, tx: routes[0].tx, tz: routes[0].tz,
    pads, kx, zc, keepY, heightAt, hAt, terrainGrid, chunks, structs, fires, glows, chunkAt, rng, sd, bio, ponds, env: [],
    playGrid, PN, playSdfAt, seaSdfAt, waterSurfaceAt,
    dRoadAt: (x, z) => dfAt(dRoad, x, z), yRoadAt: (x, z) => dfAt(yRoad, x, z), dStrAt: (x, z) => dfAt(dStr, x, z),
    cross: lay.cross, ci0, wlc, swl, SP, fallAt: null, mirrored: customDef ? false : (index % 2) === 1,
    put(T, x, z, o = {}) { const y = o.y === undefined ? heightAt(x, z) + (o.dy || 0) : o.y; const ch=chunkAt(x,z); if(paged) sealChunkPage(ch); ch.soup.merge(T, { p: [x, y, z], ry: o.ry || 0, r: o.r, s: o.s, tint: o.tint, ao: o.ao === undefined ? [0, .55, .6] : o.ao }); },
    putOutskirt(T, x, z, o = {}) { const y = o.y === undefined ? heightAt(x, z) + (o.dy || 0) : o.y; chunkAt(x, z).outSoup.merge(T, { p: [x, y, z], ry: o.ry || 0, r: o.r, s: o.s, tint: o.tint, ao: o.ao === undefined ? null : o.ao }); },
  };
  yield* decorate(B);
  if (customDef?.lanes) yield* bakeFootLanes(B, customDef.lanes);
  if (district) {
    yield* bakeFootLanes(B, district.lanes);
    // Only open the walk/fog mask after baking the original terrain and scenery.
    // Limit the transition to the district fringe; no change down the coast.
    const poly = district.boundary, fringe = 5;
    const x0 = Math.min(...poly.map(p=>p[0]))-fringe, x1 = Math.max(...poly.map(p=>p[0]))+fringe;
    const z0 = Math.min(...poly.map(p=>p[1]))-fringe, z1 = Math.max(...poly.map(p=>p[1]))+fringe;
    for (let j=Math.max(0,Math.ceil((z0+WBH)/PS)); j<PN && j*PS-WBH<z1; j++) {
      for (let i=Math.max(0,Math.ceil((x0+WBH)/PS)); i<PN && i*PS-WBH<x1; i++) {
        const d=polySdf(i*PS-WBH,j*PS-WBH,poly), k=j*PN+i;
        if (d<fringe && d<playGrid[k]) playGrid[k]=lerp(d,playGrid[k],smooth(0,fringe,d));
      }
    }
  }
  if (paged) for (const ch of chunks) { if (ch.outSoup.verts || ch.pages) yield '汇集区块'; yield* joinChunkPages(ch); }
  yield* finalizeBoard(B);
  return B;
}

function pathAt(B, s, out) {
  const f = clamp(s / PATH_STEP, 0, B.n - 1.0001), i = Math.floor(f), t = f - i;
  out.x = lerp(B.px[i], B.px[i + 1], t); out.z = lerp(B.pz[i], B.pz[i + 1], t); out.y = lerp(B.py[i], B.py[i + 1], t);
  out.tx = lerp(B.tx[i], B.tx[i + 1], t); out.tz = lerp(B.tz[i], B.tz[i + 1], t);
  return out;
}
function pathNear(B, x, z, s0, win = 14) {
  const i0 = clamp(Math.round(s0 / PATH_STEP), 0, B.n - 1); let best = 1e9, bi = i0;
  for (let i = Math.max(0, i0 - win); i <= Math.min(B.n - 1, i0 + win); i++) { const d = dist2(x, z, B.px[i], B.pz[i]); if (d < best) { best = d; bi = i; } }
  let s = bi * PATH_STEP;
  const txx = B.tx[bi], tzz = B.tz[bi], along = (x - B.px[bi]) * txx + (z - B.pz[bi]) * tzz;
  s = clamp(s + clamp(along, -PATH_STEP, PATH_STEP), 0, B.L);
  const lat = -(x - B.px[bi]) * tzz + (z - B.pz[bi]) * txx;
  return { s, lat, i: bi };
}

function* finalizeBoard(B) {
  const mir = B.mirrored, bh = B.bh || BH, wbh = B.wbh || bh;
  const sw = o => { const t = o.x; o.x = o.z; o.z = t; };
  B.pieces = [];
  B.group = new THREE.Group();

  if (R.playData && R.playTex) {
    const PN = B.PN, pg = B.playGrid, pd = R.playData;
    for (let j = 0; j < PN; j++) {
      for (let i = 0; i < PN; i++) {
        const sdf = mir ? pg[i * PN + j] : pg[j * PN + i];
        const idx = (j * PN + i) * 4;
        pd[idx] = clamp(Math.round((sdf + 24) / 64 * 255), 0, 255);
        pd[idx + 1] = 0; pd[idx + 2] = 0; pd[idx + 3] = 255;
      }
    }
    R.playTex.needsUpdate = true;
    R.playOrigin.set(0, 0, 2 * wbh);
    R.fogParams.x = B.fogStart;
    R.fogParams.y = B.fogEnd;
  }

  { const TN = Math.round(wbh * 2), raw = new Float32Array(TN * TN).fill(-99), top = new Float32Array(TN * TN);
    const mark = (S,limit=S?.P.length) => { if (!S) return; const P = S.P; for (let i = 0; i < limit; i += 3) { const ix = Math.floor(P[i] + wbh), iz = Math.floor(P[i + 2] + wbh); if (ix < 0 || iz < 0 || ix >= TN || iz >= TN) continue; const o = iz * TN + ix; if (P[i + 1] > raw[o]) raw[o] = P[i + 1]; } };
    for (const ch of B.chunks) { yield '遮挡'; mark(ch.soup,ch.solidPosLength); } for (const st of B.structs) mark(st.soup);
    yield {op:'遮挡高度膨胀'};
    for (let z = 0; z < TN; z++) for (let x = 0; x < TN; x++) { let m = -99; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, zz = z + dz; if (xx >= 0 && zz >= 0 && xx < TN && zz < TN && raw[zz * TN + xx] > m) m = raw[zz * TN + xx]; } top[z * TN + x] = m; }
    B.topAt = (x, z) => { if (mir) { const t = x; x = z; z = t; } return top[clamp(Math.floor(z + wbh), 0, TN - 1) * TN + clamp(Math.floor(x + wbh), 0, TN - 1)]; }; }

  const tuned = !B.custom || B.custom.buildVariant !== 'legacy';
  function* geometry(soup) {
    if (!tuned || soup.verts < 16000) return soup.build();
    const g = new THREE.BufferGeometry();
    let posArr = null;
    for (const [name, data, size] of [['position',soup.P,3],['normal',soup.N,3],['color',soup.K,3],['uv',soup.U,2],['aSurf',soup.S,4]]) {
      yield `打包网格属性 ${name}`;
      if (data instanceof Float32Array) {
        if (name === 'position') posArr = data;
        g.setAttribute(name, new THREE.BufferAttribute(data, size));
        continue;
      }
      const array = new Float32Array(data.length);
      for (let from=0; from<data.length; from+=65536) {
        if (from) yield `打包网格属性 ${name}`;
        const end=Math.min(from+65536,data.length);
        for (let i=from;i<end;i++) array[i]=data[i];
      }
      if (name === 'position') posArr = array;
      g.setAttribute(name,new THREE.BufferAttribute(array,size));
    }
    yield '计算网格包围体';
    return fastBounds(g, posArr);
  }
  function* mkPiece(soup, cx, cy, cz, kind, water, extras) {
    if (!soup.verts && (!water || !water.verts)) return null;
    if (mir) { soup.mirrorXZ(); if (water && water.verts) water.mirrorXZ(); const t = cx; cx = cz; cz = t; }
    const P = soup.P; for (let i = 0; i < P.length; i += 3) { P[i] -= cx; P[i + 1] -= cy; P[i + 2] -= cz; }
    const mesh = soup.verts ? new THREE.Mesh(yield* geometry(soup), MAT.world) : new THREE.Group();
    if (soup.verts) { mesh.castShadow = kind !== 'beaconTower' && kind !== 'keep' && kind !== 'chunk'; mesh.receiveShadow = true; }
    mesh.position.set(cx, cy, cz);
    if (water && water.verts) {
      const W = water.P; for (let i = 0; i < W.length; i += 3) { W[i] -= cx; W[i + 1] -= cy; W[i + 2] -= cz; }
      const wm = new THREE.Mesh(yield* geometry(water), MAT.water); wm.receiveShadow = true; mesh.add(wm);
    }
    for (const ex of extras || []) {
      if (mir) ex.soup.mirrorXZ();
      const E = ex.soup.P; for (let i = 0; i < E.length; i += 3) { E[i] -= cx; E[i + 1] -= cy; E[i + 2] -= cz; }
      const em = new THREE.Mesh(yield* geometry(ex.soup), ex.mat); em.renderOrder = ex.order || 0; mesh.add(em);
    }
    B.group.add(mesh);
    const piece = { mesh, cx, cy, cz, kind };
    B.pieces.push(piece); return piece;
  };

  B.casters = [];
  for (const ch of B.chunks) {
    const chSdf = B.playSdfAt(ch.cx, ch.cz);
    if (chSdf > 20.5) continue;
    yield '生成阴影网格';
    const sp = ch.soup.P, ss = ch.soup.S, limit = ch.solidPosLength ?? sp.length, P = new Float32Array(limit);
    const checkSdf = chSdf > -4.0;
    let o = 0;
    const cx = mir ? ch.cz : ch.cx, cz = mir ? ch.cx : ch.cz;
    for (let i = 0; i < limit; i += 9) {
      if (i > 0 && (i % 45000) === 0) yield '生成阴影网格';
      if (checkSdf) {
        const mx = (sp[i] + sp[i + 3] + sp[i + 6]) * .3333, mz = (sp[i + 2] + sp[i + 5] + sp[i + 8]) * .3333;
        if (B.playSdfAt(mx, mz) > 8.0) continue;
      }
      const v = i / 3 * 4; if (ss[v] === L_PLAIN && Math.max(ss[v + 2], ss[v + 6], ss[v + 10]) >= .6) continue;
      if (mir) { for (const k of [0, 2, 1]) { P[o++] = sp[i + k * 3 + 2] - cx; P[o++] = sp[i + k * 3 + 1]; P[o++] = sp[i + k * 3] - cz; } }
      else { for (let k = 0; k < 3; k++) { P[o++] = sp[i + k * 3] - cx; P[o++] = sp[i + k * 3 + 1]; P[o++] = sp[i + k * 3 + 2] - cz; } }
    }
    if (!o) continue;
    const sub = P.subarray(0, o), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(sub, 3));
    fastBounds(g, sub);
    const cm = new THREE.Mesh(g, MAT.caster); cm.castShadow = true; cm.frustumCulled = true; cm.position.set(cx, 0, cz);
    B.group.add(cm); B.casters.push(cm);
  }

  for (const ch of B.chunks) {
    yield '拼接外围装饰';
    if (ch.outSoup && ch.outSoup.verts) ch.soup.merge(ch.outSoup, { ao: null });
    yield {op:'地块几何缓冲与包围体'};
    yield* mkPiece(ch.soup, ch.cx, 0, ch.cz, 'chunk', ch.water, ch.extras);
    if (tuned) ch.soup = ch.outSoup = ch.water = null; // No later build step reads this chunk's source geometry.
  }
  yield {op:'建筑几何缓冲与包围体'};
  for (const st of B.structs) { yield '建筑缓冲'; yield* mkPiece(st.soup, st.cx, st.cy, st.cz, st.kind, null, st.extras); }

  if (mir) {
    // The meshes above are already mirrored. Transpose the row-major lookup and
    // metadata once so chunkAt(worldX, worldZ) still refers to the rendered cell.
    const { side, chunks } = B.terrainGrid;
    for (let z = 0; z < side; z++) for (let x = 0; x < z; x++) {
      const a = z * side + x, b = x * side + z;
      [chunks[a], chunks[b]] = [chunks[b], chunks[a]];
    }
    for (const ch of chunks) { [ch.i, ch.j] = [ch.j, ch.i]; [ch.cx, ch.cz] = [ch.cz, ch.cx]; }
    const sa = (a, b) => { for (let i = 0; i < a.length; i++) { const t = a[i]; a[i] = b[i]; b[i] = t; } };
    for (const rt of B.routes) { sa(rt.px, rt.pz); sa(rt.tx, rt.tz); }
    for (const seg of B.roadSegs) { if (seg.px !== B.routes[0].px) { sa(seg.px, seg.pz); sa(seg.tx, seg.tz); } }
    for (const p of B.pads) sw(p); for (const f of B.fires) sw(f); for (const g of B.glows) sw(g); for (const q of B.ponds) sw(q); for (const e of B.env) sw(e);
    sw(B.beacon); for (const g of B.gates) sw(g); for (const c of B.caves) sw(c);
    const h0 = B.heightAt; B.heightAt = (x, z) => h0(z, x);
    const d0 = B.dRoadAt; B.dRoadAt = (x, z) => d0(z, x);
    const y0 = B.yRoadAt; B.yRoadAt = (x, z) => y0(z, x);
    const p0 = B.playSdfAt; B.playSdfAt = (x, z) => p0(z, x);
    const s0 = B.seaSdfAt; B.seaSdfAt = (x, z) => s0(z, x);
    const w0 = B.waterSurfaceAt; B.waterSurfaceAt = (x, z, rad) => w0(z, x, rad);
    for (const q of B.propFootprints || []) [q[0], q[1]] = [q[1], q[0]];
    for (const sp of B.SP) { const t = sp[0]; sp[0] = sp[1]; sp[1] = t; }
    B.cross = Object.assign({}, B.cross, { x: B.cross.z, z: B.cross.x });
  }
  for (const rt of B.routes) {
    const rn = rt.n, W = 14; rt.ax = new Float32Array(rn); rt.az = new Float32Array(rn);
    for (let i = 0; i < rn; i++) { const w = Math.min(W, i, rn - 1 - i); let sx = 0, sz = 0; for (let k = -w; k <= w; k++) { sx += rt.px[i + k]; sz += rt.pz[i + k]; } rt.ax[i] = sx / (2 * w + 1); rt.az[i] = sz / (2 * w + 1); }
    rt.cave = B.caves.find(c => c.id === rt.caveId) || B.caves[0];
    rt.gate = B.gates.find(g => g.id === rt.gateId) || B.gates[0];
  }
  B.ax = B.routes[0].ax; B.az = B.routes[0].az;
  for (const p of B.pads) {
    p.y = p.y0 + .29; p.tower = null; p.face = 0;
    let best = 1e9, brt = B.routes[0], bi = 0;
    for (const rt of B.routes) for (let i = 0; i < rt.n; i++) { const d = dist2(p.x, p.z, rt.px[i], rt.pz[i]); if (d < best) { best = d; brt = rt; bi = i; } }
    const q = pathNear(brt, p.x, p.z, bi * PATH_STEP, 20);
    p.route = brt; p.s = q.s; p.rx = brt.px[q.i]; p.rz = brt.pz[q.i]; p.rtx = brt.tx[q.i]; p.rtz = brt.tz[q.i];
    p.face = Math.atan2(p.rx - p.x, p.rz - p.z);
  }
  B.soupsDone = true; setBoardCasting(B, false);
  B.chunks.forEach(c => { c.soup = c.outSoup = c.water = null; }); B.structs.forEach(s => { s.soup = null; });
}

function setBoardCasting(B, moving) {
  if (B.casters) for (const c of B.casters) c.visible = !moving;
}
function disposeBoard(B) {
  B.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  if (B.group.parent) B.group.parent.remove(B.group);
}
