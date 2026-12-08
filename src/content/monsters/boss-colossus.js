registerMonster({
  id: 'colossus', motion: HUMANOID.heavy, name: 'Magma Colossus', boss: true,
  i18n: { zh: { name: '熔岩巨像', tip: '生命垂危时会狂暴加速。' }, en: { name: 'Magma Colossus', tip: 'Speeds up when it is nearly dead.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 240,
  stats: { maxHp:1250, attackPower:60, moveSpeed:.7, physicalResist:.15, magicResist:.20, slowResist:.72 },
  rad: 1.05, mass: 60, bounty: 200, lives: 5, hitH: 2.2, top: 4.3, atkT: 2.0,
  eye: [4, 1.6, .3], eyePos: [.04, .1, .17, .05], scale: 3.0, metalBody: true, death: 'rock', cat: 'armor', tint: [1.5, .5, .26],
  traits: [TRAIT.enrage(.3, 1.25)],
  onDraw(m) {
    if (rnd() < (m.rage ? .5 : .12)) fxPart(m.x + rr(-.7, .7), m.y + rr(.6, 3), m.z + rr(-.7, .7), rr(-.3, .3), rr(.6, 1.8), rr(-.3, .3), rr(.6, 1.2), rr(.05, .08), 2.6, .9, .15, { drag: .3, wob: 1, rise: .3 });
  },
  model(m, rig = rigHumanoid) { return rig(KIT.golem, SPEC.golem, m); },
});
