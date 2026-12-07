
// ============================================================================
// engine/world/layout.js — 随机战场生成 (genLayoutSteps) 与手工关卡多路网编译 (compileCustomMap)
//
// 【手工关卡 registerMap 配置结构（详见 src/content/maps/01-stonebound-forest.js）】
// - playablePolygon : [[x, z], ...] 定义任意不规则可游玩区多边形（生成 128×128 有符号距离场）
// - outskirts       : { width, fogStart, fogEnd, ridge, density, landmarks } 外围低模迷雾区与远景叙事地标
// - seas            : [{ level, depth, shoreWidth, coastNoise, polygon }] 大型边缘海域/湖泊
// - openStreamMouth : 河流末端进入湖内时，在最后一段岸线上保留河槽并淡出拍岸泡沫；默认沿用原岸线
// - entrances       : [{ id, kind: 'cave' | 'fog', x, z, ry }] 支持实体山洞与直通外围浓雾的古道入口
// - gates           : [{ id, x, z, keep, ry }] 支持主城要塞 (keep: true) 与副城门
// - roadPuddles     : 可选的路面水洼目标数；省略时按生态及可用路长，0 关闭。避让与间距优先，不影响 ponds。
// - roads / routes  : 支持多主干道十字交叉与分叉支路 (fromRoad / toRoad)，自动吸附焊平高程并架设溪桥
// ============================================================================

let BH = 18, CHUNK = 6, NCH = 6;
const CELL = 0.5, ROAD_HALF = 1.25, PATH_STEP = 0.3;
const CUSTOM_MAPS = [], CUSTOM_MAP_BY_ID = Object.create(null);
// map.chunk quantizes the authored board extent only; terrain render chunks use a fixed world grid.
function setBoardScale(bh = 18, chunk = 6) {
  CHUNK = Math.max(4, Math.round(chunk / CELL) * CELL);
  NCH = Math.max(4, Math.round(2 * bh / CHUNK));
  BH = CHUNK * NCH / 2;
}
function registerMap(def) {
  if (!def?.id || CUSTOM_MAP_BY_ID[def.id]) throw new Error('Missing or duplicate map id: ' + def?.id);
  CUSTOM_MAPS.push(def);
  CUSTOM_MAP_BY_ID[def.id] = def;
  return def;
}

// Bake a neighbouring settlement into the same terrain. Only its scenery and streets
// travel with it. The host map owns the approaches, shore, boundary and siege routes.
function attachDistrict(def) {
  const placement = def?.district;
  if (!placement) return def;
  const district = CUSTOM_MAP_BY_ID[placement.mapId], scale = placement.scale;
  const point = ([x,z]) => [placement.x + scale*x, placement.z + scale*z];
  const prefix = id => id && placement.mapId + '/' + id;
  const streets = district.roads.map(r => ({
    id:prefix(r.id), pts:r.pts.map(point),
    fromRoad:prefix(r.fromRoad) || (r.id===placement.entryStreet ? placement.approach : undefined),
    toRoad:prefix(r.toRoad),
  }));
  const houses = district.props.filter(p=>!p.outerGate).map(p => {
    const [x,z] = point([p.x,p.z]);
    return {...p,x,z,s:(p.s ?? 1)*scale};
  });
  return {...def, roads:def.roads.concat(streets), props:def.props.concat(houses),
    stream:def.stream.concat(district.stream.slice().reverse().map(point))};
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = sat(t);
  const cx = ax + dx * t, cz = az + dz * t;
  return Math.hypot(px - cx, pz - cz);
}
function segInter(a, b, c, d) {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? t : -1;
}
function catmull(pts, step) {
  const raw = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  raw.push(pts[pts.length - 1].slice());
  return resample(raw, step);
}
function resample(raw, step) {
  const out = [raw[0].slice()]; let acc = 0;
  for (let i = 1; i < raw.length; i++) {
    let ax = raw[i - 1][0], az = raw[i - 1][1]; const bx = raw[i][0], bz = raw[i][1];
    let seg = Math.hypot(bx - ax, bz - az);
    while (acc + seg >= step) {
      const t = (step - acc) / seg; ax = ax + (bx - ax) * t; az = az + (bz - az) * t; out.push([ax, az]);
      seg = Math.hypot(bx - ax, bz - az); acc = 0;
    }
    acc += seg;
  }
  const l = raw[raw.length - 1], o = out[out.length - 1];
  if (Math.hypot(l[0] - o[0], l[1] - o[1]) > step * 0.4) out.push(l.slice());
  return out;
}
function relax(poly, iters) {
  for (let k = 0; k < iters; k++) for (let i = 1; i < poly.length - 1; i++) {
    poly[i][0] = poly[i][0] * 0.5 + (poly[i - 1][0] + poly[i + 1][0]) * 0.25;
    poly[i][1] = poly[i][1] * 0.5 + (poly[i - 1][1] + poly[i + 1][1]) * 0.25;
  }
  return poly;
}
function polyMinDist(poly, x, z, i0 = 0, i1 = poly.length - 1) {
  let best = 1e9, bi = 0;
  for (let i = i0; i < i1; i++) { const d = segDist(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]); if (d < best) { best = d; bi = i; } }
  return [best, bi];
}
function polySdf(x, z, poly) {
  const n = poly.length;
  let inside = false, best = 1e9;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi)) inside = !inside;
    const d = segDist(x, z, xj, zj, xi, zi);
    if (d < best) best = d;
  }
  return inside ? -best : best;
}

