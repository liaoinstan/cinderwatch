registerMonster({
  id: 'spider', name: 'Cave spider',
  i18n: { zh: { name: '洞穴蜘蛛', tip: '身形灵巧，会直接钻过卫兵的防线。' }, en: { name: 'Cave spider', tip: 'Slips past your footmen.' } },
  roster: [3, 3, 6, .25, 3, 2],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 6,
  stats: { maxHp:20, attackPower:4, moveSpeed:2.25 },
  rad: .24, mass: .4, bounty: 3, lives: 1, hitH: .18, top: .45, atkT: .6,
  eye: [3.4, .3, .2], eyePos: BUG_EYE, scale: 1, slip: true, death: 'bug', cat: 'swarm', tint: [.6, .55, .6],
  initKit: ensureSpiderKit,
  model: rigSpider,
});
