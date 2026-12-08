// ============================================================================
// content/towers/02-bombard.js — 重炮塔（独立可插拔防御塔模块：数值 + 图标 + 1~3级建模 + 范围炮击）
// ============================================================================

registerTower({
  id: 'bombard',
  name: 'Bombard',
  short: 'Bombard',
  i18n: {
    zh: { name: '重炮塔', short: '重炮', desc: ['发射范围爆炸炮弹。', '仅限攻击地面目标。'] },
    en: { name: 'Bombard', short: 'Bombard', desc: ['Slow shells that burst.', 'Ground targets only.'] },
  },
  cost: [120, 130, 190],
  range: [7.4, 8.0, 8.6],
  minRange: 2.3,
  levelStats: [{attackPower:36}, {attackPower:60, rangedSpeed:2.9/2.7}, {attackPower:98, rangedSpeed:2.9/2.5}],
  splash: [1.55, 1.8, 2.1],
  shotInterval: 2.9,
  air: false,
  ground: true,
  light: [50, 62, 80],
  aiWeight: .22,
  iconGrid: [
    '.............',
    '...........S.',
    '.........Sso.',
    '.......SSSso.',
    '.E...SSSSsks.',
    '.e.SSSSsssk..',
    '.SSSSssss....',
    'sSSssssww....',
    'sssssooowww..',
    '.sswoWWWowww.',
    '...woWSWowww.',
    '....oWWWo....',
    '.....ooo.....',
  ],

  blueprint(lvl, piece, mounts) {
    const w = COL.wood, st = COL.stone, sdk = COL.stoneD, sl = COL.stoneL, iron = COL.iron, rng = soupRng;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const Rr = [1.0, 1.08, 1.15][lvl], H = [1.1, 1.5, 1.9][lvl];
    piece('plinth', 0, S => { S.cyl(Rr + .22, .26, 0, .13, 0, sdk, { n: 10, l: L_MASON }); if (lvl === 2) S.cyl(Rr + .12, .2, 0, .36, 0, st, { n: 10, l: L_MASON }); });
    piece('drum', 1, S => {
      S.cyl(Rr, H, 0, H / 2, 0, st, { n: 10, l: L_MASON, rt: .93, jit: .03 });
      for (let c = 0; c < 2 + lvl; c++) S.cyl(Rr * (1 - .05 * (.5 + c) / (2 + lvl)) + .012, .16, 0, .35 + c * (H - .5) / (1.5 + lvl), 0, mixC(sdk, sl, rng()), { n: 10, l: L_MASON });
      S.box(.34, .55, .1, 0, .3, Rr * .97, COL.black, { jit: 0 });
    });
    if (lvl >= 1) piece('butt', 2, S => { for (let k = 0; k < 4; k++) { const a = k * HPI + PI / 4; S.box(.36, H * .8, .5, Math.cos(a) * (Rr + .06), H * .36, Math.sin(a) * (Rr + .06), sdk, { l: L_MASON, r: [0, -a + HPI, 0] }); S.box(.4, .12, .56, Math.cos(a) * (Rr + .06), H * .78, Math.sin(a) * (Rr + .06), sl, { l: L_MASON, r: [0, -a + HPI, 0] }); } });
    if (lvl >= 1) piece('bands', 3, S => { for (const y of lvl === 2 ? [H * .45, H * .8] : [H * .65]) S.cyl(Rr * .965 + .02, .07, 0, y, 0, iron, { n: 10, l: L_METAL, rough: .55 }); });
    piece('deck', 4, S => { S.cyl(Rr * .93 + .14, .16, 0, H + .02, 0, sl, { n: 10, l: L_MASON }); S.cyl(Rr * .8, .06, 0, H + .12, 0, w, { n: 10, l: L_WOOD }); });
    piece('rim', 5, S => { for (let k = 0; k < 10; k++) { if (k % 5 === 0) continue; const a = (k + .5) / 10 * TAU + HPI; S.box(.46, .34, .22, Math.cos(a) * Rr * .96, H + .27, Math.sin(a) * Rr * .96, lvl === 2 && (k & 1) ? iron : mixC(sdk, sl, rng()), { l: lvl === 2 && (k & 1) ? L_METAL : L_MASON, r: [0, -a + HPI, 0] }); } });
    piece('ammo', 6, S => { for (const [x, z] of [[-.42, -.5], [-.24, -.52], [-.33, -.36]]) S.sph(.09, x, H + .22, z, mulC(iron, .8), { l: L_METAL, w: 6, h: 4, smooth: false }); S.sph(.09, -.33, H + .36, -.46, mulC(iron, .8), { l: L_METAL, w: 6, h: 4, smooth: false }); PROP.barrel(S, .45, H + .13, -.5, .75, rng); });
    const lx = -Rr * .78, lz = .2, lh = H + 1.25 + lvl * .12;
    piece('lantern', 7, S => {
      for (const sg of lvl === 2 ? [-1, 1] : [1]) {
        const x = lx * sg;
        S.seg([x, H + .1, lz], [x, lh, lz], .04, .035, iron, { l: L_METAL, n: 4 }); S.seg([x, lh, lz], [x, lh, lz + .32], .03, .03, iron, { l: L_METAL, n: 4 });
        S.box(.2, .05, .2, x, lh - .08, lz + .32, iron, { l: L_METAL }); S.box(.16, .2, .16, x, lh - .22, lz + .32, COL.ember, { emis: .8, jit: 0 }); S.box(.2, .04, .2, x, lh - .34, lz + .32, iron, { l: L_METAL });
        for (const [a, b] of corners) S.box(.025, .22, .025, x + a * .09, lh - .22, lz + .32 + b * .09, iron, { l: L_METAL });
      }
    });
    mounts.flame = [lx, lh - .3, lz + .32]; mounts.flameEffect = 'tower-fire'; mounts.flameSize = .26 + lvl * .05; mounts.flame2 = lvl === 2 ? [-lx, lh - .3, lz + .32] : null; mounts.top = H + 1.6;
    mounts.gun = [0, H + .15, .05]; mounts.gunLen = [.95, 1.12, 1.25][lvl]; mounts.gunR = [.15, .18, .215][lvl];
  },

  onFinish(tw, mt, lvl) {
    const L = mt.gunLen, r = mt.gunR, S = new Soup(), br = lvl === 2 ? COL.iron : COL.bronze;
    S.cyl(.42, .12, 0, .06, 0, COL.woodD, { n: 8, l: L_WOOD }); for (const sg of [-1, 1]) { S.box(.09, .34, .62, sg * (r + .07), .26, 0, COL.wood, { l: L_WOOD }); S.cyl(.17, .07, sg * (r + .16), .17, -.12, COL.woodD, { n: 8, r: [0, 0, HPI], l: L_WOOD }); }
    tw.carriage = new THREE.Mesh(S.build(), MAT.world); tw.carriage.castShadow = tw.carriage.receiveShadow = true; tw.carriage.position.set(mt.gun[0], mt.gun[1], mt.gun[2]); tw.group.add(tw.carriage);
    const Bq = new Soup(), o = () => ({ n: 8, l: L_METAL, r: [HPI, 0, 0], rough: .42 });
    Bq.cyl(r, L, 0, 0, L / 2 - .28, br, Object.assign(o(), { rt: .8 })); Bq.cyl(r * 1.16, .12, 0, 0, L - .3, br, o()); Bq.cyl(r * .62, .03, 0, 0, L - .235, COL.black, Object.assign(o(), { jit: 0 }));
    for (const z of [-.2, L * .25, L * .55]) Bq.cyl(r * 1.1 - z * .03, .07, 0, 0, z, mulC(br, .8), o());
    Bq.sph(r * .9, 0, 0, -.3, br, { l: L_METAL, w: 6, h: 4, smooth: false, rough: .42 }); Bq.sph(r * .32, 0, 0, -.3 - r * .9, mulC(br, .8), { l: L_METAL, w: 5, h: 3, smooth: false });
    tw.barrel = new THREE.Mesh(Bq.build(), MAT.world); tw.barrel.castShadow = tw.barrel.receiveShadow = true; tw.barrel.position.set(0, .4, 0); tw.barrel.rotation.x = -.42; tw.carriage.add(tw.barrel);
    tw.gunYaw = tw.yaw;
  },

  onUpdate(tw, dt, d, lvl) {
    const tgt = findTarget(tw.x, tw.z, d.range[lvl], false, true, d.minRange), vis = inView(tw.x, tw.y + 1.5, tw.z, 6.0);
    tw.recoil = Math.max(0, tw.recoil - dt * 1.6);
    let aligned = false;
    if (tgt) {
      const dist = Math.hypot(tgt.x - tw.x, tgt.z - tw.z), T = clamp(dist / 7.2, .75, 1.45), q = aimPoint(tgt, T, _ap2);
      const want = Math.atan2(q.x - tw.x, q.z - tw.z); tw.gunYaw = angDamp(tw.gunYaw, want, 5, dt); aligned = Math.abs(angDiff(tw.gunYaw, want)) < .12;
      if (aligned && tw.cool <= 0) {
        tw.cool = d.shotInterval / tw.stats.rangedSpeed * rr(.95, 1.08); tw.recoil = 1;
        tw.carriage.rotation.y = tw.gunYaw - tw.yaw;
        const k0 = tw.recoil; tw.barrel.position.z = -.3 * k0 * k0; tw.barrel.rotation.x = -.42 - .1 * k0 * k0;
        tw.carriage.updateMatrixWorld(true); const mz = _tv.set(0, 0, tw.mounts.gunLen - .2).applyMatrix4(tw.barrel.matrixWorld);
        const gy = G.B.heightAt(q.x, q.z);
        G.shells.push({ x0: mz.x, y0: mz.y, z0: mz.z, tx: q.x, ty: Math.max(gy, q.y - tgt.hitH) + .05, tz: q.z, t: 0, T, dmg: tw.stats.attackPower, splash: d.splash[lvl], tower: tw, x: mz.x, y: mz.y, z: mz.z, sm: 0, arc: 1.5 + dist * .2 });
        const dx = Math.sin(tw.gunYaw), dz = Math.cos(tw.gunYaw);
        if (vis) {
          lightFlash(mz.x, mz.y + .2, mz.z, 0xffc880, 420, .16, 15);
          fxTimed(5, mz.x + dx * .2, mz.y + .1, mz.z + dz * .2, 1.9, 1.9, 4, 3, 1.6, 1, .1); fxTimed(3, mz.x + dx * .3, mz.y + .12, mz.z + dz * .3, .9, .9, 4, 3.2, 2.2, 1, .2, { grow: .8 });
          for (let i = 0; i < 6; i++) fxSmoke(mz.x + dx * .3, mz.y + .1, mz.z + dz * .3, dx * rr(1, 3.4) + rr(-.5, .5), rr(.3, 1.2), dz * rr(1, 3.4) + rr(-.5, .5), rr(1.2, 2.4), rr(.35, .6), .9, .3, .29, .28, .5, { drag: 2.2, rise: .2 });
          fxSparks(mz.x + dx * .2, mz.y, mz.z + dz * .2, 8, 5, 3, 1.8, .6, { lo: 0, hi: .6 });
          FX.shake = Math.min(1, FX.shake + .12);
        }
        sfx('cannon', tw.x, tw.z, 1, lvl / 2);
      }
    } else if (vis) tw.gunYaw = angDamp(tw.gunYaw, tw.yaw + Math.sin(G.t * .3 + tw.idx) * .7, 1.2, dt);
    if (!vis) return;
    tw.carriage.rotation.y = tw.gunYaw - tw.yaw;
    const k = tw.recoil; tw.barrel.position.z = -.3 * k * k; tw.barrel.rotation.x = -.42 - .1 * k * k;
    if (tw.cool > 0 && tw.cool < 1.2 && rnd() < dt * 5) { tw.carriage.updateMatrixWorld(true); const mz = _tv.set(0, 0, tw.mounts.gunLen - .2).applyMatrix4(tw.barrel.matrixWorld); fxSmoke(mz.x, mz.y, mz.z, rr(-.1, .1), rr(.3, .6), rr(-.1, .1), 1.2, .18, .35, .3, .3, .3, .22, { drag: 1 }); }
  },
});
