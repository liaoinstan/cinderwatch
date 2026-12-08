// ============================================================================
// content/props/10-town.js — 城镇建筑、界碑、防线设施与主城/石桥/山洞施工模型
// ============================================================================

const _segq = new THREE.Quaternion(), _segd = new THREE.Vector3(), _upv = new THREE.Vector3(0, 1, 0);
Soup.prototype.seg = function (a, b, r0, r1, c, o = {}) {
  _segd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _segd.length(); if (len < 1e-5) return this; _segd.multiplyScalar(1 / len);
  _segq.setFromUnitVectors(_upv, _segd);
  o.q = _segq; o.s = [r0, len, r0]; o.p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; o.c = c;
  return this.add(gCyl(o.n || 6, Math.round(clamp(r1 / r0, 0, 2.5) * 10) / 10), o);
};

function clothPanel(S, o) {
  const nx = o.nx || 4, ny = o.ny || 6, rng = o.rng, sway = o.sway === undefined ? .8 : o.sway;
  const yAt = j => o.yTop - o.len * j / ny, sw = j => Math.pow(j / ny, 1.3) * sway;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (j >= ny - 2 && rng() < (o.rag === undefined ? .4 : o.rag)) continue;
    if (j === ny - 1 && (i & 1)) continue;
    const xa = lerp(o.x0, o.x1, i / nx), xb = lerp(o.x0, o.x1, (i + 1) / nx);
    const emblem = o.col2 && i >= 1 && i < nx - 1 && j >= 1 && j <= 2;
    const c = mulC(emblem ? o.col2 : o.col, .78 + .3 * rng());
    const q = [[xa, yAt(j), sw(j)], [xb, yAt(j), sw(j)], [xb, yAt(j + 1), sw(j + 1)], [xa, yAt(j + 1), sw(j + 1)]];
    for (const [order, nz] of [[[0, 3, 2, 0, 2, 1], 1], [[0, 1, 2, 0, 2, 3], -1]]) for (const k of order) S.v(q[k][0], q[k][1], o.z, 0, 0, nz, c[0], c[1], c[2], q[k][0] * .5, q[k][1] * .5, L_CLOTH, .95, q[k][2], 0);
  }
}

