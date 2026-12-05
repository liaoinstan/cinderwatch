// One independent player hero. Ordinary guards and monster route movement do not use this navigator.
const HERO_ID = 'hero-beacon-warden';
const HERO_CHASE = 3.25, HERO_SCAN = 3.0, HERO_CELL = .65, HERO_PROP_CELL = 4, HERO_ADJUST = 3.5;

function heroPropKey(x, z) { return Math.floor(x / HERO_PROP_CELL) + 4096 * Math.floor(z / HERO_PROP_CELL); }
function heroNav(B) {
  if (B.heroNav) return B.heroNav;
  const props = new Map(), bridges = [];
  for (const p of B.propFootprints || []) {
    if (p[2] < .36) continue; // Low ground dressing is not a wall.
    let spread = p[2];
    const shape = p[3];
    if (shape) for (const r of shape.solids) spread = Math.max(spread, Math.abs(shape.scale) * Math.hypot(Math.abs(r[0]) + r[2], Math.abs(r[1]) + r[3]));
    spread += .45;
    for (let z = Math.floor((p[1] - spread) / HERO_PROP_CELL); z <= Math.floor((p[1] + spread) / HERO_PROP_CELL); z++) {
      for (let x = Math.floor((p[0] - spread) / HERO_PROP_CELL); x <= Math.floor((p[0] + spread) / HERO_PROP_CELL); x++) {
        const key = x + 4096 * z;
        if (!props.has(key)) props.set(key, []);
        props.get(key).push(p);
      }
    }
  }
  for (const r of B.roadSegs) for (const b of r.bridges) {
    const i = b.i, l = Math.hypot(r.tx[i], r.tz[i]) || 1;
    bridges.push({ x: r.px[i], z: r.pz[i], tx: r.tx[i] / l, tz: r.tz[i] / l, r, i });
  }
  return B.heroNav = { props, bridges };
}

// Return the deck height, NaN for the stone parapet, or null off the bridge.
function heroDeck(B, x, z, rad) {
  for (const b of heroNav(B).bridges) {
    const dx = x - b.x, dz = z - b.z, along = dx * b.tx + dz * b.tz, side = Math.abs(-dx * b.tz + dz * b.tx);
    if (Math.abs(along) > 3.53 + rad || side > ROAD_HALF + .63 + rad) continue;
    if (side + rad > ROAD_HALF + .16) {
      if (rad > 0) return NaN;
      continue;
    }
    const t = clamp(b.i + along / PATH_STEP, 0, b.r.n - 1.001), i = Math.floor(t);
    return lerp(b.r.py[i], b.r.py[i + 1], t - i) + .025;
  }
  return null;
}
function heroDrySurface(B, x, z) {
  const d = B.dRoadAt(x, z), ground = B.heightAt(x, z);
  return d > ROAD_HALF + .12 ? ground : Math.max(ground, B.yRoadAt(x, z) + .03);
}
// Gate geometry is sampled in its original local coordinates (including mirrored boards).
// null: no stone floor here; NaN: a pillar/wall instead of an opening.
function heroGateSurface(B, x, z, rad, block = true) {
  const ox = B.mirrored ? z : x, oz = B.mirrored ? x : z;
  let y = null;
  for (const g of B.gateWalk) {
    const dx = ox - g.x, dz = oz - g.z;
    if (Math.abs(dx) > 11 + rad || Math.abs(dz) > 11 + rad) continue;
    const lx = dx * g.c - dz * g.s, lz = dx * g.s + dz * g.c;
    if (block) {
      for (const r of g.solids) if (lx >= r[0] - rad && lx <= r[1] + rad && lz >= r[2] - rad && lz <= r[3] + rad) return NaN;
      for (const r of g.round) if (dist2(lx, lz, r[0], r[1]) < (r[2] + rad) ** 2) return NaN;
    }
    for (const r of g.floors) if (lx >= r[0] - 1e-5 && lx <= r[1] + 1e-5 && lz >= r[2] && lz <= r[3]) y = Math.max(y ?? -Infinity, g.y + r[4]);
  }
  return y;
}
function heroFloor(B, x, z, rad) {
  if (Math.abs(x) >= B.wbh || Math.abs(z) >= B.wbh || B.playSdfAt(x, z) > -rad) return NaN;
  const gate = heroGateSurface(B, x, z, rad);
  if (Number.isNaN(gate)) return NaN;
  for (const p of heroNav(B).props.get(heroPropKey(x, z)) || []) {
    const shape = p[3];
    if (!shape) {
      if (dist2(x, z, p[0], p[1]) < (p[2] + rad) ** 2) return NaN;
      continue;
    }
    const dx = B.mirrored ? z - p[1] : x - p[0], dz = B.mirrored ? x - p[0] : z - p[1];
    const { c, s, scale } = shape;
    const lx = (dx * c - dz * s) / scale, lz = (dx * s + dz * c) / scale, clearance = rad / Math.abs(scale);
    for (const r of shape.solids) {
      if (Math.abs(lx - r[0]) < r[2] + clearance && Math.abs(lz - r[1]) < r[3] + clearance) return NaN;
    }
  }
  // Fixed tower pads are solid even before a tower is built.
  for (const p of B.pads) if (dist2(x, z, p.x, p.z) < (1.36 + rad) ** 2) return NaN;
  const deck = heroDeck(B, x, z, rad);
  if (deck !== null) return deck;
  if (B.waterSurfaceAt(x, z, rad) >= Math.max(B.heightAt(x, z), gate ?? -Infinity) - .02) return NaN;
  return Math.max(heroDrySurface(B, x, z), gate ?? -Infinity);
}
function heroLine(B, ax, az, bx, bz, rad, ay = heroFloor(B, ax, az, rad)) {
  if (!Number.isFinite(ay)) return false;
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / .23));
  let last = ay;
  for (let i = 1; i <= n; i++) {
    const t = i / n, y = heroFloor(B, ax + dx * t, az + dz * t, rad);
    if (!Number.isFinite(y) || Math.abs(y - last) > .24 + d / n * .4) return false;
    last = y;
  }
  return true;
}

