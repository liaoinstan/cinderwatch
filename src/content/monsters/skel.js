registerMonster({
  id: 'skel', motion: HUMANOID.bone, name: 'Skeleton',
  i18n: { zh: { name: '骷髅兵', tip: '' }, en: { name: 'Skeleton', tip: '' } },
  roster: [4, 3, 6, .5, 1, 5],
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 10,
  stats: { maxHp:34, attackPower:6, moveSpeed:1.35 },
  rad: .27, mass: 1, bounty: 6, lives: 1, hitH: .75, top: 1.45, atkT: .95,
  eye: [3.4, .9, .2], eyePos: SKEL_EYE, scale: 1, death: 'bones', blade: true,
  traits: [TRAIT.torchCarrier(.26, 30, 'hand-torch')],
  onSpawn(m) { if (rnd() < .3) m.tint = [.9, .86, .74]; },
  model(m, rig = rigHumanoid) {
    m.weapon = KIT.item.sword;
    return rig(KIT.skel, SPEC.skel, m);
  },
});
