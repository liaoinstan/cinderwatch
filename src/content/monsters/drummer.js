registerMonster({
  id: 'drummer', motion: HUMANOID.classic, name: 'War drummer',
  i18n: { zh: { name: '战鼓骷髅', tip: '敲击战鼓，为周围所有怪物提供加速。' }, en: { name: 'War drummer', tip: 'Speeds up everything near it.' } },
  roster: [13, 1, 1, 1, 6, .9],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 28,
  stats: { maxHp:92, attackPower:6, moveSpeed:1.15 },
  rad: .3, mass: 1.6, bounty: 14, lives: 1, hitH: .8, top: 2.35, atkT: 1,
  eye: [3.6, .6, .2], eyePos: SKEL_EYE, scale: 1.05, death: 'bones',
  retinueHaste: {radius:3.4, bonus:.3}, // The friendly version boosts only its own retinue.
  traits: [TRAIT.auraHaste(3.4, .3, 'war-drum')],
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.stick; m.drum = true; m.standard = true; return rig(KIT.skel, SPEC.skel, m); },
});