function tryRoad(rng) {
  const zc = rng.range(-6.5, 9), kx = rng.range(0.5, 10.5);
  const way = [[-17.6, zc], [-12.0, zc]];
  const endA = [kx, -6.2], endB = [kx, -11.4];
  let cur = way[1], dir = 0;
  const nMid = rng.int(4, 7);
  const clearOf = (p, upto) => { for (let i = 0; i < upto; i++) if (segDist(p[0], p[1], way[i][0], way[i][1], way[i + 1][0], way[i + 1][1]) < 6.2) return false; return true; };
  for (let k = 0; k < nMid; k++) {
    let ok = false;
    for (let t = 0; t < 30 && !ok; t++) {
      const a = dir + rng.range(-2.3, 2.3), len = rng.range(5.5, 11.5);
      const p = [cur[0] + Math.cos(a) * len, cur[1] + Math.sin(a) * len];
      if (p[0] < -10.5 || p[0] > 14.2 || p[1] < -6.5 || p[1] > 14.2) continue;
      if (p[0] + p[1] > 24) continue;
      if (Math.abs(p[0] - kx) < 6.5 && p[1] < -4) continue;
      if (!clearOf(p, way.length - 2)) continue;
      let bad = false;
      for (let i = 0; i < way.length - 2 && !bad; i++) {
        if (segInter(cur, p, way[i], way[i + 1]) >= 0) bad = true;
        for (let u = 0.25; u <= 1 && !bad; u += 0.25) if (segDist(cur[0] + (p[0] - cur[0]) * u, cur[1] + (p[1] - cur[1]) * u, way[i][0], way[i][1], way[i + 1][0], way[i + 1][1]) < 5.6) bad = true;
      }
      if (bad) continue;
      way.push(p); dir = Math.atan2(p[1] - cur[1], p[0] - cur[0]); cur = p; ok = true;
    }
    if (!ok) return null;
  }
  way.push(endA, endB);
  let poly = relax(catmull(way, PATH_STEP), 10);
  poly = resample(poly, PATH_STEP);
  poly[poly.length - 1] = [kx, -11.4];
  const n = poly.length, L = (n - 1) * PATH_STEP;
  if (L < 58 || L > 92) return null;
  const gap = Math.round(10 / PATH_STEP);
  for (let i = 0; i < n; i++) {
    const [x, z] = poly[i], s = i * PATH_STEP;
    if (x > 15.3 || z > 15.3 || z < -11.6 || x + z > 26) return null;
    if (s > 7 && x < -12.2) return null;
    if (s < L - 5.5 && Math.abs(x - kx) < 5.6 && z < -8.6) return null;
    if (s > 7 && s < L - 6 && (z < -9.2)) return null;
    for (let j = i + gap; j < n; j += 2) if (Math.hypot(poly[j][0] - x, poly[j][1] - z) < 6.0) return null;
    if (i >= 4 && i < n - 4) {
      const a = Math.atan2(poly[i][1] - poly[i - 4][1], poly[i][0] - poly[i - 4][0]), b = Math.atan2(poly[i + 4][1] - poly[i][1], poly[i + 4][0] - poly[i][0]);
      if (Math.abs(angDiff(a, b)) > 0.62) return null;
    }
  }
  return { poly, L, zc, kx, way };
}

