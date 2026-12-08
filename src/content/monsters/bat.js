registerMonster({
  id: 'bat', name: 'Bat',
  i18n: { zh: { name: '夜蝠', tip: '从空中掠过道路，可用箭矢或闪电将它击落。' }, en: { name: 'Bat', tip: 'Flies over the road. Bring it down with arrows or lightning.' } },
  roster: [4.2, 3, 5, .35, 2, 1.3],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 8,
  stats: { maxHp:20, attackPower:0, moveSpeed:2.3 },
  rad: .22, mass: .3, bounty: 6, lives: 1, hitH: 0, top: .35, atkT: 1,
  eye: [3.2, .5, .3], eyePos: [.04, .03, .16, .05], scale: 1.25, fly: true, death: 'bat', cat: 'air', alt: [2.9, 3.8], flap: 21,
  initKit: ensureBatKit,
  model: m => rigBat(m),
});