registerProps({
  barrel(S, x, y, z, s = 1, rng) {
    const c = mulC(COL.wood, .8 + .3 * rng());
    S.cyl(.2 * s, .27 * s, x, y + .135 * s, z, c, { n: 8, l: L_WOOD, rt: 1.16 });
    S.cyl(.232 * s, .27 * s, x, y + .405 * s, z, c, { n: 8, l: L_WOOD, rt: .86 });
    for (const h of [.06, .27, .48]) S.cyl((h === .27 ? .242 : .215) * s, .035 * s, x, y + h * s, z, COL.iron, { n: 8, l: L_METAL, rough: .6 });
  },
  crate(S, x, y, z, s, rng, ry = 0) {
    const c = mulC(COL.woodL, .75 + .3 * rng()), o = () => ({ l: L_WOOD, r: [0, ry, 0] });
    S.box(s, s, s, x, y + s / 2, z, c, o());
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) S.box(s * .12, s * 1.04, s * .12, x + (dx * Math.cos(ry) + dz * Math.sin(ry)) * s * .47, y + s / 2, z + (-dx * Math.sin(ry) + dz * Math.cos(ry)) * s * .47, COL.woodD, o());
    S.box(s * 1.04, s * .1, s * 1.04, x, y + s * .97, z, COL.woodD, o());
  },
  banner(S, rng, col, h = 2.8) {
    S.seg([0, 0, 0], [0, h, 0], .055, .04, COL.woodD, { l: L_WOOD }); S.seg([-.08, h - .2, 0], [.82, h - .2, 0], .03, .03, COL.woodD, { l: L_WOOD, n: 5 });
    S.cone(.07, .2, 0, h + .1, 0, COL.iron, { n: 4, l: L_METAL });
    clothPanel(S, { x0: .04, x1: .78, yTop: h - .23, len: 1.45, z: 0, col, col2: mulC(COL.gold, .6), rng });
  },
  fence(S, rng, len) {
    const nP = Math.max(2, Math.round(len) + 1);
    for (let k = 0; k < nP; k++) {
      const x = -len / 2 + k * len / (nP - 1), lean = rng.range(-.14, .14), hh = rng.range(.72, .95);
      S.box(.1, hh, .1, x, hh / 2, 0, mulC(COL.wood, .7 + .3 * rng()), { l: L_WOOD, r: [lean, 0, rng.range(-.12, .12)] });
      if (k < nP - 1) for (const y of [.36, .68]) { if (rng() < .22) continue; const drop = rng() < .15 ? -.3 : 0; S.seg([x, y, 0], [x + len / (nP - 1), y + drop + rng.range(-.04, .04), 0], .035, .035, mulC(COL.woodL, .7 + .3 * rng()), { l: L_WOOD, n: 4 }); }
    }
  },
  palisade(S, rng, len) {
    for (let x = -len / 2; x < len / 2; x += .27) {
      if (rng() < .1) continue;
      const hh = rng.range(1.25, 1.75), lean = [rng.range(-.1, .1), 0, rng.range(-.12, .12)], c = mulC(COL.wood, .65 + .35 * rng()), T = new Soup();
      T.cyl(.12, hh, 0, hh / 2, 0, c, { n: 6, l: L_WOOD }); T.cone(.12, .3, 0, hh + .15, 0, mulC(c, 1.15), { n: 6, l: L_WOOD });
      S.merge(T, { p: [x, -.1, rng.range(-.04, .04)], r: lean, ao: [0, .5, .6] });
    }
    S.box(len, .09, .07, 0, .95, .13, COL.woodD, { l: L_WOOD });
  },
  well(S, rng) {
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; S.box(.44, .56, .26, Math.cos(a) * .68, .28, Math.sin(a) * .68, mixC(COL.stoneD, COL.stoneL, rng()), { l: L_MASON, r: [0, -a + HPI, 0] }); }
    S.cyl(.6, .06, 0, .3, 0, COL.black, { n: 10, jit: 0 });
    for (const s of [-1, 1]) S.box(.1, 1.7, .1, s * .72, .85, 0, COL.woodD, { l: L_WOOD });
    S.seg([-.8, 1.45, 0], [.8, 1.45, 0], .05, .05, COL.wood, { l: L_WOOD });
    for (const s of [-1, 1]) S.box(1.75, .05, .62, 0, 1.86, s * .26, COL.slate, { l: L_SLATE, r: [s * .62, 0, 0] });
    S.seg([.15, 1.45, 0], [.15, .75, 0], .012, .012, COL.rope, { n: 3 }); S.cyl(.12, .2, .15, .68, 0, COL.wood, { n: 7, l: L_WOOD, rt: 1.2 });
  },
  signpost(S, rng) {
    S.box(.1, 1.7, .1, 0, .85, 0, COL.woodD, { l: L_WOOD, r: [0, 0, .06] });
    S.box(.8, .2, .05, .28, 1.45, .06, COL.woodL, { l: L_WOOD, r: [0, .2, -.08] }); S.box(.7, .18, .05, -.22, 1.15, .06, COL.wood, { l: L_WOOD, r: [0, -.25, .1] });
  },
  statue(S, rng) {
    const c = COL.stone, m = () => ({ l: L_ROCK });
    S.box(1.1, .6, 1.1, 0, .3, 0, COL.stoneD, { l: L_MASON }); S.box(.9, .15, .9, 0, .67, 0, COL.stoneL, { l: L_MASON });
    for (const s of [-1, 1]) S.box(.2, .75, .22, s * .16, 1.1, 0, c, m());
    S.box(.62, .7, .34, 0, 1.8, 0, c, m()); S.box(.2, .7, .2, -.42, 1.75, .05, c, { l: L_ROCK, r: [.2, 0, .15] });
    S.box(.2, .35, .2, .42, 1.95, 0, c, m()); S.box(.1, 1.3, .08, -.5, 1.25, .2, COL.stoneL, m());
    S.rock(.2, .7, .1, .5, c); S.rock(.16, .5, .08, .75, c);
  },
  obelisk(S, rng) {
    const st = COL.stone, sdk = COL.stoneD, sl = COL.stoneL, rune = [0.55, 0.95, 1.15];
    S.box(1.85, .28, 1.85, 0, .14, 0, sdk, { l: L_MASON });
    S.box(1.38, .32, 1.38, 0, .42, 0, st, { l: L_MASON });
    S.box(1.05, .18, 1.05, 0, .66, 0, sl, { l: L_MASON });
    for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      S.box(.24, .52, .24, ax * .78, .26, az * .78, sl, { l: L_MASON });
      S.cone(.13, .18, ax * .78, .61, az * .78, sdk, { n: 4, l: L_ROCK, r: [0, PI / 4, 0] });
    }
    S.cyl(.52, 2.85, 0, 2.15, 0, st, { n: 4, rt: .66, l: L_MASON, r: [0, PI / 4, 0] });
    S.cone(.35, .68, 0, 3.91, 0, sl, { n: 4, l: L_ROCK, r: [0, PI / 4, 0] });
    for (let k = 0; k < 4; k++) {
      const a = k * HPI, cs = Math.cos(a), sn = Math.sin(a);
      for (let r = 0; r < 4; r++) {
        const yy = 1.15 + r * .55, d = lerp(.36, .26, r / 3);
        S.box(.09, .32, .04, sn * d, yy, cs * d, rune, { emis: .55, jit: 0, r: [0, a, 0] });
      }
    }
  },
  house(S, rng, tall = false) {
    const w = tall ? 2.65 : 2.25, d = tall ? 2.05 : 1.8, h = tall ? 2.0 : 1.52;
    const wall = mixC(COL.stoneL, C(0x9a8c76), .55), wd = COL.woodD, win = [1.05, .72, .28];
    S.box(w + .18, .36, d + .18, 0, .18, 0, COL.stoneD, { l: L_MASON });
    S.box(w, h, d, 0, .36 + h / 2, 0, wall, { l: L_MASON, rough: .94 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box(.12, h + .04, .12, sx * w * .5, .36 + h / 2, sz * d * .5, wd, { l: L_WOOD });
    for (const sz of [-1, 1]) S.box(w + .06, .1, .1, 0, .36 + h * .52, sz * d * .5, wd, { l: L_WOOD });
    for (const sx of [-1, 1]) S.box(.1, .1, d + .06, sx * w * .5, .36 + h * .52, 0, wd, { l: L_WOOD });
    const ry0 = .36 + h, rh = d * .56, span = Math.hypot(d * .56, rh) + .22, ang = Math.atan2(rh, d * .52);
    for (const sz of [-1, 1]) S.box(w + .34, .1, span, 0, ry0 + rh * .46, sz * d * .27, COL.slate, { l: tall ? L_SLATE : L_THATCH, r: [sz * ang, 0, 0] });
    for (let k = 0; k < 4; k++) {
      const f = (k + .5) / 4, gw = w * (1 - f * .04), gd = d * (1 - f);
      S.box(gw, rh / 4 + .03, gd, 0, ry0 + f * rh * .88, 0, mulC(wall, .9), { l: L_WOOD });
    }
    S.box(w + .4, .12, .14, 0, ry0 + rh * .96, 0, wd, { l: L_WOOD });
    S.box(.46, h + rh + .55, .46, -w * .32, .36 + (h + rh + .4) / 2, -d * .28, COL.stone, { l: L_MASON });
    S.box(.56, .12, .56, -w * .32, .36 + h + rh + .48, -d * .28, COL.stoneL, { l: L_MASON });
    S.box(.48, .88, .08, 0, .8, d * .5 + .02, wd, { l: L_WOOD });
    for (const wx of tall ? [-.76, .76] : [.64]) {
      S.box(.42, .46, .07, wx, .36 + h * .58, d * .5 + .01, wd, { l: L_WOOD });
      S.box(.32, .36, .08, wx, .36 + h * .58, d * .5 + .015, win, { emis: .55, jit: 0 });
    }
    S.box(.32, .36, .08, w * .5 + .015, .36 + h * .58, 0, win, { emis: .48, jit: 0, r: [0, HPI, 0] });
    PROP.barrel(S, -w * .36, 0, d * .5 + .32, .85, rng);
  },
  watchtower(S, rng) {
    const wd = COL.woodD, w = COL.wood, H = 2.6, W = .72;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.seg([a * .66, 0, b * .66], [a * W, H, b * W], .09, .08, wd, { l: L_WOOD });
    for (let k = 0; k < 4; k++) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]], [a, b] = q[k], [c, d] = q[(k + 1) % 4];
      S.seg([a * .68, 1.3, b * .68], [c * .68, 1.3, d * .68], .05, .05, w, { l: L_WOOD, n: 4 });
      S.seg([a * .66, .2, b * .66], [c * W, H - .1, d * W], .04, .04, w, { l: L_WOOD, n: 4 });
    }
    S.box(W * 2 + .24, .12, W * 2 + .24, 0, H + .06, 0, w, { l: L_WOOD });
    for (const s of [-1, 1]) {
      S.box(W * 2 + .2, .46, .07, 0, H + .35, s * W, wd, { l: L_WOOD });
      S.box(.07, .46, W * 2 + .2, s * W, H + .35, 0, wd, { l: L_WOOD });
    }
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.seg([a * W, H + .1, b * W], [a * W, H + 1.45, b * W], .06, .055, wd, { l: L_WOOD });
    S.cone(W * 1.65, .85, 0, H + 1.85, 0, COL.slate, { n: 4, l: L_THATCH, r: [0, PI / 4, 0] });
  },
});