function tryStream(rng, road) {
  const { poly, L, kx } = road;
  for (let t = 0; t < 60; t++) {
    const sx = rng.range(-10, 12), sz = rng.range(-12.5, 2);
    if (Math.abs(sx - kx) < 7 && sz < -7) continue;
    if (polyMinDist(poly, sx, sz)[0] < 3.6) continue;
    const front = rng.chance(0.6);
    const ex = front ? rng.range(-13, 13) : BH + 0.6, ez = front ? BH + 0.6 : rng.range(-7, 13);
    const mx = (sx + ex) / 2 + rng.range(-5, 5), mz = (sz + ez) / 2 + rng.range(-5, 5);
    const raw = [];
    for (let k = 0; k <= 40; k++) { const u = k / 40, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; raw.push([a * sx + b * mx + c * ex, a * sz + b * mz + c * ez]); }
    const sp = resample(raw, 0.5);
    if (sp.length < 20) continue;
    let cross = null, count = 0, bad = false;
    for (let i = 0; i < sp.length - 1 && !bad; i++) {
      for (let j = 0; j < poly.length - 1; j++) {
        const tt = segInter(sp[i], sp[i + 1], poly[j], poly[j + 1]);
        if (tt >= 0) {
          count++; if (count > 1) { bad = true; break; }
          const sa = Math.atan2(sp[i + 1][1] - sp[i][1], sp[i + 1][0] - sp[i][0]), ra = Math.atan2(poly[j + 1][1] - poly[j][1], poly[j + 1][0] - poly[j][0]);
          let rel = Math.abs(angDiff(sa, ra)); if (rel > HPI) rel = PI - rel;
          cross = { i, j, s: j * PATH_STEP, x: sp[i][0] + (sp[i + 1][0] - sp[i][0]) * tt, z: sp[i][1] + (sp[i + 1][1] - sp[i][1]) * tt, rel, ra };
        }
      }
    }
    if (bad || count !== 1) continue;
    if (cross.rel < 1.0 || cross.s < 9 || cross.s > L - 9) continue;
    for (let i = 0; i < sp.length && !bad; i++) {
      const [x, z] = sp[i];
      if (Math.hypot(x - cross.x, z - cross.z) > 3.4 && polyMinDist(poly, x, z)[0] < 3.3) bad = true;
      if (Math.abs(x - kx) < 6.2 && z < -9) bad = true;
      if (x < -12.8) bad = true;
    }
    if (bad) continue;
    return { pts: sp, cross, src: [sx, sz], front };
  }
  return null;
}

function choosePads(rng, road, stream) {
  const { poly, L, kx } = road, cand = [];
  const off = ROAD_HALF + 2.0;
  for (let s = 7.5; s < L - 3.5; s += 0.9) {
    const i = Math.round(s / PATH_STEP), a = poly[Math.max(0, i - 2)], b = poly[Math.min(poly.length - 1, i + 2)];
    const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
    for (const side of [-1, 1]) {
      const x = poly[i][0] + nx * off * side, z = poly[i][1] + nz * off * side;
      if (Math.abs(x) > BH - 2.4 || Math.abs(z) > BH - 2.4 || x < -11.2) continue;
      if (Math.abs(x - kx) < 6.4 && z < -9.6) continue;
      if (z < -12.6 || x + z < -21) continue;
      if (polyMinDist(poly, x, z)[0] < off - 0.25) continue;
      if (stream && polyMinDist(stream.pts, x, z)[0] < 2.9) continue;
      let cov = 0; for (let j = 0; j < poly.length; j++) if (dist2(x, z, poly[j][0], poly[j][1]) < 36) cov += PATH_STEP;
      cand.push({ x, z, s, side, cov });
    }
  }
  if (cand.length < 8) return null;
  cand.sort((p, q) => q.cov - p.cov);
  const pads = [], thirds = [0, 0, 0];
  const far = (c, dmin) => pads.every(p => dist2(p.x, p.z, c.x, c.z) > dmin * dmin);
  for (let pass = 0; pass < 2; pass++) for (let third = 0; third < 3; third++) {
    const c = cand.find(c => Math.min(2, Math.floor(c.s / L * 3)) === third && far(c, 4.6));
    if (c) { pads.push(c); thirds[third]++; }
  }
  for (const c of cand) { if (pads.length >= 11) break; if (far(c, 4.6)) pads.push(c); }
  if (pads.length < 8) return null;
  pads.sort((p, q) => p.s - q.s);
  return pads;
}

