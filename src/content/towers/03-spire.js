// ============================================================================
// content/towers/03-spire.js — 风暴尖塔（独立可插拔防御塔模块：数值 + 图标 + 1~3级建模 + 链式闪电）
// ============================================================================

registerTower({
  id: 'spire',
  name: 'Storm spire',
  short: 'Spire',
  i18n: {
    zh: { name: '风暴尖塔', short: '尖塔', desc: ['释放减速链式闪电。', '可攻击空中与地面目标。'] },
    en: { name: 'Storm spire', short: 'Spire', desc: ['Chain lightning that slows.', 'Can hit flyers.'] },
  },
  cost: [110, 120, 180],
  range: [5.5, 6.0, 6.5],
  dmg: [17, 25, 35],
  jumps: [3, 4, 6],
  rate: [2.3, 2.1, 1.9],
  slow: [.36, .42, .48],
  slowT: [1.3, 1.5, 1.7],
  air: true,
  ground: true,
  light: [16, 20, 26],
  spot: false,
  aiWeight: .2,
  iconGrid: [
    '.....C.......',
    '....CCc......',
    '....CCc....C.',
    '.....c....CC.',
    '.........CC..',
    '....sSk.CCCC.',
    '....sSk...Cc.',
    '....sCk..Cc..',
    '....sSk..c...',
    '...ssSkk.....',
    '...sSSSk.....',
    '..ssSSSkk....',
    '..sssskkk....',
  ],

  blueprint(lvl, piece, mounts) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const H = [2.7, 3.4, 4.1][lvl], bas = COL.basalt, basL = COL.basaltL, cu = C(0x8a5a3a);
    piece('plinth', 0, S => { S.box(1.55, .22, 1.55, 0, .11, 0, basL, { l: L_ROCK }); S.box(1.18, .2, 1.18, 0, .32, 0, bas, { l: L_ROCK }); if (lvl >= 1) for (const [a, b] of corners) S.cone(.16, .5, a * .62, .5, b * .62, basL, { n: 4, l: L_ROCK }); });
    piece('shaft', 1, S => {
      S.cyl(.62, H - .42, 0, .42 + (H - .42) / 2, 0, bas, { n: 4, l: L_ROCK, rt: .52, r: [0, PI / 4, 0], jit: .03 });
      for (let k = 0; k < 4; k++) { const a = k * HPI, n = 3 + lvl; for (let j = 0; j < n; j++) { const u = (j + .7) / (n + .6), y = .42 + u * (H - .42), rr2 = lerp(.62, .32, u) * .7072 + .012; S.box(.07, .2, .02, Math.sin(a) * rr2, y, Math.cos(a) * rr2, COL.crystal, { emis: .5, jit: 0, r: [-.12, a, 0], ro: 'YXZ' }); } }
    });
    if (lvl >= 1) piece('bands', 2, S => { for (const u of lvl === 2 ? [.3, .58, .82] : [.4, .75]) S.cyl(lerp(.62, .32, u) + .03, .09, 0, .42 + u * (H - .42), 0, cu, { n: 4, l: L_METAL, r: [0, PI / 4, 0], rough: .45 }); });
    piece('claws', 3, S => { for (let k = 0; k < 4; k++) { const a = k * HPI + PI / 4, cs = Math.cos(a), sn = Math.sin(a); S.seg([cs * .22, H - .12, sn * .22], [cs * .46, H + .26, sn * .46], .06, .045, basL, { l: L_ROCK, n: 4 }); S.seg([cs * .46, H + .26, sn * .46], [cs * .26, H + .74, sn * .26], .045, .012, lvl ? cu : basL, { l: lvl ? L_METAL : L_ROCK, n: 4 }); } S.cyl(.34, .12, 0, H - .02, 0, basL, { n: 4, l: L_ROCK, r: [0, PI / 4, 0] }); });
    mounts.crystal = [0, H + .42, 0]; mounts.crystalS = [.2, .24, .29][lvl]; mounts.shards = [0, 2, 4][lvl]; mounts.rings = lvl === 2; mounts.top = H + 1.2; mounts.flame = null; mounts.lightAt = [0, H + .45, 0];
  },

  onFinish(tw, mt) {
    const mk = (sx, sy) => { const S = new Soup(); S.add(gOct(), { s: [sx, sy, sx], c: [1, 1, 1], jit: 0, cf: v => .55 + .45 * smooth(-sy, sy, v.y) + (v.x > 0 ? .12 : 0) }); return S.build(); };
    tw.cmat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(.3, .6, 1) });
    tw.crystal = new THREE.Group(); tw.crystal.position.set(mt.crystal[0], mt.crystal[1], mt.crystal[2]);
    const c = new THREE.Mesh(mk(mt.crystalS, mt.crystalS * 1.9), tw.cmat); c.castShadow = true; tw.crystal.add(c); tw.core = c;
    tw.shards = [];
    for (let i = 0; i < mt.shards; i++) { const s = new THREE.Mesh(mk(.07, .16), tw.cmat); tw.crystal.add(s); tw.shards.push(s); }
    if (mt.rings) { const S = new Soup(); for (let k = 0; k < 7; k++) { if (k === 3) continue; const a = k / 7 * TAU; S.box(.5, .16, .2, Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0, COL.basaltL, { l: L_ROCK, r: [0, -a + HPI, 0] }); } tw.ringG = new THREE.Mesh(S.build(), MAT.world); tw.ringG.castShadow = true; tw.ringG.position.y = -1.25; tw.crystal.add(tw.ringG); }
    tw.group.add(tw.crystal);
  },

  onUpdate(tw, dt, d, lvl) {
    const tgt = findTarget(tw.x, tw.z, d.range[lvl], true, true), vis = inView(tw.x, tw.y + 2.0, tw.z, 6.0);
    const was = tw.charge;
    tw.charge = tgt ? Math.min(1, tw.charge + dt / d.rate[lvl]) : Math.max(0, tw.charge - dt * .25);
    if (was < .68 && tw.charge >= .68 && tgt) sfx('charge', tw.x, tw.z, .5);
    const c = tw.charge, pulse = .85 + .15 * Math.sin(G.t * (6 + c * 20));
    tw.spin += dt * (.8 + c * 5);
    tw.em.I = (d.light[lvl] + 70 * c * c) * pulse;
    const cp = tw.w(tw.mounts.crystal, _ap);
    if (vis) {
      tw.core.rotation.y = tw.spin; tw.core.position.y = Math.sin(G.t * 1.6 + tw.idx) * .05;
      tw.shards.forEach((s, i) => { const a = tw.spin * .7 + i * TAU / tw.shards.length; s.position.set(Math.cos(a) * .58, Math.sin(a * 1.3) * .14 - .05, Math.sin(a) * .58); s.rotation.y = -a * 2; });
      if (tw.ringG) tw.ringG.rotation.y = -tw.spin * .25;
      const k = (.9 + 4.5 * c * c) * pulse * tw.appear; tw.cmat.color.setRGB(.28 * k, .62 * k, 1.15 * k);
      FX.add.push(cp.x, cp.y, cp.z, 1.5 + c, 1.5 + c, 0, 0, .25, .55, 1.0, (.1 + .22 * c) * pulse, 2, 0, 0, 0);
      if (c > .5 && rnd() < dt * 14 * c) { const a = rnd() * TAU; fxBolt([cp.x, cp.y, cp.z], [cp.x + Math.cos(a) * .7, cp.y + rr(-.5, .5), cp.z + Math.sin(a) * .7], .1, [.45, .7, 1.4], .035); }
    }
    if (c >= 1 && tgt) {
      tw.charge = 0; let from = [cp.x, cp.y, cp.z], cur = tgt, dmg = d.dmg[lvl]; const hit = [];
      for (let j = 0; j < d.jumps[lvl] && cur; j++) {
        hit.push(cur); const to = [cur.x, cur.y + cur.hitH, cur.z];
        fxBolt(from, to, .26 - j * .015, [.5, .78, 1.6], .1 - j * .008);
        fxSparks(to[0], to[1], to[2], 5, 3.5, 1.2, 2, 4, { grav: 3, size: .06 }); fxTimed(2, to[0], to[1], to[2], 1.6, 1.6, .5, .9, 2, .7, .16);
        const cx = cur.x, cz = cur.z; slowMonster(cur, d.slow[lvl], d.slowT[lvl]); hitMonster(cur, dmg, 'bolt', 0, 0, tw);
        dmg *= .86; from = to; let nb = null, nd = 3.0 * 3.0;
        forNearMons(cx, cz, 3.0, m => { if (m.dead || m.hp <= 0 || !m.vis || hit.includes(m)) return; const dd = dist2(cx, cz, m.x, m.z); if (dd < nd) { nd = dd; nb = m; } });
        cur = nb;
      }
      lightFlash(tgt.x, tgt.y + 1.2, tgt.z, 0x9fd0ff, 520, .22, 16); lightFlash(cp.x, cp.y, cp.z, 0x9fd0ff, 300, .18, 12);
      sfx('zap', tw.x, tw.z, 1, lvl / 2); FX.shake = Math.min(1, FX.shake + .08);
    }
  },
});