function buildBridge(B) {
  const rng = B.rng;
  B.bridges = [];
  const makeOne = (rd, br) => {
    const i = br.i, x = rd.px[i], z = rd.pz[i], ang = Math.atan2(rd.tz[i], rd.tx[i]), T = new Soup();
    const y0 = rd.py[i], bed = br.wlc - .5 - y0, spring = br.wlc + .08 - y0, wHalf = ROAD_HALF + .34, A = 1.3;
    const yd = u => rd.py[clamp(Math.round(i + u / PATH_STEP), 0, rd.n - 1)] - y0;
    const crown = yd(0) - .34;
    const yArch = u => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - (u / A) * (u / A)));
    const mc = () => mixC(COL.stoneD, COL.stoneL, rng());
    for (let k = -5; k < 5; k++) {
      const u = (k + .5) * .62, top = yd(u);
      T.box(.63, .26, wHalf * 2 - .1, u, top - .16, 0, COL.stoneD, { l: L_MASON });
      for (const side of [-1, 1]) {
        const zz = side * wHalf;
        T.box(.63, .52, .3, u, top + .22, zz, mc(), { l: L_MASON });
        if (k % 2 === 0) T.box(.3, .14, .36, u, top + .55, zz, mc(), { l: L_MASON });
        const bot = Math.abs(u) < A ? yArch(u) : bed - .3;
        if (top - .05 - bot > .04) T.box(.63, top - .05 - bot, .3, u, (top - .05 + bot) / 2, zz, mc(), { l: L_MASON });
      }
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k <= 8; k++) { const th = PI * k / 8, u = Math.cos(th) * A; T.box(.42, .22, .38, u, spring + (crown - spring) * Math.sin(th) - .05, side * wHalf, COL.stoneL, { l: L_MASON, r: [0, 0, th - HPI] }); }
      for (const u of [-3.25, 3.25]) { const t = yd(u); T.box(.5, 1.25, .5, u, t + .3, side * wHalf, mc(), { l: L_MASON }); T.box(.62, .13, .62, u, t + .98, side * wHalf, COL.stoneL, { l: L_MASON }); T.cone(.2, .25, u, t + 1.15, side * wHalf, COL.stoneD, { n: 4, l: L_ROCK }); }
    }
    if (B.bio.key === 'frost') for (const side of [-1, 1]) for (let u = -1.15; u <= 1.16; u += .21) { const h = rng.range(.12, .55); T.cone(.04 + .03 * rng(), h, u, yArch(u) - h / 2 - .04, side * (wHalf + .03), COL.ice, { n: 5, r: [PI, 0, 0], rough: .14, emis: .012 }); }
    B.put(T, x, z, { y: y0, ry: -ang, ao: null });
    B.bridges.push({ x, z, y: y0 });
  };
  for (const rd of B.roadSegs) for (const br of rd.bridges) makeOne(rd, br);
  B.bridge = B.bridges[0] || { x: B.px[B.ci0], z: B.pz[B.ci0], y: B.py[B.ci0] };
}

