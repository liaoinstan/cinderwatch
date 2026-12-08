registerMonster({
  id: 'slimelet', name: 'Slimelet',
  i18n: { zh: { name: '小史莱姆', tip: '' }, en: { name: 'Slimelet', tip: '' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 5,
  stats: { maxHp:30, attackPower:4, moveSpeed:1.2 },
  rad: .26, mass: .9, bounty: 3, lives: 1, hitH: .2, top: .48, atkT: 1.0,
  eye: [1.8, 2.8, .4], eyePos: [.13, .2, .44, .08], scale: .58, death: 'goo', cat: 'swarm',
  traits: [TRAIT.hop(1.25, 2.35)],
  initKit: ensureSlimeKit,
  model: rigSlime,
});
