registerMonster({
  id: 'brute', name: 'Troll',
  i18n: { zh: { name: '巨魔', tip: '一旦脱离受击，便会迅速恢复生命。' }, en: { name: 'Troll', tip: 'Heals unless you keep hitting it.' } },
  roster: [32, 1, 1, 2, 8, .7],
  hp: 360, spd: .82, rad: .5, mass: 8, bounty: 30, lives: 2, hitH: 1.0, top: 1.95, dmg: 24, atkT: 1.4,
  eye: [3.4, 2.4, .4], eyePos: OGRE_EYE, scale: 1.5, death: 'flesh', cat: 'armor', tint: [.83, .8, 2.0],
  traits: [TRAIT.regen(.035, 2.2)],
  model(m) { m.weapon = KIT.item.club; m.wScale = 1.1; m.heavy = true; return rigHuman(KIT.ogre, SPEC.ogre, m); },
});