function* buildPads(B) {
  const bright = B.bio.key === 'frost' || B.bio.key === 'dunes', top = bright ? C(0x5a6070) : C(0x8e929e), rim = bright ? C(0x363a46) : C(0x565a66), brass = mulC(COL.brass, bright ? 1.7 : 1.25);
  let pi = 0;
  for (const p of B.pads) {
    if (!(pi++ & 3)) yield '塔位';
    const T = new Soup(), rng = B.rng;
    T.cyl(1.36, .34, 0, .12, 0, mulC(rim, .8), { n: 8, l: L_MASON, r: [0, PI / 8, 0] });
    T.cyl(1.2, .05, 0, .3, 0, top, { n: 8, l: L_MASON, r: [0, PI / 8, 0], emis: .03 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; T.box(.46, .2, .28, Math.cos(a) * 1.34, .1 + rng() * .06, Math.sin(a) * 1.34, mixC(rim, top, rng() * .5), { l: L_ROCK, r: [rng.range(-.1, .1), -a + HPI, 0], emis: .026 }); }
    for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * TAU; T.box(.62, .03, .09, Math.cos(a) * .8, .333, Math.sin(a) * .8, brass, { l: L_METAL, rough: .4, emis: .07, jit: 0, r: [0, -a + HPI, 0] }); }
    for (const r of [0, HPI]) T.box(.5, .03, .09, 0, .333, 0, brass, { l: L_METAL, rough: .4, emis: .07, jit: 0, r: [0, r, 0] });
    B.put(T, p.x, p.z, { y: p.y0, ry: rng() * TAU, ao: [0, .3, .7] });
  }
}

