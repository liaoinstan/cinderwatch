registerMonster({
  id: 'queen', name: 'Brood Queen', boss: true,
  i18n: { zh: { name: '蛛巢女皇', tip: '行进途中会源源不断地孵化小蜘蛛。' }, en: { name: 'Brood Queen', tip: 'Keeps hatching spiders.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 230,
  stats: { maxHp:1150, attackPower:40, moveSpeed:.85, physicalResist:.08, slowResist:.60 },
  rad: 1.1, mass: 40, bounty: 200, lives: 5, hitH: 1.0, top: 2.0, atkT: 1.5,
  eye: [3.8, .3, .9], eyePos: [.05, .055, .19, .016], scale: 4.2, death: 'bug', cat: 'armor', tint: [.85, .55, 1.0],
  traits: [TRAIT.summon('spider', 2, 8, 99, 1, [1.2, .5, 1.6], 'monster-summon')],
  initKit: ensureSpiderKit,
  model: rigSpider,
});
