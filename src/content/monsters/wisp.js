registerMonster({
  id: 'wisp', name: 'Wisp',
  i18n: { zh: { name: '鬼火', tip: '高速飞行单位，容易击杀但极难捕捉。' }, en: { name: 'Wisp', tip: 'A fast flyer. Easy to kill, hard to catch.' } },
  roster: [2.6, 4, 7, .22, 5, .8],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 7,
  stats: { maxHp:10, attackPower:0, moveSpeed:3.0, magicResist:.15 },
  rad: .14, mass: .1, bounty: 2, lives: 1, hitH: 0, top: .3, atkT: 1,
  eye: [1, 1, 1], eyePos: null, scale: 1, fly: true, death: 'wisp', cat: 'air', alt: [1.3, 2.3], flap: 6, glow: 8,
  initKit() {
    if (KIT.wisp) return;
    KIT.wisp = { core: new PartBatch(S => { S.ico(.07, 0, 0, 0, [.5, .5, .5], { d: 1, emis: .45, jit: 0 }); }, 60, { rad: .07, shadow: false }) };
  },
  model(e) {
    const s = (e.scale || 1) * (1 + .15 * Math.sin(SH.uTime.value * 9 + (e.lseed || 0) * 5));
    const M0 = xf(_M[0], null, e.x, e.y, e.z, 0, e.yaw, 0, s, s, s); KIT.wisp.core.put(M0, e.flash || 0, e.tint); return M0;
  },
  onTick(m) { m.lx = m.x; m.ly = m.y; m.lz = m.z; },
  onDraw(m, t, tw) {
    const k = m.tint || [1, 1, 1];
    FX.add.push(m.x, m.y, m.z, .26, .26, 0, 0, k[0] * 2.2, k[1] * 2.2, k[2] * 2.2, tw, 0, 0, 0, 0);
    FX.add.push(m.x, m.y, m.z, 1.5, 1.5, 0, 0, k[0] * .5, k[1] * .5, k[2] * .5, .5 * tw, 2, 0, 0, 0);
    if (rnd() < .3) fxPart(m.x + rr(-.05, .05), m.y + rr(-.05, .05), m.z + rr(-.05, .05), -m.vx * .2, rr(-.2, .2), -m.vz * .2, rr(.3, .6), .05, k[0] * 1.6, k[1] * 1.6, k[2] * 1.6, { drag: 1 });
  },
});
