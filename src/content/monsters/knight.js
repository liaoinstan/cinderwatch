registerMonster({
  id: 'knight', motion: HUMANOID.knight, name: 'Skeleton knight',
  i18n: { zh: { name: '骷髅骑士', tip: '身披重甲，能抵挡大部分物理伤害。' }, en: { name: 'Skeleton knight', tip: 'Its armor absorbs most physical damage.' } },
  roster: [12.5, 1, 3, .5, 4, 2],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 25,
  stats: { maxHp:118, attackPower:11, moveSpeed:1.0, physicalResist:.65, slowResist:.15, meleeSpeed:.95 },
  rad: .3, mass: 2.2, bounty: 15, lives: 1, hitH: .8, top: 1.6, atkT: 1.05,
  eye: [.5, 1.7, 3.4], eyePos: SKEL_EYE, scale: 1.08, metalBody: true, death: 'bones', blade: true, cat: 'armor', tint: [.74, .78, .9],
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.sword; m.wScale = 1.2; m.shield = KIT.item.shieldR; m.helm = true; m.plate = true; return rig(KIT.skel, SPEC.skel, m); },
});
