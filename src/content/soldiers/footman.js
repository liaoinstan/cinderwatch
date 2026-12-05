// 兵营决定派哪名步兵；持盾与持火把只是同一兵种的两种外观。
registerSoldier({
  hp: 44, dmg: 6.2, attack: 'melee',
  id: 'footman', attackPose: 'melee',
  variants: [
    { id: 'foot', name: '持盾步兵', pose: { torch: false } },
    { id: 'torchbearer', name: '火把步兵', pose: { torch: true } },
  ],
  scaleAtLevel(lvl) { return .9 + lvl * .05; },
  model(e) {
    e.weapon = KIT.item.blade; e.shield = e.torch ? null : KIT.item.shieldH; e.wScale = 1;
    return rigHuman(KIT.foot, SPEC.foot, e);
  },
});
