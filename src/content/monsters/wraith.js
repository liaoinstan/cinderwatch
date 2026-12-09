registerMonster({
  id: 'wraith', name: 'Wraith',
  i18n: { zh: { name: '幽灵', tip: '进入虚化状态时，免疫物理伤害，法术伤害减半。' }, en: { name: 'Wraith', tip: 'Immune to physical damage and takes half magic damage while faded.' } },
  roster: [9, 1, 3, .7, 5, 1.4],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 21,
  stats: { maxHp:58, attackPower:0, moveSpeed:1.3 },
  rad: .28, mass: 1, bounty: 11, lives: 1, hitH: .8, top: 1.5, atkT: 1,
  eye: [.8, 2.4, 3.6], eyePos: [.045, 1.04, .17, .055], scale: 1, noBlock: true, death: 'ghost',
  traits: [TRAIT.ghostPhase(1.7, 3.0, 'ghost-phase')],
  initKit() {
    if (KIT.wraith) return;
    KIT.wraith = {
      body: new PartBatch(S => {
        const c = [.2, .25, .32], cd = [.12, .15, .2];
        S.add(gCyl(8, .32, true), { s: [.36, .96, .36], p: [0, .5, 0], c, l: L_CLOTH, dbl: true, emis: .012, deform: v => { if (v.y < 0) { const j = .75 + .55 * vnoise(Math.atan2(v.z, v.x) * 2.3 + 1, 2, 9); v.x *= j; v.z = v.z * j - .12; v.y += (j - 1) * .3; } }, cf: v => .55 + .45 * sat(v.y / .48 + .5) });
        S.ico(.22, 0, .9, -.02, cd, { sc: [1.3, .45, .95], d: 1, l: L_CLOTH });
        S.add(gDome(8, 4), { s: [.19, .2, .2], p: [0, 1.06, -.03], c: cd, l: L_CLOTH }); S.box(.3, .22, .1, 0, .98, -.14, cd, { l: L_CLOTH });
        S.sph(.115, 0, 1.03, .05, COL.bone, { sc: [1, 1.05, 1], l: L_BONE, w: 7, h: 5, smooth: false, emis: .03 }); S.box(.11, .06, .08, 0, .93, .1, COL.boneD, { l: L_BONE });
        for (const s of [-1, 1]) S.box(.045, .045, .03, s * .045, 1.04, .15, COL.black, { jit: 0 });
      }, 30, { rad: .3 }),
      arm: new PartBatch(S => { const c = [.16, .2, .27]; S.seg([0, 0, 0], [0, -.1, .3], .075, .05, c, { l: L_CLOTH, n: 5 }); for (let k = -1; k <= 1; k++) S.seg([k * .025, -.1, .3], [k * .05, -.16, .42], .012, .006, COL.bone, { n: 3, l: L_BONE }); }, 60, { rad: .08, shadow: false }),
    };
  },
  model(e) {
    const K = KIT.wraith, s = e.scale || 1, fl = e.flash || 0, t = SH.uTime.value + (e.lseed || 0);
    const M0 = xf(_M[0], null, e.x, e.y + (.22 + Math.sin(t * 2.1) * .07) * s, e.z, .16 * e.mv - (e.flinch || 0) * .4, e.yaw, Math.sin(t * 1.3) * .06, s, s, s);
    K.body.put(M0, fl, e.tint);
    for (const sd of [-1, 1]) K.arm.put(xf(_M[sd > 0 ? 1 : 2], M0, sd * .22, .84, .04, -.25 + Math.sin(t * 1.7 + sd) * .22, sd * -.25, 0), fl, e.tint);
    return M0;
  },
});
