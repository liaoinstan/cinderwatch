registerMonster({
  id: 'brood', name: 'Brood mother',
  i18n: { zh: { name: '育母蜘蛛', tip: '倒下时会涌出大量洞穴蜘蛛。' }, en: { name: 'Brood mother', tip: 'Bursts into spiders when it falls.' } },
  roster: [30, 1, 1, 2, 9, .6],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 48,
  stats: { maxHp:230, attackPower:14, moveSpeed:.92 },
  rad: .55, mass: 5, bounty: 24, lives: 2, hitH: .45, top: 1.05, atkT: 1.0,
  eye: [3.4, .3, .2], eyePos: [.05, .055, .19, .022], scale: 2.3, death: 'bug', tint: [.7, .5, .6],
  traits: [TRAIT.splitOnDeath('spider', 5)],
  initKit: ensureSpiderKit,
  model: rigSpider,
});
