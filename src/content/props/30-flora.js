// ============================================================================
// content/props/30-flora.js — 自然树木、水生植被、发光蘑菇建模与全图装饰散布器
// ============================================================================

function ribbon(S, a, b, c, d, col, sw) {
  _sa.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _sb.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); _sn.crossVectors(_sa, _sb);
  const l = _sn.length() || 1, nx = _sn.x / l, ny = _sn.y / l, nz = _sn.z / l, P = [a, b, c, d];
  for (const [order, s] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 2, 1, 0, 3, 2], -1]]) for (const k of order) { const p = P[k]; S.v(p[0], p[1], p[2], nx * s, ny * s, nz * s, col[0], col[1], col[2], p[0] * .5, p[1] * .5, L_PLAIN, .8, sw[k], 0); }
}

registerProps({
  tree(S, rng, h, o = {}) {
    const bark = o.bark || mulC(COL.bark, .8 + .4 * rng());
    const branch = (a, d, len, r, depth) => {
      const b = [a[0] + d[0] * len, a[1] + d[1] * len, a[2] + d[2] * len], hot = o.tipEmis && depth >= 3;
      S.seg(a, b, r, r * .64, hot ? o.tip : bark, { l: L_WOOD, n: depth > 1 ? 4 : 6, sway: depth >= 2 ? .35 + depth * .15 : 0, emis: hot ? o.tipEmis : 0 });
      if (depth >= 4 || len < .3) return;
      const kids = depth === 0 ? rng.int(2, 3) : rng.int(1, 2);
      for (let k = 0; k < kids; k++) {
        const nd = [d[0] + rng.range(-1, 1), d[1] * .5 + rng.range(.05, .7), d[2] + rng.range(-1, 1)], l = Math.hypot(nd[0], nd[1], nd[2]);
        branch(b, [nd[0] / l, nd[1] / l, nd[2] / l], len * rng.range(.55, .8), r * .58, depth + 1);
      }
      if (depth < 2) { const nd = [d[0] + rng.range(-.3, .3), 1, d[2] + rng.range(-.3, .3)], l = Math.hypot(nd[0], nd[1], nd[2]); branch(b, [nd[0] / l, nd[1] / l, nd[2] / l], len * .72, r * .64, depth + 1); }
    };
    S.cyl(h * .12, .3, 0, .1, 0, bark, { n: 6, l: L_WOOD, rt: .7 });
    branch([0, .05, 0], [rng.range(-.15, .15), 1, rng.range(-.15, .15)], h * .42, h * .075, 0);
  },
  stump(S, rng) {
    S.cyl(.3, .45, 0, .2, 0, COL.bark, { n: 7, l: L_WOOD, rt: .8 }); S.cyl(.235, .04, 0, .44, 0, COL.woodL, { n: 7, l: L_WOOD });
    for (let k = 0; k < 3; k++) { const a = rng() * TAU; S.seg([Math.cos(a) * .2, .12, Math.sin(a) * .2], [Math.cos(a) * .6, -.05, Math.sin(a) * .6], .09, .04, COL.bark, { l: L_WOOD, n: 5 }); }
  },
  tuft(S, rng) {
    const c = mulC(mixC(COL.tuftA, COL.tuftB, rng() * .6), .8 + .5 * rng());
    for (let k = 0; k < rng.int(3, 5); k++) {
      const a = rng() * TAU, l = rng.range(.22, .42), bx = Math.cos(a) * .06, bz = Math.sin(a) * .06, tx = Math.cos(a) * l * .5, tz = Math.sin(a) * l * .5, w = .035;
      const A = [bx - Math.sin(a) * w, 0, bz + Math.cos(a) * w], Bp = [bx + Math.sin(a) * w, 0, bz - Math.cos(a) * w], T = [tx, l, tz];
      for (const [p, sw] of [[A, 0], [Bp, 0], [T, .7], [A, 0], [T, .7], [Bp, 0]]) S.v(p[0], p[1], p[2], 0, 1, 0, c[0], c[1], c[2], 0, 0, L_PLAIN, 1, sw, 0);
    }
  },
  pine(S, rng, h) {
    const bark = mulC(COL.bark, .8 + .4 * rng()), lx = rng.range(-.05, .05), lz = rng.range(-.05, .05);
    S.seg([0, -.1, 0], [lx * h, h * .94, lz * h], h * .05, h * .012, bark, { l: L_WOOD, n: 6 });
    const tiers = Math.round(4 + h * .55);
    for (let k = 0; k < tiers; k++) {
      const u = k / (tiers - 1), y = h * (.2 + .66 * u), r = h * (.33 - .23 * u) * rng.range(.88, 1.1), hh = h * (.3 - .11 * u), ph = rng() * TAU;
      const c = mulC(mixC(COL.leaf, COL.leafL, rng() * .6 + u * .25), .8 + .35 * rng());
      S.add(gCyl(9, 0), {
        s: [r, hh, r], p: [lx * y + rng.range(-.03, .03), y + hh * .5, lz * y + rng.range(-.03, .03)], r: [rng.range(-.07, .07), ph, rng.range(-.07, .07)], c, l: L_THATCH, uvs: .5,
        deform: v => { if (v.y < 0) { const j = .8 + .4 * vnoise(Math.atan2(v.z, v.x) * 2.2 + ph, k * 3.1, 5); v.x *= j; v.z *= j; v.y -= hh * .25 * (j - .8); } },
        cf: v => .62 + .38 * sat(Math.hypot(v.x, v.z) / r), swayf: v => .14 * Math.hypot(v.x, v.z) / r * (.4 + u),
      });
    }
  },
  willow(S, rng, h) {
    const bark = mulC(COL.bark, .85 + .3 * rng());
    let p = [0, -.1, 0], d = [rng.range(-.25, .25), 1, rng.range(-.25, .25)], r = h * .085; const tips = [];
    for (let k = 0; k < 4; k++) {
      const l = h * rng.range(.15, .2), q = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]; S.seg(p, q, r, r * .8, bark, { l: L_WOOD, n: 6 }); p = q; r *= .8;
      d = [d[0] + rng.range(-.4, .4), 1, d[2] + rng.range(-.4, .4)]; const dl = Math.hypot(d[0], d[1], d[2]); d = d.map(v => v / dl);
    }
    for (let k = 0; k < 4; k++) { const a = rng() * TAU + k * 1.6, len = h * rng.range(.28, .42), q = [p[0] + Math.cos(a) * len * .8, p[1] + len * rng.range(.1, .45), p[2] + Math.sin(a) * len * .8]; S.seg(p, q, r, r * .45, bark, { l: L_WOOD, n: 5, sway: .12 }); tips.push(q); }
    tips.push([p[0], p[1] + h * .08, p[2]]);
    for (const t of tips) for (let j = 0; j < 2; j++) {
      const rb = h * rng.range(.2, .29), c = mulC(mixC(COL.leaf, COL.leafL, rng()), .75 + .4 * rng()), cx = t[0] + rng.range(-.25, .25), cy = t[1] + rng.range(-.05, .3), cz = t[2] + rng.range(-.25, .25);
      S.ico(rb, cx, cy, cz, c, { sc: [1.15, .48, 1.15], d: 1, l: L_THATCH, sway: .2, r: [rng.range(-.2, .2), rng() * TAU, rng.range(-.2, .2)], cf: v => .6 + .4 * sat(v.y / (rb * .5) + .5) });
      for (let s = 0; s < 7; s++) {
        const a = rng() * TAU, rad = rb * rng.range(.45, 1.05), x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad, len = rng.range(.5, 1.5), y0 = cy - rb * .1, wa = rng() * TAU, wx = Math.cos(wa) * .045, wz = Math.sin(wa) * .045, cc = mulC(mixC(COL.leaf, COL.leafL, rng()), .6 + .3 * rng());
        ribbon(S, [x - wx, y0, z - wz], [x + wx, y0, z + wz], [x + wx * .4, y0 - len, z + wz * .4], [x - wx * .4, y0 - len, z - wz * .4], cc, [.2, .2, .95, .95]);
      }
    }
    for (let k = 0; k < 4; k++) { const a = k * 1.57 + rng(); S.seg([Math.cos(a) * h * .04, h * .17, Math.sin(a) * h * .04], [Math.cos(a) * h * .22, -.1, Math.sin(a) * h * .22], h * .03, h * .018, bark, { l: L_WOOD, n: 5 }); }
  },
  charred(S, rng, h) { PROP.tree(S, rng, h, { bark: mulC(COL.bark, .7 + .3 * rng()), tip: [.6, .16, .03], tipEmis: .09 }); },
  palm(S, rng, h) {
    const bark = mulC(C(0x6a5238), .85 + .3 * rng()), a0 = rng() * TAU, bend = rng.range(.1, .3), N = 7;
    let p = [0, -.1, 0];
    for (let k = 0; k < N; k++) { const u = (k + 1) / N, off = bend * h * u * u, q = [Math.cos(a0) * off, h * u, Math.sin(a0) * off], r = h * (.052 - .02 * u); S.seg(p, q, r * (k & 1 ? 1.1 : 1), r * .9, mulC(bark, k & 1 ? .82 : 1.05), { l: L_WOOD, n: 6, sway: u > .6 ? .06 : 0 }); p = q; }
    const top = p, nf = rng.int(8, 10);
    for (let f = 0; f < nf; f++) {
      const a = f / nf * TAU + rng.range(-.25, .25), len = h * rng.range(.34, .46), up = rng.range(.2, .62), c = mulC(mixC(COL.leaf, COL.leafL, rng()), .8 + .4 * rng()), M = 5;
      let prev = null;
      for (let k = 0; k <= M; k++) {
        const u = k / M, out = len * u, y = top[1] + len * (up * u - .95 * u * u), cx = top[0] + Math.cos(a) * out, cz = top[2] + Math.sin(a) * out, w = len * .2 * Math.sin(Math.min(1, u * 1.1 + .1) * PI) + .015, sx = -Math.sin(a) * w, sz = Math.cos(a) * w, sw = .2 + .8 * u;
        const cur = { c: [cx, y, cz], l: [cx + sx, y - w * .6, cz + sz], r: [cx - sx, y - w * .6, cz - sz], sw };
        if (prev) { ribbon(S, prev.c, cur.c, cur.l, prev.l, c, [prev.sw, sw, sw, prev.sw]); ribbon(S, prev.c, prev.r, cur.r, cur.c, mulC(c, .8), [prev.sw, prev.sw, sw, sw]); }
        prev = cur;
      }
    }
    for (let k = 0; k < 3; k++) S.ico(h * .03, top[0] + rng.range(-.12, .12), top[1] - .1, top[2] + rng.range(-.12, .12), C(0x3a2a1c), { d: 0 });
  },
  cactus(S, rng) {
    const c = mulC(C(0x4f6a3c), .8 + .3 * rng()), hh = rng.range(1.0, 1.9), r = .17;
    S.cyl(r, hh, 0, hh / 2 - .05, 0, c, { n: 7 }); S.sph(r, 0, hh - .05, 0, c, { sc: [1, .8, 1], w: 7, h: 4 });
    for (let k = 0, n = rng.int(0, 3); k < n; k++) {
      const a = rng() * TAU, y = hh * rng.range(.35, .6), l = rng.range(.26, .4), up = rng.range(.3, .7), x = Math.cos(a) * l, z = Math.sin(a) * l;
      S.seg([0, y, 0], [x, y + .04, z], r * .62, r * .62, c, { n: 6 }); S.seg([x, y, z], [x, y + up, z], r * .62, r * .58, c, { n: 6 }); S.sph(r * .6, x, y + up, z, c, { w: 6, h: 4 });
    }
    if (rng() < .4) S.ico(.06, 0, hh + .1, 0, C(0xe86a8a), { d: 0, emis: .03 });
  },
  shoreRock(S, rng) {
    const c = mixC(COL.stoneD, COL.stone, rng.range(.2, .8));
    S.rock(.85, 0, .17, 0, c, { d: 0, sq: .60 });
    S.rock(.41, .68, .08, .24, mulC(c, .84), { d: 0, sq: .53 });
  },
  reeds(S, rng) {
    for (let k = 0, n = rng.int(5, 9); k < n; k++) {
      const x = rng.range(-.3, .3), z = rng.range(-.3, .3), hh = rng.range(.6, 1.35), lx = rng.range(-.18, .18), lz = rng.range(-.18, .18), c = mulC(mixC(COL.tuftA, COL.tuftB, rng()), .8 + .4 * rng());
      S.seg([x, -.08, z], [x + lx * .4, hh * .5, z + lz * .4], .022, .018, c, { n: 3, jit: 0 });
      S.seg([x + lx * .4, hh * .5, z + lz * .4], [x + lx, hh, z + lz], .018, .008, c, { n: 3, sway: .5, jit: 0 });
      if (rng() < .45) S.seg([x + lx * .8, hh * .8, z + lz * .8], [x + lx * 1.02, hh * 1.02, z + lz * 1.02], .042, .038, C(0x4a3220), { n: 5, sway: .5 });
    }
  },
  lily(S, rng) {
    for (let k = 0, n = rng.int(2, 4); k < n; k++) {
      const x = rng.range(-.4, .4), z = rng.range(-.4, .4), r = rng.range(.13, .26);
      S.cyl(r, .012, x, .006, z, mulC(mixC(COL.leaf, COL.leafL, rng()), 1.1 + .4 * rng()), { n: 7, jit: .05, r: [0, rng() * TAU, 0] });
      if (rng() < .3) S.ico(.05, x + r * .3, .05, z, C(0xe8c8d8), { d: 0, emis: .03, sc: [1, .7, 1] });
    }
  },
  shroom(S, rng) {
    const col = rng() < .5 ? C(0x4fe0c0) : C(0x7fd0ff);
    for (let k = 0, n = rng.int(3, 6); k < n; k++) {
      const x = rng.range(-.3, .3), z = rng.range(-.3, .3), hh = rng.range(.14, .44), r = hh * rng.range(.45, .7);
      S.cyl(r * .22, hh, x, hh / 2, z, C(0xb8c8b8), { n: 5, emis: .02 });
      S.add(gDome(7, 3), { s: [r, r * .7, r], p: [x, hh - r * .1, z], c: mulC(col, .5), emis: .075, jit: .1, smooth: true });
    }
  },
  log(S, rng) {
    const len = rng.range(1.5, 2.6), r = rng.range(.14, .2), bark = mulC(COL.bark, .9 + .4 * rng());
    S.seg([-len / 2, r * .8, 0], [len / 2, r * .9, 0], r, r * .85, bark, { l: L_WOOD, n: 7 });
    for (const s of [-1, 1]) S.cyl(r * (s < 0 ? .98 : .83), .02, s * len / 2, r * (s < 0 ? .8 : .9), 0, mulC(COL.woodL, .7), { n: 7, l: L_WOOD, r: [0, 0, HPI] });
    for (let k = 0; k < 2; k++) { const x = rng.range(-len * .3, len * .3), a = rng.range(-1, 1); S.seg([x, r, 0], [x + rng.range(-.15, .15), r + .35 * Math.cos(a), .35 * Math.sin(a)], r * .35, r * .2, bark, { l: L_WOOD, n: 5 }); }
  },
});

