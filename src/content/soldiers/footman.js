registerSoldier({
  hp: 44, dmg: 6.2, attack: 'melee',
  id: 'footman', attackPose: 'melee', motion: HUMANOID.guard,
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
