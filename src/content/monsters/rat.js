registerMonster({
  id: 'rat', name: 'Giant rat',
  i18n: { zh: { name: '巨鼠', tip: '行动迅捷但脆弱，常成群结队袭来。' }, en: { name: 'Giant rat', tip: 'Fast and frail. Comes in packs.' } },
  roster: [1.7, 5, 9, .2, 2, 3],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 4,
  stats: { maxHp:13, attackPower:3, moveSpeed:2.65 },
  rad: .2, mass: .45, bounty: 3, lives: 1, hitH: .2, top: .5, atkT: .6,
  eye: [3.2, .4, .3], eyePos: [.05, .03, .42, .05], scale: 1, death: 'fur', cat: 'swarm',
  initKit() {
    if (KIT.rat) return;
    const fur = COL.rat, furD = COL.ratD;
    KIT.rat = {
      body: new PartBatch(S => {
        S.ico(.2, 0, .02, 0, fur, { sc: [.75, .7, 1.45], d: 1 }); S.ico(.12, 0, .0, .3, furD, { sc: [.8, .75, 1.3], d: 1 }); S.cone(.045, .13, 0, -.03, .47, C(0x8a6a62), { n: 5, r: [HPI, 0, 0] });
        for (const s of [-1, 1]) { S.box(.07, .08, .02, s * .075, .11, .24, C(0x7a5a55), { r: [0, s * .4, 0] }); S.box(.025, .025, .02, s * .05, .03, .4, COL.black, { jit: 0 }); }
      }, 90, { rad: .15 }),
      leg: new PartBatch(S => { S.box(.05, .14, .05, 0, -.07, 0, furD, {}); S.box(.05, .03, .1, 0, -.14, .03, C(0x8a6a62), {}); }, 360, { rad: .05, shadow: false }),
      tail: new PartBatch(S => { S.seg([0, 0, 0], [0, 0, -.24], .028, .014, C(0x8a6a62), { n: 4 }); }, 180, { rad: .04, shadow: false }),
    };
  },
  model(e) {
    const K = KIT.rat, ph = e.ph, s = e.scale || 1, fl = e.flash || 0, mv = e.mv;
    const M0 = xf(_M[0], null, e.x, e.y + (.2 + Math.abs(Math.sin(ph * 2)) * .035 * mv) * s, e.z, Math.sin(ph * 2) * .07 * mv - (e.flinch || 0) * .5, e.yaw, 0, s, s, s);
    K.body.put(M0, fl, e.tint);
    for (let i = 0; i < 4; i++) {
      const fr = i < 2, sd = (i & 1) ? -1 : 1, a = Math.sin(ph * 2 + (fr === (sd > 0) ? 0 : PI)) * .9 * mv;
      K.leg.put(xf(_M[4 + i], M0, sd * .12, -.04, fr ? .16 : -.16, a, 0, sd * .15), fl, e.tint);
    }
    const T1 = xf(_M[8], M0, 0, .03, -.26, .25, Math.sin(ph + 1) * .4, 0); K.tail.put(T1, fl, e.tint);
    K.tail.put(xf(_M[9], T1, 0, 0, -.24, -.2, Math.sin(ph + 2.2) * .6, 0, .8, .8, 1), fl, e.tint);
    return M0;
  },
});
