registerMonster({
  id: 'jotun', motion: HUMANOID.heavy, name: 'Frost Jotun', boss: true,
  i18n: { zh: { name: '霜寒巨人', tip: '重踏地面会冰封并瘫痪附近的防御塔。' }, en: { name: 'Frost Jotun', tip: 'Its stomp freezes nearby towers.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 220,
  stats: { maxHp:1150, attackPower:52, moveSpeed:.8, magicResist:.20, slowResist:.60 },
  rad: 1.0, mass: 46, bounty: 200, lives: 5, hitH: 1.9, top: 3.6, atkT: 1.8,
  eye: [.8, 2.4, 4], eyePos: OGRE_EYE, scale: 2.75, death: 'flesh', blade: true, cat: 'armor', tint: [1.0, 1.25, 3.4],
  onSpawn(m) { m.stT = 6; },
  onTick(m, dt, ctx) {
    if (!m.vis) return;
    m.stT -= dt;
    if (m.stT <= 0) {
      m.stT = 10; const r = 5.2, stun = 1.8;
      ctx.shake(.8); ctx.sfx('bossStep', m.x, m.z, 1.2, 1); ctx.sfx('roar', m.x, m.z, .6, .4);
      fxTimed(4, m.x, m.y + .08, m.z, r * 2, r * 2, .6, 1.2, 2.2, .8, .7, { ground: true });
      fxDust(m.x, m.y + .1, m.z, 16, 1.8, { speed: 4, c: [.6, .7, .85] });
      lightFlash(m.x, m.y + 1.5, m.z, 0x8fc8ff, 300, .5, 16);
      ctx.stunTowers(m.x, m.z, r, stun);
    }
  },
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.iceclub; m.wScale = 1.3; return rig(KIT.ogre, SPEC.ogre, m); },
});