// Sample the painted strip, not the whole board. Resolve overlaps after landmarks but before background scatter.
function* plantLandscapeBands(B, free, placed, T) {
  const counts = [];
  for (const band of B.custom.landscapeBands) {
    const build = PROP[band.kind];
    if (!build || !band.points || band.points.length < 2) throw new Error('Invalid landscape band: ' + band.kind);
    const rng = makeRng(B.seed + band.seed), spine = resample(band.points, 1);
    let made = 0;
    for (let i = 0; i < band.count * 18 && made < band.count && spine.length > 1; i++) {
      if (!(i % 8)) yield '景观带';
      const j = rng.int(1, spine.length - 1), a = spine[j-1], b = spine[j];
      const dx = b[0]-a[0], dz = b[1]-a[1], len = Math.hypot(dx,dz), t = rng(), off = rng.range(-band.width,band.width);
      if (!len) continue;
      const x = a[0] + dx*t - dz/len*off, z = a[1] + dz*t + dx/len*off;
      const s = rng.range(...band.scale), r = band.radius * s;
      if (!free(x, z, r, 1, band.habitat)) continue;
      T.clear(); build(T, rng, band.height);
      B.put(T, x, z, { ry: rng() * TAU, s }); placed.push([x,z,r]); made++;
    }
    counts.push(made);
  }
  B.landscapeCounts = counts; // Counts only; do not retain per-plant state after baking the chunks.
}

