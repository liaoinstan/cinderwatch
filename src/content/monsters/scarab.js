registerMonster({
  id: 'scarab', name: 'Scarab',
  i18n: { zh: { name: '圣甲虫', tip: '' }, en: { name: 'Scarab', tip: '' } },
  roster: [1.9, 5, 8, .18, 2, 0],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 3,
  stats: { maxHp:9, attackPower:2, moveSpeed:2.5 },
  rad: .15, mass: .2, bounty: 1, lives: 1, hitH: .1, top: .28, atkT: .6,
  eye: [1.2, 3.0, 2.6], eyePos: BUG_EYE, scale: .5, slip: true, death: 'bug', cat: 'swarm', tint: [1.5, 1.15, .45],
  initKit: ensureSpiderKit,
  model: rigSpider,
});
