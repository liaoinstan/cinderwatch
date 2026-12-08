registerMonster({
  id: 'toad', name: 'Bog toad',
  i18n: { zh: { name: '沼泽巨蟾', tip: '以远距离跳跃快速推进。' }, en: { name: 'Bog toad', tip: 'Covers ground in long hops.' } },
  roster: [8, 1, 3, .7, 5, .7],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 17,
  stats: { maxHp:78, attackPower:9, moveSpeed:1.0 },
  rad: .38, mass: 1.8, bounty: 9, lives: 1, hitH: .3, top: .75, atkT: 1.0,
  eye: [3.0, 2.4, .3], eyePos: [.125, .345, .285, .035], scale: 1, death: 'flesh',
  traits: [TRAIT.hop(1.2, 2.5)],
  initKit() {
    if (KIT.toad) return;
    const tc = [.2, .29, .15], tcd = [.13, .2, .1], pale = [.46, .46, .28];
    const toadLeg = sg => new PartBatch(S => { S.seg([0, 0, 0], [sg * .17, .05, -.1], .075, .06, tc, { n: 5 }); S.seg([sg * .17, .05, -.1], [sg * .2, -.12, .08], .055, .04, tcd, { n: 5 }); S.box(.1, .03, .18, sg * .21, -.14, .14, tcd, {}); }, 40, { rad: .1, shadow: false });
    KIT.toad = {
      body: new PartBatch(S => {
        S.ico(.27, 0, .17, -.02, tc, { sc: [1.1, .72, 1.2], d: 1, c2: [pale[0], pale[1], pale[2], v => smooth(0, -.14, v.y)] }); S.ico(.19, 0, .2, .2, tc, { sc: [1.15, .68, 1.0], d: 1 });
        S.box(.34, .02, .2, 0, .15, .27, [.05, .06, .04], { jit: 0 }); S.ico(.12, 0, .08, .26, pale, { sc: [1.1, .7, .8], d: 1 });
        for (const s of [-1, 1]) { S.sph(.075, s * .12, .33, .2, tcd, { w: 6, h: 4 }); S.box(.05, .05, .03, s * .125, .345, .265, COL.black, { jit: 0 }); S.seg([s * .2, .1, .16], [s * .26, -.02, .26], .045, .035, tcd, { n: 4 }); S.box(.08, .025, .1, s * .27, -.03, .3, tcd, {}); }
        for (const [x, y, z] of [[.1, .34, -.1], [-.14, .31, -.02], [.02, .36, -.2], [-.05, .33, .05]]) S.ico(.035, x, y, z, tcd, { d: 0 });
      }, 40, { rad: .3 }),
      legR: toadLeg(1), legL: toadLeg(-1),
    };
  },
  model(e) {
    const K = KIT.toad, s = e.scale || 1, h = e.hop || 0, fl = e.flash || 0;
    let y = 0, pitch = 0, ext = 0, sq = 1;
    if (h < .22) sq = 1 - .22 * easeOut(h / .22);
    else if (h < .62) { const u = (h - .22) / .4; y = Math.sin(u * PI) * .5; pitch = -.45 * Math.cos(u * PI); ext = Math.sin(Math.min(1, u * 1.5) * PI); sq = 1.08; }
    else if (h < .78) sq = 1 - .25 * Math.sin((h - .62) / .16 * PI);
    sq *= 1 - (e.flinch || 0) * .2;
    const M0 = xf(_M[0], null, e.x, e.y + (.1 + y) * s, e.z, pitch, e.yaw, 0, s, s * sq, s);
    K.body.put(M0, fl, e.tint);
    K.legR.put(xf(_M[1], M0, .17, .06, -.14, -ext * .9, 0, 0), fl, e.tint); K.legL.put(xf(_M[2], M0, -.17, .06, -.14, -ext * .9, 0, 0), fl, e.tint);
    return M0;
  },
});
