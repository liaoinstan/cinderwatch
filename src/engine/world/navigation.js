// Ground clearance, surface picking and bounded local route search.
const NAV_CELL = .65, NAV_PROP_CELL = 4, NAV_ADJUST = 3.5;

function groundPropKey(x, z) { return Math.floor(x / NAV_PROP_CELL) + 4096 * Math.floor(z / NAV_PROP_CELL); }
function groundNav(B) {
  if (B.groundNav) return B.groundNav;
  const props = new Map(), bridges = [];
  for (const p of B.propFootprints || []) {
    if (p[2] < .36) continue; // Low ground dressing is not a wall.
    let spread = p[2];
    const shape = p[3];
    if (shape) for (const r of shape.solids) spread = Math.max(spread, Math.abs(shape.scale) * Math.hypot(Math.abs(r[0]) + r[2], Math.abs(r[1]) + r[3]));
    spread += .45;
    for (let z = Math.floor((p[1] - spread) / NAV_PROP_CELL); z <= Math.floor((p[1] + spread) / NAV_PROP_CELL); z++) {
      for (let x = Math.floor((p[0] - spread) / NAV_PROP_CELL); x <= Math.floor((p[0] + spread) / NAV_PROP_CELL); x++) {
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
  return B.groundNav = { props, bridges };
}

// Return the deck height, NaN for the stone parapet, or null off the bridge.
function groundDeck(B, x, z, rad) {
  for (const b of groundNav(B).bridges) {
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
function dryGroundSurface(B, x, z) {
  const d = B.dRoadAt(x, z), ground = B.heightAt(x, z);
  return d > ROAD_HALF + .12 ? ground : Math.max(ground, B.yRoadAt(x, z) + .03);
}
// Gate geometry is sampled in its original local coordinates (including mirrored boards).
// null: no stone floor here; NaN: a pillar/wall instead of an opening.
function gateGroundSurface(B, x, z, rad, block = true) {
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
function groundFloor(B, x, z, rad) {
  if (Math.abs(x) >= B.wbh || Math.abs(z) >= B.wbh || B.playSdfAt(x, z) > -rad) return NaN;
  const gate = gateGroundSurface(B, x, z, rad);
  if (Number.isNaN(gate)) return NaN;
  for (const p of groundNav(B).props.get(groundPropKey(x, z)) || []) {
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
  const deck = groundDeck(B, x, z, rad);
  if (deck !== null) return deck;
  if (B.waterSurfaceAt(x, z, rad) >= Math.max(B.heightAt(x, z), gate ?? -Infinity) - .02) return NaN;
  return Math.max(dryGroundSurface(B, x, z), gate ?? -Infinity);
}
function groundLineClear(B, ax, az, bx, bz, rad, ay = groundFloor(B, ax, az, rad), heights = null, skin = 0) {
  if (!Number.isFinite(ay)) return false;
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(d / .23));
  const ds=d/n; let last = ay;
  for (let i = 1; i <= n; i++) {
    // Leave a small margin between route samples; taper it at exact endpoints so a
    // unit can step *away* from a wall or finish at a legal click beside it.
    const t=i/n, clearance=skin ? rad+Math.min(skin,ds*i*.35,ds*(n-i)*.35) : rad;
    const y=groundFloor(B,ax+dx*t,az+dz*t,clearance);
    if (!Number.isFinite(y) || Math.abs(y - last) > .24 + ds * .4) return false;
    if (heights) heights.push(y); // Optional height profile for replaying this checked segment.
    last = y;
  }
  return true;
}

// Exact straight segment first. For an obstructed command, a bounded local search
// samples a sparse grid around the requested corridor. No build-time full-map grid.
function groundRouteClear(B,a,b,rad,avoid) {
  if(avoid){ // Do not immediately retry the bearing of a step that really failed in the simulation.
    const dx=b.x-a.x,dz=b.z-a.z;
    if(dx*avoid.x+dz*avoid.z>.985*Math.hypot(dx,dz)) return false;
  }
  return groundLineClear(B,a.x,a.z,b.x,b.z,rad,a.y,null,.045);
}
function planGroundPath(B, from, x, z, avoid=null) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(groundFloor(B, x, z, from.rad))) return null;
  const goal = { x, z };
  if (groundRouteClear(B,from,goal,from.rad,avoid)) return [goal];
  return searchGroundPath(B, from, x, z, [goal], 0, 780, avoid);
}
function searchGroundPath(B, from, x, z, goals, radius, maxNodes = 780, avoid=null) {
  const reach2 = (radius + 1.5) ** 2;
  // Only the start of a tight route needs a finer lattice. A full .65 step can be
  // blocked in all eight directions even though two short steps lead into open ground.
  const scale=avoid || !Number.isFinite(groundFloor(B,from.x,from.z,from.rad+.38)) ? 2 : 1;
  const cell=NAV_CELL/scale, dx=(x-from.x)/cell,dz=(z-from.z)/cell;
  const extra=scale*(maxNodes>64 ? Math.min(20,8+Math.floor(Math.hypot(x-from.x,z-from.z)/4)) : 8);
  const xmin=Math.floor(Math.min(0,dx))-extra,xmax=Math.ceil(Math.max(0,dx))+extra;
  const zmin=Math.floor(Math.min(0,dz))-extra,zmax=Math.ceil(Math.max(0,dz))+extra;
  const octile=(ax,az)=>Math.max(ax,az)+(Math.SQRT2-1)*Math.min(ax,az);
  const root={x:from.x,z:from.z,y:from.y,ix:0,iz:0,g:0,f:octile(Math.abs(dx),Math.abs(dz))};
  const open = [root], nodes = new Map([[0, root]]);
  for (let iter = 0; open.length && iter < maxNodes; iter++) {
    let first = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[first].f || (open[i].f===open[first].f && open[i].g>open[first].g)) first = i;
    const p = open[first]; swapRemove(open, first); p.closed = true;
    const goal = dist2(p.x, p.z, x, z) < reach2 && goals.find(q =>
      dist2(p.x, p.z, q.x, q.z) < 2.25 && groundRouteClear(B,p,q,from.rad,p===root && avoid));
    if (goal) {
      const way = [goal];
      for (let q = p; q.parent; q = q.parent) way.push({ x: q.x, z: q.z, y:q.y });
      way.reverse();
      // Skip adjacent grid turns where the real swept segment is clear.
      const path = []; let a = from;
      for (let i = 0; i < way.length; i++) {
        while (i + 1 < way.length && groundRouteClear(B,a,way[i+1],from.rad,a===from && avoid)) i++;
        path.push(a = way[i]);
      }
      return path;
    }
    const stride=scale===2 && (Math.max(Math.abs(p.ix),Math.abs(p.iz))<4 || ((p.ix|p.iz)&1)) ? 1 : scale;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const ix=p.ix+i*stride, iz=p.iz+j*stride, key=ix+65536*iz;
      if(scale===2 && ((ix|iz)&1) && Math.max(Math.abs(ix),Math.abs(iz))>4) continue;
      if (ix < xmin || ix > xmax || iz < zmin || iz > zmax) continue;
      let q = nodes.get(key);
      const g = p.g + stride*(i && j ? Math.SQRT2 : 1);
      if (q && (!Number.isFinite(q.y) || q.closed || g >= q.g)) continue;
      if (!q) {
        const qx = from.x + ix * cell, qz = from.z + iz * cell;
        q = { x: qx, z: qz, y: groundFloor(B, qx, qz, from.rad), ix, iz, g: Infinity, f: Infinity };
        nodes.set(key, q);
      }
      if (!Number.isFinite(q.y) || !groundRouteClear(B,p,q,from.rad,p===root && avoid)) continue;
      if (!Number.isFinite(q.g)) open.push(q);
      q.parent = p; q.g = g; q.f = g + octile(Math.abs(ix-dx),Math.abs(iz-dz));
    }
  }
  return null;
}

// Sample outward from the click. Prefer nearby direct approaches, then try one
// shared, bounded detour search to reach any legal sample (not one A* per sample).
function planGroundOrder(B, from, x, z) {
  const path = planGroundPath(B, from, x, z);
  if (path || !Number.isFinite(x) || !Number.isFinite(z)) return path;
  const goals = [], toward = Math.atan2(from.z - z, from.x - x);
  let probes = 0;
  for (let r = .5; r <= NAV_ADJUST; r += .5) {
    const n = Math.ceil(TAU * r / .6);
    for (let i = 0; i < n; i++) {
      const a = toward + (i % 2 ? (i + 1) / 2 : -i / 2) * TAU / n;
      const q = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (!Number.isFinite(groundFloor(B, q.x, q.z, from.rad))) continue;
      if (probes++ < 12 && groundRouteClear(B,from,q,from.rad)) return [q];
      goals.push(q);
    }
  }
  return goals.length ? searchGroundPath(B, from, x, z, goals, NAV_ADJUST) : null;
}

// Project an orthographic view ray to the visible terrain/deck/water surface.
// Water is included in picking so a pond click cannot silently fall through to the far shore.
function pickGroundSurface(B, o, d) {
  if (d.y >= -.01) return null;
  const surface = t => {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    const deck = groundDeck(B, x, z, 0);
    const floor = deck === null ? Math.max(dryGroundSurface(B, x, z), gateGroundSurface(B, x, z, 0, false) ?? -Infinity) : deck;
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
