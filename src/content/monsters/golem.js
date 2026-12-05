registerMonster({
  id: 'golem', motion: HUMANOID.heavy, name: 'Golem',
  i18n: { zh: { name: '岩石魔像', tip: '无视大部分箭矢，且极难被减速。' }, en: { name: 'Golem', tip: 'Shrugs off arrows and is hard to slow.' } },
  roster: [40, 1, 1, 2, 8, .7],
  hp: 470, spd: .62, rad: .5, mass: 9, bounty: 34, lives: 2, hitH: 1.1, top: 2.1, dmg: 26, atkT: 1.5,
  eye: [3.2, 2.6, 1.6], eyePos: [.04, .1, .17, .05], scale: 1.5, armor: .35, slowRes: .5, death: 'rock', cat: 'armor',
  traits: [TRAIT.armor(.35)],
  model(m, rig = rigHumanoid) { return rig(KIT.golem, SPEC.golem, m); },
});
