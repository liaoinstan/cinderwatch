registerMonster({
  id: 'ghoul', motion: HUMANOID.claw, name: 'Ghoul',
  i18n: { zh: { name: '食尸鬼', tip: '受伤越重，奔跑速度越快。' }, en: { name: 'Ghoul', tip: 'Runs faster the more it is hurt.' } },
  roster: [5.5, 2, 4, .4, 2, 2],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 13,
  stats: { maxHp:40, attackPower:9, moveSpeed:1.85, meleeSpeed:1.08 },
  rad: .27, mass: .9, bounty: 7, lives: 1, hitH: .5, top: .95, atkT: .7,
  eye: [3.2, 2.8, .6], eyePos: OGRE_EYE, scale: .62, death: 'flesh', tint: [1.24, 1.03, 1.9],
  traits: [TRAIT.frenzy(.55)],
  model(m, rig = rigHumanoid) { return rig(KIT.ogre, SPEC.ogre, m); },
});