// Exact straight segment first. For an obstructed command, a bounded local search
// samples a sparse grid around the requested corridor. No build-time full-map grid.
function planHeroPath(B, h, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(heroFloor(B, x, z, h.rad))) return null;
  const goal = { x, z };
  if (heroLine(B, h.x, h.z, x, z, h.rad, h.y)) return [goal];
  return searchHeroPath(B, h, x, z, [goal], 0);
}
function searchHeroPath(B, h, x, z, goals, radius) {
  const reach2 = (radius + 1.5) ** 2;
  const dx = (x - h.x) / HERO_CELL, dz = (z - h.z) / HERO_CELL, extra = 8;
  const xmin = Math.floor(Math.min(0, dx)) - extra, xmax = Math.ceil(Math.max(0, dx)) + extra;
  const zmin = Math.floor(Math.min(0, dz)) - extra, zmax = Math.ceil(Math.max(0, dz)) + extra;
  const root = { x: h.x, z: h.z, y: h.y, ix: 0, iz: 0, g: 0, f: Math.hypot(dx, dz) };
  const open = [root], nodes = new Map([[0, root]]);
  for (let iter = 0; open.length && iter < 780; iter++) {
    let first = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[first].f) first = i;
    const p = open[first]; swapRemove(open, first); p.closed = true;
    const goal = dist2(p.x, p.z, x, z) < reach2 && goals.find(q =>
      dist2(p.x, p.z, q.x, q.z) < 2.25 && heroLine(B, p.x, p.z, q.x, q.z, h.rad, p.y));
    if (goal) {
      const way = [goal];
      for (let q = p; q.parent; q = q.parent) way.push({ x: q.x, z: q.z });
      way.reverse();
      // Skip adjacent grid turns where the real swept segment is clear.
      const path = []; let a = h;
      for (let i = 0; i < way.length; i++) {
        while (i + 1 < way.length && heroLine(B, a.x, a.z, way[i + 1].x, way[i + 1].z, h.rad)) i++;
        path.push(a = way[i]);
      }
      return path;
    }
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const ix = p.ix + i, iz = p.iz + j, key = ix + 65536 * iz;
      if (ix < xmin || ix > xmax || iz < zmin || iz > zmax) continue;
      let q = nodes.get(key);
      const g = p.g + (i && j ? Math.SQRT2 : 1);
      if (q && (!Number.isFinite(q.y) || q.closed || g >= q.g)) continue;
      if (!q) {
        const qx = h.x + ix * HERO_CELL, qz = h.z + iz * HERO_CELL;
        q = { x: qx, z: qz, y: heroFloor(B, qx, qz, h.rad), ix, iz, g: Infinity, f: Infinity };
        nodes.set(key, q);
      }
      if (!Number.isFinite(q.y) || !heroLine(B, p.x, p.z, q.x, q.z, h.rad, p.y)) continue;
      if (!Number.isFinite(q.g)) open.push(q);
      q.parent = p; q.g = g; q.f = g + Math.hypot(ix - dx, iz - dz);
    }
  }
  return null;
}

