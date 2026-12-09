registerMonster({
  id: 'necro', motion: HUMANOID.caster, name: 'Necromancer',
  i18n: { zh: { name: '死灵法师', tip: '行进途中会不断召唤骷髅兵助战。' }, en: { name: 'Necromancer', tip: 'Raises skeletons as it walks.' } },
  roster: [18, 1, 1, 1.2, 7, .9],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 36,
  stats: { maxHp:105, attackPower:5, moveSpeed:.85, magicResist:.20 },
  rad: .3, mass: 1.6, bounty: 18, lives: 1, hitH: .8, top: 1.8, atkT: 1.2,
  eye: [.6, 3.4, 1.0], eyePos: SKEL_EYE, scale: 1.08, death: 'bones', tint: [.7, .74, .7],
  traits: [TRAIT.summon('skel', 2, 7.5, 3, .6, [.4, 1.6, .6], 'monster-summon')],
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.staff; m.hood = true; m.robe = true; return rig(KIT.skel, SPEC.skel, m); },
});
