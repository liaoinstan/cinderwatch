registerBiome({
  key: 'forest', name: 'Verdant Wilds',
  i18n: { zh: '幽林边陲', en: 'Verdant Wilds' },
  col: { stone: 0x6c756d, stoneD: 0x424b44, stoneL: 0x95a096, earth: 0x4c4030, earthD: 0x2e261d, grass: 0x3b6236, grassD: 0x264424, moss: 0x4c7838, road: 0x7c7566, roadD: 0x565045, mud: 0x362c22, bark: 0x36271d, tuftA: 0x467436, tuftB: 0x789c48, leaf: 0x244e28, leafL: 0x467838 },
  strata: [0x6d7468, 0x3a423a, 0x584c3c, 0x7b8578, 0x4c4032, 0x455246, 0x8d9688, 0x38342c],
  hemi: [0x5e9684, 0x1b2419, 1.16], moon: [0xb8dcf4, 1.48], fill: [0x3d7c64, .32], moonPos: [15, 44, -34],
  clear: [.003, .0065, .008], mistAmb: [.04, .095, .085], mist: [-.25, .48, .72, .1], sky: [.014, .038, .042], lift: [.009, .018, .022], sat: .96, expo: .98, sprAmb: [.05, .085, .075],
  cover: [.55, .72, .85, .45], coverCol: [.11, .21, .08], coverP: [.88, .35, .3, 0],
  wat: [0, 1.1, 1.1, 0], watA: [.01, .036, .034], watB: [.22, .38, .36], fall: [0, 1, .95, 0], fallA: [.018, .045, .042], fallB: [.22, .34, .34], spray: 'water',
  relief: [1.55, .45, .95, 0], puddleSpacing: 36, ponds: 2, sway: .95, wind: .85,
  wx: { n: [.06, .08], velA: [.08, .03, .06], swayA: [1.4, .5], sizeA: [.045, .08], colA: [1.4, 2.0, .55, 0], alA: [.95, 1.4, 0], yA: [.3, 3.8], velB: [.42, -.28, .22], swayB: [.75, .85], sizeB: [.035, .065], colB: [.55, .82, .45, 1], alB: [.55, 0, .15], yB: [-1, 10], amb: [.1, .2, .16] },
  mobs: { wolf: 1.8, spider: 1.8, ghoul: 1.4, drummer: 1.3, brood: 1.4 }, early: { wolf: 2, spider: 2, drummer: 5 }, boss: ['ogre', 'giant'], tints: { wisp: [.65, 1.45, .75] }, wispHex: 0x88ffb0,
  trees: [['pine', 14, 3.0, 5.6], ['tree', 11, 2.8, 4.8], ['willow', 4, 3.0, 4.4]], stumps: 8, rocks: 56, tufts: 360, webs: 3,
  *dress(X) {
    const { B, rng, drop } = X, sc = (BH / 18) * (BH / 18);
    for (let k = 0, n = Math.round(28 * sc); k < n; k++) { if (!(k % 8)) yield '林地装饰';
      const u = rng.int(2, B.SP.length - 2), a = B.SP[u - 1], b = B.SP[u + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, off = rng.sign() * rng.range(.95, 1.85), x = B.SP[u][0] - dz / l * off, z = B.SP[u][1] + dx / l * off;
      if (Math.abs(x) > BH - .8 || Math.abs(z) > BH - .8 || B.dRoadAt(x, z) < ROAD_HALF + .9) continue;
      X.at(x, z, T => PROP.reeds(T, rng), 0);
    }
    for (const q of B.ponds) {
      for (let k = 0; k < 8; k++) { const a = rng() * TAU, d = q.r * rng.range(.78, 1.2); X.at(q.x + Math.cos(a) * d, q.z + Math.sin(a) * d, T => PROP.reeds(T, rng), 0); }
      for (let k = 0; k < 4; k++) { const a = rng() * TAU, d = q.r * rng.range(0, .55), T = new Soup(); PROP.lily(T, rng); B.put(T, q.x + Math.cos(a) * d, q.z + Math.sin(a) * d, { y: q.y + .012, ao: null }); }
    }
    const sh = [];
    for (let k = 0, n = Math.round(14 * sc); k < n; k++) { if (!(k & 3)) yield '林地装饰'; const p = drop(T => PROP.shroom(T, rng), .35, { ao: null }); if (p) sh.push(p); }
    for (let k = 0; k < Math.min(2, sh.length); k++) B.env.push({ x: sh[k][0], y: X.H(sh[k][0], sh[k][1]) + .7, z: sh[k][1], c: 0x62f0a8, I: 5, d: 6.5 });
    for (let k = 0, n = Math.round(6 * sc); k < n; k++) { if (!(k & 1)) yield '林地装饰'; drop(T => PROP.log(T, rng), .9, { far: 1.2 }); }
  },
});
