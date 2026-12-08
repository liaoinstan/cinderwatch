registerMonster({
  id: 'gargoyle', name: 'Gargoyle',
  i18n: { zh: { name: '石像鬼', tip: '岩石身躯的飞行单位，能抵御大量物理伤害。' }, en: { name: 'Gargoyle', tip: 'A flyer that resists physical damage.' } },
  roster: [11, 1, 3, .6, 6, .9],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 23,
  stats: { maxHp:90, attackPower:0, moveSpeed:1.6, physicalResist:.50 },
  rad: .32, mass: 1.2, bounty: 13, lives: 1, hitH: 0, top: .6, atkT: 1,
  eye: [3.6, 1.2, .2], eyePos: [.045, .15, .28, .045], scale: 1.15, fly: true, metalBody: true, death: 'rock', cat: 'air', alt: [2.4, 3.1], flap: 9,
  initKit() {
    if (KIT.garg) return;
    KIT.garg = {
      body: new PartBatch(S => {
        const st = [.3, .31, .35], sd = [.2, .21, .24];
        S.ico(.17, 0, 0, 0, st, { sc: [.9, 1.0, 1.05], d: 1, l: L_ROCK }); S.ico(.11, 0, .13, .17, st, { sc: [.95, .9, 1.05], d: 1, l: L_ROCK }); S.box(.1, .06, .1, 0, .08, .27, sd, { l: L_ROCK });
        for (const s of [-1, 1]) {
          S.seg([s * .06, .2, .14], [s * .13, .3, .04], .03, .02, sd, { n: 4 }); S.seg([s * .13, .3, .04], [s * .12, .36, -.08], .02, .006, sd, { n: 4 }); S.box(.03, .03, .02, s * .045, .15, .265, COL.black, { jit: 0 });
          S.seg([s * .12, -.02, .08], [s * .15, -.16, .2], .04, .028, sd, { n: 4 }); S.seg([s * .09, -.1, -.08], [s * .12, -.24, 0], .045, .03, sd, { n: 4 });
        }
        S.seg([0, -.05, -.15], [0, -.14, -.42], .04, .012, sd, { n: 4 }); S.cone(.04, .08, 0, -.15, -.46, sd, { n: 4, r: [-HPI, 0, 0] });
      }, 24, { rad: .2 }),
      wing: new PartBatch(S => {
        const c = [.26, .27, .31], c2 = [.17, .18, .21], pts = [[0, 0, .12], [.3, .06, .2], [.74, .04, .1], [.66, 0, -.1], [.46, 0, -.04], [.36, 0, -.24], [.18, 0, -.1], [0, 0, -.18]];
        for (let i = 1; i < pts.length - 1; i++) { S.tri(pts[0], pts[i + 1], pts[i], i & 1 ? c : c2, L_PLAIN, .9); S.tri(pts[0], pts[i], pts[i + 1], i & 1 ? c : c2, L_PLAIN, .9); }
        S.seg([0, 0, .12], [.3, .06, .2], .03, .022, c2, { n: 4 }); S.seg([.3, .06, .2], [.74, .04, .1], .022, .01, c2, { n: 4 });
      }, 48, { rad: .15, shadow: false }),
    };
  },
  model: m => rigBat(m, KIT.garg, .1, .06),
});
