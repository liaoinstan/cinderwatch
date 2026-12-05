registerSoldier({
  hp: 31, dmg: 4.8, attack: 'bow',
  id: 'bowman', motion: HUMANOID.bowman, name: '驻塔弓手', attackPose: 'bow', scale: .82, tint: [1, .9, .7],
  model(e, rig = rigHumanoid) {
    e.bow = true;
    return rig(KIT.foot, SPEC.foot, e);
  },
});
