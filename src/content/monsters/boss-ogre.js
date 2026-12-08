registerMonster({
  id: 'ogre', motion: HUMANOID.heavy, name: 'Ogre', boss: true,
  i18n: { zh: { name: '食人魔首领', tip: '挥舞巨棒，能将卫兵直接震飞。' }, en: { name: 'Ogre', tip: 'Smashes footmen aside.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 210,
  stats: { maxHp:1400, attackPower:52, moveSpeed:.8, physicalResist:.12, slowResist:.60, meleeSpeed:.95 },
  rad: 1.0, mass: 46, bounty: 200, lives: 5, hitH: 1.9, top: 3.4, atkT: 1.8,
  eye: [4.5, 2.2, .3], eyePos: OGRE_EYE, scale: 2.6, death: 'flesh', blade: true, cat: 'armor',
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.club; m.wScale = 1.2; return rig(KIT.ogre, SPEC.ogre, m); },
});