// Sample outward from the click. Prefer nearby direct approaches, then try one
// shared, bounded detour search to reach any legal sample (not one A* per sample).
function planHeroOrder(B, h, x, z) {
  const path = planHeroPath(B, h, x, z);
  if (path || !Number.isFinite(x) || !Number.isFinite(z)) return path;
  const goals = [], toward = Math.atan2(h.z - z, h.x - x);
  let probes = 0;
  for (let r = .5; r <= HERO_ADJUST; r += .5) {
    const n = Math.ceil(TAU * r / .6);
    for (let i = 0; i < n; i++) {
      const a = toward + (i % 2 ? (i + 1) / 2 : -i / 2) * TAU / n;
      const q = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (!Number.isFinite(heroFloor(B, q.x, q.z, h.rad))) continue;
      if (probes++ < 12 && heroLine(B, h.x, h.z, q.x, q.z, h.rad, h.y)) return [q];
      goals.push(q);
    }
  }
  return goals.length ? searchHeroPath(B, h, x, z, goals, HERO_ADJUST) : null;
}

// Project an orthographic view ray to the visible terrain/deck/water surface.
// Water is included in picking so a pond click cannot silently fall through to the far shore.
function pickHeroGround(B, o, d) {
  if (d.y >= -.01) return null;
  const surface = t => {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    const deck = heroDeck(B, x, z, 0);
    const floor = deck === null ? Math.max(heroDrySurface(B, x, z), heroGateSurface(B, x, z, 0, false) ?? -Infinity) : deck;
    return Math.max(floor, B.waterSurfaceAt(x, z, 0));
  };
  let t = Math.max(0, (o.y - 12) / -d.y), last = t;
  const end = (o.y + 16) / -d.y;
  for (; t <= end; t += .42) {
    if (o.y + d.y * t <= surface(t)) {
      let lo = last, hi = t;
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (o.y + d.y * m > surface(m)) lo = m; else hi = m; }
      return { x: o.x + d.x * hi, y: surface(hi), z: o.z + d.z * hi };
    }
    last = t;
  }
  return null;
}