function* genLayoutSteps(seed) {
  const rng = makeRng(seed * 7919 + 13);
  let best = null;
  for (let attempt = 0; attempt < 2500; attempt++) {
    if (attempt > 0 && (attempt % 20) === 0) yield { op: '探勘随机路网', fine: true };
    const road = tryRoad(rng); if (!road) continue;
    const stream = tryStream(rng, road); if (!stream) continue;
    const pads = choosePads(rng, road, stream); if (!pads) continue;
    let minx = 99, maxx = -99, minz = 99, maxz = -99;
    for (const p of road.poly) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
    let turn = 0; const pp = road.poly;
    for (let i = 6; i < pp.length - 6; i += 3) turn += Math.abs(angDiff(Math.atan2(pp[i][1] - pp[i - 3][1], pp[i][0] - pp[i - 3][0]), Math.atan2(pp[i + 3][1] - pp[i][1], pp[i + 3][0] - pp[i][0])));
    const score = Math.min(road.L, 84) * 0.55 + turn * 3.2 + pads.length * 2 + (maxx - Math.max(minx, -12)) * 0.3 + (maxz - minz) * 0.3 + rng() * 5;
    if (!best || score > best.score) best = { road, stream, pads, score, turn };
    if (attempt > 700 && best) break;
  }
  if (!best) return null;
  const { road, stream, pads } = best;
  return {
    seed, pts: road.poly, L: road.L, cave: { x: -14.6, z: road.zc }, gate: { x: road.kx, z: -11.4 }, kx: road.kx,
    stream: stream.pts, cross: stream.cross, streamFront: stream.front, pads, mirrored: false,
  };
}

function genLayout(seed) {
  const it = genLayoutSteps(seed);
  let r; do { r = it.next(); } while (!r.done);
  return r.value;
}

function smoothPoly(pts, step, relaxIters = 6) {
  let poly = relax(catmull(pts, step), relaxIters);
  poly = resample(poly, step);
  poly[0] = pts[0].slice();
  poly[poly.length - 1] = pts[pts.length - 1].slice();
  return poly;
}

function findStreamCrosses(sp, poly, roadIdx) {
  const out = [];
  for (let i = 0; i < sp.length - 1; i++) {
    for (let j = 0; j < poly.length - 1; j++) {
      const tt = segInter(sp[i], sp[i + 1], poly[j], poly[j + 1]);
      if (tt >= 0) {
        const sa = Math.atan2(sp[i + 1][1] - sp[i][1], sp[i + 1][0] - sp[i][0]), ra = Math.atan2(poly[j + 1][1] - poly[j][1], poly[j + 1][0] - poly[j][0]);
        let rel = Math.abs(angDiff(sa, ra)); if (rel > HPI) rel = PI - rel;
        const cx = sp[i][0] + (sp[i + 1][0] - sp[i][0]) * tt, cz = sp[i][1] + (sp[i + 1][1] - sp[i][1]) * tt;
        if (!out.some(c => Math.hypot(c.x - cx, c.z - cz) < 3.0)) {
          out.push({ roadIdx, i, j, s: j * PATH_STEP, x: cx, z: cz, rel, ra });
        }
      }
    }
  }
  return out;
}

