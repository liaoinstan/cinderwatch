registerSoldier({
  armorTraining:['light'],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:31, attackPower:4.8, moveSpeed:2.2, regenFlat:2.48 },
  attack: 'bow',
  id: 'bowman', motion: HUMANOID.bowman, name: '驻塔弓手', enName: 'Archer', attackPose: 'bow', scale: .82, tint: [1, .9, .7],
  model(e, rig = rigHumanoid) {
    e.bow = true;
    return rig(KIT.foot, SPEC.foot, e);
  },
});