function spawnStageHero(B) {
  const def = SOLDIER[HERO_ID], gate = B.gate;
  if (!def || !gate) return null;
  const r = B.routes.find(route => route.gate === gate), a = {}, candidates = [];
  if (r) for (let s = 2.25; s < 12; s += .65) {
    pathAt(r, r.L - s, a);
    for (const lat of [0, -.65, .65, -1.25, 1.25]) candidates.push([a.x - a.tz * lat, a.z + a.tx * lat, Math.atan2(-a.tx, -a.tz)]);
  }
  // A custom keep need not have a route ending at it. Search its exterior first.
  for (let d = 2; d < 13; d++) for (const side of [0, -1, 1, -2, 2, -3, 3]) {
    candidates.push([gate.x + (B.mirrored ? d : side), gate.z + (B.mirrored ? side : d), B.mirrored ? HPI : 0]);
  }
  for (const [x, z, yaw] of candidates) {
    const y = heroFloor(B, x, z, def.rad);
    if (!Number.isFinite(y)) continue;
    return { def, isHero: true, alive: true, gone: false, dead: false, x, z, y, yaw, holdX: x, holdZ: z,
      scale: def.scale, rad: def.rad, mass: def.mass, hp: def.hp, maxHp: def.hp, dmg: def.dmg,
      ph: 0, mv: 0, atk: -1, cd: 0, flash: 0, flinch: 0, foes: 0, combatAt: G.t, scan: 0, target: null, order: null };
  }
  return null;
}
function respawnStageHero(fallen) {
  const selected = UI.heroSelected === fallen;
  UI.heroSelected = null;
  if (G.phase !== 'play' || !stageBattle()?.heroRespawn) return;
  const hero = G.hero = spawnStageHero(G.B);
  if (!hero) return;
  hero.respawnUntil = G.t + 2;
  if (selected) UI.heroSelected = hero;
}
function heroMoveTo(x, z) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return null;
  const path = planHeroOrder(G.B, h, x, z);
  if (!path) return null;
  if (h.atk >= 0) h.cd = Math.max(h.cd, .18);
  h.atk = -1; h.target = null; h.scan = 0;
  const goal = path[path.length - 1];
  h.holdX = goal.x; h.holdZ = goal.z; h.order = { path, at: 0 };
  return { ...goal, y: heroFloor(G.B, goal.x, goal.z, h.rad), adjusted: goal.x !== x || goal.z !== z };
}
function heroWalk(h, x, z, dt) {
  const dx = x - h.x, dz = z - h.z, len = Math.hypot(dx, dz), step = Math.min(h.def.spd * dt, len);
  if (step <= 1e-5) return 0;
  const nx = h.x + dx / len * step, nz = h.z + dz / len * step;
  if (!heroLine(G.B, h.x, h.z, nx, nz, h.rad, h.y)) return 0;
  h.y = heroFloor(G.B, nx, nz, h.rad); h.x = nx; h.z = nz; h.ph += step * 5.4;
  h.yaw = angDamp(h.yaw, Math.atan2(dx, dz), 14, dt);
  return step;
}
function heroSees(m) { return m && !m.dead && m.vis && !m.fly && !m.eth && m.hp > 0 && !m.dying; }
function heroContact(h, m, reach) {
  if (dist2(h.x, h.z, m.x, m.z) > reach * reach || Math.abs(h.y - m.y) > .72) return false;
  return heroLine(G.B, h.x, h.z, m.x, m.z, 0, h.y);
}
function monsterCanEngageHero(m, h, reach) {
  return G.phase === 'play' && h && !h.dead && !m.def.slip && heroSees(m) && heroContact(h, m, reach);
}
function heroApproach(h, m) {
  if (!heroSees(m) || dist2(h.holdX, h.holdZ, m.x, m.z) > HERO_CHASE ** 2) return null;
  const d = Math.hypot(m.x - h.x, m.z - h.z), reach = h.rad + m.rad + h.def.reach;
  const u = Math.max(0, 1 - (reach - .06) / Math.max(.001, d));
  const x = lerp(h.x, m.x, u), z = lerp(h.z, m.z, u);
  if (!heroLine(G.B, h.x, h.z, x, z, h.rad, h.y) || !heroLine(G.B, x, z, m.x, m.z, 0)) return null;
  return { x, z, reach, d };
}
function updateHero(dt) {
  const h = G.hero;
  if (!h || h.dead || G.phase !== 'play') return;
  h.flash = Math.max(0, h.flash - dt * 7); h.flinch = Math.max(0, h.flinch - dt * 4.5); h.cd -= dt;
  let moved = 0;
  if (h.order) {
    const o = h.order, p = o.path[o.at];
    moved = heroWalk(h, p.x, p.z, dt);
    if (dist2(h.x, h.z, p.x, p.z) <= 1e-10) { if (++o.at >= o.path.length) h.order = null; }
    else if (!moved && dt > 0) { h.order = null; h.holdX = h.x; h.holdZ = h.z; UI.heroBlocked(); }
  } else {
    let m = h.target, p = m && heroApproach(h, m);
    if (!p) { h.target = m = null; if (h.atk >= 0) { h.atk = -1; h.cd = .18; } }
    h.scan -= dt;
    if (!m && h.scan <= 0) {
      h.scan = .18; let best = HERO_SCAN ** 2;
      forNearMons(h.x, h.z, HERO_SCAN, q => {
        const d = dist2(h.x, h.z, q.x, q.z);
        if (d >= best) return;
        const next = heroApproach(h, q);
        if (next) { best = d; h.target = m = q; p = next; }
      });
    }
    if (m) {
      h.yaw = angDamp(h.yaw, Math.atan2(m.x - h.x, m.z - h.z), 14, dt);
      if (h.atk >= 0) {
        h.atk += dt / h.def.atkT;
        if (h.atk >= .5 && !h.struck) { h.struck = true; if (heroContact(h, m, p.reach + .16)) strike(h, m, h.dmg, true); }
        if (h.atk >= 1) { h.atk = -1; h.cd = .28; }
      } else if (p.d > p.reach) moved = heroWalk(h, p.x, p.z, dt);
      else if (h.cd <= 0) { h.atk = 0; h.struck = false; }
    } else if (dist2(h.x, h.z, h.holdX, h.holdZ) > .05 ** 2) {
      moved = heroWalk(h, h.holdX, h.holdZ, dt);
      if (!moved && dt > 0) { h.holdX = h.x; h.holdZ = h.z; }
    }
  }
  h.onRoad = G.B.dRoadAt(h.x, h.z) < ROAD_HALF + .25;
  h.mv = damp(h.mv, moved > 0 ? 1 : 0, 13, dt);
}
