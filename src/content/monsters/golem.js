registerMonster({
  id: 'golem', motion: HUMANOID.heavy, name: 'Golem',
  i18n: { zh: { name: '岩石魔像', tip: '抵挡大部分物理伤害，且极难被减速。' }, en: { name: 'Golem', tip: 'Resists physical damage and is hard to slow.' } },
  roster: [40, 1, 1, 2, 8, .7],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 70,
  stats: { maxHp:470, attackPower:26, moveSpeed:.62, physicalResist:.65, slowResist:.50 },
  rad: .5, mass: 9, bounty: 34, lives: 2, hitH: 1.1, top: 2.1, atkT: 1.5,
  eye: [3.2, 2.6, 1.6], eyePos: [.04, .1, .17, .05], scale: 1.5, metalBody: true, death: 'rock', cat: 'armor',
  model(m, rig = rigHumanoid) { return rig(KIT.golem, SPEC.golem, m); },
});