function buildKeep(B) {
  if (B.custom?.gateBuilding === false) {
    B.gateWalk = [];
    B.gates = B.rawGates.map(g=>({...g}));
    B.gate = B.gates[0];
    B.beacon = {x:B.gate.x,y:B.gate.y+1,z:B.gate.z,unlit:true};
    return;
  }
  const rng = B.rng, kx = B.kx, ky = B.keepY, oz = B.keepOZ !== undefined ? B.keepOZ : -BH + 5.65;
  const TG = new Soup(), TT = new Soup();
  const st = COL.stone, sdk = COL.stoneD, sl = COL.stoneL;
  const mc = () => mixC(sdk, sl, rng() * .8 + .1);
  const mas = (S, w, h, d, x, y, z, c, o = {}) => S.box(w, h, d, x, y, z, c || mc(), Object.assign({ l: L_MASON }, o));
  // Gate-local ground collision and step heights, in the same space as the meshes.
  const nav = (x, y, z, ry) => ({ x, y, z, c: Math.cos(ry), s: Math.sin(ry), solids: [], floors: [], round: [] });
  const rect = (w, d, x, z) => [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  const solid = (g, w, d, x, z) => g.solids.push(rect(w, d, x, z));
  const stoneFloor = (g, S, w, h, d, x, y, z, c) => {
    mas(S, w, h, d, x, y, z, c);
    g.floors.push([...rect(w, d, x, z), y + h / 2]);
  };
  const keep = nav(kx, ky, oz, 0);
  B.gateWalk = [keep];
  stoneFloor(keep, TG, 10.6, .5, 6.0, 0, -.2, -2.9, sdk);
  for (let k = 0; k < 9; k++) stoneFloor(keep, TG, 1.1, .16, .55, -4.4 + k * 1.1, .1, .25, mc());
  const tower = (x, z, w, h, broken) => {
    solid(keep, w + .34, w + .34, x, z);
    mas(TG, w + .34, .6, w + .34, x, .3, z, sdk); mas(TG, w, h, w, x, h / 2, z, st, { jit: .03 });
    for (let c = 0; c < 4; c++) mas(TG, w + .04, .22, w + .04, x, .9 + c * (h - 1.2) / 3.2, z, mc());
    mas(TG, w + .36, .3, w + .36, x, h + .12, z, sl);
    for (const [dx, dz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) { if (broken && rng() < .55) continue; mas(TG, .42, broken ? rng.range(.2, .5) : .48, .42, x + dx * (w / 2 - .05), h + .5, z + dz * (w / 2 - .05)); }
    TG.box(.14, .8, .1, x, h * .62, z + w / 2 + .01, COL.black, { jit: 0 }); TG.box(.1, .8, .14, x + w / 2 + .01, h * .5, z, COL.black, { jit: 0 });
    if (broken) for (let k = 0; k < 3; k++) TG.rock(rng.range(.22, .4), x + rng.range(-1.2, 1.4), .15, z + rng.range(.9, 1.6), mc());
  };
  tower(2.3, -.75, 1.95, 3.9, true);
  mas(TG, 2.7, 1.25, 1.3, 0, 3.2, -.75, st);
  for (let k = 0; k <= 8; k++) { const th = PI * k / 8; mas(TG, .4, .3, 1.4, Math.cos(th) * 1.12, 1.5 + Math.sin(th) * 1.12, -.75, sl, { r: [0, 0, th - HPI] }); }
  for (const s of [-1, 1]) {
    mas(TG, .5, .9, 1.3, s * 1.12, 2.3, -.75, st); mas(TG, .3, 1.5, 1.34, s * 1.2, .75, -.75, sl);
    solid(keep, .3, 1.34, s * 1.2, -.75);
  }
  // Open arch: retain its dark ceiling and lift the portcullis clear of the passage.
  TG.box(2.2, .2, 1.2, 0, 2.75, -.8, COL.black, { jit: 0 });
  for (const bx of [-.8, -.4, 0, .4, .8]) { TG.box(.07, .95, .07, bx, 2.70, -.3, COL.iron, { l: L_METAL }); TG.cone(.06, .16, bx, 2.15, -.3, COL.iron, { n: 4, l: L_METAL, r: [PI, 0, 0] }); }
  for (const by of [2.50, 2.95]) TG.box(2.0, .07, .07, 0, by, -.3, COL.iron, { l: L_METAL });
  for (const bx of [-1.02, -.34, .34, 1.02]) mas(TG, .42, .44, .42, bx, 4.05, -.3);
  mas(TG, 2.9, .2, 1.5, 0, 3.9, -.75, sl);
  const run = (x0, dir, hs) => hs.forEach((h, k) => {
    const x = x0 + dir * (k + .5) * 1.35;
    solid(keep, 1.35, .95, x, -.95); mas(TG, 1.35, h, .95, x, h / 2, -.95, k & 1 ? st : mc());
    if (h > 2.4) { mas(TG, 1.45, .2, 1.1, x, h + .1, -.95, sl); for (const dx of [-.4, .4]) mas(TG, .4, .42, .3, x + dx, h + .4, -.55); }
    else for (let j = 0; j < 3; j++) if (rng() < .7) mas(TG, rng.range(.3, .55), rng.range(.2, .6), .9, x + rng.range(-.4, .4), h + .15, -.95);
    if (h < 1.6) for (let j = 0; j < 3; j++) TG.rock(rng.range(.2, .42), x + rng.range(-.7, .7), .12, rng.range(-.2, .9) - .5, mc());
  });
  run(-3.3, -1, [3.1, 3.1, 2.3, 1.3, .6]); run(3.3, 1, [3.0, 2.0, 1.1]);
  for (let k = 0; k < 5; k++) { const h = [3.4, 2.4, 3.6, 1.6, 2.8][k], x = -4.7 + k * 1.3; mas(TG, 1.3, h, .7, x, h / 2, -5.3); if (h > 3) TG.box(.36, 1.0, .74, x, h * .62, -5.3, COL.black, { jit: 0 }); }
  mas(TG, .7, 2.6, 3.4, -5.0, 1.3, -3.4); mas(TG, .7, 1.2, 1.0, -5.0, .6, -1.5);
  solid(keep, 6.5, .7, -2.1, -5.3); solid(keep, .7, 4.3, -5.0, -2.95);
  solid(keep, 1.65, 1.95, -3.5, -2.65);
  for (let k = 0; k < 4; k++) TG.seg([-4.6, 2.5 - k * .12, -4.9 + k * .7], [-1.6 + rng() * .8, 1.2 + rng(), -4.6 + k * .7], .08, .07, COL.woodD, { l: L_WOOD, n: 4 });
  PROP.barrel(TG, -3.6, .05, -2.2, 1.1, rng); PROP.barrel(TG, -3.1, .05, -2.6, 1, rng); PROP.crate(TG, -3.9, .05, -3.2, .55, rng, .4);
  clothPanel(TG, { x0: 1.85, x1: 2.75, yTop: 3.2, len: 1.6, z: .25, col: COL.clothR, col2: mulC(COL.gold, .6), rng, sway: .5, rag: .7 });
  for (const s of [-1, 1]) { TG.seg([s * 1.32, 1.9, -.08], [s * 1.32, 2.1, .32], .035, .03, COL.iron, { l: L_METAL, n: 4 }); TG.cyl(.09, .14, s * 1.32, 2.14, .34, COL.iron, { n: 6, l: L_METAL, rt: 1.4 }); B.fires.push({ x: kx + s * 1.32, y: ky + 2.3, z: oz + .34, size: .42, type: 'sconce', effect: 'sconce-fire' }); }
  TG.cyl(1.5, 2.4, 2.4, 1.2, -4.2, sdk, { n: 8, l: L_MASON, rt: .92 });
  for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * TAU, h = rng.range(.2, 1.3); if (rng() < .3) continue; mas(TG, .9, h, .4, 2.4 + Math.cos(a) * 1.2, 2.4 + h / 2, -4.2 + Math.sin(a) * 1.2, null, { r: [0, -a + HPI, 0] }); }
  const bx = -2.6, bz = -.95, bh = 7.3;
  keep.round.push([bx, bz, 1.9], [2.4, -4.2, 1.5]);
  TT.cyl(1.9, 1.3, bx, .65, bz, sdk, { n: 8, l: L_MASON, rt: .84 });
  TT.cyl(1.52, bh, bx, bh / 2, bz, st, { n: 8, l: L_MASON, rt: .9, jit: .03 });
  for (let c = 0; c < 6; c++) TT.cyl(1.54 - c * .027, .2, bx, 1.7 + c * 1.0, bz, mc(), { n: 8, l: L_MASON });
  TT.cyl(1.42, .55, bx, bh - .15, bz, sl, { n: 8, l: L_MASON, rt: 1.26 });
  TT.cyl(1.82, .22, bx, bh + .22, bz, st, { n: 8, l: L_MASON });
  for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * TAU; if (k === 1) continue; mas(TT, .6, .5, .32, bx + Math.cos(a) * 1.6, bh + .58, bz + Math.sin(a) * 1.6, null, { r: [0, -a + HPI, 0] }); }
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + .4; TT.box(.12, .9, .12, bx + Math.cos(a) * 1.45, bh * (.4 + (k & 1) * .22), bz + Math.sin(a) * 1.45, COL.black, { jit: 0, r: [0, -a, 0] }); }
  for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + .2; TT.seg([bx + Math.cos(a) * 1.4, bh - .55, bz + Math.sin(a) * 1.4], [bx + Math.cos(a) * 2.2, bh - .4, bz + Math.sin(a) * 2.2], .07, .06, COL.woodD, { l: L_WOOD, n: 4 }); }
  TT.cyl(.6, .55, bx, bh + .6, bz, sdk, { n: 8, l: L_MASON });
  TT.cyl(.72, .4, bx, bh + 1.06, bz, COL.iron, { n: 8, l: L_METAL, rt: 1.4, rough: .7 });
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + .5; TT.seg([bx + Math.cos(a) * .72, bh + .35, bz + Math.sin(a) * .72], [bx + Math.cos(a) * .96, bh + 1.22, bz + Math.sin(a) * .96], .04, .04, COL.iron, { l: L_METAL, n: 4 }); }
  TT.cyl(.9, .1, bx, bh + 1.24, bz, COL.ember, { n: 8, emis: .5, jit: 0 });
  for (let k = 0; k < 4; k++) { const a = k * 1.3; TT.seg([bx + Math.cos(a) * .7, bh + 1.28, bz + Math.sin(a) * .7], [bx - Math.cos(a) * .6, bh + 1.48, bz - Math.sin(a) * .6], .1, .09, mulC(COL.bark, .7), { l: L_WOOD, n: 5, emis: .05 }); }
  clothPanel(TT, { x0: bx - .45, x1: bx + .45, yTop: 5.2, len: 2.3, z: bz + 1.5, col: COL.clothR, col2: mulC(COL.gold, .6), rng, sway: .45 });
  B.structs.push({ soup: new Soup().merge(TG, { p: [kx, ky, oz], ao: [0, .9, .7] }), cx: kx, cy: ky, cz: oz - 2.5, kind: 'keep' });
  B.structs.push({ soup: new Soup().merge(TT, { p: [kx, ky, oz], ao: [0, 1.4, .65] }), cx: kx + bx, cy: ky, cz: oz + bz, kind: 'beaconTower' });
  B.beacon = { effect: 'beacon-fire', x: kx + bx, y: ky + bh + 1.45, z: oz + bz };
  const mainGate = { id: B.rawGates[0].id, x: kx, y: ky, z: oz + .95, keep: true };
  B.gates = [mainGate];
  B.gate = mainGate;

  for (let gi = 1; gi < B.rawGates.length; gi++) {
    const g = B.rawGates[gi], gx = g.x, gy = g.y, gz = g.z, goz = gz - .95, gry = g.ry || 0;
    const SG = new Soup();
    const sub = nav(gx, gy, goz, gry); B.gateWalk.push(sub);
    stoneFloor(sub, SG, 7.2, .45, 4.2, 0, -.18, -1.8, sdk);
    for (const s of [-1, 1]) {
      solid(sub, 2.0, 2.0, s * 2.15, -.75); solid(sub, 1.5, .85, s * 3.8, -.95);
      mas(SG, 2.0, .55, 2.0, s * 2.15, .28, -.75, sdk);
      mas(SG, 1.72, 3.5, 1.72, s * 2.15, 1.8, -.75, st, { jit: .03 });
      mas(SG, 2.05, .26, 2.05, s * 2.15, 3.65, -.75, sl);
      for (const [dx, dz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        mas(SG, .38, .44, .38, s * 2.15 + dx * .8, 4.0, -.75 + dz * .8);
      }
      SG.box(.14, .75, .1, s * 2.15, 2.2, .12, COL.black, { jit: 0 });
      mas(SG, 1.5, 2.1, .85, s * 3.8, 1.05, -.95, mc());
    }
    mas(SG, 2.6, 1.15, 1.25, 0, 3.05, -.75, st);
    mas(SG, 2.8, .2, 1.45, 0, 3.72, -.75, sl);
    for (const bx2 of [-.85, -.28, .28, .85]) mas(SG, .38, .4, .38, bx2, 3.98, -.28);
    for (let k = 0; k <= 8; k++) { const th = PI * k / 8; mas(SG, .38, .28, 1.35, Math.cos(th) * 1.08, 1.45 + Math.sin(th) * 1.08, -.75, sl, { r: [0, 0, th - HPI] }); }
    SG.box(2.1, .16, 1.2, 0, 2.68, -.8, COL.black, { jit: 0 });
    for (const bx2 of [-.75, -.38, 0, .38, .75]) { SG.box(.065, .9, .065, bx2, 2.6, -.3, COL.iron, { l: L_METAL }); SG.cone(.055, .15, bx2, 2.07, -.3, COL.iron, { n: 4, l: L_METAL, r: [PI, 0, 0] }); }
    SG.box(1.9, .065, .065, 0, 2.45, -.3, COL.iron, { l: L_METAL });
    clothPanel(SG, { x0: -2.55, x1: -1.75, yTop: 3.1, len: 1.5, z: .18, col: COL.clothB, col2: mulC(COL.gold, .7), rng, sway: .5 });
    clothPanel(SG, { x0: 1.75, x1: 2.55, yTop: 3.1, len: 1.5, z: .18, col: COL.clothR, col2: mulC(COL.gold, .7), rng, sway: .5 });
    const cs = Math.cos(gry), sn = Math.sin(gry);
    for (const s of [-1, 1]) {
      SG.seg([s * 1.28, 1.85, -.08], [s * 1.28, 2.05, .32], .035, .03, COL.iron, { l: L_METAL, n: 4 });
      SG.cyl(.11, .16, s * 1.28, 2.1, .34, COL.iron, { n: 6, l: L_METAL, rt: 1.4 });
      const lx = s * 1.28, lz = .34;
      B.fires.push({ x: gx + lx * cs + lz * sn, y: gy + 2.26, z: goz - lx * sn + lz * cs, size: .45, type: 'sconce', effect: 'sconce-fire' });
    }
    B.structs.push({ soup: new Soup().merge(SG, { p: [gx, gy, goz], ry: gry, ao: [0, .9, .7] }), cx: gx, cy: gy, cz: goz - 1.5, kind: 'subGate' });
    B.gates.push({ id: g.id, x: gx, y: gy, z: gz, keep: false });
  }
}

