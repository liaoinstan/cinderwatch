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
// Map passages are hints for detours outside the search corridor. Try a
// continuous route before imposing any stops, in either direction.
function planGroundLeg(B,from,x,z,avoid,goals=null,retry=false) {
  if(!goals && !Number.isFinite(groundFloor(B,x,z,from.rad))) return null;
  const targets=goals || [{x,z}], radius=goals ? NAV_ADJUST : 0;
  if(!goals && groundRouteClear(B,from,targets[0],from.rad,avoid)) return targets;
  const distance=Math.hypot(x-from.x,z-from.z);
  const budget=Math.min(2048,780+Math.floor(Math.max(0,distance-22)*32));
  const path=searchGroundPath(B,from,x,z,targets,radius,budget,avoid);
  if(path || !retry || distance<=8) return path;
  // Only refine failed player orders. A narrow gap can fall entirely between
  // grid lines. Squad detours never invoke this second search.
  return searchGroundPath(B,from,x,z,targets,radius,Math.min(2304,2*budget),avoid,true);
}
function planGroundPath(B,from,x,z,avoid=null,goals=null) {
  if(!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const access=B.custom?.district?.access;
  const inside=access && B.district && polySdf(from.x,from.z,B.district.boundary)<=0;
  const crossing=access && B.district && inside!==(polySdf(x,z,B.district.boundary)<=0);
  const direct=planGroundLeg(B,from,x,z,avoid,goals,!crossing);
  if(direct || !crossing || (!goals && !Number.isFinite(groundFloor(B,x,z,from.rad)))) return direct;
  const {via,outside,inside:door}=access;
  const path=[];
  let start=from;
  function append(px,pz,targets=null){
    if(!targets && dist2(start.x,start.z,px,pz)<1e-10) return true;
    const leg=planGroundLeg(B,start,px,pz,start===from ? avoid : null,targets,true);
    if(!leg) return false;
    path.push(...leg);
    start={x:px,z:pz,y:groundFloor(B,px,pz,from.rad),rad:from.rad};
    return true;
  }
  function outdoor(px,pz,targets=null){
    return append(px,pz,targets) || (via && append(...via) && append(px,pz,targets));
  }
  const ok=inside ? append(...door) && append(...outside) && outdoor(x,z,goals)
                  : outdoor(...outside) && append(...door) && append(x,z,goals);
  return ok && path.length ? shortenGroundPath(B,from,path,avoid) : null;
}
// On a long bend, pulling from the start can hug a different corner than
// pulling from the goal. Compare actual distances, testing in travel direction
// both ways so a repair cannot revert to the failed initial bearing.
function shortenGroundPath(B,from,path,avoid) {
  const points=[from,...path], end=path.length, forward=[], backward=[];
  function pull(step,out){
    let length=0, i=step>0 ? 0 : end;
    const stop=step>0 ? end : 0;
    while(i!==stop){
      let best=i+step;
      // Probe in strides on straight stretches instead of resampling the
      // entire clear prefix for every grid cell. Back off at corners.
      while(best!==stop){
        const reach=Math.min(6,Math.abs(stop-best));
        let j=best+step*reach;
        for(;j!==best;j-=step){
          const a=points[Math.min(i,j)], b=points[Math.max(i,j)];
          if(groundRouteClear(B,a,b,from.rad,a===from && avoid)) break;
        }
        if(j===best) break;
        best=j;
      }
      const a=points[i],b=points[best];
      out.push(step>0 ? b : a);
      length+=Math.hypot(b.x-a.x,b.z-a.z);
      i=best;
    }
    return length;
  }
  const length=pull(1,forward);
  return forward.length>1 && pull(-1,backward)<length ? backward.reverse() : forward;
}
// Only long orders share sampled terrain. Keys are in world cells, not relative
// to the moving start. No route, actor or search state survives in the cache.
function groundCommandGrid(B,rad,fine){
  const nav=groundNav(B);
  if(nav.gridRad!==rad){nav.gridRad=rad;nav.coarse=nav.fine=null;}
  const key=fine ? 'fine' : 'coarse';
  if(!nav[key] || nav[key].size>6144) nav[key]=new Map();
  return nav[key];
}
function searchGroundPath(B, from, x, z, goals, radius, maxNodes = 780, avoid=null, fine=false) {
  const reach2 = (radius + 1.5) ** 2;
  // Only the start of a tight route needs a finer lattice. A full .65 step can be
  // blocked in all eight directions even though two short steps lead into open ground.
  const scale=avoid || !Number.isFinite(groundFloor(B,from.x,from.z,from.rad+.38)) ? 2 : 1;
  const distance=Math.hypot(x-from.x,z-from.z), pitch=fine ? .35 : NAV_CELL, cell=pitch/scale;
  // Keep the distant graph independent of the captain's sub-cell movement.
  // Squad searches retain their small, start-relative grid and 64-node budget.
  const world=maxNodes>64 && distance>8;
  const grid=world ? groundCommandGrid(B,from.rad,fine) : null;
  const cx=Math.round(from.x/pitch), cz=Math.round(from.z/pitch);
  const ox=world ? cx*pitch : from.x, oz=world ? cz*pitch : from.z;
  const dx=(x-ox)/cell,dz=(z-oz)/cell;
  const extra=scale*(maxNodes>64 ? Math.ceil(Math.min(40,8+distance/3)*NAV_CELL/pitch) : 8);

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
      if(world) return shortenGroundPath(B,from,way,avoid);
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
      if(q && (!Number.isFinite(q.y) || q.closed)) continue;
      if (!q) {
        // Preserve the half-step escape around an exact, wall-adjacent start.
        const local=!world || (scale===2 && Math.max(Math.abs(ix),Math.abs(iz))<=4);
        let tile=null, qx=from.x+ix*cell, qz=from.z+iz*cell;
        if(world && local){
          // Join the fixed lattice smoothly: a half-cell offset at the seam
          // must not leave a gap larger than the regular grid step.
          const blend=Math.max(Math.abs(ix),Math.abs(iz))/4;
          qx+=(ox-from.x)*blend; qz+=(oz-from.z)*blend;
        } else if(!local){
          const wx=cx+ix/scale,wz=cz+iz/scale,id=wx+65536*wz;
          qx=wx*pitch;qz=wz*pitch;
          tile=grid.get(id);
          if(!tile){tile={y:groundFloor(B,qx,qz,from.rad),known:0,clear:0};grid.set(id,tile);}
        }
        q = { x: qx, z: qz, y: tile ? tile.y : groundFloor(B,qx,qz,from.rad), tile, ix, iz, g: Infinity, f: Infinity };
        nodes.set(key, q);
      }
      if(!Number.isFinite(q.y)) continue;
      const regular=p.tile && q.tile && stride===scale;
      const g=p.g+(world && !regular ? Math.hypot(q.x-p.x,q.z-p.z)/cell : stride*(i && j ? Math.SQRT2 : 1));
      if(g>=q.g) continue;
      if(regular){
        const bit=1<<(4+i+3*j);
        if(!(p.tile.known & bit)){
          p.tile.known|=bit;
          if(groundRouteClear(B,p,q,from.rad)) p.tile.clear|=bit;
        }
        if(!(p.tile.clear & bit)) continue;
      } else if(!groundRouteClear(B,p,q,from.rad,p===root && avoid)) continue;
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
  if(!goals.length) return null;
  return planGroundPath(B,from,x,z,null,goals);
}

function visibleGroundHeight(B, x, z) {
  const deck = groundDeck(B, x, z, 0);
  const floor = deck === null ? Math.max(dryGroundSurface(B, x, z), gateGroundSurface(B, x, z, 0, false) ?? -Infinity) : deck;
  return Math.max(floor, B.waterSurfaceAt(x, z, 0));
}
// Project an orthographic view ray to the visible terrain/deck/water surface.
// Water is included in picking so a pond click cannot silently fall through to the far shore.
function pickGroundSurface(B, o, d) {
  if (d.y >= -.01) return null;
  const surface = t => visibleGroundHeight(B, o.x + d.x * t, o.z + d.z * t);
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
