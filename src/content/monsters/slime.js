registerMonster({
  id: 'slime', name: 'Slime',
  i18n: { zh: { name: '史莱姆', tip: '死亡时会分裂成两只小史莱姆。' }, en: { name: 'Slime', tip: 'Splits in two when it dies.' } },
  roster: [9.5, 1, 3, .9, 3, 2],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 19,
  stats: { maxHp:95, attackPower:8, moveSpeed:.82 },
  rad: .42, mass: 2.2, bounty: 9, lives: 1, hitH: .3, top: .75, atkT: 1.2,
  eye: [1.8, 2.8, .4], eyePos: [.13, .2, .44, .08], scale: 1, death: 'goo',
  traits: [TRAIT.hop(.95, 2.35), TRAIT.splitOnDeath('slimelet', 2)],
  initKit: ensureSlimeKit,
  model: rigSlime,
});
