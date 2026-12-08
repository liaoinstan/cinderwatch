registerMonster({
  id: 'brute', motion: HUMANOID.heavy, name: 'Troll',
  i18n: { zh: { name: '巨魔', tip: '一旦脱离受击，便会迅速恢复生命。' }, en: { name: 'Troll', tip: 'Heals unless you keep hitting it.' } },
  roster: [32, 1, 1, 2, 8, .7],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 55,
  stats: { maxHp:360, attackPower:24, moveSpeed:.82, regenFlat:12.6, regenDelay:2.2 },
  rad: .5, mass: 8, bounty: 30, lives: 2, hitH: 1.0, top: 1.95, atkT: 1.4,
  eye: [3.4, 2.4, .4], eyePos: OGRE_EYE, scale: 1.5, death: 'flesh', cat: 'armor', tint: [.83, .8, 2.0],
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.club; m.wScale = 1.1; return rig(KIT.ogre, SPEC.ogre, m); },
});
