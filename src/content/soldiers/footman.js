registerSoldier({
  armorTraining:['heavy','light'],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  stats: { maxHp:44, attackPower:6.2, moveSpeed:2.1, physicalResist:.10, regenFlat:3.52 },
  attack: 'melee',
  id: 'footman', name: '步兵', enName: 'Footman', attackPose: 'melee', motion: HUMANOID.guard,
  variants: [
    { id: 'foot', name: '持盾步兵', pose: { torch: false } },
    { id: 'torchbearer', name: '火把步兵', pose: { torch: true } },
  ],
  scaleAtLevel(lvl) { return .9 + lvl * .05; },
  model(e, rig = rigHumanoid) {
    e.weapon = KIT.item.blade; e.shield = e.torch ? null : KIT.item.shieldH; e.wScale = 1;
    return rig(KIT.foot, SPEC.foot, e);
  },
});