function buildCave(B) {
  const rng = B.rng;
  B.caves = [];
  for (const cv of B.rawCaves) {
    const ry = cv.ry || 0, cs = Math.cos(ry), sn = Math.sin(ry);
    const rd = B.routes.find(r => r.caveId === cv.id) || B.routes[0];
    if (cv.kind === 'fog') {
      // 迷雾古道入口：不建实体山洞，怪物从外围浓雾深处沿路走入可游玩区；仅在交界处立两尊沧桑古道界石柱
      let visIdx = 0;
      for (let i = 0; i < rd.n; i++) {
        if (B.playSdfAt(rd.px[i], rd.pz[i]) <= 1.6) { visIdx = i; break; }
      }
      const bi = clamp(visIdx, 4, rd.n - 4), bx = rd.px[bi], bz = rd.pz[bi], by = rd.py[bi];
      const nx = -rd.tz[bi], nz = rd.tx[bi];
      for (const side of [-1, 1]) {
        const px = bx + nx * side * (ROAD_HALF + 1.05), pz = bz + nz * side * (ROAD_HALF + 1.05);
        const P = new Soup();
        P.box(.56, .24, .56, 0, .12, 0, COL.stoneD, { l: L_MASON });
        P.box(.42, 1.35 + rng() * .35, .42, 0, .8, 0, mixC(COL.stone, COL.stoneD, .35), { l: L_MASON, jit: .04 });
        P.cone(.28, .28, 0, 1.62, 0, COL.stoneL, { n: 4, l: L_ROCK, r: [0, PI / 4, 0] });
        B.put(P, px, pz, { y: B.heightAt(px, pz) - .05, ry: rng() * .5, ao: [0, .5, .6] });
      }
      B.caves.push({ id: cv.id, kind: 'fog', x: rd.px[0], y: rd.py[0], z: rd.pz[0], ry, s: .4, visS: Math.max(1.5, (visIdx - 2) * PATH_STEP) });
      continue;
    }
    const T = new Soup(), D = new Soup();
    let best = 1e9, i0 = 0;
    const mx = cv.x + cs * .5, mz = cv.z - sn * .5;
    for (let i = 0; i < Math.min(rd.n, 80); i++) { const d = dist2(rd.px[i], rd.pz[i], mx, mz); if (d < best) { best = d; i0 = i; } }
    const y0 = rd.py[i0], ox = cv.x, oz = cv.z;
    const rk = (r, x, y, z, o = {}) => T.rock(r, x, y, z, mixC(COL.stoneD, COL.stone, rng() * .7), o);
    for (const s of [-1, 1]) { rk(1.3, .1, .65, s * 2.45); rk(1.1, .2, 1.9, s * 2.3); rk(.95, .2, 2.95, s * 1.95); rk(.62, 1.0, .3, s * 2.15); rk(.45, 1.5, .2, s * 1.95); }
    rk(1.35, .15, 3.65, 0, { sq: .55 }); rk(1.05, .25, 3.55, -1.05, { sq: .6 }); rk(1.05, .25, 3.55, 1.05, { sq: .6 });
    for (let k = 0; k < 4; k++) rk(2.3, -1.2 - k * .85, 4.3 + k * .3, rng.range(-.6, .6), { sq: .58 });
    if (cv.crag) {
      for (const s of [-1, 1]) { rk(2.1, -1.6, 1.4, s * 3.1, { sq: .65 }); rk(1.7, -2.8, 2.2, s * 2.2, { sq: .6 }); }
      rk(2.6, -3.2, 2.0, 0, { sq: .65 });
    }
    for (const zz of [-1.25, -.75, -.2, .35, .9, 1.3]) T.cone(.15 + rng() * .06, .45 + rng() * .5, .3 + rng() * .2, 2.85, zz, mulC(COL.stoneL, .9), { n: 5, l: L_ROCK, r: [PI, 0, 0] });
    if (B.bio.key === 'frost') for (let zz = -1.4; zz <= 1.41; zz += .2) { const h = rng.range(.2, .75); T.cone(.045 + .03 * rng(), h, .62 + rng() * .1, 2.9 - h / 2, zz, COL.ice, { n: 5, r: [PI, 0, 0], rough: .14, emis: .012 }); }
    T.box(3.8, .2, 3.7, -1.9, 3.05, 0, COL.black, { jit: 0 }); T.box(.2, 3.4, 3.7, -3.45, 1.5, 0, COL.black, { jit: 0 });
    for (const s of [-1, 1]) T.box(3.8, 3.2, .2, -1.9, 1.5, s * 1.82, mulC(COL.stoneD, .25), { l: L_ROCK, jit: 0 });
    for (const s of [-1, 1]) { T.seg([1.7, 0, s * 2.5], [1.78, 1.6, s * 2.55], .055, .035, COL.woodD, { l: L_WOOD }); PROP.skull(T, 1.78, 1.72, s * 2.55, .17, s * .5 + 1.2); }
    const Bn = new Soup(); PROP.bones(Bn, rng, 6); T.merge(Bn, { p: [2.2, .02, 2.2], ao: null }); const Bn2 = new Soup(); PROP.bones(Bn2, rng, 5); T.merge(Bn2, { p: [2.6, .02, -2.3], ao: null });
    for (const xx of [-.35, -.95, -1.55, -2.2, -2.85]) D.quad([xx, 0, 1.8], [xx, 0, -1.8], [xx, 3.0, -1.8], [xx, 3.0, 1.8], WHITE, L_PLAIN, 1);
    B.structs.push({ soup: new Soup().merge(T, { p: [ox, y0, oz], ry, ao: null }), cx: ox - cs * 1.2, cy: y0, cz: oz + sn * 1.2, kind: 'cave', extras: [{ soup: new Soup().merge(D, { p: [ox, y0, oz], ry, ao: null }), mat: MAT.dark, order: 2 }] });
    const sCave = Math.max(.6, (i0 - 4) * PATH_STEP);
    B.caves.push({ id: cv.id, kind: 'cave', x: ox, y: y0, z: oz, ry, s: sCave, visS: sCave + 1.7 });
  }
  B.cave = B.caves[0];
}

registerBoardBuilders({ bridge: buildBridge, pads: buildPads, keep: buildKeep, cave: buildCave });
