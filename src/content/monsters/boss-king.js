registerMonster({
  id: 'king', motion: HUMANOID.king, name: 'The Buried King', boss: true,
  i18n: { zh: { name: '尘封之王', tip: '召唤木乃伊随驾护卫。' }, en: { name: 'The Buried King', tip: 'Summons mummies to walk with him.' } },
  growth: {maxHp:.10, attackPower:.07, regenFlat:.07},
  baseKillXp: 250,
  stats: { maxHp:1250, attackPower:46, moveSpeed:.86, magicResist:.15, slowResist:.60 },
  rad: .92, mass: 40, bounty: 200, lives: 5, hitH: 2.2, top: 4.2, atkT: 1.7,
  eye: [.6, 3.0, 2.6], eyePos: [.058, .185, .152, .075], scale: 2.7, death: 'bones', blade: true, cat: 'armor', tint: [1.2, 1.0, .55],
  traits: [TRAIT.summon('mummy', 1, 9, 99, .7, [.4, 1.5, 1.3], 'monster-summon')],
  model(m, rig = rigHumanoid) { m.weapon = KIT.item.khopesh; m.wScale = 1.25; m.crown = true; m.wraps = true; return rig(KIT.giant, SPEC.skel, m); },
});
