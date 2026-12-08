registerMonster({
  id: 'giant', motion: HUMANOID.great, name: 'Bone Giant', boss: true,
  i18n: { zh: { name: '骸骨巨人', tip: '缓慢而庞大的首领，倾泻全部火力拦下它！' }, en: { name: 'Bone Giant', tip: 'Slow and enormous. Hit it with everything.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 200,
  stats: { maxHp:1250, attackPower:46, moveSpeed:.88, physicalResist:.15, slowResist:.60 },
  rad: .92, mass: 40, bounty: 200, lives: 5, hitH: 2.2, top: 4.0, atkT: 1.7,
  eye: [5, .9, .2], eyePos: [.058, .185, .152, .075], scale: 2.7, death: 'bones', blade: true, cat: 'armor',
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.greatsword; m.wScale = 1; return rig(KIT.giant, SPEC.skel, m); },
});
