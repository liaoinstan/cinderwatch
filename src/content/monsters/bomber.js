registerMonster({
  id: 'bomber', motion: HUMANOID.classic, name: 'Sapper',
  i18n: { zh: { name: '爆破工兵', tip: '背负火药桶，死时引爆并波及周围敌我。' }, en: { name: 'Sapper', tip: 'Its powder keg blows up friend and foe.' } },
  roster: [6, 1, 2, .8, 4, 1.2],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 16,
  stats: { maxHp:38, attackPower:0, moveSpeed:1.55 },
  rad: .27, mass: 1, bounty: 8, lives: 2, hitH: .75, top: 1.55, atkT: 1,
  eye: [3.6, 1.4, .2], eyePos: SKEL_EYE, scale: 1, death: 'bones', tint: [.95, .85, .75],
  traits: [TRAIT.torchCarrier(1, 26, 'bomber-fire'), TRAIT.explodeOnDeath(1.7, 46, 30, 'explosion')],
  model(m, rig = rigHumanoid) { m.keg = true; return rig(KIT.skel, SPEC.skel, m); },
});