function* scatterProps(B) {
  const rng = B.rng, placed = [], H = B.heightAt;
  const P_CELL = 4, P_MASK = 63, _pHead = new Int32Array(4096).fill(-1), _pNext = [];
  let _pSynced = 0, _maxPRad = 3.5;
  const keepOZ = B.keepOZ !== undefined ? B.keepOZ : -BH + 5.65;
  // Foundation extends 6 units back; only the short front wall wings extend beyond it in X (buildKeep).
  const inKeep = (x, z, r) => {
    const dx = x - B.kx, dz = z - keepOZ;
    return (Math.abs(dx) < 5.7+r && dz > -6.3-r && dz < 1.15+r) ||
      (dx > -10.5-r && dx < 7.7+r && dz > -1.8-r && dz < .1+r);
  };
  const free = (x, z, r, roadMin = .6, habitat) => {
    if (B.playSdfAt(x, z) > (habitat === 'ridge' ? 8 : -.6 - r)) return false;
    const sea = B.seaSdfAt(x, z), stream = B.dStrAt(x, z);
    if (habitat === 'bank') {
      // Only shallow shore or the sides of the channel, never deep water or the river centreline.
      if (sea < -.35 || stream < 1.25 || Math.min(sea, stream) > 2.6) return false;
    } else if (sea < .85 + r || stream < 1.5 + r) return false;
    if (B.dRoadAt(x, z) < ROAD_HALF + roadMin + r) return false;
    for (const p of B.pads) if (dist2(x, z, p.x, p.z) < (2.15 + r) * (2.15 + r)) return false;
    if (inKeep(x, z, r)) return false;
    for (let gi = 1; gi < B.gates.length; gi++) { const g = B.gates[gi]; if (Math.abs(x - g.x) < 4.5 + r && Math.abs(z - (g.z - 1.6)) < 3.4 + r) return false; }
    for (const cv of B.caves) if (cv.kind !== 'fog' && Math.hypot(x - cv.x, z - cv.z) < 4.6 + r) return false;
    for (const q of B.ponds) if (dist2(x, z, q.x, q.z) < (q.r * 1.25 + .9 + r) * (q.r * 1.25 + .9 + r)) return false;
    while (_pSynced < placed.length) {
      const idx = _pSynced++, q = placed[idx];
      if (q[2] > _maxPRad) _maxPRad = q[2];
      const b = (Math.floor(q[0] / P_CELL) & P_MASK) | ((Math.floor(q[1] / P_CELL) & P_MASK) << 6);
      _pNext[idx] = _pHead[b]; _pHead[b] = idx;
    }
    const reach = r + _maxPRad, cx0 = Math.floor((x - reach) / P_CELL), cx1 = Math.floor((x + reach) / P_CELL), cz0 = Math.floor((z - reach) / P_CELL), cz1 = Math.floor((z + reach) / P_CELL);
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = (cz & P_MASK) << 6;
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let idx = _pHead[(cx & P_MASK) | row]; idx >= 0; idx = _pNext[idx]) {
          const q = placed[idx]; if (dist2(x, z, q[0], q[1]) < (q[2] + r) * (q[2] + r)) return false;
        }
      }
    }
    return true;
  };
  const waterD = (x, z) => { let d = Math.min(B.dStrAt(x, z), B.seaSdfAt(x, z)); for (const q of B.ponds) d = Math.min(d, Math.hypot(x - q.x, z - q.z) - q.r); return d; };
  const slope = (x, z) => Math.abs(H(x + .5, z) - H(x - .5, z)) + Math.abs(H(x, z + .5) - H(x, z - .5));
  const find = (r, o = {}) => {
    for (let t = 0; t < 90; t++) {
      const x = rng.range(-BH + 1, BH - 1), z = rng.range(-BH + 1, BH - 1);
      if (!free(x, z, r, o.roadMin)) continue;
      if (!o.steep && slope(x, z) > (o.maxSlope || .32)) continue;
      const dr = B.dRoadAt(x, z); if (o.near && dr > o.near) continue; if (o.far && dr < o.far) continue;
      if (o.water && waterD(x, z) > o.water) continue;
      return [x, z];
    }
    return null;
  };
  const _T = new Soup();
  const drop = (build, r, o = {}) => { const p = o.at || find(r, o); if (!p) return null; _T.clear(); build(_T); B.put(_T, p[0], p[1], { ry: o.ry === undefined ? rng() * TAU : o.ry, s: o.s, r: o.r, dy: o.dy, ao: o.ao }); placed.push([p[0], p[1], r]); return p; };
  const beside = (smin, smax, d, r) => {
    for (let t = 0; t < 40; t++) {
      const i = clamp(Math.round(rng.range(smin, smax) / PATH_STEP), 2, B.n - 3), side = rng.sign();
      const x = B.px[i] - B.tz[i] * side * (ROAD_HALF + d), z = B.pz[i] + B.tx[i] * side * (ROAD_HALF + d);
      if (free(x, z, r, d - r - .05) && slope(x, z) < .4) return [x, z, Math.atan2(B.tz[i], B.tx[i]), side];
    }
    return null;
  };
  const bio = B.bio;
  const areaMul = B.custom && B.custom.foliageMul ? B.custom.foliageMul : (BH / 18) * (BH / 18);
  const at = (x, z, build, r, T0) => { if (B.playSdfAt(x, z) > -.5 || B.seaSdfAt(x, z) < .4) return; const T = T0 || _T.clear(); if (!T0) build(T); B.put(T, x, z, { ry: rng() * TAU }); if (r) placed.push([x, z, r]); };
  const putGraveyard = (gx, gz, ry0) => {
    const ry = ry0 === undefined ? rng() * TAU : ry0, cs = Math.cos(ry), sn = Math.sin(ry);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { if (rng() < .2) continue; const lx = (c - 1.5) * 1.15 + rng.range(-.15, .15), lz = (r - 1) * 1.5 + rng.range(-.15, .15); _T.clear(); PROP.grave(_T, rng); B.put(_T, gx + lx * cs + lz * sn, gz - lx * sn + lz * cs, { ry: ry + rng.range(-.2, .2) }); }
    for (const [lx, lz, a, len] of [[0, -2.5, 0, 4.6], [-2.8, -.2, HPI, 4.2], [2.8, .5, HPI, 3]]) { _T.clear(); PROP.fence(_T, rng, len); B.put(_T, gx + lx * cs + lz * sn, gz - lx * sn + lz * cs, { ry: ry + a }); }
    _T.clear(); PROP.tree(_T, rng, 3.6); B.put(_T, gx + 2.3 * cs - 2.0 * sn, gz - 2.3 * sn - 2.0 * cs, {});
    placed.push([gx, gz, 3.2]);
  };
  function* placeBuildings(props) {
    for (const it of props) {
      yield '建筑';
      const x = it.x, z = it.z, ry = it.ry || 0, s = it.s;
      if (it.kind === 'graveyard') { putGraveyard(x, z, ry); continue; }
      _T.clear();
      let rad = it.r || 1.2;
      if (it.kind === 'obelisk') { PROP.obelisk(_T, rng); rad = 1.6; B.env.push({ x, y: H(x, z) + 2.4, z, c: 0x7fd8ff, I: 18, d: 8.5, flick: 1 }); }
      else if (it.kind === 'house') { PROP.house(_T, rng, !!it.tall); rad = it.tall ? 2.1 : 1.85; B.env.push({ x, y: H(x, z) + 1.4, z, c: 0xffa448, I: 12, d: 7 }); }
      else if (it.kind === 'watchtower') { PROP.watchtower(_T, rng); rad = 1.4; }
      else if (it.kind === 'towerRuin') { PROP.towerRuin(_T, rng); rad = 2.8; }
      else if (it.kind === 'well') { PROP.well(_T, rng); rad = 1.3; }
      else if (it.kind === 'statue') { PROP.statue(_T, rng); rad = 1.2; }
      else if (it.kind === 'ribcage') { PROP.ribcage(_T, rng); rad = 2.2; }
      else if (it.kind === 'cart') { PROP.cart(_T, rng, !!it.broken); rad = 1.2; }
      else if (it.kind === 'fence') { PROP.fence(_T, rng, it.len || 3.8); rad = (it.len || 3.8) * .45; }
      else if (it.kind === 'palisade') { PROP.palisade(_T, rng, it.len || 3.6); rad = (it.len || 3.6) * .45; }
      else if (it.kind === 'wallRun') { PROP.wallRun(_T, rng, it.len || 5.2, it.h || 2.6); rad = (it.len || 5.2) * .48; }
      else if (it.kind === 'banner') { PROP.banner(_T, rng, it.blue ? COL.clothB : COL.clothR); rad = .4; }
      else if (it.kind === 'signpost') { PROP.signpost(_T, rng); rad = .4; }
      else if (it.kind === 'cairn') { PROP.cairn(_T, rng); rad = .6; }
      else if (PROP[it.kind]) {
        const build = PROP[it.kind]; build(_T, rng);
        if (build.placementRadius != null) rad = it.r ?? build.placementRadius * Math.abs(s ?? 1);
      }
      if (_T.verts) {
        const def = PROP[it.kind], atLake = def?.placementSurface === 'lake' && B.hasSea && B.seaSdfAt(x, z) < 0;
        B.put(_T, x, z, { ry, s, y: atLake ? B.seaLevel : undefined });
        // Keep the broad planting exclusion; pathing can use the more precise ground footprint.
        const p = [x, z, rad];
        if (def?.walkSolids && s !== 0) p.push({ solids: def.walkSolids, c: Math.cos(ry), s: Math.sin(ry), scale: s ?? 1 });
        placed.push(p);
      }
    }
  }
  if (B.custom?.props) yield* placeBuildings(B.custom.props);
  else {
    yield '遗迹'; drop(T => PROP.towerRuin(T, rng), 2.9, { far: 3.6 });
    drop(T => PROP.well(T, rng), 1.3, { near: 5.5, far: 2.6 });
    drop(T => PROP.statue(T, rng), 1.2, { near: 6, far: 2.4 });
    yield '遗迹'; drop(T => PROP.ribcage(T, rng), 2.4, { far: 2.8 });
    for (let k = 0; k < 3; k++) { yield '残墙'; const len = rng.range(4, 7); drop(T => PROP.wallRun(T, rng, len, rng.range(1.8, 3.2)), len * .5, { far: 1.6 }); }
    yield '墓园'; { const g = find(3.2, { far: 3.4 }); if (g) putGraveyard(g[0], g[1]); }
    yield '路障'; for (let k = 0; k < 2; k++) { const p = beside(10, B.L - 8, 1.25, 1.1); if (p) drop(T => PROP.cart(T, rng, k === 1), 1.1, { at: p, ry: -p[2] + rng.range(-.3, .3), r: k === 1 ? [0, -p[2] + .4, .22] : undefined }); }
    for (let k = 0; k < 4; k++) { const p = beside(8, B.L - 6, .75, .3); if (p) { const len = rng.range(2.6, 4.2); drop(T => PROP.palisade(T, rng, len), 1.0, { at: p, ry: -p[2] }); } }
    yield '围栏'; for (let k = 0; k < 4; k++) { const p = beside(8, B.L - 6, 1.0, .4); if (p) { const len = rng.range(2.5, 4.5); drop(T => PROP.fence(T, rng, len), 1.2, { at: p, ry: -p[2] + rng.range(-.15, .15) }); } }
    for (let k = 0; k < 4; k++) { const p = beside(8, B.L - 5, .8, .25); if (p) drop(T => PROP.banner(T, rng, k & 1 ? COL.clothR : COL.clothB), .3, { at: p, ry: -p[2] + HPI * p[3] }); }
    { const p = beside(B.L * .3, B.L * .7, .8, .3); if (p) drop(T => PROP.signpost(T, rng), .3, { at: p, ry: -p[2] }); }
    { const p = beside(12, B.L * .6, 1.3, .6); if (p) drop(T => PROP.gibbet(T, rng), .6, { at: p, ry: -p[2] + HPI }); }
  }
  if (B.custom?.landscapeBands) yield* plantLandscapeBands(B, free, placed, _T);
  if (!B.custom || B.custom.autoFoliage !== false) {
    for (const pad of B.pads) {
      if (rng() < .35) continue;
      const a = rng() * TAU, x = pad.x + Math.cos(a) * 2.25, z = pad.z + Math.sin(a) * 2.25;
      if (B.dRoadAt(x, z) < ROAD_HALF + .7 || B.dStrAt(x, z) < 1.8) continue;
      _T.clear(); PROP.barrel(_T, 0, 0, 0, 1, rng); if (rng() < .6) PROP.barrel(_T, .5, 0, .15, .9, rng); if (rng() < .7) PROP.crate(_T, -.1, 0, .55, .5, rng, rng()); if (rng() < .4) PROP.crate(_T, -.12, .5, .55, .38, rng, rng());
      B.put(_T, x, z, { ry: rng() * TAU }); placed.push([x, z, .8]);
    }
    for (const cv of B.caves) {
      if (cv.kind === 'fog') continue;
      const cs = Math.cos(cv.ry || 0), sn = Math.sin(cv.ry || 0);
      for (let k = 0; k < 5; k++) {
        const fwd = rng.range(1.8, 6.5), lat = rng.sign() * rng.range(1.9, 4.8);
        const x = cv.x + cs * fwd + sn * lat, z = cv.z - sn * fwd + cs * lat;
        if (free(x, z, .4, .2)) drop(T => PROP.bones(T, rng, rng.int(4, 7)), .5, { at: [x, z], ao: null });
      }
    }
    for (let k = 0, cnt = Math.round(5 * areaMul); k < cnt; k++) drop(T => PROP.bones(T, rng, rng.int(3, 5)), .45, { ao: null });
    for (let k = 0, cnt = Math.round(3 * areaMul); k < cnt; k++) drop(T => PROP.cairn(T, rng), .5, {});
    if (BIOME_DRESS[bio.key]) {
      const steps = BIOME_DRESS[bio.key]({ B, rng, drop, find, beside, free, at, H, placed, slope });
      if (steps && typeof steps.next === 'function') yield* steps;
    }
    const trees = [];
    for (const [kind, cnt0, h0, h1] of bio.trees) {
      const cnt = Math.round(cnt0 * areaMul);
      for (let k = 0; k < cnt; k++) { yield '林木'; const h = rng.range(h0, h1), p = drop(T => PROP[kind](T, rng, h), kind === 'tree' || kind === 'charred' ? .55 : .8, { far: 1.0, water: kind === 'palm' && k < 6 ? 5.5 : 0 }); if (p && kind === 'tree') trees.push([p, h]); }
    }
    yield {op:'蛛网、树桩与碎石'};
    const nWebs = Math.round(bio.webs * areaMul);
    for (let k = 0; k < nWebs && k < trees.length; k++) {
      const [p, h] = trees[k], y = H(p[0], p[1]), a = rng() * TAU; _T.clear();
      PROP.web(_T, [0, h * .42, 0], [Math.cos(a) * .9, h * .55, Math.sin(a) * .9], [Math.cos(a) * .7, h * .18, Math.sin(a) * .7]);
      B.put(_T, p[0], p[1], { y, ao: null });
    }
    for (let k = 0, cnt = Math.round(bio.stumps * areaMul); k < cnt; k++) { if (!(k & 7)) yield '树桩'; drop(T => PROP.stump(T, rng), .4, {}); }
    for (let k = 0, cnt = Math.round(bio.rocks * areaMul); k < cnt; k++) { if (!(k & 7)) yield '碎石'; const r = rng() < .2 ? rng.range(.6, 1.25) : rng.range(.16, .5); drop(T => T.rock(r, 0, r * .28, 0, mixC(COL.stoneD, COL.stone, rng())), r * .8, { steep: true, roadMin: .25, ao: [0, r * .6, .6] }); }
    for (let k = 0, cnt = Math.round(bio.tufts * areaMul); k < cnt; k++) {
      if (!(k & 15)) yield '植被';
      const x = rng.range(-BH + .8, BH - .8), z = rng.range(-BH + .8, BH - .8);
      if (B.playSdfAt(x, z) > -.4 || B.dRoadAt(x, z) < ROAD_HALF + .35 || waterD(x, z) < 1.1 || slope(x, z) > .5) continue;
      if (inKeep(x, z, 0)) continue;
      _T.clear(); PROP.tuft(_T, rng); B.put(_T, x, z, { ao: null, s: rng.range(.8, 1.5) });
    }
    for (let k = 0, cnt = Math.round(60 * Math.sqrt(areaMul)); k < cnt; k++) {
      if (!(k & 15)) yield '路边碎石';
      const rd = B.roadSegs[rng.int(0, B.roadSegs.length - 1)];
      if (rd.n < 30) continue;
      const i = rng.int(14, rd.n - 12), side = rng.sign(), d = ROAD_HALF + rng.range(.1, .45), x = rd.px[i] - rd.tz[i] * side * d, z = rd.pz[i] + rd.tx[i] * side * d;
      if (B.dStrAt(x, z) < 2.4 || B.seaSdfAt(x, z) < 1.2 || B.dRoadAt(x, z) < ROAD_HALF + .05) continue;
      const r = rng.range(.08, .17); _T.clear(); _T.rock(r, 0, r * .3, 0, mixC(COL.roadD, COL.stone, rng())); B.put(_T, x, z, { ao: null });
    }
  }

  // Reuse placement footprints for the hero; decorative grass and shore foam do not block movement.
  B.propFootprints = placed;

  // ── 海岸浅滩芦苇与礁石点缀（当关卡配有 seas 大水域时自动沿着浅岸布置） ──
  yield {op:'浅滩与外围植被'};
  if (B.hasSea) {
    const wbh = B.wbh || BH;
    for (let k = 0, n = Math.round(52 * Math.sqrt(areaMul)); k < n; k++) {
      if (!(k & 15)) yield '浅滩';
      const x = rng.range(-wbh + 4, wbh - 4), z = rng.range(-wbh + 4, wbh - 4);
      if (B.playSdfAt(x, z) > 12 || B.dRoadAt(x, z) < ROAD_HALF + 1.2) continue;
      const sd = B.seaSdfAt(x, z);
      if (sd > -.15 && sd < 1.6) {
        _T.clear();
        if (rng() < .58 && PROP.reeds) PROP.reeds(_T, rng);
        else { const rr2 = rng.range(.22, .75); _T.rock(rr2, 0, rr2 * .22, 0, mixC(COL.stoneD, COL.stone, rng()), { sq: .65 }); }
        B.put(_T, x, z, { ry: rng() * TAU, ao: null });
      }
    }
  }

  // ── 不可游玩外围区（Outskirts）：雾中叙事远景地标 + 稀疏低模剪影林木与山石（不投射阴影） ──
  {
    const outCfg = (B.custom && B.custom.outskirts) || {}, wbh = B.wbh || BH, fogLim = (B.fogEnd || 15) - .5;
    // Consume the host RNG normally, even for silhouettes replaced by the district.
    const putBackdrop = (T,x,z,o) => {
      if (!B.district || polySdf(x,z,B.district.boundary)>0) B.putOutskirt(T,x,z,o);
    };
    if (outCfg.landmarks) {
      for (const it of outCfg.landmarks) {
        yield '外围地标';
        _T.clear();
        if (it.kind === 'house') PROP.house(_T, rng, !!it.tall);
        else if (it.kind === 'watchtower') PROP.watchtower(_T, rng);
        else if (it.kind === 'towerRuin') PROP.towerRuin(_T, rng);
        else if (it.kind === 'obelisk') PROP.obelisk(_T, rng);
        else if (it.kind === 'wallRun') PROP.wallRun(_T, rng, it.len || 6, it.h || 2.8);
        else if (PROP[it.kind]) PROP[it.kind](_T, rng);
        if (_T.verts) putBackdrop(_T, it.x, it.z, { ry: it.ry || 0, s: it.s });
      }
    }
    const dens = outCfg.density === undefined ? 1.0 : outCfg.density;
    if (dens > 0 && bio.trees && bio.trees.length) {
      const nOutTrees = Math.round(48 * Math.sqrt(areaMul) * dens);
      for (let t = 0, made = 0; t < nOutTrees * 5 && made < nOutTrees; t++) {
        if (!(t & 3)) yield '外围林木';
        const x = rng.range(-wbh + 3, wbh - 3), z = rng.range(-wbh + 3, wbh - 3);
        const ps = B.playSdfAt(x, z);
        if (ps < 1.4 || ps > fogLim) continue;
        if (B.seaSdfAt(x, z) < 1.6 || B.dRoadAt(x, z) < ROAD_HALF + 2.4 || B.dStrAt(x, z) < 2.2) continue;
        const tk = bio.trees[rng.int(0, bio.trees.length - 1)];
        const h = rng.range(tk[2], tk[3]) * rng.range(1.05, 1.32);
        _T.clear(); PROP[tk[0]](_T, rng, h);
        putBackdrop(_T, x, z, { ry: rng() * TAU, ao: null });
        made++;
      }
      const nOutRocks = Math.round(22 * Math.sqrt(areaMul) * dens);
      for (let t = 0, made = 0; t < nOutRocks * 4 && made < nOutRocks; t++) {
        if (!(t & 15)) yield '外围山石';
        const x = rng.range(-wbh + 3, wbh - 3), z = rng.range(-wbh + 3, wbh - 3);
        const ps = B.playSdfAt(x, z);
        if (ps < 1.6 || ps > fogLim || B.seaSdfAt(x, z) < .8 || B.dRoadAt(x, z) < ROAD_HALF + 2.0) continue;
        const rr2 = rng.range(.7, 2.1);
        _T.clear(); _T.rock(rr2, 0, rr2 * .25, 0, mixC(COL.stoneD, COL.stone, rng()), { d: 0, sq: .7 });
        putBackdrop(_T, x, z, { ry: rng() * TAU, ao: null });
        made++;
      }
    }
  }
  if (B.district) yield* placeBuildings(B.district.props);
}

registerBoardBuilders({ scenery: scatterProps });
