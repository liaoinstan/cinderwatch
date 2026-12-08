registerMonster({
  id: 'wolf', name: 'Dire wolf',
  i18n: { zh: { name: '恐狼', tip: '极速突袭，撕咬伤害极高。' }, en: { name: 'Dire wolf', tip: 'Fast, and it bites hard.' } },
  roster: [5.5, 2, 4, .35, 4, 1.6],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 14,
  stats: { maxHp:38, attackPower:12, moveSpeed:2.7 },
  rad: .3, mass: .9, bounty: 7, lives: 1, hitH: .4, top: .85, atkT: .7,
  eye: [3.4, 2.6, .3], eyePos: [.05, .27, .63, .04], scale: 1, death: 'fur', cat: 'swarm', tint: [.8, .8, .9],
  initKit() {
    if (KIT.wolf) return;
    KIT.wolf = {
      body: new PartBatch(S => {
        const f = [.3, .3, .33], fd = [.2, .2, .23];
        S.ico(.2, 0, .02, .16, f, { sc: [.78, .95, 1.15], d: 1 }); S.ico(.16, 0, 0, -.2, fd, { sc: [.78, .85, 1.35], d: 1 }); S.ico(.1, 0, 0, .3, [.42, .42, .45], { sc: [.7, .7, .6], d: 1 });
        for (let k = 0; k < 4; k++) S.cone(.045, .13, 0, .2 - k * .02, .2 - k * .13, fd, { n: 4, r: [-.5, 0, 0] });
        S.seg([0, .08, .3], [0, .2, .46], .11, .085, f, { n: 6 });
        S.ico(.105, 0, .24, .52, f, { sc: [.9, .85, 1.1], d: 1 }); S.box(.085, .07, .17, 0, .21, .66, fd, {}); S.box(.04, .03, .03, 0, .235, .75, COL.black, { jit: 0 }); S.box(.07, .025, .14, 0, .16, .64, C(0x3a1a18), {});
        for (const s of [-1, 1]) { S.cone(.035, .1, s * .065, .35, .48, fd, { n: 4 }); S.box(.025, .022, .02, s * .05, .27, .615, COL.black, { jit: 0 }); S.box(.012, .035, .012, s * .03, .165, .7, COL.bone, { jit: 0 }); }
      }, 28, { rad: .22 }),
      leg: new PartBatch(S => { const fd = [.2, .2, .23]; S.seg([0, 0, 0], [0, -.2, -.03], .055, .038, fd, { n: 5 }); S.seg([0, -.2, -.03], [0, -.39, .02], .034, .026, fd, { n: 5 }); S.box(.06, .035, .09, 0, -.4, .04, [.13, .13, .15], {}); }, 112, { rad: .05, shadow: false }),
      tail: new PartBatch(S => { S.seg([0, 0, 0], [0, -.07, -.3], .055, .02, [.2, .2, .23], { n: 5 }); }, 28, { rad: .05, shadow: false }),
    };
  },
  model(e) {
    const K = KIT.wolf, ph = e.ph, s = e.scale || 1, fl = e.flash || 0, mv = e.mv, g = Math.sin(ph * 2);
    const M0 = xf(_M[0], null, e.x, e.y + (.43 + Math.abs(g) * .06 * mv) * s, e.z, g * .1 * mv - (e.flinch || 0) * .4, e.yaw, 0, s, s, s);
    K.body.put(M0, fl, e.tint);
    for (let i = 0; i < 4; i++) { const fr = i < 2, sd = (i & 1) ? -1 : 1, a = Math.sin(ph * 2 + (fr ? 0 : 2.6) + (sd > 0 ? 0 : .5)) * .85 * mv; K.leg.put(xf(_M[4 + i], M0, sd * .1, -.04, fr ? .2 : -.26, a, 0, 0), fl, e.tint); }
    K.tail.put(xf(_M[8], M0, 0, .06, -.4, -.3 + g * .2 * mv, Math.sin(ph + 1) * .3, 0), fl, e.tint);
    return M0;
  },
});