function compileCustomMap(def) {
  setBoardScale(def.bh || 18, def.chunk || 6);
  const sp = resample(catmull(def.stream, 0.5), 0.5);

  // 兼容单道路配置与多出入口/分叉/交叉路网配置（支持 kind: 'cave' 洞穴与 kind: 'fog' 迷雾古道）
  const rawEnts = def.entrances || def.caves;
  const caves = (rawEnts ? rawEnts : [{
    id: 'main',
    kind: 'cave',
    x: def.caveX !== undefined ? def.caveX : -BH + 3.4,
    z: def.caveZ !== undefined ? def.caveZ : def.road[0][1],
    ry: 0,
  }]).map((c, idx) => ({ id: c.id || ('cave' + idx), kind: c.kind || 'cave', x: c.x, z: c.z, ry: c.ry || 0, crag: !!c.crag }));

  const gates = (def.gates ? def.gates : [{
    id: 'main',
    x: def.keepX !== undefined ? def.keepX : 4.5,
    z: def.gateZ !== undefined ? def.gateZ : -BH + 6.6,
    keep: true,
    ry: 0,
  }]).map((g, idx) => ({ id: g.id || ('gate' + idx), x: g.x, z: g.z, keep: idx === 0 || !!g.keep, ry: g.ry || 0 }));

  const caveById = {}, gateById = {}, roadById = {};
  for (const c of caves) caveById[c.id] = c;
  for (const g of gates) gateById[g.id] = g;

  const rawRoads = def.roads ? def.roads : [{ id: 'main', fromCave: caves[0].id, toGate: gates[0].id, pts: def.road }];
  const roads = [];

  // 1) 先编译主干道路，再编译分叉/汇合联络支路（支路首尾自动吸附到主干道中心线）
  for (const pass of [0, 1]) {
    for (const rd of rawRoads) {
      const isBranch = !!(rd.fromRoad || rd.toRoad);
      if ((pass === 0 && isBranch) || (pass === 1 && !isBranch)) continue;
      const ctrl = rd.pts.map(p => p.slice());
      let fromIdx = -1, toIdx = -1;
      if (rd.fromRoad && roadById[rd.fromRoad]) {
        const src = roadById[rd.fromRoad].poly;
        let best = 1e9, bi = 0;
        for (let i = 0; i < src.length; i++) { const d = dist2(ctrl[0][0], ctrl[0][1], src[i][0], src[i][1]); if (d < best) { best = d; bi = i; } }
        ctrl[0] = src[bi].slice(); fromIdx = bi;
      }
      if (rd.toGate && gateById[rd.toGate]) {
        const g = gateById[rd.toGate]; ctrl[ctrl.length - 1] = [g.x, g.z];
      } else if (rd.toRoad && roadById[rd.toRoad]) {
        const dst = roadById[rd.toRoad].poly;
        let best = 1e9, bi = 0;
        for (let i = 0; i < dst.length; i++) { const d = dist2(ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1], dst[i][0], dst[i][1]); if (d < best) { best = d; bi = i; } }
        ctrl[ctrl.length - 1] = dst[bi].slice(); toIdx = bi;
      }
      const poly = smoothPoly(ctrl, PATH_STEP, rd.relax === undefined ? 6 : rd.relax);
      const seg = { id: rd.id || ('r' + roads.length), idx: roads.length, poly, L: (poly.length - 1) * PATH_STEP, fromCave: rd.fromCave || null, toGate: rd.toGate || null, fromRoad: rd.fromRoad || null, toRoad: rd.toRoad || null, fromIdx, toIdx, isBranch };
      roads.push(seg); roadById[seg.id] = seg;
    }
  }

  // 2) 检测所有溪流与各条道路的交点（每个交点自动架设一座石拱桥）
  const crosses = [];
  for (let r = 0; r < roads.length; r++) {
    for (const c of findStreamCrosses(sp, roads[r].poly, r)) crosses.push(c);
  }
  if (!crosses.length) {
    let best = 1e9, bi = 0, bj = 0; const p0 = roads[0].poly;
    for (let i = 0; i < sp.length; i++) for (let j = 0; j < p0.length; j++) { const d = dist2(sp[i][0], sp[i][1], p0[j][0], p0[j][1]); if (d < best) { best = d; bi = i; bj = j; } }
    crosses.push({ roadIdx: 0, i: bi, j: bj, s: bj * PATH_STEP, x: p0[bj][0], z: p0[bj][1], rel: HPI, ra: 0 });
  }

  // 3) 拼接完整的怪物行进路线 (Entrance -> [Trunk / Fork / Crossroad] -> Exit)
  const rawRoutes = def.routes ? def.routes : roads.filter(r => r.fromCave && r.toGate).map(r => ({ cave: r.fromCave, gate: r.toGate, via: [r.id] }));
  const routes = rawRoutes.map((rt, rIdx) => {
    const via = rt.via.map(id => roadById[id]);
    let pts = [];
    if (via.length === 1) {
      pts = via[0].poly.map(p => p.slice());
    } else {
      let curStart = 0;
      for (let k = 0; k < via.length; k++) {
        const A = via[k];
        let curEnd = A.poly.length - 1, nextStart = 0;
        if (k < via.length - 1) {
          const Bseg = via[k + 1];
          if (Bseg.fromRoad === A.id && Bseg.fromIdx >= 0) { curEnd = Bseg.fromIdx; nextStart = 0; }
          else if (A.toRoad === Bseg.id && A.toIdx >= 0) { curEnd = A.poly.length - 1; nextStart = A.toIdx; }
          else {
            let best = 1e9;
            for (let i = curStart; i < A.poly.length; i++) for (let j = 0; j < Bseg.poly.length; j++) {
              const d = dist2(A.poly[i][0], A.poly[i][1], Bseg.poly[j][0], Bseg.poly[j][1]);
              if (d < best) { best = d; curEnd = i; nextStart = j; }
            }
          }
        }
        for (let i = curStart; i <= curEnd; i++) {
          const p = A.poly[i];
          if (!pts.length || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) > 0.05) pts.push(p.slice());
        }
        curStart = nextStart;
      }
      // 轻度柔化分叉/汇合转角，确保怪物转向自然丝滑
      const pStart = pts[0].slice(), pEnd = pts[pts.length - 1].slice();
      pts = resample(relax(pts, 4), PATH_STEP);
      pts[0] = pStart; pts[pts.length - 1] = pEnd;
    }
    return {
      id: rIdx, pts, L: (pts.length - 1) * PATH_STEP,
      caveId: rt.cave || via[0].fromCave || caves[0].id,
      gateId: rt.gate || via[via.length - 1].toGate || gates[0].id,
    };
  });

  // 4) 计算每个塔位对全路网的覆盖度与最近道路参考点
  const pads = (def.pads || []).map(raw => {
    const x = Array.isArray(raw) ? raw[0] : raw.x, z = Array.isArray(raw) ? raw[1] : raw.z;
    let best = 1e9, br = 0, bi = 0;
    for (let r = 0; r < roads.length; r++) {
      const poly = roads[r].poly;
      for (let j = 0; j < poly.length; j++) { const d = dist2(x, z, poly[j][0], poly[j][1]); if (d < best) { best = d; br = r; bi = j; } }
    }
    const poly = roads[br].poly, n = poly.length, L = roads[br].L;
    const a = poly[Math.max(0, bi - 1)], b = poly[Math.min(n - 1, bi + 1)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    const s = clamp(bi * PATH_STEP + ((x - poly[bi][0]) * tx + (z - poly[bi][1]) * tz) / tl, 1, L - 1);
    let cov = 0;
    for (const rd of roads) for (let j = 0; j < rd.poly.length; j++) if (dist2(x, z, rd.poly[j][0], rd.poly[j][1]) < 36) cov += PATH_STEP;
    return { x, z, s, roadIdx: br, side: 1, cov };
  });

  const mainGate = gates[0], mainCave = caves[0], r0 = routes[0];
  return {
    custom: def, seed: def.foliageSeed || 1024,
    pts: r0.pts, L: r0.L, cave: { x: mainCave.x, z: mainCave.z }, gate: { x: mainGate.x, z: mainGate.z }, kx: mainGate.x,
    caves, gates, roads, routes, crosses,
    stream: sp, cross: crosses[0], streamFront: true, pads, mirrored: false,
  };
}
